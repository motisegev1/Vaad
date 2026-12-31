using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;
using VaadReact.Server.Data;
using Vaad_Api.Services;

namespace Vaad_Api.Middleware
{
    /*
     * View-only users (UserBuilding.ViewOnly): they see everything of the building, and may not add, edit or delete.
     *
     *   - Every request that is not GET / HEAD counts as a write, unless its action is marked [ReadsOnly].
     *     A new POST / PUT / DELETE action is therefore closed to view-only users without doing anything.
     *   - The access checks (IBuildingAccess.CanManageAsync and the controllers' own copies) refuse a write in a building
     *     where the caller is view-only.
     *   - This middleware is the safety net for actions that check no building: it refuses every write of a user who may
     *     edit no building at all, except actions marked [OwnAccount].
     */

    /// <summary>A POST action that only reads (or only marks the caller's own messages as read).</summary>
    [AttributeUsage(AttributeTargets.Method | AttributeTargets.Class)]
    public sealed class ReadsOnlyAttribute : Attribute { }

    /// <summary>A write on the caller's own account, or a help request: open to view-only users.
    /// Building data touched by the same action is still refused by its access check.</summary>
    [AttributeUsage(AttributeTargets.Method | AttributeTargets.Class)]
    public sealed class OwnAccountAttribute : Attribute { }

    public class ViewOnlyMiddleware
    {
        public const string Code = "view_only";
        public const string Message = "ההרשאה שלך היא לצפייה בלבד. להוספה, עריכה או מחיקה יש לפנות למנהל הבניין.";

        private readonly RequestDelegate _next;

        public ViewOnlyMiddleware(RequestDelegate next)
        {
            _next = next;
        }

        public static bool IsWrite(HttpContext context) =>
            !HttpMethods.IsGet(context.Request.Method) && !HttpMethods.IsHead(context.Request.Method) &&
            !HttpMethods.IsOptions(context.Request.Method) &&
            context.GetEndpoint()?.Metadata.GetMetadata<ReadsOnlyAttribute>() == null;

        public async Task InvokeAsync(HttpContext context, ApplicationDbContext db)
        {
            if (!await IsRefusedAsync(context, db))
            {
                await _next(context);
                return;
            }

            context.Response.StatusCode = StatusCodes.Status403Forbidden;
            await context.Response.WriteAsJsonAsync(new { success = false, code = Code, message = Message });
        }

        private static async Task<bool> IsRefusedAsync(HttpContext context, ApplicationDbContext db)
        {
            var user = context.User;
            if (user?.Identity?.IsAuthenticated != true || !context.Request.Path.StartsWithSegments("/api") || !IsWrite(context)) return false;
            if (user.FindFirst("isAdmin")?.Value == "true") return false;
            if (user.HasClaim(TenantAuth.PortalClaim, TenantAuth.PortalValue)) return false; // the tenant portal has its own rules

            var metadata = context.GetEndpoint()?.Metadata;
            if (metadata?.GetMetadata<OwnAccountAttribute>() != null || metadata?.GetMetadata<IAllowAnonymous>() != null) return false;
            if (!int.TryParse(user.FindFirst("userId")?.Value, out var userId)) return false;

            var viewOnly = await db.UserBuildings.AsNoTracking()
                .Where(ub => ub.UserID == userId && ub.IsActive && (ub.IsManager == "כן" || ub.IsVaad == "כן"))
                .Select(ub => ub.ViewOnly)
                .ToListAsync();
            return viewOnly.Count > 0 && viewOnly.All(v => v);
        }
    }
}
