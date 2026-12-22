using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Vaad_Api.Models;
using Vaad_Api.Services;
using VaadReact.Server.Data;

namespace Vaad_Api.Controllers
{
    /// <summary>
    /// Visits to the public site (landing page / registration), anonymous - see Services/SiteAnalytics.cs.
    ///   POST api/SiteAnalytics/track                      - the site's tracker (anonymous, rate limited)
    ///   GET  api/SiteAnalytics/summary?days=30            - system admins: KPIs, daily series, sources, devices
    ///   GET  api/SiteAnalytics/visitors?page&amp;days&amp;filter  - system admins: one row per browser
    ///   GET  api/SiteAnalytics/visitors/{visitorId}       - system admins: one browser and its timeline
    /// </summary>
    [ApiController]
    [Route("api/[controller]")]
    public class SiteAnalyticsController : ControllerBase
    {
        private const int MaxBodyBytes = 16 * 1024;
        private const int MaxEventsPerBatch = 30;
        private readonly ApplicationDbContext _context;

        public SiteAnalyticsController(ApplicationDbContext context)
        {
            _context = context;
        }

        public class TrackEvent
        {
            public string? Type { get; set; }
            public string? Path { get; set; }
            public int? Value { get; set; }
        }

        public class TrackRequest
        {
            public string? VisitorId { get; set; }
            public string? SessionId { get; set; }
            public string? Referrer { get; set; }
            public string? UtmSource { get; set; }
            public string? UtmMedium { get; set; }
            public string? UtmCampaign { get; set; }
            public string? Language { get; set; }
            public List<TrackEvent>? Events { get; set; }
        }

        private static readonly JsonSerializerOptions JsonOptions = new() { PropertyNameCaseInsensitive = true };

        /// <summary>
        /// The body is read as raw text: the tracker sends it with navigator.sendBeacon as text/plain, so the browser
        /// sends it cross-origin without a CORS preflight, also while the page is closing.
        /// </summary>
        [HttpPost("track")]
        [AllowAnonymous]
        [EnableRateLimiting(SiteAnalytics.RateLimitPolicy)]
        public async Task<IActionResult> Track()
        {
            if (SiteAnalytics.DoNotTrack(Request) || SiteAnalytics.IsBot(Request)) return NoContent();
            if (Request.ContentLength > MaxBodyBytes) return StatusCode(StatusCodes.Status413PayloadTooLarge);

            TrackRequest? body;
            try
            {
                var buffer = new char[MaxBodyBytes + 1];
                using var reader = new StreamReader(Request.Body);
                var read = await reader.ReadBlockAsync(buffer, 0, buffer.Length);
                if (read > MaxBodyBytes) return StatusCode(StatusCodes.Status413PayloadTooLarge);
                body = JsonSerializer.Deserialize<TrackRequest>(new string(buffer, 0, read), JsonOptions);
            }
            catch (JsonException)
            {
                return BadRequest();
            }

            if (body == null || !SiteAnalytics.IsValidId(body.VisitorId)) return BadRequest();
            var sessionId = SiteAnalytics.IsValidId(body.SessionId) ? body.SessionId : null;
            var events = (body.Events ?? new())
                .Where(e => e.Type != null && SiteAnalytics.ClientEventTypes.Contains(e.Type))
                .Take(MaxEventsPerBatch)
                .ToList();
            if (events.Count == 0) return NoContent();

            var now = DateTime.UtcNow;
            var visitorId = body.VisitorId!.ToLowerInvariant();
            var (device, browser, os) = SiteAnalytics.ParseUserAgent(Request.Headers.UserAgent.ToString());
            var (country, city) = SiteAnalytics.Location(Request);

            var visitor = await _context.SiteVisitors.FirstOrDefaultAsync(v => v.VisitorId == visitorId);
            if (visitor == null)
            {
                visitor = new SiteVisitor
                {
                    VisitorId = visitorId,
                    FirstSeenAt = now,
                    FirstReferrer = ReferrerHost(body.Referrer),
                    UtmSource = SiteAnalytics.Cut(body.UtmSource, 100),
                    UtmMedium = SiteAnalytics.Cut(body.UtmMedium, 100),
                    UtmCampaign = SiteAnalytics.Cut(body.UtmCampaign, 100)
                };
                _context.SiteVisitors.Add(visitor);
            }
            else if (visitor.UtmSource == null && body.UtmSource != null)
            {
                // first campaign link this browser came from
                visitor.UtmSource = SiteAnalytics.Cut(body.UtmSource, 100);
                visitor.UtmMedium = SiteAnalytics.Cut(body.UtmMedium, 100);
                visitor.UtmCampaign = SiteAnalytics.Cut(body.UtmCampaign, 100);
            }

            if (sessionId != null && sessionId != visitor.LastSessionId)
            {
                visitor.VisitCount++;
                visitor.LastSessionId = sessionId;
            }
            else if (visitor.VisitCount == 0)
            {
                visitor.VisitCount = 1;
            }
            visitor.LastSeenAt = now;
            visitor.DeviceType = device;
            visitor.Browser = browser;
            visitor.Os = os;
            visitor.Language = SiteAnalytics.Cut(body.Language, 20) ?? visitor.Language;
            if (country != null) visitor.Country = country;
            if (city != null) visitor.City = city;

            // A logged-in staff user browsing the site (rare: the tracker runs on the public pages)
            if (visitor.UserId == null && int.TryParse(User.FindFirst("userId")?.Value, out var uid)) visitor.UserId = uid;

            foreach (var e in events)
            {
                int? value = null;
                if (e.Type == "scroll")
                {
                    value = Math.Clamp(e.Value ?? 0, 0, 100);
                    if (value > visitor.MaxScroll) visitor.MaxScroll = value.Value;
                }
                else if (e.Type == "pageview") visitor.PageViews++;
                else if (e.Type == "register_open") visitor.RegisterOpenedAt ??= now;

                _context.SiteVisitEvents.Add(new SiteVisitEvent
                {
                    VisitorId = visitorId,
                    SessionId = sessionId,
                    Type = e.Type!,
                    Path = SiteAnalytics.Cut(e.Path, 200),
                    Value = value,
                    CreatedAt = now
                });
            }

            try
            {
                await _context.SaveChangesAsync();
            }
            catch (DbUpdateException)
            {
                // Two first batches of the same new browser at once: the other request created the row. Not worth a retry.
            }
            return NoContent();
        }

        /// <summary>Only the referring site's host (no path / query string, which can hold personal details).</summary>
        private static string? ReferrerHost(string? referrer)
        {
            if (string.IsNullOrWhiteSpace(referrer) || !Uri.TryCreate(referrer, UriKind.Absolute, out var uri)) return null;
            if (uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps) return null;
            return SiteAnalytics.Cut(uri.Host.StartsWith("www.") ? uri.Host[4..] : uri.Host, 300);
        }

        // ---------------------------------------------------------------- admin

        private static readonly TimeZoneInfo IsraelTime = FindIsraelTimeZone();

        private static TimeZoneInfo FindIsraelTimeZone()
        {
            foreach (var id in new[] { "Israel Standard Time", "Asia/Jerusalem" })
            {
                try { return TimeZoneInfo.FindSystemTimeZoneById(id); } catch { /* try the next id */ }
            }
            return TimeZoneInfo.Utc;
        }

        private static DateTime LocalDate(DateTime utc) =>
            TimeZoneInfo.ConvertTimeFromUtc(DateTime.SpecifyKind(utc, DateTimeKind.Utc), IsraelTime).Date;

        private static int ClampDays(int days) => Math.Clamp(days <= 0 ? 30 : days, 1, 365);

        [HttpGet("summary")]
        [Authorize(Policy = "AdminOnly")]
        public async Task<IActionResult> Summary([FromQuery] int days = 30)
        {
            days = ClampDays(days);
            var since = DateTime.UtcNow.AddDays(-days);

            // Retention: drop events older than ~13 months (cheap, indexed on CreatedAt)
            var cutoff = DateTime.UtcNow - SiteAnalytics.Retention;
            await _context.SiteVisitEvents.Where(e => e.CreatedAt < cutoff).ExecuteDeleteAsync();

            var events = await _context.SiteVisitEvents.AsNoTracking()
                .Where(e => e.CreatedAt >= since && e.Type != "scroll")
                .Select(e => new { e.VisitorId, e.Type, e.CreatedAt })
                .ToListAsync();
            var scrolled = await _context.SiteVisitEvents.AsNoTracking()
                .Where(e => e.CreatedAt >= since && e.Type == "scroll" && e.Value >= 50)
                .Select(e => e.VisitorId).Distinct().CountAsync();

            var active = await _context.SiteVisitors.AsNoTracking().Where(v => v.LastSeenAt >= since).ToListAsync();
            int CountType(string type) => events.Where(e => e.Type == type).Select(e => e.VisitorId).Distinct().Count();

            var today = LocalDate(DateTime.UtcNow);
            var byDay = events.GroupBy(e => LocalDate(e.CreatedAt)).ToDictionary(g => g.Key, g => g.ToList());
            var daily = Enumerable.Range(0, days).Select(i => today.AddDays(-(days - 1) + i)).Select(d =>
            {
                byDay.TryGetValue(d, out var list);
                list ??= new();
                return new
                {
                    date = d.ToString("yyyy-MM-dd"),
                    visitors = list.Select(e => e.VisitorId).Distinct().Count(),
                    pageViews = list.Count(e => e.Type == "pageview"),
                    registered = list.Count(e => e.Type == "registered")
                };
            }).ToList();

            static object Top(IEnumerable<string?> values, int take = 8) => values
                .Select(v => string.IsNullOrWhiteSpace(v) ? "לא ידוע" : v)
                .GroupBy(v => v).Select(g => new { name = g.Key, count = g.Count() })
                .OrderByDescending(x => x.count).Take(take).ToList();

            var newVisitors = active.Where(v => v.FirstSeenAt >= since).ToList();
            return Ok(new
            {
                days,
                visitors = events.Select(e => e.VisitorId).Distinct().Count(),
                newVisitors = newVisitors.Count,
                returningVisitors = active.Count(v => v.VisitCount > 1),
                pageViews = events.Count(e => e.Type == "pageview"),
                scrolled50 = scrolled,
                registerOpened = CountType("register_open"),
                registered = CountType("registered"),
                logins = CountType("login"),
                daily,
                referrers = Top(newVisitors.Select(v => v.FirstReferrer ?? "כניסה ישירה")),
                campaigns = Top(newVisitors.Where(v => v.UtmSource != null).Select(v => v.UtmSource + (v.UtmCampaign != null ? " / " + v.UtmCampaign : ""))),
                devices = Top(active.Select(v => v.DeviceType)),
                browsers = Top(active.Select(v => v.Browser)),
                cities = Top(active.Select(v => v.City ?? v.Country))
            });
        }

        [HttpGet("visitors")]
        [Authorize(Policy = "AdminOnly")]
        public async Task<IActionResult> Visitors([FromQuery] int page = 1, [FromQuery] int pageSize = 50,
            [FromQuery] int days = 30, [FromQuery] string? filter = null, [FromQuery] string? search = null)
        {
            days = ClampDays(days);
            page = Math.Max(1, page);
            pageSize = Math.Clamp(pageSize, 10, 200);
            var since = DateTime.UtcNow.AddDays(-days);

            var query = _context.SiteVisitors.AsNoTracking().Where(v => v.LastSeenAt >= since);
            query = filter switch
            {
                "registered" => query.Where(v => v.RegisteredAt != null),
                "users" => query.Where(v => v.UserId != null),
                "register_open" => query.Where(v => v.RegisterOpenedAt != null && v.RegisteredAt == null),
                "scrolled" => query.Where(v => v.MaxScroll >= 50),
                "returning" => query.Where(v => v.VisitCount > 1),
                "new" => query.Where(v => v.FirstSeenAt >= since),
                _ => query
            };

            var rows = from v in query
                       join u in _context.Users.AsNoTracking() on v.UserId equals (int?)u.UserID into users
                       from u in users.DefaultIfEmpty()
                       select new
                       {
                           v.VisitorId, v.FirstSeenAt, v.LastSeenAt, v.VisitCount, v.PageViews, v.MaxScroll,
                           v.RegisterOpenedAt, v.RegisteredAt, v.LastLoginAt, v.UserId,
                           userName = u != null ? u.FullName : null,
                           userEmail = u != null ? u.Email : null,
                           v.DeviceType, v.Browser, v.Os, v.Country, v.City, v.FirstReferrer, v.UtmSource, v.UtmCampaign
                       };

            if (!string.IsNullOrWhiteSpace(search))
            {
                var s = search.Trim();
                rows = rows.Where(r => (r.City != null && r.City.Contains(s)) || (r.userName != null && r.userName.Contains(s))
                    || (r.userEmail != null && r.userEmail.Contains(s)) || (r.FirstReferrer != null && r.FirstReferrer.Contains(s))
                    || (r.UtmSource != null && r.UtmSource.Contains(s)) || r.VisitorId.StartsWith(s));
            }

            var total = await rows.CountAsync();
            var items = await rows.OrderByDescending(r => r.LastSeenAt).Skip((page - 1) * pageSize).Take(pageSize).ToListAsync();
            return Ok(new { total, page, pageSize, items });
        }

        [HttpGet("visitors/{visitorId}")]
        [Authorize(Policy = "AdminOnly")]
        public async Task<IActionResult> Visitor(string visitorId)
        {
            if (!SiteAnalytics.IsValidId(visitorId)) return BadRequest();
            visitorId = visitorId.ToLowerInvariant();
            var visitor = await _context.SiteVisitors.AsNoTracking().FirstOrDefaultAsync(v => v.VisitorId == visitorId);
            if (visitor == null) return NotFound();

            var user = visitor.UserId == null ? null : await _context.Users.AsNoTracking()
                .Where(u => u.UserID == visitor.UserId).Select(u => new { u.UserID, u.FullName, u.Email, u.Phone }).FirstOrDefaultAsync();
            var events = await _context.SiteVisitEvents.AsNoTracking()
                .Where(e => e.VisitorId == visitorId)
                .OrderByDescending(e => e.CreatedAt).ThenByDescending(e => e.Id)
                .Take(500)
                .Select(e => new { e.Id, e.Type, e.Path, e.Value, e.SessionId, e.CreatedAt })
                .ToListAsync();
            return Ok(new { visitor, user, events });
        }
    }
}
