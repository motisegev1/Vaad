using System.Globalization;
using System.Net;
using System.Text;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Vaad_Api.Services;
using VaadReact.Server.Data;
using VaadReact.Server.Models;

namespace Vaad_Api.Controllers
{
    /// <summary>
    /// The receipt of a payment, built from the saved payment each time it is opened: every payment has one
    /// (also those imported from Excel) and it always matches the current payment details. No file is stored.
    /// </summary>
    [ApiController]
    [Authorize]
    [Route("api/[controller]")]
    public class PaymentReceiptController : ControllerBase
    {
        private static readonly CultureInfo Hebrew = CultureInfo.GetCultureInfo("he-IL");
        private static readonly string[] Months =
            { "ינואר", "פברואר", "מרץ", "אפריל", "מאי", "יוני", "יולי", "אוגוסט", "ספטמבר", "אוקטובר", "נובמבר", "דצמבר" };

        private readonly ApplicationDbContext _context;
        private readonly IBuildingAccess _access;

        public PaymentReceiptController(ApplicationDbContext context, IBuildingAccess access)
        {
            _context = context;
            _access = access;
        }

        // GET: api/PaymentReceipt/ViewReceipt/{paymentId} - HTML page
        [HttpGet("ViewReceipt/{paymentId:int}")]
        public async Task<IActionResult> ViewReceipt(int paymentId)
        {
            var payment = await _context.Payments.AsNoTracking()
                .Include(p => p.Apartment).ThenInclude(a => a.Building)
                .FirstOrDefaultAsync(p => p.PaymentID == paymentId);
            if (payment?.Apartment == null) return NotFound(new { success = false, message = "התשלום לא נמצא" });

            if (!await _access.CanManageAsync(User, payment.Apartment.BuildingID)) return _access.Forbidden();
            if (!payment.IsPaid) return BadRequest(new { success = false, message = "אין קבלה לתשלום שעדיין לא שולם" });

            Response.Headers["X-Content-Type-Options"] = "nosniff";
            Response.Headers["Cache-Control"] = "no-store";
            return Content(Render(payment, await ReceiptUpdates.ForPaymentAsync(_context, paymentId)), "text/html; charset=utf-8");
        }

        private static string Render(Payment p, DateTime? updatedAt)
        {
            static string H(string? s) => WebUtility.HtmlEncode(s ?? "");

            var b = p.Apartment.Building;
            var address = string.Join(", ", new[] { $"{b?.Address} {b?.AddressNumber}".Trim(), b?.City?.Trim() }.Where(s => !string.IsNullOrEmpty(s)));
            var isCheck = p.PaymentMethod == PaymentController.CheckMethod;
            var period = p.PaymentMonth is >= 1 and <= 12 ? $"{Months[p.PaymentMonth - 1]} {p.PaymentYear}" : p.PaymentYear.ToString();

            var rows = new StringBuilder();
            void Row(string label, string? value)
            {
                if (!string.IsNullOrWhiteSpace(value)) rows.Append($"<tr><th>{H(label)}</th><td>{H(value.Trim())}</td></tr>");
            }
            Row("התקבל מאת", p.TenantName);
            Row("דירה", p.Apartment.Number);
            Row("עבור", p.PaymentType);
            Row("חודש התשלום", period);
            Row("אמצעי תשלום", p.PaymentMethod);
            if (isCheck) Row("מספר צ'ק", p.CheckNumber);
            Row("פרטים נוספים", p.AdditionalDetails);
            Row("מספר אסמכתא", p.ReferenceNumber);
            Row("נרשם בתאריך", p.CreatedAt?.ToString("dd/MM/yyyy", CultureInfo.InvariantCulture));
            Row("עודכנה בתאריך", updatedAt is DateTime at ? DateTime.SpecifyKind(at, DateTimeKind.Utc).ToLocalTime().ToString("dd/MM/yyyy", CultureInfo.InvariantCulture) : null);

            var pendingCheck = isCheck && p.CheckStatus != PaymentController.CheckCleared
                ? "<p class=\"note\">התשלום בצ'ק שטרם נפרע. הקבלה בכפוף לפירעון הצ'ק.</p>"
                : "";

            return $@"<!DOCTYPE html>
<html dir=""rtl"" lang=""he"">
<head>
<meta charset=""UTF-8"">
<meta name=""viewport"" content=""width=device-width, initial-scale=1.0"">
<title>קבלה {p.PaymentID}</title>
<style>
body {{ font-family: Arial, sans-serif; background: #f1f5f9; color: #0f172a; margin: 0; padding: 24px 12px; }}
main {{ max-width: 560px; margin: 0 auto; background: #fff; border: 1px solid #e2e8f0; border-radius: 8px; padding: 28px; }}
h1 {{ margin: 0 0 4px; font-size: 24px; }}
.sub {{ margin: 0; color: #475569; }}
.amount {{ margin: 24px 0; padding: 16px; background: #ecfdf5; border-radius: 8px; font-size: 28px; font-weight: bold; color: #047857; }}
table {{ width: 100%; border-collapse: collapse; }}
th, td {{ text-align: right; vertical-align: top; padding: 10px 0; border-bottom: 1px solid #e2e8f0; overflow-wrap: anywhere; }}
th {{ width: 38%; font-weight: normal; color: #475569; }}
.note {{ margin: 20px 0 0; padding: 12px; background: #fffbeb; border-radius: 8px; color: #92400e; }}
@media print {{ body {{ background: #fff; padding: 0; }} main {{ border: 0; }} }}
</style>
</head>
<body>
<main>
<h1>קבלה מס' {p.PaymentID}</h1>
<p class=""sub"">ועד הבית{(address == "" ? "" : " - " + H(address))}</p>
<div class=""amount"">₪{p.Amount.ToString("N2", Hebrew)}</div>
<table>{rows}</table>
{pendingCheck}
</main>
</body>
</html>";
        }
    }
}
