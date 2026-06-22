using Microsoft.AspNetCore.Mvc;
using System;
using System.Runtime.CompilerServices;
using System.Threading.Tasks;
using Vaad_Api.Services;

namespace Vaad_Api.Controllers
{
    public abstract class BaseApiController : ControllerBase
    {
        protected readonly ILoggerService _logger;

        protected BaseApiController(ILoggerService logger)
        {
            _logger = logger;
        }

        protected async Task LogInfoAsync(string message, [CallerMemberName] string methodName = "")
        {
            await _logger.LogInfoAsync(GetControllerName(), methodName, message);
        }

        protected async Task LogWarningAsync(string message, [CallerMemberName] string methodName = "")
        {
            await _logger.LogWarningAsync(GetControllerName(), methodName, message);
        }

        protected async Task LogErrorAsync(Exception ex, string additionalInfo = null, [CallerMemberName] string methodName = "")
        {
            await _logger.LogErrorAsync(GetControllerName(), methodName, ex, additionalInfo);
        }

        protected async Task<T> ExecuteWithLoggingAsync<T>(
            Func<Task<T>> operation,
            string operationDescription = null,
            [CallerMemberName] string methodName = "") where T : IActionResult
        {
            try
            {
                if (!string.IsNullOrEmpty(operationDescription))
                {
                    await LogInfoAsync(operationDescription, methodName);
                }

                var result = await operation();
                
                // Log success for important operations
                if (result is OkObjectResult || result is CreatedResult)
                {
                    await LogInfoAsync($"Operation completed successfully", methodName);
                }
                
                return result;
            }
            catch (Exception ex)
            {
                await LogErrorAsync(ex, operationDescription, methodName);
                throw;
            }
        }

        private string GetControllerName()
        {
            var controllerName = GetType().Name;
            return controllerName.Replace("Controller", "");
        }
    }
}