using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Vaad_Api.ModelDTO;
using Vaad_Api.Services;
using VaadReact.Server.Data;
using VaadReact.Server.Models;

namespace Vaad_Api.Controllers
{
    /// <summary>Meetings in the tenant portal. Everything is scoped to the building of an apartment the tenant is linked to.</summary>
    [ApiController]
    [Route("api/tenant/meetings")]
    [Authorize(AuthenticationSchemes = TenantAuth.Scheme, Policy = TenantAuth.Policy)]
    public class TenantMeetingsController : ControllerBase
    {
        private readonly ApplicationDbContext _context;
        private readonly MeetingService _meetings;

        public TenantMeetingsController(ApplicationDbContext context, MeetingService meetings)
        {
            _context = context;
            _meetings = meetings;
        }

        private sealed record Caller(int UserId, int ApartmentId, int BuildingId, string Name);

        // The requested apartment (or the one in the token), only when the tenant is actively linked to it
        private async Task<Caller?> CallerAsync(int? requested)
        {
            if (!int.TryParse(User.FindFirst("userId")?.Value, out var userId)) return null;
            var apartmentId = requested ?? (int.TryParse(User.FindFirst("apartmentId")?.Value, out var id) ? id : 0);
            return await _context.UserApartments.AsNoTracking()
                .Where(ua => ua.UserID == userId && ua.ApartmentID == apartmentId && ua.IsActive)
                .Select(ua => new Caller(userId, apartmentId, ua.Apartment.BuildingID, ua.User.FullName))
                .FirstOrDefaultAsync();
        }

        private BadRequestObjectResult Bad(string message) => BadRequest(new { message });

        private Task<bool> IsOpenAsync(int id, Caller caller) =>
            _context.Meetings.AnyAsync(m => m.MeetingID == id && m.BuildingID == caller.BuildingId && MeetingStatus.Open.Contains(m.Status));

        [HttpGet]
        public async Task<IActionResult> Get([FromQuery] int? apartmentId)
        {
            if (await CallerAsync(apartmentId) is not Caller caller) return Forbid();
            return Ok(await StateAsync(caller));
        }

        private async Task<object> StateAsync(Caller caller)
        {
            var building = _context.Meetings.AsNoTracking().Where(m => m.BuildingID == caller.BuildingId);
            var open = await building.Where(m => MeetingStatus.Open.Contains(m.Status)).OrderBy(m => m.StartsAt)
                .Select(m => new
                {
                    id = m.MeetingID,
                    m.Title,
                    m.StartsAt,
                    m.LocationMode,
                    m.ZoomUrl,
                    m.Status,
                    rsvp = m.Apartments.Where(a => a.ApartmentID == caller.ApartmentId).Select(a => a.Rsvp).FirstOrDefault(),
                    proxy = m.Proxies.Where(p => p.ApartmentID == caller.ApartmentId && p.RevokedAt == null)
                        .Select(p => new { p.HolderName, p.SignerName, p.SignedAt }).FirstOrDefault(),
                    agenda = m.Agenda.OrderBy(i => i.SortOrder)
                        .Select(i => new { id = i.MeetingAgendaItemID, i.Title, i.Details, i.Kind, i.Minutes, i.VotingOpen }).ToList()
                })
                .ToListAsync();

            var upcoming = new List<object>();
            foreach (var m in open)
            {
                var votes = await _meetings.VotesOfAsync(m.id, new List<int> { caller.ApartmentId });
                upcoming.Add(new
                {
                    m.id, m.Title, m.StartsAt, m.LocationMode, m.ZoomUrl, m.Status, m.rsvp, m.proxy, m.agenda,
                    votes = votes.GetValueOrDefault(caller.ApartmentId) ?? new(),
                    heldProxies = await _meetings.HeldProxiesAsync(m.id, caller.UserId)
                });
            }

            var history = await building.Where(m => m.Status == MeetingStatus.Ended).OrderByDescending(m => m.StartsAt)
                .Select(m => new
                {
                    id = m.MeetingID,
                    m.Title,
                    m.StartsAt,
                    // Drafts stay with the vaad
                    mainDecision = m.SummarySentAt != null ? m.MainDecision : null,
                    summary = m.SummarySentAt != null ? m.Summary : null,
                    byProxy = m.Proxies.Any(p => p.ApartmentID == caller.ApartmentId && p.RevokedAt == null),
                    attendance = m.Apartments.Where(a => a.ApartmentID == caller.ApartmentId).Select(a => a.Attendance).FirstOrDefault(),
                    results = m.SummarySentAt == null ? null : m.Agenda.Where(i => i.Kind == AgendaKind.Vote).OrderBy(i => i.SortOrder).Select(i => new
                    {
                        i.Title,
                        @for = i.Votes.Count(v => v.Choice == VoteChoice.For),
                        against = i.Votes.Count(v => v.Choice == VoteChoice.Against),
                        abstain = i.Votes.Count(v => v.Choice == VoteChoice.Abstain)
                    }).ToList()
                })
                .ToListAsync();

            return new { apartmentId = caller.ApartmentId, upcoming, holders = open.Count == 0 ? new() : await HoldersAsync(caller), history };
        }

        private sealed record HolderOption(int UserId, string Name, string? ApartmentNumber, bool IsVaad);

        // Who can receive a proxy: residents of the building's other apartments, and vaad members / managers
        private async Task<List<HolderOption>> HoldersAsync(Caller caller)
        {
            var apartments = await _meetings.ApartmentsAsync(caller.BuildingId);
            var staff = await _context.UserBuildings.AsNoTracking()
                .Where(ub => ub.BuildingID == caller.BuildingId && ub.IsActive && (ub.IsVaad == "כן" || ub.IsManager == "כן"))
                .Select(ub => new { ub.UserID, ub.User.FullName }).ToListAsync();
            var staffIds = staff.Select(s => s.UserID).ToHashSet();
            var own = apartments.Where(a => a.Id == caller.ApartmentId).SelectMany(a => a.Residents).Select(r => r.UserId).ToHashSet();

            return apartments.SelectMany(a => a.Residents.Select(r => new HolderOption(r.UserId, r.Name, a.Number, staffIds.Contains(r.UserId))))
                .Concat(staff.Select(s => new HolderOption(s.UserID, s.FullName ?? "", null, true)))
                .Where(h => !own.Contains(h.UserId) && !string.IsNullOrWhiteSpace(h.Name))
                .DistinctBy(h => h.UserId)
                .OrderByDescending(h => h.IsVaad)
                .ToList();
        }

        [HttpPut("{id:int}/rsvp")]
        public async Task<IActionResult> Rsvp(int id, [FromBody] MeetingRsvpDto dto, [FromQuery] int? apartmentId)
        {
            if (await CallerAsync(apartmentId) is not Caller caller) return Forbid();
            if (dto.Rsvp == null || !MeetingPresence.Rsvp.Contains(dto.Rsvp)) return Bad("יש לבחור אפשרות הגעה.");
            var mode = await _context.Meetings.Where(m => m.MeetingID == id && m.BuildingID == caller.BuildingId && MeetingStatus.Open.Contains(m.Status))
                .Select(m => m.LocationMode).FirstOrDefaultAsync();
            if (mode == null) return Bad("האסיפה כבר הסתיימה או בוטלה.");
            if (dto.Rsvp == MeetingPresence.Zoom && mode == MeetingLocation.Lobby) return Bad("באסיפה הזו אין השתתפות בזום.");
            if (dto.Rsvp == MeetingPresence.InPerson && mode == MeetingLocation.Zoom) return Bad("האסיפה הזו מתקיימת בזום בלבד.");

            var mark = await _context.MeetingApartments.FirstOrDefaultAsync(a => a.MeetingID == id && a.ApartmentID == caller.ApartmentId);
            if (mark == null) _context.MeetingApartments.Add(mark = new MeetingApartment { MeetingID = id, ApartmentID = caller.ApartmentId });
            mark.Rsvp = dto.Rsvp;
            mark.RsvpAt = DateTime.UtcNow;
            mark.RsvpByUserID = caller.UserId;
            await _context.SaveChangesAsync();
            return Ok(await StateAsync(caller));
        }

        /// <summary>dto.ApartmentId: the tenant's own apartment, or one whose proxy they hold (checked in VoteAsync).</summary>
        [HttpPut("{id:int}/votes")]
        public async Task<IActionResult> Vote(int id, [FromBody] MeetingVoteDto dto, [FromQuery] int? apartmentId)
        {
            if (await CallerAsync(apartmentId) is not Caller caller) return Forbid();
            if (!await IsOpenAsync(id, caller)) return Bad("האסיפה כבר הסתיימה או בוטלה.");
            if (await _meetings.VoteAsync(id, dto.AgendaItemId, dto.ApartmentId, caller.UserId, dto.Choice) is string problem) return Bad(problem);
            return Ok(await StateAsync(caller));
        }

        [HttpPost("{id:int}/proxy")]
        public async Task<IActionResult> SignProxy(int id, [FromBody] MeetingProxyDto dto, [FromQuery] int? apartmentId)
        {
            if (await CallerAsync(apartmentId) is not Caller caller) return Forbid();
            if (!await IsOpenAsync(id, caller)) return Bad("האסיפה כבר הסתיימה או בוטלה.");
            if (!dto.Consent) return Bad("כדי לחתום יש לאשר את ההסמכה.");
            var holder = (await HoldersAsync(caller)).FirstOrDefault(h => h.UserId == dto.HolderUserId);
            if (holder == null) return Bad("יש לבחור מיופה כוח מהרשימה.");

            var active = _context.MeetingProxies.Where(p => p.MeetingID == id && p.RevokedAt == null);
            if (await active.AnyAsync(p => p.ApartmentID == caller.ApartmentId)) return Bad("כבר נחתם ייפוי כוח לדירה הזו. כדי להחליף אותו יש לבטל אותו קודם.");
            // No chains: someone who represents others cannot pass their own vote on, and the other way around
            var own = await _context.UserApartments.Where(ua => ua.ApartmentID == caller.ApartmentId && ua.IsActive).Select(ua => ua.UserID).ToListAsync();
            if (await active.AnyAsync(p => own.Contains(p.HolderUserID))) return Bad("הדירה שלך מיופת כוח של דירה אחרת, ולכן אי אפשר להעביר את זכות ההצבעה.");
            if (await active.AnyAsync(p => p.Apartment.UserApartments.Any(ua => ua.UserID == holder.UserId && ua.IsActive)))
                return Bad($"הדירה של {holder.Name} כבר העבירה את זכות ההצבעה שלה. יש לבחור מיופה כוח אחר.");

            _context.MeetingProxies.Add(new MeetingProxy
            {
                MeetingID = id,
                ApartmentID = caller.ApartmentId,
                SignedByUserID = caller.UserId,
                SignerName = caller.Name,
                HolderUserID = holder.UserId,
                HolderName = holder.Name,
                Consent = true
            });
            await _context.SaveChangesAsync();
            return Ok(await StateAsync(caller));
        }

        [HttpDelete("{id:int}/proxy")]
        public async Task<IActionResult> RevokeProxy(int id, [FromQuery] int? apartmentId)
        {
            if (await CallerAsync(apartmentId) is not Caller caller) return Forbid();
            if (!await IsOpenAsync(id, caller)) return Bad("האסיפה כבר הסתיימה או בוטלה.");
            var proxy = await _context.MeetingProxies.FirstOrDefaultAsync(p => p.MeetingID == id && p.ApartmentID == caller.ApartmentId && p.RevokedAt == null);
            if (proxy != null)
            {
                proxy.RevokedAt = DateTime.UtcNow;
                await _context.SaveChangesAsync();
            }
            return Ok(await StateAsync(caller));
        }
    }
}
