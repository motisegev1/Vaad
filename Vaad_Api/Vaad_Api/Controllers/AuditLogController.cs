using Vaad_Api.Middleware;
using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Vaad_Api.Models;
using VaadReact.Server.Data;

namespace Vaad_Api.Controllers
{
    /// <summary>
    /// Change history (AuditLogs, written automatically by ApplicationDbContext) and restore of soft-deleted records.
    ///   GET  api/AuditLog/building/{buildingId}  - managers / vaad members of the building (and system admins)
    ///   GET  api/AuditLog/admin                  - system admins, all buildings
    ///   POST api/AuditLog/{id}/restore           - restores everything deleted in that operation,
    ///                                              or undoes a removal from an apartment (AuditLogController.Removals.cs)
    /// </summary>
    [ApiController]
    [Route("api/[controller]")]
    [Authorize]
    public partial class AuditLogController : ControllerBase
    {
        private readonly ApplicationDbContext _context;

        public AuditLogController(ApplicationDbContext context)
        {
            _context = context;
        }

        public class AuditQuery
        {
            public int Page { get; set; } = 1;
            public int PageSize { get; set; } = 50;
            public string? EntityType { get; set; }
            public string? Action { get; set; }
            public string? Search { get; set; }
            public DateTime? From { get; set; }
            public DateTime? To { get; set; }
            public int? BuildingId { get; set; }
        }

        private static readonly Dictionary<string, string> EntityLabels = new()
        {
            ["Building"] = "בניין",
            ["Apartment"] = "דירה",
            ["Users"] = "משתמש",
            ["UserBuilding"] = "שיוך לבניין",
            ["UserApartment"] = "שיוך לדירה",
            ["Payment"] = "תשלום ועד",
            ["OneTimeCollection"] = "גבייה חד־פעמית",
            ["Expense"] = "הוצאה",
            ["Tasks"] = "משימה",
            ["Supplier"] = "ספק",
            ["ManagementCompanys"] = "חברת ניהול",
            ["Announcement"] = "הודעה",
            ["Event"] = "אירוע",
            ["VaadsMessages"] = "הודעת ועד",
            ["BuildingPayment"] = "תשלום מנוי",
            ["Bank"] = "חשבון בנק",
            ["ServiceCall"] = "קריאת שירות",
            ["Meeting"] = "ישיבת ועד",
            ["ElectricVehicleConsumption"] = "צריכת טעינה",
            ["PersonalInformation"] = "מידע אישי"
        };

        private int? CurrentUserId => int.TryParse(User.FindFirst("userId")?.Value, out var id) ? id : null;
        private bool IsAdmin => User.FindFirst("isAdmin")?.Value == "true";

        private async Task<bool> CanManageBuildingAsync(int buildingId)
        {
            if (IsAdmin) return true;
            if (CurrentUserId is not int userId) return false;
            if (await SubscriptionLock.IsLockedForRequestAsync(HttpContext, buildingId)) return false;
            var write = ViewOnlyMiddleware.IsWrite(HttpContext); // a view-only user may only read
            return await _context.UserBuildings.AnyAsync(ub => ub.UserID == userId && ub.BuildingID == buildingId && ub.IsActive &&
                                                              (ub.IsManager == "כן" || ub.IsVaad == "כן") &&
                                                              (!write || !ub.ViewOnly));
        }

        [HttpGet("building/{buildingId:int}")]
        public async Task<IActionResult> GetForBuilding(int buildingId, [FromQuery] AuditQuery query)
        {
            if (!await CanManageBuildingAsync(buildingId))
                return StatusCode(StatusCodes.Status403Forbidden, new { message = "אין לך הרשאה לצפות בהיסטוריית הבניין" });

            return Ok(await QueryAsync(_context.AuditLogs.Where(a => a.BuildingID == buildingId), query, includeBuilding: false));
        }

        [HttpGet("admin")]
        [Authorize(Policy = "AdminOnly")]
        public async Task<IActionResult> GetAll([FromQuery] AuditQuery query)
        {
            var logs = _context.AuditLogs.AsQueryable();
            if (query.BuildingId.HasValue) logs = logs.Where(a => a.BuildingID == query.BuildingId);
            return Ok(await QueryAsync(logs, query, includeBuilding: true));
        }

        [HttpPost("{id:long}/restore")]
        public async Task<IActionResult> Restore(long id)
        {
            var log = await _context.AuditLogs.FirstOrDefaultAsync(a => a.Id == id);
            if (log == null) return NotFound(new { message = "הרשומה לא נמצאה בהיסטוריה" });
            var removal = IsRemoval(log);
            if (log.Action != AuditActions.Deleted && !removal) return BadRequest(new { message = "ניתן לשחזר רק פעולות מחיקה או הסרה" });

            var admin = IsAdmin;
            if (!admin && (log.BuildingID is not int buildingId || !await CanManageBuildingAsync(buildingId)))
                return StatusCode(StatusCodes.Status403Forbidden, new { message = "אין לך הרשאה לשחזר רשומה זו" });

            if (removal) return await RestoreRemovalAsync(log);

            // Everything deleted together (e.g. a tenant with their building / apartment links) comes back together.
            var deletedTogether = await _context.AuditLogs
                .Where(a => a.OperationId == log.OperationId && a.Action == AuditActions.Deleted && (admin || a.BuildingID == log.BuildingID))
                .ToListAsync();

            var restored = 0;
            foreach (var entry in deletedTogether)
            {
                var entity = await _context.FindIncludingDeletedAsync(entry.EntityType, entry.EntityId);
                if (entity == null || !_context.IsSoftDeleted(entity)) continue;
                _context.RestoreSoftDeleted(entity);
                restored++;
            }

            if (restored == 0) return BadRequest(new { message = "הרשומה כבר שוחזרה או אינה קיימת" });

            await _context.SaveChangesAsync();
            return Ok(new { restored, message = restored == 1 ? "הרשומה שוחזרה בהצלחה" : $"{restored} רשומות שוחזרו בהצלחה" });
        }

        private async Task<object> QueryAsync(IQueryable<AuditLog> logs, AuditQuery q, bool includeBuilding)
        {
            if (!string.IsNullOrWhiteSpace(q.EntityType)) logs = logs.Where(a => a.EntityType == q.EntityType);
            if (!string.IsNullOrWhiteSpace(q.Action)) logs = FilterByAction(logs, q.Action);
            if (q.From.HasValue) logs = logs.Where(a => a.CreatedAt >= q.From.Value.ToUniversalTime());
            if (q.To.HasValue) logs = logs.Where(a => a.CreatedAt < q.To.Value.ToUniversalTime().AddDays(1));
            if (!string.IsNullOrWhiteSpace(q.Search))
            {
                var s = q.Search.Trim();
                // Resident links have no title of their own - they are found by the resident's name
                var apartmentLinks = _context.UserApartments.IgnoreQueryFilters().Where(l => l.User.FullName.Contains(s)).Select(l => l.UserApartmentID.ToString());
                var buildingLinks = _context.UserBuildings.IgnoreQueryFilters().Where(l => l.User.FullName.Contains(s)).Select(l => l.UserBuildingID.ToString());
                logs = logs.Where(a => (a.EntityTitle != null && a.EntityTitle.Contains(s)) || a.EntityId == s ||
                                       (a.EntityType == nameof(UserApartment) && apartmentLinks.Contains(a.EntityId)) ||
                                       (a.EntityType == nameof(UserBuilding) && buildingLinks.Contains(a.EntityId)));
            }

            var pageSize = Math.Clamp(q.PageSize, 1, 200);
            var page = Math.Max(q.Page, 1);
            var total = await logs.CountAsync();
            var items = await logs
                .OrderByDescending(a => a.CreatedAt).ThenByDescending(a => a.Id)
                .Skip((page - 1) * pageSize).Take(pageSize)
                .ToListAsync();

            // Who made each change (users are shown even when they were deleted since).
            var userIds = items.Where(a => a.UserID.HasValue).Select(a => a.UserID!.Value).Distinct().ToList();
            var userNames = await _context.Users.IgnoreQueryFilters()
                .Where(u => userIds.Contains(u.UserID))
                .Select(u => new { u.UserID, u.FullName })
                .ToDictionaryAsync(u => u.UserID, u => u.FullName);

            var buildingNames = new Dictionary<int, string>();
            if (includeBuilding)
            {
                var buildingIds = items.Where(a => a.BuildingID.HasValue).Select(a => a.BuildingID!.Value).Distinct().ToList();
                buildingNames = await _context.Buildings.IgnoreQueryFilters()
                    .Where(b => buildingIds.Contains(b.BuildingID))
                    .Select(b => new { b.BuildingID, b.Address, b.AddressNumber, b.City })
                    .ToDictionaryAsync(b => b.BuildingID, b => $"{b.Address} {b.AddressNumber}, {b.City}".Trim(' ', ','));
            }

            // A delete can be restored until a later "Restored" row exists for the same record.
            var deletedIds = items.Where(a => a.Action == AuditActions.Deleted).Select(a => a.EntityId).Distinct().ToList();
            var restores = deletedIds.Count == 0
                ? new List<AuditLog>()
                : await _context.AuditLogs.Where(a => a.Action == AuditActions.Restored && deletedIds.Contains(a.EntityId)).ToListAsync();

            var links = await LinkInfoAsync(items);

            return new
            {
                total,
                page,
                pageSize,
                items = items.Select(a => new
                {
                    id = a.Id,
                    operationId = a.OperationId,
                    createdAt = DateTime.SpecifyKind(a.CreatedAt, DateTimeKind.Utc),
                    userId = a.UserID,
                    userName = a.UserID.HasValue && userNames.TryGetValue(a.UserID.Value, out var n) ? n : null,
                    buildingId = a.BuildingID,
                    buildingName = a.BuildingID.HasValue && buildingNames.TryGetValue(a.BuildingID.Value, out var b) ? b : null,
                    entityType = a.EntityType,
                    entityLabel = EntityLabels.TryGetValue(a.EntityType, out var label) ? label : a.EntityType,
                    entityId = a.EntityId,
                    entityTitle = links.TryGetValue(a.Id, out var link) ? link.Title : a.EntityTitle,
                    action = IsRemoval(a) ? RemovedAction : a.Action,
                    changes = ParseChanges(a.Changes),
                    currentResidents = link?.CurrentResidents,
                    canRestore = IsRemoval(a) ? link?.CanRestore == true : a.Action == AuditActions.Deleted &&
                                 // Old rows of a removed module (events) stay readable, but there is nothing to restore into
                                 ApplicationDbContext.SoftDeleteTypes.Any(t => t.Name == a.EntityType) &&
                                 !restores.Any(r => r.EntityType == a.EntityType && r.EntityId == a.EntityId && r.CreatedAt >= a.CreatedAt)
                })
            };
        }

        private static JsonElement? ParseChanges(string? json)
        {
            if (string.IsNullOrEmpty(json)) return null;
            try { return JsonDocument.Parse(json).RootElement.Clone(); }
            catch { return null; }
        }
    }
}
