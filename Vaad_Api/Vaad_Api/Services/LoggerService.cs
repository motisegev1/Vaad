using System;
using System.IO;
using System.Threading.Tasks;
using System.Text;

namespace Vaad_Api.Services
{
    public class LoggerService : ILoggerService
    {
        private const string DefaultLogPath = "Logs";

        private readonly string _baseLogPath;
        private static readonly object _lockObject = new object();
        private static int _unavailableReported;

        /// <summary>
        /// The Logs folder of the API, where IIS also writes its stdout log (web.config), in a folder for each month.
        /// "FileLog:Path" in appsettings may name another folder: a full path, or one inside the API's folder.
        /// </summary>
        public LoggerService(IConfiguration configuration, IWebHostEnvironment environment)
        {
            var path = configuration["FileLog:Path"];
            _baseLogPath = Path.GetFullPath(string.IsNullOrWhiteSpace(path) ? DefaultLogPath : path, environment.ContentRootPath);
        }

        /// <summary>
        /// False when the drive of the log folder does not exist (a wrong FileLog:Path). Checked before
        /// writing: a failed write throws, and under a debugger that adds hundreds of milliseconds to every API call.
        /// </summary>
        private bool IsAvailable()
        {
            if (Directory.Exists(Path.GetPathRoot(_baseLogPath))) return true;
            if (Interlocked.Exchange(ref _unavailableReported, 1) == 0)
                Console.WriteLine($"File log is off: the drive of {_baseLogPath} does not exist. Set FileLog:Path in appsettings to another folder.");
            return false;
        }

        public async Task LogErrorAsync(string controllerName, string methodName, Exception exception, string additionalInfo = null)
        {
            var logMessage = BuildLogMessage("ERROR", controllerName, methodName, exception.ToString(), additionalInfo);
            if (!IsAvailable()) { Console.WriteLine(logMessage); return; } // an error is never lost
            await WriteLogAsync(controllerName, logMessage);
        }

        public async Task LogInfoAsync(string controllerName, string methodName, string message, string additionalInfo = null)
        {
            if (!IsAvailable()) return;
            var logMessage = BuildLogMessage("INFO", controllerName, methodName, message, additionalInfo);
            await WriteLogAsync(controllerName, logMessage);
        }

        public async Task LogWarningAsync(string controllerName, string methodName, string message, string additionalInfo = null)
        {
            var logMessage = BuildLogMessage("WARNING", controllerName, methodName, message, additionalInfo);
            if (!IsAvailable()) { Console.WriteLine(logMessage); return; }
            await WriteLogAsync(controllerName, logMessage);
        }

        private string BuildLogMessage(string level, string controllerName, string methodName, string message, string additionalInfo)
        {
            var timestamp = DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss.fff");
            var sb = new StringBuilder();
            
            sb.AppendLine($"[{timestamp}] [{level}] {controllerName}.{methodName}");
            sb.AppendLine($"Message: {message}");
            
            if (!string.IsNullOrEmpty(additionalInfo))
            {
                sb.AppendLine($"Additional Info: {additionalInfo}");
            }
            
            sb.AppendLine(new string('-', 80));
            
            return sb.ToString();
        }

        private async Task WriteLogAsync(string controllerName, string logMessage)
        {
            try
            {
                // Create monthly folder structure
                var currentDate = DateTime.Now;
                var monthFolder = currentDate.ToString("yyyy-MM");
                var logDirectory = Path.Combine(_baseLogPath, monthFolder);
                
                // Ensure directory exists
                if (!Directory.Exists(logDirectory))
                {
                    Directory.CreateDirectory(logDirectory);
                }

                // Create controller-specific log file name with date
                var controllerFileName = GetControllerLogFileName(controllerName, currentDate);
                var logFilePath = Path.Combine(logDirectory, controllerFileName);

                // Write to file with lock for thread safety
                lock (_lockObject)
                {
                    File.AppendAllText(logFilePath, logMessage, Encoding.UTF8);
                }

                // Clean up old log files (keep only 14 days)
                await CleanupOldLogsAsync(controllerName);
            }
            catch (Exception ex)
            {
                // Fallback logging - write to console if file logging fails
                Console.WriteLine($"Failed to write log: {ex.Message}");
                Console.WriteLine($"Original log message: {logMessage}");
            }
        }

        private string GetControllerLogFileName(string controllerName, DateTime date)
        {
            // Remove "Controller" suffix if present and convert to camelCase
            var fileName = controllerName.Replace("Controller", "");
            
            // Convert to camelCase for consistency
            if (!string.IsNullOrEmpty(fileName))
            {
                fileName = char.ToLower(fileName[0]) + fileName.Substring(1);
            }
            
            // Add date to filename (YYYY-MM-DD format)
            var dateString = date.ToString("yyyy-MM-dd");
            
            return $"{fileName}Logger_{dateString}.txt";
        }

        private async Task CleanupOldLogsAsync(string controllerName)
        {
            try
            {
                var cutoffDate = DateTime.Now.AddDays(-14);
                var controllerFileName = controllerName.Replace("Controller", "");
                
                // Convert to camelCase for consistency
                if (!string.IsNullOrEmpty(controllerFileName))
                {
                    controllerFileName = char.ToLower(controllerFileName[0]) + controllerFileName.Substring(1);
                }

                // Search in all monthly folders that might contain old files
                var searchStartDate = cutoffDate.AddDays(-31); // Go back a bit more to catch files in previous months
                var currentDate = DateTime.Now;
                
                var monthsToCheck = new List<string>();
                var tempDate = searchStartDate;
                
                while (tempDate <= currentDate)
                {
                    monthsToCheck.Add(tempDate.ToString("yyyy-MM"));
                    tempDate = tempDate.AddMonths(1);
                }

                foreach (var monthFolder in monthsToCheck)
                {
                    var logDirectory = Path.Combine(_baseLogPath, monthFolder);
                    
                    if (!Directory.Exists(logDirectory))
                        continue;

                    // Find all files for this controller in this month
                    var searchPattern = $"{controllerFileName}Logger_*.txt";
                    var files = Directory.GetFiles(logDirectory, searchPattern);

                    foreach (var file in files)
                    {
                        try
                        {
                            var fileName = Path.GetFileName(file);
                            
                            // Extract date from filename (format: controllerLogger_yyyy-MM-dd.txt)
                            var datePattern = $"{controllerFileName}Logger_";
                            var dateStartIndex = datePattern.Length;
                            var dateEndIndex = fileName.LastIndexOf(".txt");
                            
                            if (dateEndIndex > dateStartIndex)
                            {
                                var dateString = fileName.Substring(dateStartIndex, dateEndIndex - dateStartIndex);
                                
                                if (DateTime.TryParseExact(dateString, "yyyy-MM-dd", null, System.Globalization.DateTimeStyles.None, out var fileDate))
                                {
                                    if (fileDate < cutoffDate)
                                    {
                                        File.Delete(file);
                                        Console.WriteLine($"Deleted old log file: {fileName} (Date: {fileDate:yyyy-MM-dd})");
                                    }
                                }
                            }
                        }
                        catch (Exception ex)
                        {
                            Console.WriteLine($"Error deleting log file {file}: {ex.Message}");
                        }
                    }

                    // Clean up empty monthly directories
                    if (Directory.Exists(logDirectory) && !Directory.GetFiles(logDirectory).Any())
                    {
                        try
                        {
                            Directory.Delete(logDirectory);
                            Console.WriteLine($"Deleted empty log directory: {monthFolder}");
                        }
                        catch (Exception ex)
                        {
                            Console.WriteLine($"Error deleting empty directory {logDirectory}: {ex.Message}");
                        }
                    }
                }
            }
            catch (Exception ex)
            {
                Console.WriteLine($"Error during log cleanup for {controllerName}: {ex.Message}");
            }
        }
    }
}