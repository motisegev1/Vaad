using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Vaad_Api.ModelDTO;
using Vaad_Api.Services;
using VaadReact.Server.Data;
using VaadReact.Server.Models;

namespace Vaad_Api.Controllers
{
    /// <summary>
    /// Active alerts of a building for the notification bell and the dashboard (vaad / managers / system admins).
    ///   GET api/Alerts/building/{buildingId}
    /// Alerts are computed live, so one disappears by itself once its cause is gone:
    ///   insurance     - only while the policy is "expiring" (within reminder_days_before days) or "expired"
    ///   checks        - expense checks not yet cleared (לא נפרעו) whose maturity date has arrived
    ///   payment-checks, one-time-checks - checks of vaad payments (PaymentChecks), not yet cleared, whose maturity date has arrived
    ///   service-calls - new service calls (status Open) opened by tenants
    /// Read / unread state is kept by the client per user (alert Key changes when the alert's content changes).
    /// </summary>
    [ApiController]
    [Authorize]
    [Route("api/[controller]")]
    public class AlertsController : ControllerBase
    {
        private const string CheckMethod = "צ'ק";
        private const string CheckCleared = "cleared";

        private readonly ApplicationDbContext _context;

        public AlertsController(ApplicationDbContext context)
        {
            _context = context;
        }

        [HttpGet("building/{buildingId:int}")]
        public async Task<IActionResult> GetForBuilding(int buildingId)
        {
            if (!await BuildingInsuranceController.CanManageBuildingAsync(_context, User, buildingId))
                return StatusCode(403, new { success = false, message = "אין לך הרשאה לבניין זה" });

            var today = PaymentReminderService.IsraelNow().Date;
            var alerts = new List<BuildingAlertDto>();

            // ---- insurance (only when expiring / expired)
            var policy = await BuildingInsuranceController.CurrentPolicyAsync(_context, buildingId);
            if (policy != null)
            {
                var view = BuildingInsuranceController.ToView(policy, today);
                if (view.AlertActive)
                {
                    var expired = view.Status == InsuranceStatus.Expired;
                    var date = view.ExpiryDate.ToString("dd/MM/yyyy");
                    alerts.Add(new BuildingAlertDto
                    {
                        Key = $"insurance-{buildingId}-{view.Status}-{view.ExpiryDate:yyyyMMdd}",
                        Type = "insurance",
                        Severity = expired ? "error" : "warning",
                        Title = expired ? "פוליסת ביטוח המבנה פגה" : "פוליסת ביטוח המבנה עומדת להסתיים",
                        Message = expired
                            ? $"הפוליסה פגה ב-{date} (לפני {-view.DaysLeft} ימים). הבניין עלול להיות ללא כיסוי ביטוחי."
                            : view.DaysLeft == 0
                                ? $"הפוליסה מסתיימת היום ({date}). יש לחדש אותה ולעדכן את פרטי הפוליסה."
                                : $"נותרו {view.DaysLeft} ימים עד סיום הפוליסה ({date}). יש לחדש אותה ולעדכן את פרטי הפוליסה.",
                        Link = "/app/personal-information",
                        LinkLabel = "עדכן פוליסה",
                        Count = 1,
                        Date = view.ExpiryDate,
                        Insurance = view
                    });
                }
            }

            // ---- checks not cleared whose maturity date has arrived
            var dueChecks = await _context.Expenses
                .Where(e => e.BuildingID == buildingId && e.PaymentMethod == CheckMethod && e.CheckStatus != CheckCleared && e.Date <= today)
                .Select(e => new { e.ExpenseID, e.Date, e.Amount })
                .ToListAsync();
            if (dueChecks.Count > 0)
            {
                var total = dueChecks.Sum(c => c.Amount);
                alerts.Add(new BuildingAlertDto
                {
                    Key = $"checks-{buildingId}-{dueChecks.Count}-{dueChecks.Max(c => c.ExpenseID)}",
                    Type = "checks",
                    Severity = "warning",
                    Title = dueChecks.Count == 1 ? "צ׳ק אחד שלא נפרע" : $"{dueChecks.Count} צ׳קים שלא נפרעו",
                    Message = $"צ׳קים שמועד פירעונם הגיע ועדיין לא סומנו כנפרעו, בסך ₪{total:N0}.",
                    Link = "/app/expenses",
                    LinkLabel = "לצ׳קים",
                    Count = dueChecks.Count,
                    Date = dueChecks.Min(c => c.Date)
                });
            }

            // ---- checks of vaad payments (PaymentChecks), not cleared, whose maturity date has arrived
            var dueTenantChecks = await (from c in PaymentController.ActiveChecks(_context)
                                          join a in _context.Apartments on c.ApartmentID equals a.ApartmentID
                                          where a.BuildingID == buildingId && c.Status == PaymentController.CheckPending && c.DueDate <= today
                                          select new
                                          {
                                              PaymentID = c.PaymentCheckID, Date = c.DueDate, c.Amount,
                                              OneTime = _context.Payments.Any(p => p.ApartmentID == c.ApartmentID && p.ReferenceNumber == c.PaymentReference &&
                                                                                   p.PaymentType.Contains(PaymentController.OneTimeType))
                                          }).ToListAsync();
            var oneTimeChecks = dueTenantChecks.Where(c => c.OneTime).ToList();
            if (oneTimeChecks.Count > 0)
            {
                alerts.Add(new BuildingAlertDto
                {
                    Key = $"one-time-checks-{buildingId}-{oneTimeChecks.Count}-{oneTimeChecks.Max(c => c.PaymentID)}",
                    Type = "one-time-checks",
                    Severity = "warning",
                    Title = oneTimeChecks.Count == 1 ? "צ׳ק אחד של תשלום חד־פעמי שלא נפרע" : $"{oneTimeChecks.Count} צ׳קים של תשלומים חד־פעמיים שלא נפרעו",
                    Message = $"צ׳קים שמועד פירעונם הגיע ועדיין לא סומנו כנפרעו, בסך ₪{oneTimeChecks.Sum(c => c.Amount):N0}.",
                    Link = "/app/one-time-payments",
                    LinkLabel = "לצ׳קים",
                    Count = oneTimeChecks.Count,
                    Date = oneTimeChecks.Min(c => c.Date)
                });
            }

            var duePaymentChecks = dueTenantChecks.Where(c => !c.OneTime).ToList();
            if (duePaymentChecks.Count > 0)
            {
                var total = duePaymentChecks.Sum(c => c.Amount);
                alerts.Add(new BuildingAlertDto
                {
                    Key = $"payment-checks-{buildingId}-{duePaymentChecks.Count}-{duePaymentChecks.Max(c => c.PaymentID)}",
                    Type = "payment-checks",
                    Severity = "warning",
                    Title = duePaymentChecks.Count == 1 ? "צ׳ק דייר אחד שלא נפרע" : $"{duePaymentChecks.Count} צ׳קים של דיירים שלא נפרעו",
                    Message = $"צ׳קים של תשלומי ועד בית שמועד פירעונם הגיע ועדיין לא סומנו כנפרעו, בסך ₪{total:N0}.",
                    Link = "/app/payments",
                    LinkLabel = "לצ׳קים",
                    Count = duePaymentChecks.Count,
                    Date = duePaymentChecks.Min(c => c.Date)
                });
            }

            // ---- new service calls
            var newCalls = await _context.ServiceCalls
                .Where(c => c.BuildingID == buildingId && c.Status == ServiceCallStatus.Open)
                .Select(c => new { c.ServiceCallID, c.CreatedAt })
                .ToListAsync();
            if (newCalls.Count > 0)
            {
                alerts.Add(new BuildingAlertDto
                {
                    Key = $"service-calls-{buildingId}-{newCalls.Count}-{newCalls.Max(c => c.ServiceCallID)}",
                    Type = "service-calls",
                    Severity = "info",
                    Title = newCalls.Count == 1 ? "קריאת שירות חדשה" : $"{newCalls.Count} קריאות שירות חדשות",
                    Message = "קריאות שירות שדיירים פתחו וממתינות לטיפול הוועד.",
                    Link = "/app/service-calls",
                    LinkLabel = "לקריאות השירות",
                    Count = newCalls.Count,
                    Date = newCalls.Max(c => c.CreatedAt)
                });
            }

            return Ok(new { success = true, data = alerts, count = alerts.Count });
        }
    }
}
