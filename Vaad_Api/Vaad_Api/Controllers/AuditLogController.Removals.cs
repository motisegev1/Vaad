using System.Linq.Expressions;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Vaad_Api.Models;

namespace Vaad_Api.Controllers
{
    /*
     * Removing a resident from an apartment deletes nothing: the UserApartment / UserBuilding links are only marked
     * inactive, so the history holds an "Updated" row (IsActive true -> false). Here such rows are recognised, shown
     * as "Removed" and restored. "Removed" exists only in the API answer; the stored action stays "Updated".
     */
    public partial class AuditLogController
    {
        private const string RemovedAction = "Removed";

        // The exact text ApplicationDbContext writes to Changes when a link is deactivated
        private const string DeactivatedChange = "{\"field\":\"IsActive\",\"old\":\"true\",\"new\":\"false\"}";
        private const string TenantRoleRemovedChange = "{\"field\":\"IsTenant\",\"old\":\"כן\",\"new\":\"לא\"}";

        private static readonly Expression<Func<AuditLog, bool>> IsRemovalRow = a =>
            a.Action == AuditActions.Updated &&
            (a.EntityType == nameof(UserApartment) || a.EntityType == nameof(UserBuilding)) &&
            a.Changes != null && a.Changes.Contains(DeactivatedChange);

        private static readonly Func<AuditLog, bool> IsRemoval = IsRemovalRow.Compile();

        private static IQueryable<AuditLog> FilterByAction(IQueryable<AuditLog> logs, string action) => action switch
        {
            RemovedAction => logs.Where(IsRemovalRow),
            AuditActions.Updated => logs.Where(a => a.Action == action &&
                !((a.EntityType == nameof(UserApartment) || a.EntityType == nameof(UserBuilding)) &&
                  a.Changes != null && a.Changes.Contains(DeactivatedChange))),
            _ => logs.Where(a => a.Action == action)
        };

        private sealed record LinkInfo(string Title, bool CanRestore, List<string> CurrentResidents);

        /// <summary>
        /// For the resident links on the page: a readable name ("ישראל ישראלי, דירה 4"), whether a removal can still be
        /// undone, and who lives in the apartment now (shown before the restore). Key: log id.
        /// </summary>
        private async Task<Dictionary<long, LinkInfo>> LinkInfoAsync(List<AuditLog> items)
        {
            var info = new Dictionary<long, LinkInfo>();
            List<int> Ids(string type) => items.Where(a => a.EntityType == type)
                .Select(a => int.TryParse(a.EntityId, out var id) ? id : 0).Where(id => id > 0).Distinct().ToList();

            var apartmentLinkIds = Ids(nameof(UserApartment));
            var buildingLinkIds = Ids(nameof(UserBuilding));
            if (apartmentLinkIds.Count == 0 && buildingLinkIds.Count == 0) return info;

            // IgnoreQueryFilters also covers the sub-queries, so each one checks IsDeleted itself
            var apartmentLinks = await _context.UserApartments.IgnoreQueryFilters()
                .Where(ua => apartmentLinkIds.Contains(ua.UserApartmentID))
                .Select(ua => new
                {
                    ua.UserApartmentID, ua.ApartmentID, ua.User.FullName, ua.Apartment.Number,
                    Restorable = !ua.IsActive && !EF.Property<bool>(ua, "IsDeleted") &&
                                 _context.Users.Any(u => u.UserID == ua.UserID && !EF.Property<bool>(u, "IsDeleted")) &&
                                 _context.Apartments.Any(a => a.ApartmentID == ua.ApartmentID && !EF.Property<bool>(a, "IsDeleted")) &&
                                 !_context.UserApartments.Any(o => o.UserID == ua.UserID && o.ApartmentID == ua.ApartmentID && o.IsActive && !EF.Property<bool>(o, "IsDeleted"))
                })
                .ToDictionaryAsync(l => l.UserApartmentID);

            var buildingLinks = await _context.UserBuildings.IgnoreQueryFilters()
                .Where(ub => buildingLinkIds.Contains(ub.UserBuildingID))
                .Select(ub => new
                {
                    ub.UserBuildingID, ub.User.FullName,
                    Restorable = !ub.IsActive && !EF.Property<bool>(ub, "IsDeleted") &&
                                 _context.Users.Any(u => u.UserID == ub.UserID && !EF.Property<bool>(u, "IsDeleted")) &&
                                 !_context.UserBuildings.Any(o => o.UserID == ub.UserID && o.BuildingID == ub.BuildingID && o.IsActive && !EF.Property<bool>(o, "IsDeleted"))
                })
                .ToDictionaryAsync(l => l.UserBuildingID);

            // Only the last removal of a link can be undone
            var linkIds = items.Where(IsRemoval).Select(a => a.EntityId).Distinct().ToList();
            var lastRemovals = linkIds.Count == 0
                ? new HashSet<long>()
                : (await _context.AuditLogs.Where(IsRemovalRow).Where(a => linkIds.Contains(a.EntityId))
                    .GroupBy(a => new { a.EntityType, a.EntityId }).Select(g => g.Max(a => a.Id)).ToListAsync()).ToHashSet();

            var apartmentIds = apartmentLinks.Values.Where(l => l.Restorable).Select(l => l.ApartmentID).Distinct().ToList();
            var residents = apartmentIds.Count == 0
                ? new Dictionary<int, List<string>>()
                : (await _context.UserApartments
                    .Where(ua => ua.IsActive && apartmentIds.Contains(ua.ApartmentID))
                    .Select(ua => new { ua.ApartmentID, ua.User.FullName })
                    .ToListAsync())
                    .GroupBy(r => r.ApartmentID!.Value).ToDictionary(g => g.Key, g => g.Select(r => r.FullName).Distinct().ToList());

            foreach (var item in items)
            {
                if (!int.TryParse(item.EntityId, out var id)) continue;
                var undoable = lastRemovals.Contains(item.Id);
                if (item.EntityType == nameof(UserApartment) && apartmentLinks.TryGetValue(id, out var ua))
                {
                    info[item.Id] = new LinkInfo(
                        string.IsNullOrEmpty(ua.Number) ? ua.FullName : $"{ua.FullName}, דירה {ua.Number}",
                        undoable && ua.Restorable,
                        ua.ApartmentID is int apartmentId && residents.TryGetValue(apartmentId, out var names) ? names : new List<string>());
                }
                else if (item.EntityType == nameof(UserBuilding) && buildingLinks.TryGetValue(id, out var ub))
                {
                    info[item.Id] = new LinkInfo(ub.FullName, undoable && ub.Restorable, new List<string>());
                }
            }

            return info;
        }

        /// <summary>Undoes a removal: the apartment links, the building link and the tenant role that were removed together.</summary>
        private async Task<IActionResult> RestoreRemovalAsync(AuditLog log)
        {
            var rows = await _context.AuditLogs
                .Where(a => a.OperationId == log.OperationId && a.Action == AuditActions.Updated && a.Changes != null &&
                            (a.EntityType == nameof(UserApartment) || a.EntityType == nameof(UserBuilding)) &&
                            (IsAdmin || a.BuildingID == log.BuildingID))
                .ToListAsync();

            // The query filters hide deleted links; one whose user or apartment was deleted is not brought back either
            var restored = 0;
            var residentIn = new HashSet<(int UserId, int BuildingId)>();

            foreach (var row in rows.Where(r => r.EntityType == nameof(UserBuilding)))
            {
                if (!int.TryParse(row.EntityId, out var id)) continue;
                var link = await _context.UserBuildings.FirstOrDefaultAsync(ub => ub.UserBuildingID == id);
                if (link == null || !await _context.Users.AnyAsync(u => u.UserID == link.UserID)) continue;

                // Added to the building again since: that link stays, with its own roles
                if (IsRemoval(row) && !link.IsActive &&
                    !await _context.UserBuildings.AnyAsync(o => o.UserID == link.UserID && o.BuildingID == link.BuildingID && o.IsActive))
                {
                    link.IsActive = true;
                    link.EndDate = null;
                    if (row.Changes!.Contains(TenantRoleRemovedChange)) link.IsTenant = "כן";
                    _context.LogAsRestored(link);
                    restored++;
                }
            }

            foreach (var row in rows.Where(r => r.EntityType == nameof(UserApartment) && IsRemoval(r)))
            {
                if (!int.TryParse(row.EntityId, out var id)) continue;
                var link = await _context.UserApartments.FirstOrDefaultAsync(ua => ua.UserApartmentID == id);
                if (link == null || link.IsActive) continue;
                if (!await _context.Users.AnyAsync(u => u.UserID == link.UserID)) continue;
                if (!await _context.Apartments.AnyAsync(a => a.ApartmentID == link.ApartmentID)) continue;
                if (await _context.UserApartments.AnyAsync(o => o.UserID == link.UserID && o.ApartmentID == link.ApartmentID && o.IsActive)) continue;

                link.IsActive = true;
                link.EndDate = null;
                _context.LogAsRestored(link);
                restored++;
                if (link.BuildingID is int buildingId) residentIn.Add((link.UserID, buildingId));
            }

            // Whoever got an apartment back must be an active tenant of the building, or the residents list won't show them
            foreach (var (userId, buildingId) in residentIn)
            {
                var links = await _context.UserBuildings.Where(ub => ub.UserID == userId && ub.BuildingID == buildingId).ToListAsync();
                var link = links.FirstOrDefault(ub => ub.IsActive);
                if (link == null)
                {
                    link = links.MaxBy(ub => ub.UserBuildingID);
                    if (link == null)
                    {
                        link = new UserBuilding { UserID = userId, BuildingID = buildingId };
                        _context.UserBuildings.Add(link);
                    }
                    else
                    {
                        _context.LogAsRestored(link);
                    }
                    // This link was closed by another action, so its management roles are not given back here
                    link.IsActive = true;
                    link.EndDate = null;
                    link.IsManager = "לא";
                    link.IsVaad = "לא";
                }
                link.IsTenant = "כן";
            }

            if (restored == 0)
                return BadRequest(new { message = "אין מה לשחזר: השיוך כבר פעיל, או שהדייר או הדירה נמחקו מאז" });

            await _context.SaveChangesAsync();
            return Ok(new { restored, message = residentIn.Count > 0 ? "הדייר הוחזר לדירה בהצלחה" : "השיוך לבניין שוחזר בהצלחה" });
        }
    }
}
