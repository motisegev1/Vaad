using Vaad_Api.Middleware;
using System.Globalization;
using System.Net;
using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Vaad_Api.Services;
using VaadReact.Server.Data;
using VaadReact.Server.Models;
using Vaad_Api.Models;

namespace Vaad_Api.Controllers
{
    /*
     * Bildi subscription paid by bank transfer, Bit or PayBox (paymentMethod: bank_transfer | bit | paybox), month by month.
     *   GET  api/Subscription/building/{id}/months?year=        vaad payment page: 12 month statuses + plan price
     *   POST api/Subscription/bank-transfer-report              "שלח אישור העברה": months become "pending", e-mails go out
     *   GET  api/Subscription/admin/building/{id}/months?year=  [AdminOnly] same + who reported the pending months
     *   POST api/Subscription/admin/building/{id}/approve-months [AdminOnly] confirm months as paid (all pending, or a list)
     * The payment page works without login (a building whose subscription expired is logged out before it gets there),
     * so the vaad endpoints are anonymous; the confirmation e-mail only goes to the signed-in user's own address or to an
     * active vaad member / manager of that building, so the report form is not an open mail relay.
     * Prices: SubscriptionPricing (never the client).
     */
    [ApiController]
    [Route("api/Subscription")]
    public class BankTransferReportController : ControllerBase
    {
        private static readonly CultureInfo He = CultureInfo.GetCultureInfo("he-IL");

        private readonly ApplicationDbContext _context;
        private readonly IEmailService _emailService;
        private readonly ISubscriptionMonthsService _months;
        private readonly ILogger<BankTransferReportController> _logger;

        public BankTransferReportController(ApplicationDbContext context, IEmailService emailService,
            ISubscriptionMonthsService months, ILogger<BankTransferReportController> logger)
        {
            _context = context;
            _emailService = emailService;
            _months = months;
            _logger = logger;
        }

        public class BankTransferReportRequest
        {
            public int BuildingId { get; set; }
            public string? FullName { get; set; }
            public string? Email { get; set; }
            public string? Reference { get; set; }
            // bank_transfer (default) | bit | paybox
            public string? PaymentMethod { get; set; }
            // "2026-12", "2027-1", ...
            public List<string>? Months { get; set; }
        }

        public class ApproveMonthsRequest
        {
            // null or empty = every pending month of the building
            public List<string>? Months { get; set; }
        }

        private static string MonthName(int month) => He.DateTimeFormat.GetMonthName(month);

        // "דצמבר 2026, ינואר–מרץ 2027" style list
        private static string DescribeMonths(IEnumerable<BillingMonth> months) =>
            string.Join(" · ", months.OrderBy(m => m.Year).ThenBy(m => m.Month).GroupBy(m => m.Year)
                .Select(g => $"{string.Join(", ", g.Select(m => MonthName(m.Month)))} {g.Key}"));

        private object ToDto(MonthsView v, bool admin) => new
        {
            buildingId = v.BuildingId,
            year = v.Year,
            years = _months.PayableYears(),
            numApartments = v.NumApartments,
            plan = new { id = v.Plan.Id, name = v.Plan.Name, price = v.Plan.Price },
            months = v.Months.Select((status, i) => new { month = i + 1, status, selectable = SubscriptionMonthsService.SelectableStatuses.Contains(status) }),
            pendingTotal = v.PendingTotal,
            isLocked = v.IsLocked,
            currentStatus = v.CurrentStatus,
            pending = admin
                ? v.Pending.Select(p => new { month = p.Month, amount = p.Amount, createdAt = p.CreatedAt, reporterName = p.ReporterName, reporterEmail = p.ReporterEmail, reference = p.Reference, paymentMethod = p.PaymentMethod, paymentMethodName = SubscriptionMonthRequest.PaymentMethodName(p.PaymentMethod) }).Cast<object>().ToList()
                : null,
        };

        private int ResolveYear(int? year)
        {
            var years = _months.PayableYears();
            return year is >= 2000 and <= 2100 ? year.Value : years[0];
        }

        [HttpGet("building/{buildingId:int}/months")]
        public async Task<IActionResult> GetMonths(int buildingId, [FromQuery] int? year)
        {
            var y = ResolveYear(year);
            var years = _months.PayableYears();
            if (y < years[0] - 1 || y > years[1]) return BadRequest(new { message = "שנה מחוץ לטווח" });
            var view = await _months.GetAsync(buildingId, y);
            return view == null ? NotFound(new { message = "הבניין לא נמצא" }) : Ok(ToDto(view, admin: false));
        }

        [Authorize(Policy = "AdminOnly")]
        [HttpGet("admin/building/{buildingId:int}/months")]
        public async Task<IActionResult> GetMonthsAdmin(int buildingId, [FromQuery] int? year)
        {
            var view = await _months.GetAsync(buildingId, ResolveYear(year));
            return view == null ? NotFound(new { message = "הבניין לא נמצא" }) : Ok(ToDto(view, admin: true));
        }

        [Authorize(Policy = "AdminOnly")]
        [HttpPost("admin/building/{buildingId:int}/approve-months")]
        public async Task<IActionResult> ApproveMonths(int buildingId, [FromBody] ApproveMonthsRequest? request)
        {
            List<BillingMonth>? months = null;
            if (request?.Months is { Count: > 0 })
            {
                months = new List<BillingMonth>();
                foreach (var key in request.Months)
                {
                    if (!BillingMonth.TryParse(key, out var ym)) return BadRequest(new { message = $"חודש לא תקין: {key}" });
                    months.Add(ym);
                }
            }

            int? adminId = int.TryParse(User.FindFirst("userId")?.Value, out var id) ? id : null;
            var result = await _months.ApproveAsync(buildingId, months, adminId);
            if (result.Error != null) return BadRequest(new { message = result.Error });

            return Ok(new
            {
                approved = result.Approved,
                isLocked = result.IsLocked,
                subscriptionStatus = result.SubscriptionStatus,
                nextPaymentDue = result.NextPaymentDue,
            });
        }

        [HttpPost("bank-transfer-report"), OwnAccount]
        public async Task<IActionResult> Report([FromBody] BankTransferReportRequest request)
        {
            var fullName = request?.FullName?.Trim() ?? "";
            var email = request?.Email?.Trim() ?? "";
            var reference = request?.Reference?.Trim() ?? "";
            if (request == null || request.BuildingId <= 0) return BadRequest(new { message = "לא נבחר בניין" });
            if (fullName.Length < 2 || fullName.Length > 100) return BadRequest(new { message = "יש להזין שם מלא" });
            if (email.Length > 200 || !System.Text.RegularExpressions.Regex.IsMatch(email, @"^[^\s@]+@[^\s@]+\.[^\s@]+$"))
                return BadRequest(new { message = "כתובת האימייל אינה תקינה" });
            if (reference.Length > 50) return BadRequest(new { message = "מספר האסמכתא ארוך מדי" });
            var method = string.IsNullOrWhiteSpace(request.PaymentMethod) ? SubscriptionMonthRequest.BankTransfer : request.PaymentMethod.Trim().ToLowerInvariant();
            if (!SubscriptionMonthRequest.PaymentMethods.Contains(method)) return BadRequest(new { message = "אמצעי התשלום אינו תקין" });
            var methodName = SubscriptionMonthRequest.PaymentMethodName(method);

            var months = new List<BillingMonth>();
            foreach (var key in request.Months ?? new List<string>())
            {
                if (!BillingMonth.TryParse(key, out var ym)) return BadRequest(new { message = $"חודש לא תקין: {key}" });
                months.Add(ym);
            }
            months = months.Distinct().ToList();
            if (months.Count == 0) return BadRequest(new { message = "יש לבחור לפחות חודש אחד לתשלום" });
            if (months.Count > 24) return BadRequest(new { message = "אפשר לבחור עד 24 חודשים" });

            var building = await _context.Buildings.AsNoTracking().FirstOrDefaultAsync(b => b.BuildingID == request.BuildingId);
            if (building == null) return NotFound(new { message = "הבניין לא נמצא" });

            var (created, error) = await _months.CreateReportAsync(building.BuildingID, months, fullName, email, reference, method);
            if (error != null) return Conflict(new { message = error });

            var plan = SubscriptionPricing.ForApartments(building.NumApartments);
            var total = created.Sum(r => r.Amount);
            var period = DescribeMonths(months);
            var address = string.Join(" ", new[] { building.Address, building.AddressNumber }.Where(s => !string.IsNullOrWhiteSpace(s)));
            if (!string.IsNullOrWhiteSpace(building.City)) address += $", {building.City}";
            var now = PaymentReminderService.IsraelNow();

            // (2) System admin notification (same inbox bank-transfer requests always went to)
            var details = $"תשלום ב-{methodName} · {plan.Name} · {ils(plan.Price)} × {months.Count} חודשים · {period}" +
                          (string.IsNullOrEmpty(reference) ? "" : $" · אסמכתא: {reference}") +
                          " · ממתין לאישור באדמין (כרטיס הבניין ← מנוי וחיוב). המנוי יופעל תוך 24 שעות מאימות התשלום";
            bool adminNotified;
            try
            {
                adminNotified = await _emailService.SendBankTransferNotificationEmailAsync(
                    fullName, email, address, building.AddressNumber ?? "", address, total, details, now);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Bank transfer admin notification failed for building {BuildingId}", building.BuildingID);
                adminNotified = false;
            }

            // (1) Confirmation to the reporter
            var callerEmail = User.Identity?.IsAuthenticated == true ? User.FindFirst(ClaimTypes.Email)?.Value : null;
            var mayEmail = string.Equals(callerEmail, email, StringComparison.OrdinalIgnoreCase) ||
                           await _context.UserBuildings.AnyAsync(ub => ub.BuildingID == building.BuildingID && ub.IsActive &&
                                                                       (ub.IsManager == "כן" || ub.IsVaad == "כן") &&
                                                                       ub.User.Email == email);
            var userEmailSent = false;
            if (mayEmail)
            {
                try
                {
                    var (html, text) = BuildConfirmation(fullName, address, plan, months, total, reference, methodName, now);
                    userEmailSent = await _emailService.SendEmailAsync(email, $"קיבלנו את דיווח התשלום ב-{methodName} – מנוי וועד AI", html, text);
                }
                catch (Exception ex)
                {
                    _logger.LogError(ex, "Bank transfer confirmation e-mail failed for building {BuildingId}", building.BuildingID);
                }
            }

            return Ok(new
            {
                success = true,
                adminNotified,
                userEmailSent,
                userEmailSkipped = !mayEmail,
                amount = total,
                paymentMethod = method,
                months = months.OrderBy(m => m.Year).ThenBy(m => m.Month).Select(m => m.Key),
                period,
                plan = new { id = plan.Id, name = plan.Name, price = plan.Price }
            });
        }

        private static string ils(decimal value) => $"₪{value:N0}";

        private static (string Html, string Text) BuildConfirmation(string name, string address, SubscriptionPricing.Plan plan,
            List<BillingMonth> months, decimal total, string reference, string methodName, DateTime when)
        {
            string E(string? s) => WebUtility.HtmlEncode(s ?? "");
            var period = DescribeMonths(months);
            string Row(string label, string value) =>
                $@"<tr><td style=""padding:8px 0;color:#3f4947;width:40%;vertical-align:top"">{label}</td><td style=""padding:8px 0;font-weight:bold"">{value}</td></tr>";
            var rows = Row("בניין", E(address)) +
                       Row("אמצעי תשלום", E(methodName)) +
                       Row("מסלול", $"{E(plan.Name)} · {ils(plan.Price)} לחודש") +
                       Row("חודשים", $"{E(period)} ({months.Count})") +
                       Row("סכום כולל", ils(total)) +
                       (string.IsNullOrEmpty(reference) ? "" : Row("אסמכתא", E(reference))) +
                       Row("נשלח ב-", when.ToString("dd/MM/yyyy HH:mm"));

            var html = $@"<!DOCTYPE html>
<html dir=""rtl"" lang=""he""><head><meta charset=""UTF-8""><meta name=""viewport"" content=""width=device-width, initial-scale=1.0""><title>קיבלנו את דיווח התשלום</title></head>
<body style=""margin:0;padding:0;background:#f4f6f5;font-family:Arial,sans-serif;direction:rtl"">
<table role=""presentation"" width=""100%"" style=""background:#f4f6f5;padding:20px 0""><tr><td align=""center"">
<table role=""presentation"" width=""100%"" style=""max-width:600px;background:#ffffff;border-radius:12px;overflow:hidden"">
<tr><td style=""background:#005C55;color:#ffffff;padding:28px 24px;text-align:center"">
<div style=""font-size:22px;font-weight:bold"">קיבלנו את דיווח התשלום ב-{E(methodName)}</div></td></tr>
<tr><td style=""padding:28px 24px;color:#191c1b;font-size:15px;line-height:1.6"">
<p style=""margin:0 0 12px"">שלום {E(name)},</p>
<p style=""margin:0 0 20px"">תודה! קיבלנו את הדיווח על תשלום דמי המנוי לוועד AI ב-{E(methodName)}. החודשים שסימנת ממתינים לאישור, והמנוי יופעל תוך 24 שעות מרגע אימות התשלום.</p>
<table role=""presentation"" width=""100%"" style=""font-size:14px;border-top:1px solid #e0e3e1"">{rows}</table>
<p style=""margin:20px 0 0;color:#3f4947;font-size:13px"">אם יש שאלה או שהתשלום לא בוצע, אפשר להשיב למייל הזה.</p>
</td></tr>
<tr><td style=""padding:16px 24px;background:#f4f6f5;color:#6f7977;font-size:12px;text-align:center"">וועד AI – ניהול ועד הבית</td></tr>
</table></td></tr></table></body></html>";

            var text = $"שלום {name},\n\nקיבלנו את הדיווח על תשלום דמי המנוי לוועד AI ב-{methodName}. החודשים ממתינים לאישור, והמנוי יופעל תוך 24 שעות מרגע אימות התשלום.\n\n" +
                       $"אמצעי תשלום: {methodName}\n" +
                       $"בניין: {address}\nמסלול: {plan.Name} · {ils(plan.Price)} לחודש\nחודשים: {period} ({months.Count})\nסכום כולל: {ils(total)}\n" +
                       (string.IsNullOrEmpty(reference) ? "" : $"אסמכתא: {reference}\n") +
                       $"נשלח ב-{when:dd/MM/yyyy HH:mm}\n\nוועד AI – ניהול ועד הבית";
            return (html, text);
        }
    }
}
