using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Vaad_Api.Services;
using VaadReact.Server.Data;
using VaadReact.Server.Models;

namespace Vaad_Api.Controllers
{
    [ApiController]
    [Route("api/[controller]")]

    public class SubscriptionController : ControllerBase
    {
        private readonly ApplicationDbContext _context;
        private readonly ISubscriptionService _subscriptionService;
        private readonly ILoggerService _loggerService;
        private readonly IBuildingAccess _access;

        public SubscriptionController(ApplicationDbContext context, ISubscriptionService subscriptionService, ILoggerService loggerService,
            IBuildingAccess access)
        {
            _context = context;
            _subscriptionService = subscriptionService;
            _loggerService = loggerService;
            _access = access;
        }

        // Reads: admin, or any active member of the building (any role)
        private async Task<bool> IsBuildingMemberAsync(int buildingId)
        {
            if (_access.IsAdmin(User)) return true;
            if (_access.UserId(User) is not int userId) return false;
            return await _context.UserBuildings.AnyAsync(ub => ub.UserID == userId && ub.BuildingID == buildingId && ub.IsActive);
        }

        // Get subscription status for a building
        [Authorize]
        [HttpGet("building/{buildingId}")]
        public async Task<IActionResult> GetBuildingSubscription(int buildingId)
        {
            try
            {
                if (!await IsBuildingMemberAsync(buildingId)) return _access.Forbidden();

                var subscription = await _context.Subscriptions
                    .FirstOrDefaultAsync(s => s.BuildingID == buildingId);

                if (subscription == null)
                {
                    return NotFound(new { success = false, message = "המנוי לא נמצא" });
                }

                var daysRemaining = 0;
                var isTrialActive = false;

                // Price comes from the plan of the building's apartment count (SubscriptionPricing), not the stored value
                var numApartments = await _context.Buildings.Where(b => b.BuildingID == buildingId)
                    .Select(b => b.NumApartments).FirstOrDefaultAsync();
                var plan = SubscriptionPricing.ForApartments(numApartments);

                if (subscription.SubscriptionStatus == "Trial")
                {
                    var remainingTime = subscription.TrialEndDate - DateTime.Now;
                    daysRemaining = Math.Max(0, remainingTime.Days);
                    isTrialActive = daysRemaining > 0;
                }

                var result = new
                {
                    success = true,
                    data = new
                    {
                        subscriptionId = subscription.SubscriptionID,
                        buildingId = subscription.BuildingID,
                        status = subscription.SubscriptionStatus,
                        trialStartDate = subscription.TrialStartDate,
                        trialEndDate = subscription.TrialEndDate,
                        lastPaymentDate = subscription.LastPaymentDate,
                        nextPaymentDue = subscription.NextPaymentDue,
                        monthlyPrice = plan.Price,
                        numApartments,
                        plan = new { id = plan.Id, name = plan.Name, price = plan.Price },
                        daysRemaining = daysRemaining,
                        isTrialActive = isTrialActive,
                        isLocked = IsSubscriptionLocked(subscription)
                    }
                };

                return Ok(result);
            }
            catch (Exception ex)
            {
                _loggerService.LogErrorAsync("SubscriptionController", "GetBuildingSubscription", ex, $"Building ID: {buildingId}");
                return StatusCode(500, new { success = false, message = "Error retrieving subscription" });
            }
        }

        // Create subscription for new building (called during registration)
        [Authorize(Policy = "AdminOnly")] // changes billing state - system admins only (vaad-admin)
        [HttpPost("create")]
        public async Task<IActionResult> CreateSubscription([FromBody] CreateSubscriptionRequest request)
        {
            try
            {
                if (!await _context.Buildings.AnyAsync(b => b.BuildingID == request.BuildingId))
                {
                    return NotFound(new { success = false, message = "הבניין לא נמצא" });
                }

                // Check if subscription already exists
                var existingSubscription = await _context.Subscriptions
                    .FirstOrDefaultAsync(s => s.BuildingID == request.BuildingId);

                if (existingSubscription != null)
                {
                    return BadRequest(new { success = false, message = "לבניין זה כבר קיים מנוי" });
                }

                var subscription = new Subscription
                {
                    BuildingID = request.BuildingId,
                    TrialStartDate = DateTime.Now,
                    TrialEndDate = DateTime.Now.AddDays(Subscription.TrialDays),
                    SubscriptionStatus = "Trial",
                    MonthlyPrice = Subscription.DefaultMonthlyPrice,
                    CreatedDate = DateTime.Now
                };

                _context.Subscriptions.Add(subscription);
                await _context.SaveChangesAsync();

                return Ok(new { success = true, subscriptionId = subscription.SubscriptionID });
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine(ex);
                return StatusCode(500, new { success = false, message = "שגיאה ביצירת המנוי. אנא נסה שוב." });
            }
        }

        // Process payment
        [Authorize(Policy = "AdminOnly")] // changes billing state - system admins only (vaad-admin)
        [HttpPost("payment")]
        public async Task<IActionResult> ProcessPayment([FromBody] PaymentRequest request)
        {
            try
            {
                var subscription = await _context.Subscriptions
                    .FirstOrDefaultAsync(s => s.SubscriptionID == request.SubscriptionId);

                if (subscription == null)
                {
                    return NotFound(new { success = false, message = "המנוי לא נמצא" });
                }

                if (request.Amount <= 0 || request.Amount > 100000) return BadRequest(new { success = false, message = "סכום התשלום אינו תקין" });
                if (string.IsNullOrWhiteSpace(request.PaymentMethod)) return BadRequest(new { success = false, message = "יש לבחור אמצעי תשלום" });

                // Create payment app record
                var paymentApp = new PaymentApp
                {
                    BuildingID = subscription.BuildingID,
                    SubscriptionID = subscription.SubscriptionID,
                    Amount = request.Amount,
                    PaymentDate = DateTime.Now,
                    PaymentStatus = "Completed", // In real implementation, this would be set after payment gateway response
                    PaymentMethod = request.PaymentMethod,
                    TransactionID = Guid.NewGuid().ToString(), // In real implementation, this would come from payment gateway
                    CreatedDate = DateTime.Now
                };

                _context.PaymentApps.Add(paymentApp);

                // Update subscription
                subscription.LastPaymentDate = DateTime.Now;

                // FIXED: Use the NextPaymentDue from the request instead of hardcoding
                if (request.NextPaymentDue.HasValue && request.NextPaymentDue.Value > DateTime.Now)
                {
                    subscription.NextPaymentDue = request.NextPaymentDue.Value;
                }
                else
                {
                    // Fallback to 1 month from now if no valid date provided
                    subscription.NextPaymentDue = DateTime.Now.AddMonths(1);
                }

                // How far this payment pays, kept on the payment (admin month grid / billing overview)
                paymentApp.PaymentGatewayResponse = SubscriptionRules.PaidThroughMarker(subscription.NextPaymentDue.Value);

                subscription.SubscriptionStatus = "Active";
                subscription.LastUpdated = DateTime.Now;
                subscription.TrialStartDate = DateTime.MinValue;
                subscription.TrialEndDate = DateTime.MinValue;

                await _context.SaveChangesAsync();

                return Ok(new
                {
                    success = true,
                    paymentAppId = paymentApp.PaymentAppID,
                    message = "Payment processed successfully"
                });
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine(ex);
                return StatusCode(500, new { success = false, message = "שגיאה ברישום התשלום. אנא נסה שוב." });
            }
        }

        // Check if building access is allowed
        [Authorize]
        [HttpGet("check-access/{buildingId}")]
        public async Task<IActionResult> CheckBuildingAccess(int buildingId)
        {
            try
            {
                if (!await IsBuildingMemberAsync(buildingId)) return _access.Forbidden();

                var subscription = await _context.Subscriptions
                    .FirstOrDefaultAsync(s => s.BuildingID == buildingId);

                if (subscription == null)
                {
                    return Ok(new
                    {
                        success = true,
                        hasAccess = false,
                        reason = "No subscription found",
                        requiresPayment = true
                    });
                }

                var isLocked = IsSubscriptionLocked(subscription);
                var reason = GetLockReason(subscription);

                return Ok(new
                {
                    success = true,
                    hasAccess = !isLocked,
                    reason = reason,
                    requiresPayment = isLocked,
                    subscriptionStatus = subscription.SubscriptionStatus
                });
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { success = false, message = "Error checking building access" });
            }
        }

        // Update subscription status (for admin or automated processes)
        [Authorize(Policy = "AdminOnly")] // changes billing state - system admins only (vaad-admin)
        [HttpPut("update-status")]
        public async Task<IActionResult> UpdateSubscriptionStatus([FromBody] UpdateStatusRequest request)
        {
            try
            {
                var subscription = await _context.Subscriptions
                    .FirstOrDefaultAsync(s => s.SubscriptionID == request.SubscriptionId);

                if (subscription == null)
                {
                    return NotFound(new { success = false, message = "המנוי לא נמצא" });
                }

                if (string.IsNullOrWhiteSpace(request.Status)) return BadRequest(new { success = false, message = "יש לבחור סטטוס" });

                subscription.SubscriptionStatus = request.Status.Trim();
                subscription.LastUpdated = DateTime.Now;

                await _context.SaveChangesAsync();

                return Ok(new { success = true, message = "Subscription status updated" });
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { success = false, message = "שגיאה בעדכון סטטוס המנוי. אנא נסה שוב." });
            }
        }

        // Get payment history for a building
        [Authorize]
        [HttpGet("payments/{buildingId}")]
        public async Task<IActionResult> GetPaymentHistory(int buildingId)
        {
            try
            {
                if (!await IsBuildingMemberAsync(buildingId)) return _access.Forbidden();

                var paymentApps = await _context.PaymentApps
                    .Where(p => p.BuildingID == buildingId)
                    .OrderByDescending(p => p.PaymentDate)
                    .Select(p => new
                    {
                        paymentAppId = p.PaymentAppID,
                        amount = p.Amount,
                        paymentDate = p.PaymentDate,
                        paymentStatus = p.PaymentStatus,
                        paymentMethod = p.PaymentMethod,
                        transactionId = p.TransactionID
                    })
                    .ToListAsync();

                return Ok(new { success = true, payments = paymentApps });
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { success = false, message = "Error retrieving payment history" });
            }
        }

        /*
         * POST api/Subscription/admin/payment   [AdminOnly]
         * Body: { buildingId, amount, paymentMethod: BankTransfer | Cash | Check, paidThrough: "yyyy-MM-dd" }
         * Records a subscription payment taken by the system admin (vaad-admin "+ רישום תשלום") and brings the
         * subscription up to date: status Active, NextPaymentDue = paidThrough, LastPaymentDate = now - which also lifts
         * any block (SubscriptionRules.IsLocked). Creates the subscription when the building has none.
         * Separate from the vaad-facing flows (api/Payment/notify-bank-transfer, POST api/Subscription/payment).
         */
        [Authorize(Policy = "AdminOnly")]
        [HttpPost("admin/payment")]
        public async Task<IActionResult> RecordAdminPayment([FromBody] AdminPaymentRequest request)
        {
            try
            {
                if (request == null) return BadRequest(new { success = false, message = "חסרים פרטי תשלום" });
                if (request.Amount <= 0 || request.Amount > 100000) return BadRequest(new { success = false, message = "סכום התשלום אינו תקין" });
                if (string.IsNullOrWhiteSpace(request.PaymentMethod) || !AdminPaymentMethods.Contains(request.PaymentMethod))
                    return BadRequest(new { success = false, message = "אמצעי התשלום אינו תקין" });
                if (!request.PaidThrough.HasValue || request.PaidThrough.Value.Date <= DateTime.Today)
                    return BadRequest(new { success = false, message = "תוקף המנוי חייב להיות תאריך עתידי" });

                if (!await _context.Buildings.AnyAsync(b => b.BuildingID == request.BuildingId))
                    return NotFound(new { success = false, message = "הבניין לא נמצא" });

                var now = DateTime.Now;
                var paidThrough = request.PaidThrough.Value.Date;

                var subscription = await _context.Subscriptions
                    .Where(s => s.BuildingID == request.BuildingId)
                    .OrderByDescending(s => s.SubscriptionID)
                    .FirstOrDefaultAsync();

                if (subscription == null)
                {
                    subscription = new Subscription
                    {
                        BuildingID = request.BuildingId,
                        TrialStartDate = now,
                        TrialEndDate = now,
                        SubscriptionStatus = "Active",
                        MonthlyPrice = Subscription.DefaultMonthlyPrice,
                        CreatedDate = now
                    };
                    _context.Subscriptions.Add(subscription);
                    await _context.SaveChangesAsync();
                }

                var paymentApp = new PaymentApp
                {
                    BuildingID = request.BuildingId,
                    SubscriptionID = subscription.SubscriptionID,
                    Amount = request.Amount,
                    PaymentDate = now,
                    PaymentStatus = "Completed",
                    PaymentMethod = request.PaymentMethod,
                    TransactionID = "ADMIN-" + Guid.NewGuid().ToString("N"),
                    PaymentGatewayResponse = SubscriptionRules.PaidThroughMarker(paidThrough),
                    CreatedDate = now
                };
                _context.PaymentApps.Add(paymentApp);

                subscription.LastPaymentDate = now;
                subscription.NextPaymentDue = paidThrough;
                subscription.SubscriptionStatus = "Active";
                subscription.LastUpdated = now;

                await _context.SaveChangesAsync();

                return Ok(new
                {
                    success = true,
                    paymentAppId = paymentApp.PaymentAppID,
                    status = subscription.SubscriptionStatus,
                    nextPaymentDue = subscription.NextPaymentDue,
                    isLocked = SubscriptionRules.IsLocked(subscription, now)
                });
            }
            catch (Exception ex)
            {
                await _loggerService.LogErrorAsync("SubscriptionController", "RecordAdminPayment", ex, $"Building ID: {request?.BuildingId}");
                return StatusCode(500, new { success = false, message = "שגיאה ברישום התשלום" });
            }
        }

        /*
         * POST api/Subscription/{buildingId}/unblock   [AdminOnly]
         * Lifts a block by hand: SubscriptionStatus = "Active"; when NextPaymentDue is missing or already in the past,
         * NextPaymentDue = today + 30 days (SubscriptionRules.ManualUnblockDays). That gives the building 30 days to pay;
         * after them (+ the 7 grace days) the normal lock rule applies again. A building without a subscription gets an
         * Active one on the same terms. The coverage of the latest payment is pinned first, so moving NextPaymentDue
         * does not paint unpaid months as paid. The unblock is noted in Subscription.Notes.
         * The route value is named "id", not "buildingId", on purpose: BuildingAccessMiddleware (when enabled) answers
         * 402 to requests whose route carries the buildingId of a locked building - exactly the buildings this unblocks.
         */
        [Authorize(Policy = "AdminOnly")]
        [HttpPost("{id:int}/unblock")]
        public async Task<IActionResult> UnblockBuilding(int id)
        {
            try
            {
                if (!await _context.Buildings.AnyAsync(b => b.BuildingID == id))
                    return NotFound(new { success = false, message = "הבניין לא נמצא" });

                var now = DateTime.Now;
                var subscription = await _context.Subscriptions
                    .Where(s => s.BuildingID == id)
                    .OrderByDescending(s => s.SubscriptionID)
                    .FirstOrDefaultAsync();

                if (subscription == null)
                {
                    subscription = new Subscription
                    {
                        BuildingID = id,
                        TrialStartDate = now,
                        TrialEndDate = now,
                        MonthlyPrice = Subscription.DefaultMonthlyPrice,
                        CreatedDate = now
                    };
                    _context.Subscriptions.Add(subscription);
                }
                else if (!subscription.NextPaymentDue.HasValue || subscription.NextPaymentDue.Value < DateTime.Today)
                {
                    var latestPayment = await _context.PaymentApps
                        .Where(p => p.SubscriptionID == subscription.SubscriptionID && p.PaymentStatus == "Completed")
                        .OrderByDescending(p => p.PaymentDate)
                        .FirstOrDefaultAsync();
                    SubscriptionRules.FreezeLatestPaymentCoverage(subscription, latestPayment);
                }

                if (!subscription.NextPaymentDue.HasValue || subscription.NextPaymentDue.Value < DateTime.Today)
                {
                    subscription.NextPaymentDue = DateTime.Today.AddDays(SubscriptionRules.ManualUnblockDays);
                }

                subscription.SubscriptionStatus = "Active";
                subscription.LastUpdated = now;
                var adminId = User.FindFirst("userId")?.Value ?? "?";
                var note = $"[{now:yyyy-MM-dd HH:mm}] Manual unblock by admin (user {adminId}), access until {subscription.NextPaymentDue:yyyy-MM-dd}";
                subscription.Notes = string.IsNullOrEmpty(subscription.Notes) ? note : subscription.Notes + Environment.NewLine + note;

                await _context.SaveChangesAsync();

                return Ok(new
                {
                    success = true,
                    status = subscription.SubscriptionStatus,
                    nextPaymentDue = subscription.NextPaymentDue,
                    isLocked = SubscriptionRules.IsLocked(subscription, now)
                });
            }
            catch (Exception ex)
            {
                await _loggerService.LogErrorAsync("SubscriptionController", "UnblockBuilding", ex, $"Building ID: {id}");
                return StatusCode(500, new { success = false, message = "שגיאה בביטול החסימה" });
            }
        }

        // No credit-card support for now: bank transfer, cash or check only
        private static readonly HashSet<string> AdminPaymentMethods = new(StringComparer.Ordinal) { "BankTransfer", "Cash", "Check" };

        // Private helper methods
        // Same rule everywhere (SubscriptionRules in Services/SubscriptionService.cs)
        private bool IsSubscriptionLocked(Subscription subscription) => SubscriptionRules.IsLocked(subscription, DateTime.Now);

        private string GetLockReason(Subscription subscription)
        {
            if (subscription.SubscriptionStatus == "Trial" && DateTime.Now > subscription.TrialEndDate)
            {
                return "Trial period expired";
            }

            if (subscription.SubscriptionStatus == "Active" && subscription.NextPaymentDue.HasValue &&
                DateTime.Now > subscription.NextPaymentDue.Value.AddDays(7))
            {
                return "Payment overdue";
            }

            if (subscription.SubscriptionStatus == "Overdue")
            {
                return "Payment overdue";
            }

            if (subscription.SubscriptionStatus == "Suspended")
            {
                return "Subscription suspended";
            }

            return "Unknown reason";
        }

    }

    // Request/Response models
    public class CreateSubscriptionRequest
    {
        public int BuildingId { get; set; }
    }

    public class PaymentRequest
    {
        public int SubscriptionId { get; set; }
        public decimal Amount { get; set; }
        public string PaymentMethod { get; set; }
        public DateTime? NextPaymentDue { get; set; } // ADDED: This was missing!
    }

    public class AdminPaymentRequest
    {
        public int BuildingId { get; set; }
        public decimal Amount { get; set; }
        public string PaymentMethod { get; set; } = string.Empty;
        public DateTime? PaidThrough { get; set; }
    }

    public class UpdateStatusRequest
    {
        public int SubscriptionId { get; set; }
        public string Status { get; set; }
    }
}