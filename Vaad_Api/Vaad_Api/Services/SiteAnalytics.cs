using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using Vaad_Api.Models;
using VaadReact.Server.Data;

namespace Vaad_Api.Services
{
    /// <summary>
    /// Anonymous visits to the public site, for the "ביקורים באתר" admin screen (SiteAnalyticsController).
    /// Privacy: a random browser id (never the IP), general device details from the User-Agent, country / city from
    /// Cloudflare's headers, the first referrer and utm campaign. Browsers that send Do-Not-Track are not tracked
    /// (the client does not send; the server ignores them too). Bots are ignored.
    /// </summary>
    public static class SiteAnalytics
    {
        public const string RateLimitPolicy = "site-analytics";
        public const string VisitorHeader = "X-Visitor-Id";
        public static readonly TimeSpan Retention = TimeSpan.FromDays(400);

        public static readonly HashSet<string> ClientEventTypes = new(StringComparer.Ordinal)
        {
            "pageview", "scroll", "register_open", "login_open", "contact_open"
        };

        private static readonly Regex IdPattern = new("^[0-9a-fA-F-]{32,36}$", RegexOptions.Compiled);
        private static readonly Regex BotPattern = new("bot|crawl|spider|slurp|headless|lighthouse|preview|facebookexternalhit|whatsapp", RegexOptions.Compiled | RegexOptions.IgnoreCase);

        public static bool IsValidId(string? id) => id != null && IdPattern.IsMatch(id);

        public static bool IsBot(HttpRequest request) => BotPattern.IsMatch(request.Headers.UserAgent.ToString());

        public static bool DoNotTrack(HttpRequest request) =>
            request.Headers["DNT"].ToString() == "1" || request.Headers["Sec-GPC"].ToString() == "1";

        public static string? Cut(string? value, int max)
        {
            if (string.IsNullOrWhiteSpace(value)) return null;
            value = value.Trim();
            return value.Length > max ? value[..max] : value;
        }

        public static (string Device, string Browser, string Os) ParseUserAgent(string ua)
        {
            ua ??= "";
            var device = Regex.IsMatch(ua, "iPad|Tablet", RegexOptions.IgnoreCase) || (ua.Contains("Android") && !ua.Contains("Mobile"))
                ? "tablet"
                : Regex.IsMatch(ua, "Mobi|iPhone|Android", RegexOptions.IgnoreCase) ? "mobile" : "desktop";
            var browser = ua.Contains("Edg/") ? "Edge"
                : ua.Contains("OPR/") ? "Opera"
                : ua.Contains("SamsungBrowser") ? "Samsung"
                : ua.Contains("Firefox/") ? "Firefox"
                : ua.Contains("CriOS") || ua.Contains("Chrome/") ? "Chrome"
                : ua.Contains("Safari/") ? "Safari" : "אחר";
            var os = ua.Contains("Windows") ? "Windows"
                : ua.Contains("iPhone") || ua.Contains("iPad") ? "iOS"
                : ua.Contains("Android") ? "Android"
                : ua.Contains("Mac OS") ? "macOS"
                : ua.Contains("Linux") ? "Linux" : "אחר";
            return (device, browser, os);
        }

        /// <summary>Country / city from Cloudflare (CF-IPCountry always; cf-ipcity with "Add visitor location headers").</summary>
        public static (string? Country, string? City) Location(HttpRequest request)
        {
            var country = request.Headers["CF-IPCountry"].ToString();
            if (country.Length != 2 || country == "XX" || country == "T1") country = "";
            var city = request.Headers["cf-ipcity"].ToString();
            return (Cut(country, 2), Cut(city, 100));
        }

        /// <summary>
        /// Links the browser that sent X-Visitor-Id to a user who just registered ("registered") or logged in ("login").
        /// Never throws: analytics must not break a login or a registration.
        /// </summary>
        public static async Task LinkAsync(ApplicationDbContext context, HttpRequest request, int userId, string type)
        {
            try
            {
                var visitorId = request.Headers[VisitorHeader].ToString();
                if (!IsValidId(visitorId) || DoNotTrack(request)) return;
                var visitor = await context.SiteVisitors.FirstOrDefaultAsync(v => v.VisitorId == visitorId);
                if (visitor == null) return; // never seen on the site (e.g. a direct login link): nothing to link
                var now = DateTime.UtcNow;
                visitor.UserId = userId;
                visitor.LastSeenAt = now;
                if (type == "registered") visitor.RegisteredAt ??= now;
                else visitor.LastLoginAt = now;
                context.SiteVisitEvents.Add(new SiteVisitEvent { VisitorId = visitorId, SessionId = visitor.LastSessionId, Type = type, CreatedAt = now });
                await context.SaveChangesAsync();
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine($"[SiteAnalytics] link failed: {ex.Message}");
            }
        }
    }
}
