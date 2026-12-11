using Microsoft.AspNetCore.Mvc.Filters;
using System;
using System.Diagnostics;
using System.Linq;
using System.Threading.Tasks;
using Vaad_Api.Services;

namespace Vaad_Api.Filters
{
    public class LoggingActionFilter : IAsyncActionFilter
    {
        private readonly ILoggerService _loggerService;

        public LoggingActionFilter(ILoggerService loggerService)
        {
            _loggerService = loggerService;
        }

        public async Task OnActionExecutionAsync(ActionExecutingContext context, ActionExecutionDelegate next)
        {
            var controllerName = context.ActionDescriptor.RouteValues["controller"];
            var actionName = context.ActionDescriptor.RouteValues["action"];
            var stopwatch = Stopwatch.StartNew();

            // Log action start
            var parameters = string.Join(", ", context.ActionArguments.Select(x => $"{x.Key}={x.Value}"));
            await _loggerService.LogInfoAsync(
                $"{controllerName}Controller",
                actionName,
                $"Action started. Parameters: {parameters}",
                $"User: {context.HttpContext.User?.Identity?.Name ?? "Anonymous"}"
            );

            // Execute action
            var resultContext = await next();

            stopwatch.Stop();

            // Log action completion
            if (resultContext.Exception == null)
            {
                await _loggerService.LogInfoAsync(
                    $"{controllerName}Controller",
                    actionName,
                    $"Action completed successfully. Duration: {stopwatch.ElapsedMilliseconds}ms",
                    $"StatusCode: {context.HttpContext.Response.StatusCode}"
                );
            }
            else if (!resultContext.ExceptionHandled)
            {
                // This will be handled by GlobalExceptionFilter, but we log it here too
                await _loggerService.LogErrorAsync(
                    $"{controllerName}Controller",
                    actionName,
                    resultContext.Exception,
                    $"Duration: {stopwatch.ElapsedMilliseconds}ms"
                );
            }
        }
    }
}