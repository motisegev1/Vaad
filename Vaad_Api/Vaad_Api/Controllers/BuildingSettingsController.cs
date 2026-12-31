using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Vaad_Api.Services;
using VaadReact.Server.Data;

namespace Vaad_Api.Controllers
{
    // Billing settings of a building: default monthly fee, billing day, automatic payment reminders.
    [ApiController]
    [Authorize]
    [Route("api/BuildingSettings")]
    public class BuildingSettingsController : ControllerBase
    {
        private readonly ApplicationDbContext _context;
        private readonly IPaymentReminderService _reminders;

        public BuildingSettingsController(ApplicationDbContext context, IPaymentReminderService reminders)
        {
            _context = context;
            _reminders = reminders;
        }

        public class BillingSettingsDto
        {
            public int? DefaultVaadMonthly { get; set; }
            public int? BillingDay { get; set; }
            public bool PaymentRemindersEnabled { get; set; }
            public int ReminderDaysAfter { get; set; }
            public int PreReminderDaysBefore { get; set; }
        }

        private int? CurrentUserId =>
            int.TryParse(User.FindFirst("userId")?.Value ?? User.FindFirst(ClaimTypes.NameIdentifier)?.Value, out var id) ? id : null;

        private bool IsAdmin => User.FindFirst("isAdmin")?.Value == "true";

        private Task<bool> IsMemberAsync(int buildingId) =>
            IsAdmin || CurrentUserId is not int userId
                ? Task.FromResult(IsAdmin)
                : _context.UserBuildings.AnyAsync(ub => ub.UserID == userId && ub.BuildingID == buildingId && ub.IsActive);

        private Task<bool> CanManageAsync(int buildingId) =>
            IsAdmin || CurrentUserId is not int userId
                ? Task.FromResult(IsAdmin)
                : _context.UserBuildings.AnyAsync(ub => ub.UserID == userId && ub.BuildingID == buildingId && ub.IsActive &&
                                                        (ub.IsManager == "כן" || ub.IsVaad == "כן") && !ub.ViewOnly);

        private static object ToResponse(VaadReact.Server.Models.Building b, bool canEdit)
        {
            DateTime? nextReminder = null;
            if (b.PaymentRemindersEnabled && b.BillingDay is int day)
            {
                var now = PaymentReminderService.IsraelNow();
                var candidate = new DateTime(now.Year, now.Month, PaymentReminderService.ReminderDayOfMonth(day, b.ReminderDaysAfter, now.Year, now.Month));
                var ranThisMonth = b.LastReminderRunDate is DateTime last && last.Year == now.Year && last.Month == now.Month && last.Day >= candidate.Day;
                if (candidate < now.Date || ranThisMonth)
                {
                    var next = now.AddMonths(1);
                    candidate = new DateTime(next.Year, next.Month, PaymentReminderService.ReminderDayOfMonth(day, b.ReminderDaysAfter, next.Year, next.Month));
                }
                nextReminder = candidate;
            }

            DateTime? nextPreReminder = null, nextPreReminderDue = null;
            if (b.PreReminderDaysBefore > 0 && b.BillingDay is int billingDay)
            {
                var (send, due) = PaymentReminderService.NextPreReminder(billingDay, b.PreReminderDaysBefore,
                    PaymentReminderService.IsraelNow().Date, b.LastPreReminderRunDate);
                nextPreReminder = send;
                nextPreReminderDue = due;
            }

            return new
            {
                buildingId = b.BuildingID,
                defaultVaadMonthly = b.DefaultVaadMonthly,
                billingDay = b.BillingDay,
                paymentRemindersEnabled = b.PaymentRemindersEnabled,
                reminderDaysAfter = b.ReminderDaysAfter,
                lastReminderRunDate = b.LastReminderRunDate,
                nextReminderDate = nextReminder,
                preReminderDaysBefore = b.PreReminderDaysBefore,
                lastPreReminderRunDate = b.LastPreReminderRunDate,
                nextPreReminderDate = nextPreReminder,
                nextPreReminderDueDate = nextPreReminderDue,
                canEdit
            };
        }

        [HttpGet("{buildingId:int}/billing")]
        public async Task<IActionResult> GetBilling(int buildingId)
        {
            if (!await IsMemberAsync(buildingId)) return StatusCode(403, new { message = "אין לך גישה לבניין זה" });
            var building = await _context.Buildings.AsNoTracking().FirstOrDefaultAsync(b => b.BuildingID == buildingId);
            if (building == null) return NotFound(new { message = "הבניין לא נמצא" });
            return Ok(ToResponse(building, await CanManageAsync(buildingId)));
        }

        [HttpPut("{buildingId:int}/billing")]
        public async Task<IActionResult> UpdateBilling(int buildingId, [FromBody] BillingSettingsDto dto)
        {
            if (!await CanManageAsync(buildingId)) return StatusCode(403, new { message = "רק ועד הבית או מנהל הבניין יכולים לשנות הגדרות גבייה" });
            if (dto == null) return BadRequest(new { message = "חסרים נתונים" });

            var errors = new List<string>();
            if (dto.DefaultVaadMonthly is not int fee || fee <= 0) errors.Add("סכום חודשי לדירה הוא שדה חובה");
            else if (fee > 100000) errors.Add("סכום חודשי חייב להיות בין 1 ל-100,000 ₪");
            if (dto.BillingDay is int day && (day < 1 || day > 28)) errors.Add("יום החיוב חייב להיות בין 1 ל-28");
            if (dto.ReminderDaysAfter < 0 || dto.ReminderDaysAfter > 20) errors.Add("ימי ההמתנה לתזכורת חייבים להיות בין 0 ל-20");
            if (dto.PreReminderDaysBefore < 0 || dto.PreReminderDaysBefore > 14) errors.Add("תזכורת לפני יום החיוב: בין 0 ל-14 ימים");
            if ((dto.PaymentRemindersEnabled || dto.PreReminderDaysBefore > 0) && dto.BillingDay == null) errors.Add("כדי להפעיל תזכורות יש לבחור יום חיוב");
            if (errors.Count > 0) return BadRequest(new { message = string.Join(" · ", errors) });

            var building = await _context.Buildings.FirstOrDefaultAsync(b => b.BuildingID == buildingId);
            if (building == null) return NotFound(new { message = "הבניין לא נמצא" });

            building.DefaultVaadMonthly = dto.DefaultVaadMonthly is > 0 ? dto.DefaultVaadMonthly : null;
            building.BillingDay = dto.BillingDay;
            building.PaymentRemindersEnabled = dto.PaymentRemindersEnabled;
            building.ReminderDaysAfter = dto.ReminderDaysAfter;
            building.PreReminderDaysBefore = dto.PreReminderDaysBefore;
            await _context.SaveChangesAsync();

            return Ok(ToResponse(building, true));
        }

        // "שלח תזכורות עכשיו": immediate run for this building (does not change the monthly schedule).
        [HttpPost("{buildingId:int}/billing/send-reminders")]
        public async Task<IActionResult> SendRemindersNow(int buildingId, CancellationToken ct)
        {
            if (!await CanManageAsync(buildingId)) return StatusCode(403, new { message = "רק ועד הבית או מנהל הבניין יכולים לשלוח תזכורות" });
            try
            {
                var r = await _reminders.SendRemindersForBuildingAsync(buildingId, ct);
                return Ok(new
                {
                    apartmentsWithDebt = r.ApartmentsWithDebt,
                    emailsSent = r.EmailsSent,
                    emailsFailed = r.EmailsFailed,
                    apartmentsWithoutEmail = r.ApartmentsWithoutEmail
                });
            }
            catch (KeyNotFoundException)
            {
                return NotFound(new { message = "הבניין לא נמצא" });
            }
        }
    }
}
