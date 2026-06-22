using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using VaadReact.Server.Data;

namespace Vaad_Api.Services
{
    public class BackupBackgroundService : BackgroundService
    {
        private readonly IServiceScopeFactory _scopeFactory;
        private readonly ILogger<BackupBackgroundService> _logger;
        private readonly string _backupDirectory = @"C:\BackupDB";

        // Israel Standard Time (UTC+2) / Israel Daylight Time (UTC+3)
        private static readonly TimeZoneInfo IsraelTimeZone = TimeZoneInfo.FindSystemTimeZoneById("Israel Standard Time");

        // Backup times (Israel time)
        private static readonly TimeSpan MorningBackupTime = new TimeSpan(8, 0, 0);   // 08:00
        private static readonly TimeSpan EveningBackupTime = new TimeSpan(20, 0, 0);  // 20:00

        public BackupBackgroundService(IServiceScopeFactory scopeFactory,
                                       ILogger<BackupBackgroundService> logger)
        {
            _scopeFactory = scopeFactory;
            _logger = logger;
        }

        protected override async Task ExecuteAsync(CancellationToken stoppingToken)
        {
            _logger.LogInformation("BackupBackgroundService started. Scheduled backups at 08:00 and 20:00 Israel time.");

            while (!stoppingToken.IsCancellationRequested)
            {
                try
                {
                    var nextBackupTime = GetNextBackupTime();
                    var delay = nextBackupTime - DateTimeOffset.UtcNow;

                    if (delay > TimeSpan.Zero)
                    {
                        _logger.LogInformation("Next scheduled backup at {NextBackup} Israel time (in {Hours:F1} hours)",
                            TimeZoneInfo.ConvertTimeFromUtc(nextBackupTime.UtcDateTime, IsraelTimeZone).ToString("yyyy-MM-dd HH:mm"),
                            delay.TotalHours);

                        await Task.Delay(delay, stoppingToken);
                    }

                    await PerformBackup(stoppingToken);
                }
                catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
                {
                    break;
                }
                catch (Exception ex)
                {
                    _logger.LogError(ex, "Error in BackupBackgroundService");
                    // Wait 5 minutes before retrying on error
                    await Task.Delay(TimeSpan.FromMinutes(5), stoppingToken);
                }
            }

            _logger.LogInformation("BackupBackgroundService stopped.");
        }

        private DateTimeOffset GetNextBackupTime()
        {
            var nowUtc = DateTimeOffset.UtcNow;
            var nowIsrael = TimeZoneInfo.ConvertTimeFromUtc(nowUtc.UtcDateTime, IsraelTimeZone);

            var todayMorning = new DateTime(nowIsrael.Year, nowIsrael.Month, nowIsrael.Day,
                MorningBackupTime.Hours, MorningBackupTime.Minutes, 0);
            var todayEvening = new DateTime(nowIsrael.Year, nowIsrael.Month, nowIsrael.Day,
                EveningBackupTime.Hours, EveningBackupTime.Minutes, 0);

            DateTime nextIsraelTime;

            if (nowIsrael.TimeOfDay < MorningBackupTime)
                nextIsraelTime = todayMorning;
            else if (nowIsrael.TimeOfDay < EveningBackupTime)
                nextIsraelTime = todayEvening;
            else
                nextIsraelTime = todayMorning.AddDays(1);

            // Convert back to UTC
            var nextUtc = TimeZoneInfo.ConvertTimeToUtc(nextIsraelTime, IsraelTimeZone);
            return new DateTimeOffset(nextUtc, TimeSpan.Zero);
        }

        private async Task PerformBackup(CancellationToken stoppingToken)
        {
            _logger.LogInformation("Starting scheduled database backup...");

            try
            {
                // Ensure backup directory exists
                if (!Directory.Exists(_backupDirectory))
                {
                    Directory.CreateDirectory(_backupDirectory);
                }

                using var scope = _scopeFactory.CreateScope();
                var context = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
                var configuration = scope.ServiceProvider.GetRequiredService<IConfiguration>();

                // Get database name from connection string
                var connectionString = configuration.GetConnectionString("DefaultConnection");
                var builder = new SqlConnectionStringBuilder(connectionString);
                var databaseName = builder.InitialCatalog;

                if (string.IsNullOrEmpty(databaseName))
                {
                    _logger.LogError("Database name not found in connection string");
                    return;
                }

                // Generate backup filename
                var timestamp = DateTime.Now.ToString("yyyyMMdd_HHmmss");
                var backupName = "ScheduledBackup";
                var fileName = $"{backupName}_{timestamp}.bak";
                var fullPath = Path.Combine(_backupDirectory, fileName);

                var startTime = DateTime.Now;

                // Execute backup
                var backupSql = $@"
                    BACKUP DATABASE [{databaseName}]
                    TO DISK = @BackupPath
                    WITH FORMAT,
                         INIT,
                         NAME = @BackupName,
                         SKIP,
                         NOREWIND,
                         NOUNLOAD,
                         STATS = 5";

                await context.Database.ExecuteSqlRawAsync(backupSql,
                    new[] {
                        new SqlParameter("@BackupPath", fullPath),
                        new SqlParameter("@BackupName", $"{backupName} - {timestamp}")
                    },
                    stoppingToken);

                var duration = DateTime.Now - startTime;

                // Verify backup file
                if (File.Exists(fullPath))
                {
                    var fileInfo = new FileInfo(fullPath);
                    var fileSizeMB = Math.Round(fileInfo.Length / (1024.0 * 1024.0), 2);
                    _logger.LogInformation("Scheduled backup created successfully: {FileName}, Size: {Size} MB, Duration: {Duration:F1}s",
                        fileName, fileSizeMB, duration.TotalSeconds);
                }
                else
                {
                    _logger.LogError("Backup command completed but file not found: {Path}", fullPath);
                    return;
                }

                // Cleanup old backups (keep 14 days)
                await CleanupOldBackups();
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Failed to create scheduled backup");
            }
        }

        private Task CleanupOldBackups()
        {
            try
            {
                const int daysToKeep = 14;

                if (!Directory.Exists(_backupDirectory))
                    return Task.CompletedTask;

                var cutoffDate = DateTime.Now.AddDays(-daysToKeep);
                var oldBackups = Directory.GetFiles(_backupDirectory, "*.bak")
                    .Select(f => new FileInfo(f))
                    .Where(f => f.CreationTime < cutoffDate)
                    .ToList();

                foreach (var file in oldBackups)
                {
                    try
                    {
                        var ageInDays = (DateTime.Now - file.CreationTime).TotalDays;
                        file.Delete();
                        _logger.LogInformation("Deleted old backup: {FileName}, Age: {Age:F1} days", file.Name, ageInDays);
                    }
                    catch (Exception ex)
                    {
                        _logger.LogError(ex, "Error deleting old backup: {FileName}", file.Name);
                    }
                }

                if (oldBackups.Any())
                    _logger.LogInformation("Cleanup complete. Deleted {Count} old backups.", oldBackups.Count);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error during backup cleanup");
            }

            return Task.CompletedTask;
        }
    }
}
