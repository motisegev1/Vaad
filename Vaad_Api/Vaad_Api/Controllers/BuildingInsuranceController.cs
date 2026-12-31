using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Vaad_Api.ModelDTO;
using Vaad_Api.Services;
using VaadReact.Server.Data;
using VaadReact.Server.Models;

namespace Vaad_Api.Controllers
{
    /// <summary>
    /// "ביטוח מבנה וצד ג׳" card of the building vault. System admins and active managers / vaad members of the building.
    ///   GET    api/BuildingInsurance/building/{buildingId}  - the policy (null when none) + computed status / days_left
    ///   PUT    api/BuildingInsurance/building/{buildingId}  - create or update (upsert) the policy
    ///   DELETE api/BuildingInsurance/building/{buildingId}  - soft delete (restorable from the change history)
    /// </summary>
    [ApiController]
    [Authorize]
    [Route("api/[controller]")]
    public class BuildingInsuranceController : ControllerBase
    {
        private readonly ApplicationDbContext _context;
        private readonly ILogger<BuildingInsuranceController> _logger;

        public BuildingInsuranceController(ApplicationDbContext context, ILogger<BuildingInsuranceController> logger)
        {
            _context = context;
            _logger = logger;
        }

        // ------------------------------------------------------------------ shared helpers (also used by AlertsController)

        /// <summary>System admin, or an active manager / vaad member of the building.</summary>
        internal static async Task<bool> CanManageBuildingAsync(ApplicationDbContext context, System.Security.Claims.ClaimsPrincipal user, int buildingId, bool write = false)
        {
            if (buildingId <= 0) return false;
            if (user.FindFirst("isAdmin")?.Value == "true") return true;
            if (!int.TryParse(user.FindFirst("userId")?.Value, out var userId)) return false;
            return await context.UserBuildings.AnyAsync(ub => ub.UserID == userId && ub.BuildingID == buildingId && ub.IsActive &&
                                                              (ub.IsManager == "כן" || ub.IsVaad == "כן") &&
                                                              (!write || !ub.ViewOnly));
        }

        /// <summary>The building's current policy (latest updated if more than one is active, e.g. after a restore).</summary>
        internal static Task<BuildingInsurance?> CurrentPolicyAsync(ApplicationDbContext context, int buildingId) =>
            context.BuildingInsurances
                .Where(i => i.BuildingId == buildingId)
                .OrderByDescending(i => i.UpdatedAt).ThenByDescending(i => i.Id)
                .FirstOrDefaultAsync();

        internal static BuildingInsuranceView ToView(BuildingInsurance policy, DateTime today)
        {
            var (status, daysLeft) = InsuranceStatus.Compute(policy.ExpiryDate, policy.ReminderDaysBefore, today);
            return new BuildingInsuranceView
            {
                Id = policy.Id,
                BuildingId = policy.BuildingId,
                InsuranceType = policy.InsuranceType,
                InsurerName = policy.InsurerName,
                PolicyNumber = policy.PolicyNumber,
                StartDate = policy.StartDate,
                ExpiryDate = policy.ExpiryDate,
                ReminderDaysBefore = policy.ReminderDaysBefore,
                Notes = policy.Notes,
                CreatedAt = policy.CreatedAt,
                UpdatedAt = policy.UpdatedAt,
                Status = status,
                StatusLabel = InsuranceStatus.Label(status),
                DaysLeft = daysLeft,
                AlertActive = InsuranceStatus.NeedsAlert(status)
            };
        }

        private ObjectResult NoBuildingAccess() =>
            StatusCode(403, new { success = false, message = "ביטוח הבניין זמין לחברי הוועד ולמנהלי הבניין בלבד" });

        private static string? Clean(string? value, int max)
        {
            var v = value?.Trim();
            if (string.IsNullOrEmpty(v)) return null;
            return v.Length > max ? v[..max] : v;
        }

        // ------------------------------------------------------------------ endpoints

        [HttpGet("building/{buildingId:int}")]
        public async Task<IActionResult> Get(int buildingId)
        {
            if (!await CanManageBuildingAsync(_context, User, buildingId)) return NoBuildingAccess();

            var policy = await CurrentPolicyAsync(_context, buildingId);
            var today = PaymentReminderService.IsraelNow().Date;
            return Ok(new { success = true, data = policy == null ? null : ToView(policy, today) });
        }

        [HttpPut("building/{buildingId:int}")]
        public async Task<IActionResult> Upsert(int buildingId, [FromBody] BuildingInsuranceUpsertDto dto)
        {
            if (!await CanManageBuildingAsync(_context, User, buildingId, write: true)) return NoBuildingAccess();
            if (dto == null) return BadRequest(new { success = false, message = "פרטי הפוליסה חסרים" });
            if (dto.ExpiryDate == null) return BadRequest(new { success = false, message = "יש להזין תאריך תוקף לפוליסה" });

            var expiry = dto.ExpiryDate.Value.Date;
            var start = dto.StartDate?.Date;
            if (start != null && start > expiry)
                return BadRequest(new { success = false, message = "תאריך התחילה חייב להיות לפני תאריך התוקף" });

            var reminderDays = dto.ReminderDaysBefore ?? BuildingInsurance.DefaultReminderDays;
            if (reminderDays < 1 || reminderDays > 365)
                return BadRequest(new { success = false, message = "ימי ההתראה לפני סיום הפוליסה צריכים להיות בין 1 ל-365" });

            try
            {
                var now = DateTime.UtcNow;
                var policy = await CurrentPolicyAsync(_context, buildingId);
                var isNew = policy == null;
                if (policy == null)
                {
                    policy = new BuildingInsurance { BuildingId = buildingId, CreatedAt = now };
                    _context.BuildingInsurances.Add(policy);
                }

                policy.InsuranceType = Clean(dto.InsuranceType, 100) ?? BuildingInsurance.DefaultInsuranceType;
                policy.InsurerName = Clean(dto.InsurerName, 150);
                policy.PolicyNumber = Clean(dto.PolicyNumber, 100);
                policy.StartDate = start;
                policy.ExpiryDate = expiry;
                policy.ReminderDaysBefore = reminderDays;
                policy.Notes = Clean(dto.Notes, 1000);
                policy.UpdatedAt = now;

                await _context.SaveChangesAsync();

                var today = PaymentReminderService.IsraelNow().Date;
                return Ok(new
                {
                    success = true,
                    message = isNew ? "פוליסת הביטוח נשמרה" : "פוליסת הביטוח עודכנה",
                    data = ToView(policy, today)
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error saving insurance policy for building {BuildingId}", buildingId);
                return StatusCode(500, new { success = false, message = "שגיאה בשמירת פוליסת הביטוח" });
            }
        }

        [HttpDelete("building/{buildingId:int}")]
        public async Task<IActionResult> Delete(int buildingId)
        {
            if (!await CanManageBuildingAsync(_context, User, buildingId, write: true)) return NoBuildingAccess();

            // Soft delete (ApplicationDbContext turns Remove into IsDeleted = 1)
            var policies = await _context.BuildingInsurances.Where(i => i.BuildingId == buildingId).ToListAsync();
            if (policies.Count == 0) return NotFound(new { success = false, message = "לא נמצאה פוליסה לבניין" });

            _context.BuildingInsurances.RemoveRange(policies);
            await _context.SaveChangesAsync();
            return Ok(new { success = true, message = "פוליסת הביטוח נמחקה" });
        }
    }
}
