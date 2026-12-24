using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;
using System;
using System.Threading.Tasks;
using Vaad_Api.Services;
using Vaad_Api.Validation;

namespace Vaad_Api.Filters
{
    public class GlobalExceptionFilter : IAsyncExceptionFilter
    {
        private readonly ILoggerService _loggerService;
        private readonly ILogger<GlobalExceptionFilter> _logger;

        public GlobalExceptionFilter(ILoggerService loggerService, ILogger<GlobalExceptionFilter> logger)
        {
            _loggerService = loggerService;
            _logger = logger;
        }

        public async Task OnExceptionAsync(ExceptionContext context)
        {
            var controllerName = context.ActionDescriptor.RouteValues["controller"];
            var actionName = context.ActionDescriptor.RouteValues["action"];
            var exception = context.Exception;

            // Log to custom logger
            await _loggerService.LogErrorAsync(
                $"{controllerName}Controller",
                actionName,
                exception,
                $"UserId: {context.HttpContext.User?.Identity?.Name ?? "Anonymous"}, " +
                $"RequestPath: {context.HttpContext.Request.Path}, " +
                $"Method: {context.HttpContext.Request.Method}"
            );

            // Also log to standard logger for immediate visibility
            _logger.LogError(exception, 
                "Unhandled exception in {Controller}.{Action}", 
                controllerName, 
                actionName);

            // The reason when the data is the problem; otherwise a general message (details are only in the log)
            context.Result = SaveGuard.Describe(exception) is SaveGuard.Failure failure
                ? SaveGuard.ToResult(failure)
                : new ObjectResult(new
                {
                    success = false,
                    message = "אירעה שגיאה בשרת. אנא נסה שוב.",
                    timestamp = DateTime.UtcNow
                })
                {
                    StatusCode = 500
                };
            context.ExceptionHandled = true;
        }
    }
}