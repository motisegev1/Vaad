using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;
using System;
using System.Threading.Tasks;
using Vaad_Api.Services;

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

            // Return a proper error response
            var result = new ObjectResult(new
            {
                success = false,
                message = "An error occurred while processing your request.",
                error = exception.Message,
                timestamp = DateTime.UtcNow
            })
            {
                StatusCode = 500
            };

            context.Result = result;
            context.ExceptionHandled = true;
        }
    }
}