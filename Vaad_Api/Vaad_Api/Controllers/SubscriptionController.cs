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

        public SubscriptionController(ApplicationDbContext context, ISubscriptionService subscriptionService, ILoggerService loggerService)
        {
            _context = context;
            _subscriptionService = subscriptionService;
            _loggerService = loggerService;
        }

        // Get subscription status for a building
        [HttpGet("building/{buildingId}")]
        public async Task<IActionResult> GetBuildingSubscription(int buildingId)
        {
            try
            {
                var subscription = await _context.Subscriptions
                    .FirstOrDefaultAsync(s => s.BuildingID == buildingId);

                if (subscription == null)
                {
                    return NotFound(new { success = false, message = "Subscription not found" });
                }

                var daysRemaining = 0;
                var isTrialActive = false;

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
                        monthlyPrice = subscription.MonthlyPrice,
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
        [HttpPost("create")]
        public async Task<IActionResult> CreateSubscription([FromBody] CreateSubscriptionRequest request)
        {
            try
            {
                // Check if subscription already exists
                var existingSubscription = await _context.Subscriptions
                    .FirstOrDefaultAsync(s => s.BuildingID == request.BuildingId);

                if (existingSubscription != null)
                {
                    return BadRequest(new { success = false, message = "Subscription already exists for this building" });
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
                return StatusCode(500, new { success = false, message = "Error creating subscription: " + ex.Message });
            }
        }

        // Process payment
        [HttpPost("payment")]
        public async Task<IActionResult> ProcessPayment([FromBody] PaymentRequest request)
        {
            try
            {
                var subscription = await _context.Subscriptions
                    .FirstOrDefaultAsync(s => s.SubscriptionID == request.SubscriptionId);

                if (subscription == null)
                {
                    return NotFound(new { success = false, message = "Subscription not found" });
                }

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
                return StatusCode(500, new { success = false, message = "Error processing payment: " + ex.Message });
            }
        }

        // Check if building access is allowed
        [HttpGet("check-access/{buildingId}")]
        public async Task<IActionResult> CheckBuildingAccess(int buildingId)
        {
            try
            {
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
        [HttpPut("update-status")]
        public async Task<IActionResult> UpdateSubscriptionStatus([FromBody] UpdateStatusRequest request)
        {
            try
            {
                var subscription = await _context.Subscriptions
                    .FirstOrDefaultAsync(s => s.SubscriptionID == request.SubscriptionId);

                if (subscription == null)
                {
                    return NotFound(new { success = false, message = "Subscription not found" });
                }

                subscription.SubscriptionStatus = request.Status;
                subscription.LastUpdated = DateTime.Now;

                await _context.SaveChangesAsync();

                return Ok(new { success = true, message = "Subscription status updated" });
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { success = false, message = "Error updating subscription status" });
            }
        }

        // Get payment history for a building
        [HttpGet("payments/{buildingId}")]
        public async Task<IActionResult> GetPaymentHistory(int buildingId)
        {
            try
            {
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

        // Private helper methods
        private bool IsSubscriptionLocked(Subscription subscription)
        {
            if (subscription.SubscriptionStatus == "Trial")
            {
                return DateTime.Now > subscription.TrialEndDate;
            }

            if (subscription.SubscriptionStatus == "Active")
            {
                return subscription.NextPaymentDue.HasValue && DateTime.Now > subscription.NextPaymentDue.Value.AddDays(7); // 7 days grace period
            }

            return subscription.SubscriptionStatus == "Overdue" || subscription.SubscriptionStatus == "Suspended";
        }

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

    public class UpdateStatusRequest
    {
        public int SubscriptionId { get; set; }
        public string Status { get; set; }
    }
}