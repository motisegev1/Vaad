using System;
using System.Threading.Tasks;

namespace Vaad_Api.Services
{
    public interface ILoggerService
    {
        Task LogErrorAsync(string controllerName, string methodName, Exception exception, string additionalInfo = null);
        Task LogInfoAsync(string controllerName, string methodName, string message, string additionalInfo = null);
        Task LogWarningAsync(string controllerName, string methodName, string message, string additionalInfo = null);
    }
}