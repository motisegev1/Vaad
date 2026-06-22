using Microsoft.AspNetCore.Authorization;
using System.Threading.Tasks;

namespace Vaad_Api.Services
{
    public class ManagerAuthorizationHandler : AuthorizationHandler<ManagerRequirement>
    {
        protected override Task HandleRequirementAsync(AuthorizationHandlerContext context, ManagerRequirement requirement)
        {
            var isManager = context.User.FindFirst("isManager")?.Value;

            if (isManager == "כן")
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