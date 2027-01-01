using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using VaadReact.Server.Data;
using Vaad_Api.Services;

namespace Vaad_Api.Middleware
{
    /*
     * Hard paywall: while a building's subscription is locked (SubscriptionRules.IsLocked - trial over, payment past
     * its due date, Overdue / Suspended), its data can be neither read nor changed through the API, by any user.
     *
     *   - A request that names a building (route or query "buildingId") is blocked when that building is locked.
     *   - A request that names none (ids in the body, apartment / expense ids...) is blocked when every building
     *     the user belongs to is locked. For a user who also has a paid building, the controllers' access checks refuse
     *     the locked one (SubscriptionLock.IsLockedForRequestAsync) and that answer goes out as 402 too.
     *   - A tenant (tenant portal) is blocked while the building of the apartment in the request is locked.
     *   - Public links (lobby dashboard token, external task link) carry no user: BuildingAccessService.CanReadBuildingAsync,
     *     ExternalDashboardController and ExternalTaskController refuse them while the link's building is locked.
     *   - Blocked = 402 with { code: "subscription_locked" }; the client then shows the lock screen.
     *
     * Always open: sign-in / token refresh (api/Auth), the subscription & payment-report endpoints (api/Subscription), help requests (api/Issue),
     * site analytics, receipt download links, and system admins (Admin:Emails).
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
                // A controller's access check refused a locked building: 402, so the client shows the lock screen
                context.Response.OnStarting(() =>
                {
                    if (SubscriptionLock.WasRefused(context) && context.Response.StatusCode == StatusCodes.Status403Forbidden)
                        context.Response.StatusCode = StatusCodes.Status402PaymentRequired;
                    return Task.CompletedTask;
                });
                await _next(context);
                return;
            }

            context.Response.StatusCode = StatusCodes.Status402PaymentRequired;
            await context.Response.WriteAsJsonAsync(new
            {
                success = false,
                code = LockedCode,
                message = context.User.HasClaim(TenantAuth.PortalClaim, TenantAuth.PortalValue)
                    ? SubscriptionLock.TenantMessage
                    : SubscriptionLock.Message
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
                if (context.User.HasClaim(TenantAuth.PortalClaim, TenantAuth.PortalValue))
                {
                    return await IsTenantBlockedAsync(context, db, cache);
                }

                var buildingId = BuildingIdFromRequest(context);
                if (buildingId.HasValue)
                {
                    return await SubscriptionLock.IsBuildingLockedAsync(db, cache, buildingId.Value);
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
                    if (!await SubscriptionLock.IsBuildingLockedAsync(db, cache, id)) return false;
                }
                return true;
            }
            catch
            {
                // A failed check must not take the whole system down; the client guard still shows the lock screen
                return false;
            }
        }

        // The apartment the tenant endpoints work on: ?apartmentId=, else the one in the token
        private static async Task<bool> IsTenantBlockedAsync(HttpContext context, ApplicationDbContext db, IMemoryCache cache)
        {
            var requested = context.Request.Query["apartmentId"].FirstOrDefault();
            if (!int.TryParse(requested, out var apartmentId) &&
                !int.TryParse(context.User.FindFirst("apartmentId")?.Value, out apartmentId)) return false;

            var buildingId = await db.Apartments.AsNoTracking()
                .Where(a => a.ApartmentID == apartmentId)
                .Select(a => (int?)a.BuildingID)
                .FirstOrDefaultAsync();
            return buildingId.HasValue && await SubscriptionLock.IsBuildingLockedAsync(db, cache, buildingId.Value);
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

    /// <summary>Is a building locked for non-payment - shared by the middleware and the controllers' access checks.</summary>
    public static class SubscriptionLock
    {
        public const string Message = "תוקף המנוי פג. יש לחדש את התשלום כדי להמשיך להשתמש במערכת.";
        public const string TenantMessage = "הגישה לפורטל חסומה כי תוקף המנוי של הבניין פג. יש לפנות לוועד הבית לחידוש התשלום.";

        public const string PublicMessage = "הקישור אינו זמין כי תוקף המנוי של הבניין פג. יש לפנות לוועד הבית לחידוש התשלום.";

        private const int CacheSeconds = 30;
        private const string RefusedKey = "paywall:refused";

        /// <summary>A building without a subscription row is not locked (legacy buildings).</summary>
        public static async Task<bool> IsBuildingLockedAsync(ApplicationDbContext db, IMemoryCache cache, int buildingId)
        {
            return await cache.GetOrCreateAsync($"paywall:building:{buildingId}", async entry =>
            {
                entry.AbsoluteExpirationRelativeToNow = TimeSpan.FromSeconds(CacheSeconds);
                var subscription = await db.Subscriptions.AsNoTracking()
                    .FirstOrDefaultAsync(s => s.BuildingID == buildingId);
                return subscription != null && SubscriptionRules.IsLocked(subscription, DateTime.Now);
            });
        }

        /// <summary>For an access check that already let system admins through: true = refuse this building.</summary>
        public static async Task<bool> IsLockedForRequestAsync(HttpContext context, int buildingId)
        {
            var services = context.RequestServices;
            var locked = await IsBuildingLockedAsync(
                services.GetRequiredService<ApplicationDbContext>(), services.GetRequiredService<IMemoryCache>(), buildingId);
            if (locked) context.Items[RefusedKey] = true;
            return locked;
        }

        /// <summary>For a public link (no signed-in user needed): the 402 to answer with, or null when the building is open.</summary>
        public static async Task<Microsoft.AspNetCore.Mvc.ObjectResult?> RefusePublicLinkAsync(HttpContext context, int buildingId)
        {
            if (context.User?.FindFirst("isAdmin")?.Value == "true" || !await IsLockedForRequestAsync(context, buildingId)) return null;
            return new(new { success = false, code = BuildingAccessMiddleware.LockedCode, message = PublicMessage })
            {
                StatusCode = StatusCodes.Status402PaymentRequired
            };
        }

        public static bool WasRefused(HttpContext context) => context.Items.ContainsKey(RefusedKey);
    }

    public static class BuildingAccessMiddlewareExtensions
    {
        public static IApplicationBuilder UseBuildingAccessControl(this IApplicationBuilder builder)
        {
            return builder.UseMiddleware<BuildingAccessMiddleware>();
        }
    }
}
