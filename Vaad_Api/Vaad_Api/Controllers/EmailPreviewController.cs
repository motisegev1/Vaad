using System.Net;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Vaad_Api.Services;

namespace Vaad_Api.Controllers
{
    // Shows the system's emails as HTML pages with demo data, without sending anything.
    // Development only: in any other environment every route here answers 404.
    // Open http://localhost:5178/api/EmailPreview for the list.
    [ApiController]
    [Route("api/[controller]")]
    [AllowAnonymous]
    [ApiExplorerSettings(IgnoreApi = true)]
    public class EmailPreviewController : ControllerBase
    {
        private readonly IWebHostEnvironment _env;

        public EmailPreviewController(IWebHostEnvironment env)
        {
            _env = env;
        }

        private const string DemoName = "ישראל ישראלי";
        private const string DemoEmail = "demo@example.com";
        private const string DemoPhone = "050-0000000";
        private const string DemoAddress = "הרצל 10, תל אביב";

        private static IssueRequest DemoIssue() => new IssueRequest
        {
            FullName = DemoName,
            Email = DemoEmail,
            Phone = DemoPhone,
            Subject = "נזילה בחדר המדרגות",
            Text = "שלום,\nיש נזילה מהתקרה בקומה 3 ליד המעלית.",
            Category = "תקלה טכנית",
            Urgency = "דחופה",
            BuildingName = $"{DemoAddress} (#1)"
        };

        // name -> (title shown in the list, HTML builder)
        private static readonly Dictionary<string, (string Title, Func<string> Html)> Templates = new()
        {
            ["password-reset"] = ("איפוס סיסמה", () =>
                EmailService.GeneratePasswordResetEmailHtml(DemoEmail, "482915", DemoName)),
            ["login-code"] = ("כניסה - אימות דו־שלבי", () =>
                EmailService.GenerateLoginCodeEmailHtml("264831", DemoName, $"{EmailLayout.SiteUrl}/#/login", LoginCodeService.ValidMinutes, true)),
            ["registration-verification"] = ("רישום - קוד אימות מייל", () =>
                EmailService.GenerateVerificationEmailHtml("736201", DemoName)),
            ["registration-welcome-staff"] = ("רישום - ברוך הבא (צוות / ועד)", () =>
                EmailService.GenerateWelcomeEmailHtml(DemoName, DemoEmail, "12", "", "בעלים", true, DemoAddress)),
            ["registration-welcome-manager"] = ("רישום - ברוך הבא (מנהל בלי דירה)", () =>
                EmailService.GenerateWelcomeEmailHtml(DemoName, DemoEmail, "לא צוין", "10", "חבר בניין", true, "הרצל")),
            ["registration-welcome-tenant"] = ("רישום - ברוך הבא (דייר)", () =>
                EmailService.GenerateWelcomeEmailHtml(DemoName, DemoEmail, "12", "", "שוכר", false, DemoAddress)),
            ["registration-admin-notice"] = ("רישום - הודעה למנהל", () =>
                EmailService.GenerateAdminRegistrationNotificationHtml(DemoName, DemoEmail, DemoAddress, DemoPhone)),
            ["meeting-invitation"] = ("אסיפת דיירים - הזמנה", () => MeetingService.EmailHtml(MeetingMail.Invitation, DemoMeeting(), DemoName, $"{EmailLayout.SiteUrl}/#/tenant/meetings")),
            ["meeting-summary"] = ("אסיפת דיירים - סיכום", () => MeetingService.EmailHtml(MeetingMail.Summary, DemoMeeting(), DemoName, $"{EmailLayout.SiteUrl}/#/tenant/meetings")),
            ["issue-user-confirmation"] = ("פנייה חדשה - אישור לפונה", () =>
                IssueController.GenerateUserConfirmationEmailHtml(DemoIssue())),
            ["issue-admin-notice"] = ("פנייה חדשה - הודעה למנהל", () =>
                IssueController.GenerateAdminNotificationEmailHtml(DemoIssue(), 123)),
            ["issue-admin-notice-chat"] = ("פנייה מהצ׳אט באתר - הודעה למנהל", () =>
                IssueController.GenerateAdminNotificationEmailHtml(DemoChatIssue(), 124)),
        };

        private static VaadReact.Server.Models.Meeting DemoMeeting() => new()
        {
            Title = "סיכום שנה, שיפוץ לובי ועדכון דמי ועד",
            StartsAt = new DateTime(2026, 12, 29, 19, 30, 0),
            LocationMode = VaadReact.Server.Models.MeetingLocation.Hybrid,
            ZoomUrl = "https://zoom.us/j/123456789",
            Summary = "1. אושר הדוח הכספי השנתי.\n2. הוחלט לשפץ את לובי הכניסה.",
            Building = new VaadReact.Server.Models.Building { Address = "הרצל", AddressNumber = "10", City = "תל אביב" },
            Agenda = { new() { SortOrder = 1, Title = "הצגת דוח כספי", Kind = "Info" }, new() { SortOrder = 2, Title = "שיפוץ הלובי", Kind = "Vote" } }
        };

        // A lead from the landing-page chat widget, as ChatWidget.jsx posts it
        private static IssueRequest DemoChatIssue() => new IssueRequest
        {
            FullName = DemoName,
            Email = DemoEmail,
            Phone = DemoPhone,
            Subject = "פנייה מהצ׳אט באתר — 24 דירות",
            Text = "פנייה מצ׳אט האתר (דף הנחיתה)",
            Source = "landing-chat",
            Apartments = 24,
            Message = "אשמח לשמוע על המחיר ועל מעבר מאקסל.",
            ChatQuestions = new List<string> { "כמה זה עולה?", "מעבר מאקסל / איך מתחילים?" }
        };

        [HttpGet]
        public IActionResult Index()
        {
            if (!_env.IsDevelopment()) return NotFound();

            var links = string.Join("", Templates.Select(t =>
                $@"<li><a href=""{Request.PathBase}/api/EmailPreview/{t.Key}"">{WebUtility.HtmlEncode(t.Value.Title)}</a></li>"));

            var html = $@"<!DOCTYPE html>
<html dir=""rtl"" lang=""he"">
<head><meta charset=""UTF-8""><title>תצוגת מיילים</title>
<style>body{{font-family:'Segoe UI',Arial,sans-serif;max-width:600px;margin:40px auto;padding:0 20px}}li{{margin:10px 0;font-size:18px}}</style>
</head>
<body><h1>תצוגת מיילים (דמו, לא נשלח)</h1><ul>{links}</ul></body>
</html>";
            return Content(html, "text/html; charset=utf-8");
        }

        [HttpGet("{name}")]
        public IActionResult Show(string name)
        {
            if (!_env.IsDevelopment()) return NotFound();
            if (!Templates.TryGetValue(name, out var template)) return NotFound();

            return Content(template.Html(), "text/html; charset=utf-8");
        }
    }
}
