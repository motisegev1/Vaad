using Microsoft.EntityFrameworkCore;
using VaadReact.Server.Data;
using VaadReact.Server.Models;

namespace Vaad_Api.Services
{
    public enum MeetingMail { Invitation, Update, Reminder, Cancelled, Summary }

    public record MeetingMailResult(int Sent, int Failed, int ApartmentsWithoutEmail);

    /*
     * Rules shared by the vaad screen (MeetingsController), the tenant portal (TenantMeetingsController) and the
     * background job:
     *   - Quorum: half of the building's apartments. An apartment counts once, when it attends or gave a valid proxy.
     *   - One vote per apartment. After a proxy is signed only its holder votes for the apartment, until it is revoked.
     *   - Voting needs an open meeting and an open vote.
     */
    public class MeetingService
    {
        private const string TempEmailDomain = "@temp-vaad.com";
        private const int ParallelMails = 6;

        private readonly ApplicationDbContext _context;
        private readonly IEmailService _email;
        private readonly ILogger<MeetingService> _logger;
        private readonly string _portalLink;

        public MeetingService(ApplicationDbContext context, IEmailService email, ILogger<MeetingService> logger,
            IConfiguration config, IWebHostEnvironment environment)
        {
            // Production always uses the fixed site address; the config one is for local work
            var site = (environment.IsDevelopment() ? config["AppSettings:FrontendUrl"] : null) ?? EmailLayout.SiteUrl;
            _portalLink = $"{site.TrimEnd('/')}/#/tenant/meetings";
            _context = context;
            _email = email;
            _logger = logger;
        }

        public record Resident(int UserId, string Name, string? Email, string? Phone = null);
        public record ApartmentInfo(int Id, string Number, List<Resident> Residents);

        // "At least half", in whole apartments
        public static int QuorumRequired(int totalApartments) => Math.Max(1, (totalApartments + 1) / 2);

        // Too close (or past) for a "24 hours before" reminder
        public static bool CanRemind(DateTime startsAt) => startsAt.AddHours(-24) > PaymentReminderService.IsraelNow();

        public async Task<List<ApartmentInfo>> ApartmentsAsync(int buildingId, CancellationToken ct = default)
        {
            var rows = await _context.Apartments.AsNoTracking()
                .Where(a => a.BuildingID == buildingId)
                .Select(a => new
                {
                    a.ApartmentID,
                    a.Number,
                    Residents = a.UserApartments.Where(ua => ua.IsActive)
                        .Select(ua => new { ua.UserID, ua.User.FullName, ua.User.Email, ua.User.Phone }).ToList()
                })
                .ToListAsync(ct);

            return rows
                .Select(a => new ApartmentInfo(a.ApartmentID, a.Number ?? "", a.Residents
                    .GroupBy(r => r.UserID).Select(g => new Resident(g.Key, g.First().FullName ?? "", g.First().Email, g.First().Phone)).ToList()))
                .OrderBy(a => int.TryParse(a.Number, out var n) ? n : int.MaxValue).ThenBy(a => a.Number)
                .ToList();
        }

        /// <summary>Records the apartment's vote. Null when saved, otherwise the reason for the user.</summary>
        public async Task<string?> VoteAsync(int meetingId, int agendaItemId, int apartmentId, int userId, string? choice)
        {
            if (choice == null || !VoteChoice.All.Contains(choice)) return "יש לבחור בעד, נגד או נמנע.";

            var item = await _context.MeetingAgendaItems
                .Where(i => i.MeetingAgendaItemID == agendaItemId && i.MeetingID == meetingId && i.Kind == AgendaKind.Vote)
                .Select(i => new { i.VotingOpen, i.Meeting.Status, i.Meeting.BuildingID })
                .FirstOrDefaultAsync();
            if (item == null) return "סעיף ההצבעה לא נמצא.";
            if (!item.VotingOpen || !MeetingStatus.Open.Contains(item.Status)) return "ההצבעה בסעיף הזה סגורה.";
            if (!await _context.Apartments.AnyAsync(a => a.ApartmentID == apartmentId && a.BuildingID == item.BuildingID))
                return "הדירה אינה שייכת לבניין הזה.";

            var holderId = await _context.MeetingProxies
                .Where(p => p.MeetingID == meetingId && p.ApartmentID == apartmentId && p.RevokedAt == null)
                .Select(p => (int?)p.HolderUserID).FirstOrDefaultAsync();
            if (holderId != null && holderId != userId) return "נחתם ייפוי כוח, ולכן רק מיופה הכוח מצביע עבור הדירה.";
            if (holderId == null && !await _context.UserApartments.AnyAsync(ua => ua.UserID == userId && ua.ApartmentID == apartmentId && ua.IsActive))
                return "אין לך זכות הצבעה עבור הדירה הזו.";

            var vote = await _context.MeetingVotes.FirstOrDefaultAsync(v => v.MeetingAgendaItemID == agendaItemId && v.ApartmentID == apartmentId);
            if (vote == null)
            {
                vote = new MeetingVote { MeetingAgendaItemID = agendaItemId, ApartmentID = apartmentId };
                _context.MeetingVotes.Add(vote);
            }
            vote.Choice = choice;
            vote.VotedByUserID = userId;
            vote.ViaProxy = holderId != null;
            vote.VotedAt = DateTime.UtcNow;
            await _context.SaveChangesAsync();
            return null;
        }

        /// <summary>The apartments whose proxy this user holds, with the votes already given for them.</summary>
        public async Task<List<ProxyVotes>> HeldProxiesAsync(int meetingId, int userId)
        {
            var proxies = await _context.MeetingProxies.AsNoTracking()
                .Where(p => p.MeetingID == meetingId && p.HolderUserID == userId && p.RevokedAt == null)
                .Select(p => new { p.ApartmentID, p.Apartment.Number, p.SignerName })
                .ToListAsync();
            var ids = proxies.Select(p => p.ApartmentID).ToList();
            var votes = await VotesOfAsync(meetingId, ids);
            return proxies.Select(p => new ProxyVotes(p.ApartmentID, p.Number, p.SignerName, votes.GetValueOrDefault(p.ApartmentID) ?? new())).ToList();
        }

        public record ProxyVotes(int ApartmentId, string Number, string SignerName, Dictionary<int, string> Votes);

        /// <summary>apartment -> (agenda item -> choice)</summary>
        public async Task<Dictionary<int, Dictionary<int, string>>> VotesOfAsync(int meetingId, List<int> apartmentIds)
        {
            var votes = await _context.MeetingVotes.AsNoTracking()
                .Where(v => v.AgendaItem.MeetingID == meetingId && apartmentIds.Contains(v.ApartmentID))
                .Select(v => new { v.ApartmentID, v.MeetingAgendaItemID, v.Choice })
                .ToListAsync();
            return votes.GroupBy(v => v.ApartmentID).ToDictionary(g => g.Key, g => g.ToDictionary(v => v.MeetingAgendaItemID, v => v.Choice));
        }

        /// <summary>Moves the meeting to the history: closes its votes. The caller saves.</summary>
        public async Task EndAsync(Meeting meeting)
        {
            meeting.Status = MeetingStatus.Ended;
            meeting.EndedAt = meeting.UpdatedAt = DateTime.UtcNow;
            foreach (var item in await _context.MeetingAgendaItems.Where(i => i.MeetingID == meeting.MeetingID && i.VotingOpen).ToListAsync())
                item.VotingOpen = false;
        }

        // ---------- e-mail ----------

        /// <param name="onlyPending">only apartments that have not answered and gave no proxy</param>
        public async Task<MeetingMailResult> SendAsync(int meetingId, MeetingMail kind, bool onlyPending = false, CancellationToken ct = default)
        {
            var meeting = await _context.Meetings.AsNoTracking()
                .Include(m => m.Building).Include(m => m.Agenda)
                .FirstAsync(m => m.MeetingID == meetingId, ct);
            var apartments = await ApartmentsAsync(meeting.BuildingID, ct);

            if (onlyPending)
            {
                var answered = await _context.MeetingApartments.Where(a => a.MeetingID == meetingId && a.Rsvp != null).Select(a => a.ApartmentID)
                    .Union(_context.MeetingProxies.Where(p => p.MeetingID == meetingId && p.RevokedAt == null).Select(p => p.ApartmentID))
                    .ToListAsync(ct);
                apartments = apartments.Where(a => !answered.Contains(a.Id)).ToList();
            }

            static bool HasMail(Resident r) => !string.IsNullOrWhiteSpace(r.Email) && r.Email.Contains('@') &&
                                               !r.Email.EndsWith(TempEmailDomain, StringComparison.OrdinalIgnoreCase);
            var occupied = apartments.Where(a => a.Residents.Count > 0).ToList();
            var withoutEmail = occupied.Count(a => !a.Residents.Any(HasMail));
            // One mail per address, also for someone with two apartments
            var recipients = occupied.SelectMany(a => a.Residents).Where(HasMail)
                .GroupBy(r => r.Email!.Trim().ToLowerInvariant()).Select(g => (Resident: g.First(), Link: PersonalLink(g.Select(r => r.Phone)))).ToList();

            int sent = 0, failed = 0;
            await Parallel.ForEachAsync(recipients, new ParallelOptions { MaxDegreeOfParallelism = ParallelMails, CancellationToken = ct }, async (recipient, _) =>
            {
                var (r, link) = recipient;
                var ok = false;
                try { ok = await _email.SendEmailAsync(r.Email!.Trim(), Subject(kind, meeting), EmailHtml(kind, meeting, r.Name, link)); }
                catch (Exception ex) { _logger.LogWarning(ex, "Meeting {MeetingId} mail ({Kind}) to user {UserId} failed", meetingId, kind, r.UserId); }
                if (ok) Interlocked.Increment(ref sent); else Interlocked.Increment(ref failed);
            });
            return new MeetingMailResult(sent, failed, withoutEmail);
        }

        // The link fills in the phone on the login form (it is after the '#', so it is not sent to the web server).
        // Not when several people share the address: we cannot know who opens it.
        private string PersonalLink(IEnumerable<string?> phones)
        {
            var numbers = phones.Select(p => new string((p ?? "").Where(char.IsDigit).ToArray()))
                .Select(p => p.StartsWith("972") ? "0" + p[3..] : p).Distinct().ToList();
            return numbers.Count == 1 && numbers[0].Length == 10 && numbers[0].StartsWith("05") ? $"{_portalLink}?phone={numbers[0]}" : _portalLink;
        }

        private static string Subject(MeetingMail kind, Meeting m) => kind switch
        {
            MeetingMail.Update => "עדכון פרטי אסיפה: ",
            MeetingMail.Reminder => "תזכורת לאסיפה: ",
            MeetingMail.Cancelled => "האסיפה בוטלה: ",
            MeetingMail.Summary => "סיכום אסיפה: ",
            _ => "הזמנה לאסיפת דיירים: "
        } + m.Title;

        public static string LocationText(string mode) => mode switch
        {
            MeetingLocation.Hybrid => "חדר דיירים + זום",
            MeetingLocation.Zoom => "פגישת זום",
            _ => "לובי הבניין"
        };

        internal static string EmailHtml(MeetingMail kind, Meeting m, string recipientName, string portalLink)
        {
            static string H(string? s) => EmailLayout.H(s);
            var (heading, intro) = kind switch
            {
                MeetingMail.Update => ("עדכון פרטי אסיפה", "פרטי אסיפת הדיירים עודכנו. אלה הפרטים המעודכנים:"),
                MeetingMail.Reminder => ("תזכורת לאסיפה", "תזכורת לאסיפת הדיירים הקרובה:"),
                MeetingMail.Cancelled => ("האסיפה בוטלה", "אסיפת הדיירים הבאה בוטלה ולא תתקיים במועד שנקבע:"),
                MeetingMail.Summary => ("סיכום אסיפה", "זה סיכום אסיפת הדיירים שהתקיימה בבניין:"),
                _ => ("הזמנה לאסיפת דיירים", "ועד הבית מזמין אותך לאסיפת דיירים:")
            };

            var rows = new List<(string, string)>
            {
                ("נושא", H(m.Title)),
                ("מועד", EmailLayout.Ltr(m.StartsAt.ToString("dd.MM.yyyy · HH:mm"))),
                ("מיקום", H(LocationText(m.LocationMode))),
                ("בניין", H($"{m.Building?.Address} {m.Building?.AddressNumber}, {m.Building?.City}"))
            };
            var body = EmailLayout.Greeting(H(recipientName)) + EmailLayout.Paragraph(intro) + EmailLayout.DetailsTable("פרטי האסיפה", rows);

            if (kind == MeetingMail.Summary)
            {
                body += EmailLayout.MessageBox("סיכום והחלטות", H(m.Summary));
                body += EmailLayout.Buttons("צפייה בפורטל הדיירים", portalLink);
            }
            else if (kind != MeetingMail.Cancelled)
            {
                var agenda = m.Agenda.OrderBy(i => i.SortOrder).Select(i => H(i.Title) + (i.Kind == AgendaKind.Vote ? " (הצבעה)" : "")).ToList();
                if (agenda.Count > 0) body += EmailLayout.Bullets(agenda, "סדר היום");
                body += EmailLayout.Paragraph("בפורטל הדיירים אפשר לאשר הגעה, להצביע ולחתום על ייפוי כוח אם אין באפשרותך להגיע.");
                var zoom = m.LocationMode != MeetingLocation.Lobby && !string.IsNullOrEmpty(m.ZoomUrl) ? H(m.ZoomUrl) : null;
                body += EmailLayout.Buttons("אישור הגעה והצבעה", portalLink, zoom == null ? null : "קישור לזום", zoom);
            }
            return EmailLayout.Page(heading, "📅", heading, "ועד הבית", body, footerHtml: EmailLayout.BrandFooter);
        }
    }

    /// <summary>Every 10 minutes: the "24 hours before" reminders, and ending meetings nobody ended.</summary>
    public class MeetingBackgroundService : BackgroundService
    {
        private const int AutoEndAfterHours = 24;
        private readonly IServiceScopeFactory _scopeFactory;
        private readonly ILogger<MeetingBackgroundService> _logger;

        public MeetingBackgroundService(IServiceScopeFactory scopeFactory, ILogger<MeetingBackgroundService> logger)
        {
            _scopeFactory = scopeFactory;
            _logger = logger;
        }

        protected override async Task ExecuteAsync(CancellationToken stoppingToken)
        {
            // Let startup (migrations) finish first
            try { await Task.Delay(TimeSpan.FromMinutes(1), stoppingToken); } catch (TaskCanceledException) { return; }
            while (!stoppingToken.IsCancellationRequested)
            {
                try
                {
                    using var scope = _scopeFactory.CreateScope();
                    await RunAsync(scope.ServiceProvider, stoppingToken);
                }
                catch (Exception ex) when (ex is not OperationCanceledException)
                {
                    _logger.LogError(ex, "Meeting job failed");
                }
                try { await Task.Delay(TimeSpan.FromMinutes(10), stoppingToken); } catch (TaskCanceledException) { return; }
            }
        }

        private async Task RunAsync(IServiceProvider services, CancellationToken ct)
        {
            var context = services.GetRequiredService<ApplicationDbContext>();
            var meetings = services.GetRequiredService<MeetingService>();
            var now = PaymentReminderService.IsraelNow();
            var until = now.AddHours(24);

            var due = await context.Meetings.Where(m => m.Status == MeetingStatus.Scheduled && m.ReminderEnabled && m.ReminderSentAt == null &&
                                                        m.StartsAt > now && m.StartsAt <= until).Select(m => m.MeetingID).ToListAsync(ct);
            foreach (var id in due)
            {
                // Marked first: a crash in the middle never mails the same people twice
                var marked = await context.Meetings.Where(m => m.MeetingID == id && m.ReminderSentAt == null)
                    .ExecuteUpdateAsync(s => s.SetProperty(m => m.ReminderSentAt, DateTime.UtcNow), ct);
                if (marked == 0) continue;
                try
                {
                    var r = await meetings.SendAsync(id, MeetingMail.Reminder, ct: ct);
                    _logger.LogInformation("Meeting {MeetingId} reminder: {Sent} sent, {Failed} failed", id, r.Sent, r.Failed);
                }
                catch (Exception ex) when (ex is not OperationCanceledException)
                {
                    _logger.LogError(ex, "Meeting {MeetingId} reminder failed", id);
                }
            }

            var stale = now.AddHours(-AutoEndAfterHours);
            foreach (var meeting in await context.Meetings.Where(m => MeetingStatus.Open.Contains(m.Status) && m.StartsAt < stale).ToListAsync(ct))
                await meetings.EndAsync(meeting);
            await context.SaveChangesAsync(ct);
        }
    }
}
