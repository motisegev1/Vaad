using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using VaadReact.Server.Data;
using VaadReact.Server.Models;

namespace Vaad_Api.Services
{
    public interface ISubscriptionService
    {
        Task<bool> CreateBuildingSubscription(int buildingId);
        Task<bool> CheckBuildingAccess(int buildingId);
        Task<Subscription?> GetBuildingSubscription(int buildingId);
        Task UpdateTrialStatusesAsync();
        Task UpdateOverdueStatusesAsync();
    }

    public class SubscriptionService : ISubscriptionService
    {
        private readonly ApplicationDbContext _context;

        public SubscriptionService(ApplicationDbContext context)
        {
            _context = context;
        }

        public async Task<bool> CreateBuildingSubscription(int buildingId)
        {
            try
            {
                // Check if subscription already exists
                var existing = await _context.Subscriptions
                    .FirstOrDefaultAsync(s => s.BuildingID == buildingId);

                if (existing != null)
                {
                    return true; // Already exists
                }

                var subscription = new Subscription
                {
                    BuildingID = buildingId,
                    TrialStartDate = DateTime.Now,
                    TrialEndDate = DateTime.Now.AddDays(Subscription.TrialDays),
                    SubscriptionStatus = "Trial",
                    MonthlyPrice = Subscription.DefaultMonthlyPrice,
                    CreatedDate = DateTime.Now
                };

                _context.Subscriptions.Add(subscription);
                await _context.SaveChangesAsync();

                return true;
            }
            catch (Exception ex)
            {
                Console.WriteLine($"Error creating subscription for building {buildingId}: {ex.Message}");
                Console.WriteLine($"Stack trace: {ex.StackTrace}");
                if (ex.InnerException != null)
                {
                    Console.WriteLine($"Inner exception: {ex.InnerException.Message}");
                }
                return false;
            }
        }

        public async Task<bool> CheckBuildingAccess(int buildingId)
        {
            try
            {
                var subscription = await _context.Subscriptions
                    .FirstOrDefaultAsync(s => s.BuildingID == buildingId);

                if (subscription == null)
                {
                    return false;
                }

                return !IsSubscriptionLocked(subscription);
            }
            catch
            {
                return false;
            }
        }

        public async Task<Subscription?> GetBuildingSubscription(int buildingId)
        {
            return await _context.Subscriptions
                .FirstOrDefaultAsync(s => s.BuildingID == buildingId);
        }

        // Background service method to update trial statuses
        public async Task UpdateTrialStatusesAsync()
        {
            try
            {
                var expiredTrials = await _context.Subscriptions
                    .Where(s => s.SubscriptionStatus == "Trial" && s.TrialEndDate < DateTime.Now)
                    .ToListAsync();

                foreach (var subscription in expiredTrials)
                {
                    subscription.SubscriptionStatus = "Overdue";
                    subscription.LastUpdated = DateTime.Now;
                }

                if (expiredTrials.Any())
                {
                    await _context.SaveChangesAsync();
                    Console.WriteLine($"Updated {expiredTrials.Count} expired trial subscriptions");
                }
            }
            catch (Exception ex)
            {
                Console.WriteLine($"Error updating trial statuses: {ex.Message}");
            }
        }

        // Background service method to update overdue statuses
        public async Task UpdateOverdueStatusesAsync()
        {
            try
            {
                var overdueSubscriptions = await _context.Subscriptions
                    .Where(s => s.SubscriptionStatus == "Active" &&
                               s.NextPaymentDue.HasValue &&
                               s.NextPaymentDue.Value.AddDays(SubscriptionRules.GraceDays) <= DateTime.Now)
                    .ToListAsync();

                foreach (var subscription in overdueSubscriptions)
                {
                    subscription.SubscriptionStatus = "Overdue";
                    subscription.LastUpdated = DateTime.Now;
                }

                if (overdueSubscriptions.Any())
                {
                    await _context.SaveChangesAsync();
                    Console.WriteLine($"Updated {overdueSubscriptions.Count} overdue subscriptions");
                }
            }
            catch (Exception ex)
            {
                Console.WriteLine($"Error updating overdue statuses: {ex.Message}");
            }
        }

        private bool IsSubscriptionLocked(Subscription subscription) => SubscriptionRules.IsLocked(subscription, DateTime.Now);

    }

    /*
     * Billing rules of a building - the ONE place that decides "is it paid / is it blocked".
     * Used by SubscriptionService, SubscriptionController (lock + admin payment + unblock) and
     * BuildingPaymentController (admin dashboard + billing overview), so month cells, the current-month status,
     * the dashboard counts and the blocked banner in vaad-admin all come from the same computation.
     * BuildingAccessMiddleware keeps its own copy of IsLocked (same rule).
     */
    public static class SubscriptionRules
    {
        /// <summary>Days after NextPaymentDue before an Active subscription is locked. 0 = locked as soon as the paid period ends.</summary>
        public const int GraceDays = 0;

        /// <summary>Days of access a manual unblock grants when NextPaymentDue is missing or already past.</summary>
        public const int ManualUnblockDays = 30;

        private const string PaidThroughKey = "bildiPaidThrough";

        /// <summary>
        /// Locked = Trial past TrialEndDate, Active from NextPaymentDue (+ GraceDays) on, or status Overdue/Suspended.
        /// No subscription at all = locked (same as check-access and the middleware).
        /// </summary>
        public static bool IsLocked(Subscription? subscription, DateTime now)
        {
            if (subscription == null) return true;

            if (subscription.SubscriptionStatus == "Trial")
            {
                return now > subscription.TrialEndDate;
            }

            if (subscription.SubscriptionStatus == "Active")
            {
                return subscription.NextPaymentDue.HasValue && now >= subscription.NextPaymentDue.Value.AddDays(GraceDays);
            }

            return subscription.SubscriptionStatus == "Overdue" || subscription.SubscriptionStatus == "Suspended";
        }

        public static DateTime MonthStart(DateTime date) => new DateTime(date.Year, date.Month, 1);

        /// <summary>
        /// How far a subscription payment pays is stored on the payment itself (PaymentApp.PaymentGatewayResponse),
        /// so later changes to Subscription.NextPaymentDue (manual unblock, newer payments) don't repaint old months.
        /// </summary>
        public static string PaidThroughMarker(DateTime paidThrough) =>
            JsonSerializer.Serialize(new Dictionary<string, string> { [PaidThroughKey] = paidThrough.ToString("yyyy-MM-dd") });

        public static DateTime? ReadPaidThrough(string? gatewayResponse)
        {
            if (string.IsNullOrWhiteSpace(gatewayResponse) || !gatewayResponse.Contains(PaidThroughKey)) return null;
            try
            {
                using var doc = JsonDocument.Parse(gatewayResponse);
                if (doc.RootElement.ValueKind == JsonValueKind.Object &&
                    doc.RootElement.TryGetProperty(PaidThroughKey, out var value) &&
                    DateTime.TryParse(value.GetString(), out var date))
                {
                    return date;
                }
            }
            catch (JsonException)
            {
                // not ours
            }
            return null;
        }

        /// <summary>
        /// Before NextPaymentDue is moved by something that is not a payment (manual unblock, manual month payment),
        /// pin the latest payment's coverage to the current NextPaymentDue (only when the payment has no marker yet
        /// and no gateway data).
        /// </summary>
        public static void FreezeLatestPaymentCoverage(Subscription subscription, PaymentApp? latestPayment)
        {
            if (latestPayment == null || !string.IsNullOrWhiteSpace(latestPayment.PaymentGatewayResponse)) return;
            if (subscription.NextPaymentDue.HasValue && subscription.NextPaymentDue.Value > latestPayment.PaymentDate)
            {
                latestPayment.PaymentGatewayResponse = PaidThroughMarker(subscription.NextPaymentDue.Value);
            }
        }

        /// <summary>
        /// A manual month payment (BuildingPayments) counts as paying that month: extend NextPaymentDue to the end of the
        /// month when it is later, and reactivate an Overdue / Trial subscription that is current again.
        /// Returns true when the subscription changed.
        /// </summary>
        public static bool ApplyManualMonthPayment(Subscription subscription, PaymentApp? latestPayment, int year, int month, DateTime now)
        {
            if (month < 1 || month > 12) return false;
            var monthEnd = new DateTime(year, month, 1).AddMonths(1);
            var changed = false;

            if (!subscription.NextPaymentDue.HasValue || monthEnd > subscription.NextPaymentDue.Value)
            {
                FreezeLatestPaymentCoverage(subscription, latestPayment);
                subscription.NextPaymentDue = monthEnd;
                changed = true;
            }

            if ((subscription.SubscriptionStatus == "Overdue" || subscription.SubscriptionStatus == "Trial") &&
                subscription.NextPaymentDue.Value.AddDays(GraceDays) > now)
            {
                subscription.SubscriptionStatus = "Active";
                changed = true;
            }

            if (changed) subscription.LastUpdated = now;
            return changed;
        }
    }

    public sealed record BillingPaymentFact(DateTime PaymentDate, decimal Amount, string? Status, DateTime? PaidThrough);

    public sealed record BillingManualFact(int Year, int Month, decimal Money);

    public sealed class BuildingBillingState
    {
        /// <summary>paid | trial | grace | unpaid | blocked (blocked wins over everything else).</summary>
        public string CurrentStatus { get; init; } = "unpaid";
        public bool IsLocked { get; init; }
        /// <summary>Latest date any payment covers (exclusive), null when nothing was ever paid.</summary>
        public DateTime? PaidThrough { get; init; }
        /// <summary>12 cells of the requested year: paid | trial | unpaid | upcoming | none. The current month = CurrentStatus.</summary>
        public string[] Months { get; init; } = new string[12];
        /// <summary>Money received in each month of the requested year (subscription payments + manual month payments).</summary>
        public decimal[] MonthAmounts { get; init; } = new decimal[12];
        /// <summary>Money received in the current calendar month.</summary>
        public decimal PaidThisMonth { get; init; }
    }

    public static class BillingStatusCalculator
    {
        /*
         * Coverage spans:
         *   - a completed subscription payment covers [its month, PaidThrough) when the payment carries a PaidThrough marker;
         *     otherwise (older payments) the latest one runs to Subscription.NextPaymentDue and earlier ones to the month
         *     of the next payment (the old payment-history behaviour);
         *   - a manual month payment covers its calendar month.
         * Current status: blocked (SubscriptionRules.IsLocked) > paid (today is covered) > trial > grace (Active, past
         * NextPaymentDue but inside the grace days) > unpaid.
         */
        public static bool IsCompleted(string? status) => string.IsNullOrEmpty(status) || status == "Completed";

        /// <summary>
        /// The coverage span of each completed subscription payment, for payments already ordered by date (see the rules
        /// above). Also shown as the payment's period in the admin payment history.
        /// </summary>
        public static IEnumerable<(DateTime Start, DateTime End)> PaymentSpans(Subscription? subscription, IReadOnlyList<BillingPaymentFact> completedByDate)
        {
            for (var i = 0; i < completedByDate.Count; i++)
            {
                var payment = completedByDate[i];
                var start = SubscriptionRules.MonthStart(payment.PaymentDate);
                DateTime end;
                if (payment.PaidThrough.HasValue)
                {
                    end = payment.PaidThrough.Value;
                }
                else if (i == completedByDate.Count - 1)
                {
                    end = subscription?.NextPaymentDue is DateTime due && due > payment.PaymentDate ? due : start.AddMonths(1);
                }
                else
                {
                    var nextStart = SubscriptionRules.MonthStart(completedByDate[i + 1].PaymentDate);
                    end = nextStart > start ? nextStart : start.AddMonths(1);
                }
                yield return (start, end > start ? end : start.AddMonths(1));
            }
        }

        public static BuildingBillingState Compute(
            Subscription? subscription,
            DateTime? buildingCreated,
            IEnumerable<BillingPaymentFact> payments,
            IEnumerable<BillingManualFact> manualPayments,
            int year,
            DateTime now)
        {
            var completed = payments
                .Where(p => IsCompleted(p.Status))
                .OrderBy(p => p.PaymentDate)
                .ToList();
            var manual = manualPayments.Where(m => m.Month >= 1 && m.Month <= 12).ToList();

            var spans = PaymentSpans(subscription, completed).ToList();
            foreach (var m in manual)
            {
                var start = new DateTime(m.Year, m.Month, 1);
                spans.Add((start, start.AddMonths(1)));
            }

            bool Overlaps(DateTime from, DateTime to) => spans.Any(s => s.Start < to && s.End > from);

            var isLocked = SubscriptionRules.IsLocked(subscription, now);
            var coveredNow = spans.Any(s => s.Start <= now && now < s.End);

            string current;
            if (isLocked) current = "blocked";
            else if (coveredNow) current = "paid";
            else if (subscription?.SubscriptionStatus == "Trial") current = "trial";
            else if (subscription?.SubscriptionStatus == "Active" && subscription.NextPaymentDue is DateTime nextDue && now >= nextDue) current = "grace";
            else current = "unpaid";

            // Trial window (ProcessPayment used to wipe the trial dates: fall back to the subscription's first TrialDays)
            DateTime? trialStart = null, trialEnd = null;
            if (subscription != null)
            {
                if (subscription.TrialStartDate.Year > 2000 && subscription.TrialEndDate > subscription.TrialStartDate)
                {
                    trialStart = subscription.TrialStartDate;
                    trialEnd = subscription.TrialEndDate;
                }
                else if (subscription.CreatedDate.Year > 2000)
                {
                    trialStart = subscription.CreatedDate;
                    trialEnd = subscription.CreatedDate.AddDays(Subscription.TrialDays);
                }
            }

            // Months before the building / subscription existed are "none"
            var serviceStart = new[] { buildingCreated, subscription?.CreatedDate, trialStart }
                .Where(d => d.HasValue && d.Value.Year > 2000)
                .Select(d => d!.Value)
                .DefaultIfEmpty(DateTime.MinValue)
                .Min();

            var months = new string[12];
            var amounts = new decimal[12];
            for (var month = 1; month <= 12; month++)
            {
                var monthStart = new DateTime(year, month, 1);
                var monthEnd = monthStart.AddMonths(1);

                amounts[month - 1] =
                    completed.Where(p => p.PaymentDate >= monthStart && p.PaymentDate < monthEnd).Sum(p => p.Amount) +
                    manual.Where(m => m.Year == year && m.Month == month).Sum(m => m.Money);

                string cell;
                if (year == now.Year && month == now.Month)
                {
                    cell = current == "paid" ? "paid" : current == "trial" ? "trial" : "unpaid";
                }
                else if (monthStart > now)
                {
                    cell = Overlaps(monthStart, monthEnd) ? "paid" : "upcoming";
                }
                else if (Overlaps(monthStart, monthEnd))
                {
                    cell = "paid";
                }
                else if (serviceStart != DateTime.MinValue && monthEnd <= serviceStart)
                {
                    cell = "none";
                }
                else if (trialStart.HasValue && trialStart.Value < monthEnd && trialEnd!.Value > monthStart)
                {
                    cell = "trial";
                }
                else
                {
                    cell = "unpaid";
                }
                months[month - 1] = cell;
            }

            var thisMonthStart = SubscriptionRules.MonthStart(now);
            var thisMonthEnd = thisMonthStart.AddMonths(1);
            var paidThisMonth =
                completed.Where(p => p.PaymentDate >= thisMonthStart && p.PaymentDate < thisMonthEnd).Sum(p => p.Amount) +
                manual.Where(m => m.Year == now.Year && m.Month == now.Month).Sum(m => m.Money);

            return new BuildingBillingState
            {
                CurrentStatus = current,
                IsLocked = isLocked,
                PaidThrough = spans.Count > 0 ? spans.Max(s => s.End) : null,
                Months = months,
                MonthAmounts = amounts,
                PaidThisMonth = paidThisMonth,
            };
        }
    }
}
