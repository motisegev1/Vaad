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
                               s.NextPaymentDue.Value < DateTime.Now.AddDays(-7)) // 7 days past due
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

        private bool IsSubscriptionLocked(Subscription subscription)
        {
            if (subscription.SubscriptionStatus == "Trial")
            {
                return DateTime.Now > subscription.TrialEndDate;
            }

            if (subscription.SubscriptionStatus == "Active")
            {
                return subscription.NextPaymentDue.HasValue &&
                       DateTime.Now > subscription.NextPaymentDue.Value.AddDays(7);
            }

            return subscription.SubscriptionStatus == "Overdue" ||
                   subscription.SubscriptionStatus == "Suspended";
        }

    }
}