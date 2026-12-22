using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using VaadReact.Server.Data;
using Vaad_Api.Services;

namespace Vaad_Api.Middleware
{
    /*
     * Hard paywall: while a building's subscription is locked (SubscriptionRules.IsLocked - trial over, payment more
     * than GraceDays late, Overdue / Suspended), its data can be neither read nor changed through the API.
     *
     *   - A request that names a building (route or query "buildingId") is blocked when that building is locked.
     *   - A request that names none (ids in the body, apartment / expense ids...) is blocked when every building
     *     the user belongs to is locked.
     *   - Blocked = 402 with { code: "subscription_locked" }; the client then shows the lock screen.
     *
     * Always open: sign-in / token refresh (api/Auth), the subscription & payment-report endpoints (api/Subscription), help requests (api/Issue),
     * the tenant portal (tenants don't pay the subscription), site analytics, public share links, and system admins.
     * A building without a subscription row is not locked here (legacy buildings keep working).
     * Lock states are cached for CacheSeconds, so an approved payment opens access within that time.
     */
    public class BuildingAccessMiddleware
    {
        public const string LockedCode = "subscription_locked";
        private const int CacheSeconds = 30;

        private static readonly string[] OpenPrefixes =
        {
            "/api/auth",
            "/api/subscription",
            "/api/issue", // help requests stay open, also for a locked building
            "/api/tenantauth",
            "/api/tenantportal",
            "/api/siteanalytics",
            "/api/externaldashboard",
            "/api/externaltask",
        };

        private readonly RequestDelegate _next;

        public BuildingAccessMiddleware(RequestDelegate next)
        {
            _next = next;
        }

        public async Task InvokeAsync(HttpContext context, ApplicationDbContext db, IMemoryCache cache)
        {
            if (!await IsBlockedAsync(context, db, cache))
            {
                await _next(context);
                return;
            }

            context.Response.StatusCode = StatusCodes.Status402PaymentRequired;
            await context.Response.WriteAsJsonAsync(new
            {
                success = false,
                code = LockedCode,
                message = "הגישה למערכת חסומה עד להסדרת תשלום המנוי"
            });
        }

        private static async Task<bool> IsBlockedAsync(HttpContext context, ApplicationDbContext db, IMemoryCache cache)
        {
            var path = context.Request.Path;
            if (!path.StartsWithSegments("/api") || context.User?.Identity?.IsAuthenticated != true) return false;
            if (HttpMethods.IsOptions(context.Request.Method)) return false;
            if (OpenPrefixes.Any(p => path.StartsWithSegments(p, StringComparison.OrdinalIgnoreCase))) return false;
            if (context.User.FindFirst("isAdmin")?.Value == "true") return false;

            try
            {
                var buildingId = BuildingIdFromRequest(context);
                if (buildingId.HasValue)
                {
                    return await IsBuildingLockedAsync(db, cache, buildingId.Value);
                }

                // No building named: block only when every building of the user is locked
                if (!int.TryParse(context.User.FindFirst("userId")?.Value, out var userId)) return false;
                var buildingIds = await cache.GetOrCreateAsync($"paywall:user:{userId}", entry =>
                {
                    entry.AbsoluteExpirationRelativeToNow = TimeSpan.FromSeconds(CacheSeconds);
                    return db.UserBuildings.AsNoTracking()
                        .Where(ub => ub.UserID == userId && ub.IsActive)
                        .Select(ub => ub.BuildingID)
                        .Distinct()
                        .ToListAsync();
                }) ?? new List<int>();
                if (buildingIds.Count == 0) return false;

                foreach (var id in buildingIds)
                {
                    if (!await IsBuildingLockedAsync(db, cache, id)) return false;
                }
                return true;
            }
            catch
            {
                // A failed check must not take the whole system down; the client guard still shows the lock screen
                return false;
            }
        }

        private static async Task<bool> IsBuildingLockedAsync(ApplicationDbContext db, IMemoryCache cache, int buildingId)
        {
            return await cache.GetOrCreateAsync($"paywall:building:{buildingId}", async entry =>
            {
                entry.AbsoluteExpirationRelativeToNow = TimeSpan.FromSeconds(CacheSeconds);
                var subscription = await db.Subscriptions.AsNoTracking()
                    .FirstOrDefaultAsync(s => s.BuildingID == buildingId);
                return subscription != null && SubscriptionRules.IsLocked(subscription, DateTime.Now);
            });
        }

        private static int? BuildingIdFromRequest(HttpContext context)
        {
            if (context.Request.RouteValues.TryGetValue("buildingId", out var routeValue) &&
                int.TryParse(routeValue?.ToString(), out var routeId))
            {
                return routeId;
            }

            if (context.Request.Query.TryGetValue("buildingId", out var queryValue) &&
                int.TryParse(queryValue.FirstOrDefault(), out var queryId))
            {
                return queryId;
            }

            return null;
        }
    }

    public static class BuildingAccessMiddlewareExtensions
    {
        public static IApplicationBuilder UseBuildingAccessControl(this IApplicationBuilder builder)
        {
            return builder.UseMiddleware<BuildingAccessMiddleware>();
        }
    }
}
