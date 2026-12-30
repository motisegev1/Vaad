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
        private static string DescribeArgument(object? value)
        {
            if (value == null) return "null";
            var type = value.GetType();
            if (type.IsPrimitive || type.IsEnum || value is string || value is decimal || value is DateTime || value is Guid)
                return value.ToString() ?? "";
            return $"<{type.Name}>";
        }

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
            // Never log arguments of sensitive actions; for others log only simple values
            // (complex bodies are logged by type name so DTO contents such as IDs never reach the logs).
            var skipArguments = context.ActionDescriptor.EndpointMetadata.OfType<NoArgumentLoggingAttribute>().Any();
            var parameters = skipArguments
                ? "[redacted]"
                : string.Join(", ", context.ActionArguments.Select(x => $"{x.Key}={DescribeArgument(x.Value)}"));
            var logWatch = Stopwatch.StartNew();
            await _loggerService.LogInfoAsync(
                $"{controllerName}Controller",
                actionName,
                $"Action started. Parameters: {parameters}",
                $"User: {context.HttpContext.User?.Identity?.Name ?? "Anonymous"}"
            );
            var timings = Vaad_Api.Middleware.RequestTimings.Of(context.HttpContext);
            timings?.AddLog(logWatch.Elapsed);

            // Execute action
            var resultContext = await next();

            stopwatch.Stop();
            logWatch.Restart();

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
            timings?.AddLog(logWatch.Elapsed);
        }
    }
}