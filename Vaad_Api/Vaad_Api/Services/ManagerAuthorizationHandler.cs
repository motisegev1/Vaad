using Microsoft.AspNetCore.Authorization;
using System.Threading.Tasks;

namespace Vaad_Api.Services
{
    public class ManagerAuthorizationHandler : AuthorizationHandler<ManagerRequirement>
    {
        protected override Task HandleRequirementAsync(AuthorizationHandlerContext context, ManagerRequirement requirement)
        {
            var isManager = context.User.FindFirst("isManager")?.Value;
            // Committee members (vaad) have the same rights as managers
            var isVaad = context.User.FindFirst("isVaad")?.Value;
            // System admins (isAdmin claim, from Admin:Emails) enter any building from the client app
            var isAdmin = context.User.FindFirst("isAdmin")?.Value == "true";

            if (isManager == "כן" || isVaad == "כן" || isAdmin)
            {
                context.Succeed(requirement);
            }
            else
            {
                context.Fail(new AuthorizationFailureReason(this, "משתמש אין הרשאות"));
            }

            return Task.CompletedTask;
        }
    }

    public class ManagerRequirement : IAuthorizationRequirement
    {
    }
}