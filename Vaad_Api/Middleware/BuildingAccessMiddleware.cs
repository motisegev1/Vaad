using Microsoft.EntityFrameworkCore;
using System.Security.Claims;
using VaadReact.Server.Data;
using VaadReact.Server.Models;

namespace Vaad_Api.Middleware
{
    public class BuildingAccessMiddleware
    {
        private readonly RequestDelegate _next;
        private readonly IServiceScopeFactory _scopeFactory;

        public BuildingAccessMiddleware(RequestDelegate next, IServiceScopeFactory scopeFactory)
        {
            _next = next;
            _scopeFactory = scopeFactory;
        }

        public async Task InvokeAsync(HttpContext context)
        {
            // Only check building access for authenticated API requests
            if (context.Request.Path.StartsWithSegments("/api") &&
                context.User.Identity.IsAuthenticated)
            {
                var buildingId = GetBuildingIdFromContext(context);

                if (buildingId.HasValue)
                {
                    using var scope = _scopeFactory.CreateScope();
                    var dbContext = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();

                    var hasAccess = await CheckBuildingAccess(dbContext, buildingId.Value);

                    if (!hasAccess)
                    {
                        context.Response.StatusCode = 402; // Payment Required
                        await context.Response.WriteAsync("Building access is locked due to subscription issues. Please update your payment information.");
                        return;
                    }
                }
            }

            await _next(context);
        }

        private int? GetBuildingIdFromContext(HttpContext context)
        {
            // Try to get building ID from route values
            if (context.Request.RouteValues.TryGetValue("buildingId", out var routeBuildingId))
            {
                if (int.TryParse(routeBuildingId?.ToString(), out int parsedRouteId))
                {
                    return parsedRouteId;
                }
            }

            // Try to get building ID from query parameters
            if (context.Request.Query.TryGetValue("buildingId", out var queryBuildingId))
            {
                if (int.TryParse(queryBuildingId.FirstOrDefault(), out int parsedQueryId))
                {
                    return parsedQueryId;
                }
            }

            // Try to get building ID from JWT claims
            var buildingIdClaim = context.User.FindFirst("buildingId")?.Value;
            if (!string.IsNullOrEmpty(buildingIdClaim) && int.TryParse(buildingIdClaim, out int claimBuildingId))
            {
                return claimBuildingId;
            }

            return null;
        }

        private async Task<bool> CheckBuildingAccess(ApplicationDbContext context, int buildingId)
        {
            try
            {
                var subscription = await context.Subscriptions
                    .FirstOrDefaultAsync(s => s.BuildingID == buildingId);

                if (subscription == null)
                {
                    return false; // No subscription = no access
                }

                return !IsSubscriptionLocked(subscription);
            }
            catch
            {
                return false; // If there's an error, deny access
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
                       DateTime.Now > subscription.NextPaymentDue.Value.AddDays(7); // 7 days grace period
            }

            return subscription.SubscriptionStatus == "Overdue" ||
                   subscription.SubscriptionStatus == "Suspended";
        }
    }

    // Extension method to register the middleware
    public static class BuildingAccessMiddlewareExtensions
    {
        public static IApplicationBuilder UseBuildingAccessControl(this IApplicationBuilder builder)
        {
            return builder.UseMiddleware<BuildingAccessMiddleware>();
        }
    }
}