using Microsoft.EntityFrameworkCore;

namespace Vaad_Api.Services
{
    public class SubscriptionBackgroundService : BackgroundService
    {
        private readonly IServiceScopeFactory _scopeFactory;
        private readonly ILogger<SubscriptionBackgroundService> _logger;

        public SubscriptionBackgroundService(IServiceScopeFactory scopeFactory,
                                           ILogger<SubscriptionBackgroundService> logger)
        {
            _scopeFactory = scopeFactory;
            _logger = logger;
        }

        protected override async Task ExecuteAsync(CancellationToken stoppingToken)
        {
            while (!stoppingToken.IsCancellationRequested)
            {
                try
                {
                    using var scope = _scopeFactory.CreateScope();
                    var subscriptionService = scope.ServiceProvider.GetRequiredService<ISubscriptionService>();

                    // Update expired trials and overdue payments
                    await subscriptionService.UpdateTrialStatusesAsync();
                    await subscriptionService.UpdateOverdueStatusesAsync();

                    _logger.LogInformation("Subscription status update completed at: {time}", DateTimeOffset.Now);
                }
                catch (Exception ex)
                {
                    _logger.LogError(ex, "Error occurred during subscription status update");
                }

                // Run every hour
                await Task.Delay(TimeSpan.FromHours(1), stoppingToken);
            }
        }
    }
}