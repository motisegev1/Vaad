using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Vaad_Api.ModelDTO;
using Vaad_Api.Models;
using Vaad_Api.Services;
using VaadReact.Server.Data;
using VaadReact.Server.Models;

namespace Vaad_Api.Controllers
{
    /// <summary>Vaad side of meetings: schedule, invite, attendance, voting, summary. Vaad / manager of the building only.</summary>
    [ApiController]
    [Route("api/[controller]")]
    [Authorize]
    public class MeetingsController : ControllerBase
    {
        private const int MaxAgendaItems = 30;
        private const string TaskDone = "הושלם";

        private readonly ApplicationDbContext _context;
        private readonly IBuildingAccess _access;
        private readonly MeetingService _meetings;

        public MeetingsController(ApplicationDbContext context, IBuildingAccess access, MeetingService meetings)
        {
            _context = context;
            _access = access;
            _meetings = meetings;
        }

        private BadRequestObjectResult Bad(string message) => BadRequest(new { message });

        // The meeting when the caller manages its building; otherwise the answer to return
        private async Task<(Meeting? Meeting, IActionResult? Error)> LoadAsync(int id, bool mustBeOpen = false)
        {
            var meeting = await _context.Meetings.FirstOrDefaultAsync(m => m.MeetingID == id);
            if (meeting == null) return (null, NotFound(new { message = "הישיבה לא נמצאה." }));
            if (!await _access.CanManageAsync(User, meeting.BuildingID)) return (null, _access.Forbidden());
            if (mustBeOpen && !MeetingStatus.Open.Contains(meeting.Status)) return (null, Bad("הישיבה כבר הסתיימה או בוטלה."));
            return (meeting, null);
        }

        [HttpGet("building/{buildingId:int}")]
        public async Task<IActionResult> Overview(int buildingId)
        {
            if (!await _access.CanManageAsync(User, buildingId)) return _access.Forbidden();

            var all = _context.Meetings.AsNoTracking().Where(m => m.BuildingID == buildingId);
            var open = await all.Where(m => MeetingStatus.Open.Contains(m.Status)).OrderBy(m => m.StartsAt)
                .Select(m => new { id = m.MeetingID, m.Title, m.StartsAt }).ToListAsync();
            var history = await all.Where(m => m.Status == MeetingStatus.Ended).OrderByDescending(m => m.StartsAt)
                .Select(m => new
                {
                    id = m.MeetingID,
                    m.Title,
                    m.StartsAt,
                    m.MainDecision,
                    m.SummarySentAt,
                    hasSummary = m.Summary != null && m.Summary != "",
                    proxies = m.Proxies.Count(p => p.RevokedAt == null),
                    // An apartment that gave a proxy counts through it, not twice
                    attended = m.Proxies.Count(p => p.RevokedAt == null) + m.Apartments.Count(a => a.Attendance != null &&
                        !m.Proxies.Any(p => p.ApartmentID == a.ApartmentID && p.RevokedAt == null))
                })
                .ToListAsync();

            return Ok(new
            {
                totalApartments = await _context.Apartments.CountAsync(a => a.BuildingID == buildingId),
                openDecisions = await _context.MeetingDecisions.CountAsync(d => d.Meeting.BuildingID == buildingId && d.Task != null && d.Task.Status != TaskDone),
                open,
                history
            });
        }

        /// <summary>
        /// Last and next meeting for the public external dashboard (signed X-Dashboard-Token). Only what residents
        /// already see in their portal: no Zoom link, and the decision only once the summary was distributed.
        /// </summary>
        [AllowAnonymous]
        [HttpGet("building/{buildingId:int}/dashboard")]
        public async Task<IActionResult> Dashboard(int buildingId)
        {
            if (!await _access.CanReadBuildingAsync(HttpContext, buildingId)) return _access.Forbidden();

            var all = _context.Meetings.AsNoTracking().Where(m => m.BuildingID == buildingId);
            var today = PaymentReminderService.IsraelNow().Date;
            return Ok(new
            {
                next = await all.Where(m => MeetingStatus.Open.Contains(m.Status) && m.StartsAt >= today).OrderBy(m => m.StartsAt)
                    .Select(m => new { m.StartsAt }).FirstOrDefaultAsync(),
                last = await all.Where(m => m.Status == MeetingStatus.Ended).OrderByDescending(m => m.StartsAt)
                    .Select(m => new
                    {
                        m.StartsAt,
                        topics = m.Agenda.OrderBy(i => i.SortOrder).Select(i => i.Title).ToList(),
                        mainDecision = m.SummarySentAt != null ? m.MainDecision : null
                    })
                    .FirstOrDefaultAsync()
            });
        }

        [HttpGet("{id:int}")]
        public async Task<IActionResult> Get(int id)
        {
            var (meeting, error) = await LoadAsync(id);
            return meeting == null ? error! : Ok(await DetailAsync(meeting));
        }

        private async Task<object> DetailAsync(Meeting m)
        {
            var id = m.MeetingID;
            var apartments = await _meetings.ApartmentsAsync(m.BuildingID);
            var marks = await _context.MeetingApartments.AsNoTracking().Where(a => a.MeetingID == id).ToDictionaryAsync(a => a.ApartmentID);
            var proxies = await _context.MeetingProxies.AsNoTracking().Where(p => p.MeetingID == id && p.RevokedAt == null).ToDictionaryAsync(p => p.ApartmentID);
            var vaadIds = await _context.UserBuildings.Where(ub => ub.BuildingID == m.BuildingID && ub.IsActive && (ub.IsVaad == "כן" || ub.IsManager == "כן"))
                .Select(ub => ub.UserID).ToListAsync();

            var rows = apartments.Select(a =>
            {
                marks.TryGetValue(a.Id, out var mark);
                proxies.TryGetValue(a.Id, out var proxy);
                return new
                {
                    apartmentId = a.Id,
                    a.Number,
                    names = a.Residents.Select(r => r.Name),
                    isVaad = a.Residents.Any(r => vaadIds.Contains(r.UserId)),
                    rsvp = mark?.Rsvp,
                    attendance = mark?.Attendance,
                    proxy = proxy == null ? null : new
                    {
                        proxy.HolderName,
                        holderApartment = apartments.FirstOrDefault(x => x.Residents.Any(r => r.UserId == proxy.HolderUserID))?.Number,
                        proxy.SignerName,
                        proxy.SignedAt
                    }
                };
            }).ToList();

            var required = MeetingService.QuorumRequired(rows.Count);
            var attended = rows.Count(r => r.proxy != null || r.attendance != null);
            var expected = rows.Count(r => r.proxy != null || r.rsvp is MeetingPresence.InPerson or MeetingPresence.Zoom);

            return new
            {
                id,
                m.Title,
                m.StartsAt,
                m.LocationMode,
                m.ZoomUrl,
                m.Status,
                m.ReminderEnabled,
                m.ReminderSentAt,
                m.InvitedAt,
                m.Summary,
                m.MainDecision,
                m.SummarySentAt,
                agenda = await _context.MeetingAgendaItems.AsNoTracking().Where(i => i.MeetingID == id).OrderBy(i => i.SortOrder)
                    .Select(i => new
                    {
                        id = i.MeetingAgendaItemID,
                        i.Title,
                        i.Details,
                        i.Kind,
                        i.Minutes,
                        i.VotingOpen,
                        votes = new
                        {
                            @for = i.Votes.Count(v => v.Choice == VoteChoice.For),
                            against = i.Votes.Count(v => v.Choice == VoteChoice.Against),
                            abstain = i.Votes.Count(v => v.Choice == VoteChoice.Abstain)
                        }
                    }).ToListAsync(),
                apartments = rows,
                pending = rows.Count(r => r.proxy == null && r.rsvp == null && r.names.Any()),
                proxies = proxies.Count,
                quorum = new { total = rows.Count, required, attended, expected },
                decisions = await _context.MeetingDecisions.AsNoTracking().Where(d => d.MeetingID == id).OrderBy(d => d.MeetingDecisionID)
                    .Select(d => new { id = d.MeetingDecisionID, d.Description, taskId = d.Task == null ? (int?)null : d.Task.TasksID, taskStatus = d.Task == null ? null : d.Task.Status })
                    .ToListAsync(),
                // Proxies given to the signed-in vaad member: they may have no apartment, so they vote from this screen
                heldProxies = _access.UserId(User) is int userId ? await _meetings.HeldProxiesAsync(id, userId) : new()
            };
        }

        private static string? Clean(string? s) => string.IsNullOrWhiteSpace(s) ? null : s.Trim();

        private static string? Validate(SaveMeetingDto dto)
        {
            var title = Clean(dto.Title);
            if (title == null || title.Length < 3 || title.Length > 200) return "נושא הישיבה צריך להכיל 3–200 תווים.";
            if (dto.StartsAt == null) return "יש לבחור תאריך ושעה.";
            if (dto.LocationMode == null || !MeetingLocation.All.Contains(dto.LocationMode)) return "יש לבחור מיקום.";
            if (Clean(dto.ZoomUrl) is string url && (url.Length > 500 || !Uri.TryCreate(url, UriKind.Absolute, out var uri) || uri.Scheme != Uri.UriSchemeHttps))
                return "קישור הזום אינו תקין. הוא צריך להתחיל ב-https://";
            var agenda = dto.Agenda ?? new();
            if (agenda.Count > MaxAgendaItems) return $"אפשר להוסיף עד {MaxAgendaItems} סעיפים.";
            foreach (var item in agenda)
            {
                if (Clean(item.Title) is not string t || t.Length > 200) return "כותרת של סעיף צריכה להכיל 1–200 תווים.";
                if (item.Details?.Trim().Length > 500) return "פירוט של סעיף: עד 500 תווים.";
                if (item.Kind == null || !AgendaKind.All.Contains(item.Kind)) return "סוג הסעיף אינו תקין.";
                if (item.Minutes is < 1 or > 480) return "משך סעיף: 1–480 דקות.";
            }
            return null;
        }

        private static void Apply(Meeting meeting, SaveMeetingDto dto)
        {
            var startsAt = DateTime.SpecifyKind(dto.StartsAt!.Value, DateTimeKind.Unspecified);
            if (meeting.StartsAt != startsAt) meeting.ReminderSentAt = null;
            meeting.Title = dto.Title!.Trim();
            meeting.StartsAt = startsAt;
            meeting.LocationMode = dto.LocationMode!;
            meeting.ZoomUrl = dto.LocationMode == MeetingLocation.Lobby ? null : Clean(dto.ZoomUrl);
            meeting.ReminderEnabled = dto.ReminderEnabled && (meeting.ReminderSentAt != null || MeetingService.CanRemind(startsAt));
            meeting.UpdatedAt = DateTime.UtcNow;
        }

        private static MeetingAgendaItem Fill(MeetingAgendaItem item, SaveAgendaItemDto dto, int order)
        {
            var isVote = dto.Kind == AgendaKind.Vote;
            // A vote starts open; an existing one keeps its state
            item.VotingOpen = isVote && (item.Kind != AgendaKind.Vote || item.VotingOpen);
            item.Kind = dto.Kind!;
            item.Title = dto.Title!.Trim();
            item.Details = Clean(dto.Details);
            item.Minutes = dto.Minutes;
            item.SortOrder = order;
            return item;
        }

        [HttpPost("building/{buildingId:int}")]
        public async Task<IActionResult> Create(int buildingId, [FromBody] SaveMeetingDto dto)
        {
            if (!await _access.CanManageAsync(User, buildingId)) return _access.Forbidden();
            if (Validate(dto) is string problem) return Bad(problem);
            if (dto.StartsAt <= PaymentReminderService.IsraelNow()) return Bad("מועד הישיבה כבר עבר.");

            var meeting = new Meeting { BuildingID = buildingId, CreatedByUserID = _access.UserId(User) };
            Apply(meeting, dto);
            foreach (var (item, i) in (dto.Agenda ?? new()).Select((x, i) => (x, i)))
                meeting.Agenda.Add(Fill(new MeetingAgendaItem(), item, i + 1));
            _context.Meetings.Add(meeting);
            await _context.SaveChangesAsync();

            var mail = dto.NotifyNow ? await SendInvitationAsync(meeting, MeetingMail.Invitation) : null;
            return Ok(new { mail, meeting = await DetailAsync(meeting) });
        }

        [HttpPut("{id:int}")]
        public async Task<IActionResult> Update(int id, [FromBody] SaveMeetingDto dto)
        {
            var (meeting, error) = await LoadAsync(id, mustBeOpen: true);
            if (meeting == null) return error!;
            if (Validate(dto) is string problem) return Bad(problem);
            if (dto.StartsAt != meeting.StartsAt && dto.StartsAt <= PaymentReminderService.IsraelNow()) return Bad("מועד הישיבה כבר עבר.");

            var existing = await _context.MeetingAgendaItems.Where(i => i.MeetingID == id).ToDictionaryAsync(i => i.MeetingAgendaItemID);
            var voted = await _context.MeetingVotes.Where(v => v.AgendaItem.MeetingID == id).Select(v => v.MeetingAgendaItemID).Distinct().ToListAsync();
            var agenda = dto.Agenda ?? new();

            // What people already voted on must stay as it was
            foreach (var itemId in voted)
            {
                var item = existing[itemId];
                var after = agenda.FirstOrDefault(a => a.Id == itemId);
                if (after == null || after.Kind != item.Kind || after.Title!.Trim() != item.Title || Clean(after.Details) != item.Details)
                    return Bad($"כבר הצביעו על הסעיף \"{item.Title}\", ולכן אי אפשר לשנות או למחוק אותו.");
            }

            Apply(meeting, dto);
            _context.MeetingAgendaItems.RemoveRange(existing.Values.Where(i => agenda.All(a => a.Id != i.MeetingAgendaItemID)));
            foreach (var (item, i) in agenda.Select((x, i) => (x, i)))
            {
                if (item.Id is int itemId && existing.TryGetValue(itemId, out var current)) Fill(current, item, i + 1);
                else _context.MeetingAgendaItems.Add(Fill(new MeetingAgendaItem { MeetingID = id }, item, i + 1));
            }
            await _context.SaveChangesAsync();

            var mail = dto.NotifyNow ? await SendInvitationAsync(meeting, meeting.InvitedAt == null ? MeetingMail.Invitation : MeetingMail.Update) : null;
            return Ok(new { mail, meeting = await DetailAsync(meeting) });
        }

        private async Task<MeetingMailResult> SendInvitationAsync(Meeting meeting, MeetingMail kind)
        {
            var mail = await _meetings.SendAsync(meeting.MeetingID, kind);
            if (mail.Sent > 0)
            {
                meeting.InvitedAt = DateTime.UtcNow;
                await _context.SaveChangesAsync();
            }
            return mail;
        }

        [HttpPost("{id:int}/invite")]
        public async Task<IActionResult> Invite(int id)
        {
            var (meeting, error) = await LoadAsync(id, mustBeOpen: true);
            if (meeting == null) return error!;
            var mail = await SendInvitationAsync(meeting, MeetingMail.Invitation);
            return Ok(new { mail, meeting = await DetailAsync(meeting) });
        }

        /// <summary>Reminder to the apartments that have not answered yet.</summary>
        [HttpPost("{id:int}/remind")]
        public async Task<IActionResult> Remind(int id)
        {
            var (meeting, error) = await LoadAsync(id, mustBeOpen: true);
            if (meeting == null) return error!;
            var mail = await _meetings.SendAsync(id, MeetingMail.Reminder, onlyPending: true);
            return Ok(new { mail, meeting = await DetailAsync(meeting) });
        }

        [HttpPost("{id:int}/start")]
        public async Task<IActionResult> Start(int id)
        {
            var (meeting, error) = await LoadAsync(id, mustBeOpen: true);
            if (meeting == null) return error!;
            meeting.Status = MeetingStatus.Active;
            meeting.UpdatedAt = DateTime.UtcNow;
            await _context.SaveChangesAsync();
            return Ok(new { meeting = await DetailAsync(meeting) });
        }

        [HttpPost("{id:int}/end")]
        public async Task<IActionResult> End(int id)
        {
            var (meeting, error) = await LoadAsync(id, mustBeOpen: true);
            if (meeting == null) return error!;
            await _meetings.EndAsync(meeting);
            await _context.SaveChangesAsync();
            return Ok(new { meeting = await DetailAsync(meeting) });
        }

        /// <summary>Cancels a meeting that did not start. Residents are told when they were invited.</summary>
        [HttpPost("{id:int}/cancel")]
        public async Task<IActionResult> Cancel(int id)
        {
            var (meeting, error) = await LoadAsync(id, mustBeOpen: true);
            if (meeting == null) return error!;
            if (meeting.Status != MeetingStatus.Scheduled) return Bad("אי אפשר לבטל ישיבה שכבר התחילה.");
            meeting.Status = MeetingStatus.Cancelled;
            meeting.UpdatedAt = DateTime.UtcNow;
            await _context.SaveChangesAsync();
            return Ok(new { mail = meeting.InvitedAt == null ? null : await _meetings.SendAsync(id, MeetingMail.Cancelled) });
        }

        [HttpPut("{id:int}/attendance")]
        public async Task<IActionResult> SetAttendance(int id, [FromBody] MeetingAttendanceDto dto)
        {
            var (meeting, error) = await LoadAsync(id, mustBeOpen: true);
            if (meeting == null) return error!;
            if (dto.Attendance != null && !MeetingPresence.Attendance.Contains(dto.Attendance)) return Bad("סטטוס הנוכחות אינו תקין.");
            if (!await _context.Apartments.AnyAsync(a => a.ApartmentID == dto.ApartmentId && a.BuildingID == meeting.BuildingID)) return Bad("הדירה אינה שייכת לבניין הזה.");

            var mark = await _context.MeetingApartments.FirstOrDefaultAsync(a => a.MeetingID == id && a.ApartmentID == dto.ApartmentId);
            if (mark == null) _context.MeetingApartments.Add(mark = new MeetingApartment { MeetingID = id, ApartmentID = dto.ApartmentId });
            mark.Attendance = dto.Attendance;
            mark.AttendanceAt = dto.Attendance == null ? null : DateTime.UtcNow;
            await _context.SaveChangesAsync();
            return Ok(new { meeting = await DetailAsync(meeting) });
        }

        [HttpPut("{id:int}/agenda/{itemId:int}/voting")]
        public async Task<IActionResult> SetVoting(int id, int itemId, [FromBody] MeetingVotingDto dto)
        {
            var (meeting, error) = await LoadAsync(id, mustBeOpen: true);
            if (meeting == null) return error!;
            var item = await _context.MeetingAgendaItems.FirstOrDefaultAsync(i => i.MeetingAgendaItemID == itemId && i.MeetingID == id && i.Kind == AgendaKind.Vote);
            if (item == null) return NotFound(new { message = "סעיף ההצבעה לא נמצא." });
            item.VotingOpen = dto.Open;
            await _context.SaveChangesAsync();
            return Ok(new { meeting = await DetailAsync(meeting) });
        }

        /// <summary>A vaad member votes for an apartment whose proxy they hold.</summary>
        [HttpPut("{id:int}/votes")]
        public async Task<IActionResult> Vote(int id, [FromBody] MeetingVoteDto dto)
        {
            var (meeting, error) = await LoadAsync(id, mustBeOpen: true);
            if (meeting == null) return error!;
            if (_access.UserId(User) is not int userId) return Unauthorized();
            if (await _meetings.VoteAsync(id, dto.AgendaItemId, dto.ApartmentId, userId, dto.Choice) is string problem) return Bad(problem);
            return Ok(new { meeting = await DetailAsync(meeting) });
        }

        private static string? ApplySummary(Meeting meeting, MeetingSummaryDto dto)
        {
            if (dto.Summary?.Trim().Length > 8000) return "הסיכום ארוך מדי (עד 8,000 תווים).";
            if (dto.MainDecision?.Trim().Length > 300) return "החלטה מרכזית: עד 300 תווים.";
            meeting.Summary = Clean(dto.Summary);
            meeting.MainDecision = Clean(dto.MainDecision);
            meeting.UpdatedAt = DateTime.UtcNow;
            return null;
        }

        /// <summary>Allowed after the meeting ended too: that is when most summaries are written.</summary>
        [HttpPut("{id:int}/summary")]
        public async Task<IActionResult> SaveSummary(int id, [FromBody] MeetingSummaryDto dto)
        {
            var (meeting, error) = await LoadAsync(id);
            if (meeting == null) return error!;
            if (ApplySummary(meeting, dto) is string problem) return Bad(problem);
            await _context.SaveChangesAsync();
            return Ok(new { meeting = await DetailAsync(meeting) });
        }

        /// <summary>Saves the summary, ends the meeting if it is still open, and sends the summary to every resident.</summary>
        [HttpPost("{id:int}/summary/send")]
        public async Task<IActionResult> SendSummary(int id, [FromBody] MeetingSummaryDto dto)
        {
            var (meeting, error) = await LoadAsync(id);
            if (meeting == null) return error!;
            if (meeting.Status == MeetingStatus.Cancelled) return Bad("הישיבה בוטלה.");
            if (Clean(dto.Summary) == null) return Bad("יש לכתוב סיכום לפני ההפצה.");
            if (ApplySummary(meeting, dto) is string problem) return Bad(problem);
            if (meeting.Status != MeetingStatus.Ended) await _meetings.EndAsync(meeting);
            // From here on residents see it in the portal, also those without an e-mail
            meeting.SummarySentAt = DateTime.UtcNow;
            await _context.SaveChangesAsync();
            var mail = await _meetings.SendAsync(id, MeetingMail.Summary);
            return Ok(new { mail, meeting = await DetailAsync(meeting) });
        }

        /// <summary>Turns a decision into a task on the building's task board.</summary>
        [HttpPost("{id:int}/tasks")]
        public async Task<IActionResult> CreateTask(int id, [FromBody] MeetingTaskDto dto)
        {
            var (meeting, error) = await LoadAsync(id);
            if (meeting == null) return error!;
            var description = Clean(dto.Description);
            if (description == null || description.Length < 3 || description.Length > 1000) return Bad("תיאור המשימה צריך להכיל 3–1,000 תווים.");
            if (dto.Date == null) return Bad("יש לבחור תאריך יעד.");
            if (dto.TaskUser?.Trim().Length > 100) return Bad("אחראי: עד 100 תווים.");
            var priority = Clean(dto.Priority) ?? "בינוני";
            if (!new[] { "נמוך", "בינוני", "גבוה" }.Contains(priority)) return Bad("העדיפות אינה תקינה.");

            _context.MeetingDecisions.Add(new MeetingDecision
            {
                MeetingID = id,
                Description = description,
                Task = new Tasks
                {
                    BuildingID = meeting.BuildingID,
                    Date = dto.Date.Value.Date,
                    CreatedDate = DateTime.UtcNow,
                    Priority = priority,
                    Status = "פתוח",
                    Description = description,
                    TaskUser = Clean(dto.TaskUser)
                }
            });
            await _context.SaveChangesAsync();
            return Ok(new { meeting = await DetailAsync(meeting) });
        }
    }
}
