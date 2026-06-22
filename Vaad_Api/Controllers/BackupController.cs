using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using System.IO;
using VaadReact.Server.Data;
using Vaad_Api.Services;

namespace Vaad_Api.Controllers
{
    [ApiController]
    [Route("api/[controller]")]
    [Authorize] // Require authentication for all backup operations
    public class BackupController : ControllerBase
    {
        private readonly ApplicationDbContext _context;
        private readonly ILogger<BackupController> _logger;
        private readonly IConfiguration _configuration;
        private readonly ILoggerService _loggerService;
        private readonly string _backupDirectory = @"C:\BackupDB";

        public BackupController(
            ApplicationDbContext context,
            ILogger<BackupController> logger,
            IConfiguration configuration,
            ILoggerService loggerService)
        {
            _context = context;
            _logger = logger;
            _configuration = configuration;
            _loggerService = loggerService;
        }

        /// <summary>
        /// Creates a backup of the database
        /// </summary>
        [HttpPost("create-backup")]
        public async Task<IActionResult> CreateBackup([FromBody] CreateBackupRequest? request = null)
        {
            try
            {
                await _loggerService.LogInfoAsync("BackupController", "CreateBackup", 
                    $"Starting database backup creation. Request: {request?.BackupName ?? "Manual backup"}");
                _logger.LogInformation("Starting database backup creation");

                // Ensure backup directory exists and is accessible
                if (!Directory.Exists(_backupDirectory))
                {
                    Directory.CreateDirectory(_backupDirectory);
                    _logger.LogInformation($"Created backup directory: {_backupDirectory}");
                }

                // Simple directory access test
                try
                {
                    var testPath = Path.Combine(_backupDirectory, "access_test.tmp");
                    System.IO.File.WriteAllText(testPath, "test");
                    System.IO.File.Delete(testPath);
                    _logger.LogInformation("Directory write access verified");
                }
                catch (Exception ex)
                {
                    _logger.LogError(ex, $"Cannot write to backup directory: {_backupDirectory}");
                    return BadRequest(new
                    {
                        success = false,
                        message = "Cannot write to backup directory",
                        details = ex.Message,
                        backupDirectory = _backupDirectory
                    });
                }

                // Get today's date for checking existing backups
                var today = DateTime.Now.ToString("yyyyMMdd");
                var backupName = request?.BackupName ?? "VaadBite_Auto";
                
                // Check if backup for today already exists (for DailyAutoBackup only)
                if (backupName == "DailyAutoBackup")
                {
                    if (Directory.Exists(_backupDirectory))
                    {
                        var existingTodayBackups = Directory.GetFiles(_backupDirectory, "*.bak")
                            .Select(f => Path.GetFileName(f))
                            .Where(fileName => fileName.StartsWith($"{backupName}_{today}_"))
                            .ToList();

                        if (existingTodayBackups.Any())
                        {
                            _logger.LogInformation($"Daily backup already exists for today: {existingTodayBackups.First()}");
                            return Ok(new
                            {
                                success = true,
                                message = "Daily backup already exists for today",
                                skipped = true,
                                existingBackup = new
                                {
                                    fileName = existingTodayBackups.First(),
                                    date = today,
                                    reason = "Daily backup limit reached"
                                }
                            });
                        }
                    }
                }

                // Generate backup filename with timestamp
                var timestamp = DateTime.Now.ToString("yyyyMMdd_HHmmss");
                var fileName = $"{backupName}_{timestamp}.bak";
                var fullPath = Path.Combine(_backupDirectory, fileName);

                _logger.LogInformation($"Backup will be created at: {fullPath}");

                // Get database name from connection string
                var connectionString = _configuration.GetConnectionString("DefaultConnection");
                var builder = new SqlConnectionStringBuilder(connectionString);
                var databaseName = builder.InitialCatalog;

                if (string.IsNullOrEmpty(databaseName))
                {
                    return BadRequest(new { success = false, message = "Database name not found in connection string" });
                }

                _logger.LogInformation($"Creating backup for SQL Server Express database: {databaseName}");

                var startTime = DateTime.Now;

                // Create backup for SQL Server Express Edition (compression not supported)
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

                _logger.LogInformation("Creating SQL Server Express backup");
                await _context.Database.ExecuteSqlRawAsync(backupSql,
                    new SqlParameter("@BackupPath", fullPath),
                    new SqlParameter("@BackupName", $"{backupName} - {timestamp}"));

                var endTime = DateTime.Now;
                var duration = endTime - startTime;

                // Verify backup file was actually created
                if (!System.IO.File.Exists(fullPath))
                {
                    _logger.LogError($"Backup command completed but file was not found at: {fullPath}");
                    return StatusCode(500, new
                    {
                        success = false,
                        message = "Backup command completed but backup file was not created",
                        details = $"Expected file location: {fullPath}"
                    });
                }

                // Wait a moment for file system to sync
                await Task.Delay(100);

                // Get backup file info
                var fileInfo = new FileInfo(fullPath);
                if (!fileInfo.Exists)
                {
                    _logger.LogError($"FileInfo indicates backup file does not exist: {fullPath}");
                    return StatusCode(500, new
                    {
                        success = false,
                        message = "Backup file verification failed",
                        details = $"File created but not accessible: {fullPath}"
                    });
                }

                var fileSizeMB = Math.Round(fileInfo.Length / (1024.0 * 1024.0), 2);

                _logger.LogInformation($"SQL Server Express backup created successfully: {fileName}, Size: {fileSizeMB} MB, Duration: {duration.TotalSeconds:F1} seconds");

                await CleanupTo14Days();

                return Ok(new
                {
                    success = true,
                    message = "SQL Server Express backup created successfully",
                    backupDetails = new
                    {
                        fileName = fileName,
                        fullPath = fullPath,
                        fileSizeMB = fileSizeMB,
                        createdAt = startTime,
                        completedAt = endTime,
                        duration = $"{duration.TotalSeconds:F1} seconds",
                        databaseName = databaseName,
                        sqlServerEdition = "Express"
                    }
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error creating database backup");
                return StatusCode(500, new
                {
                    success = false,
                    message = "Error creating database backup",
                    details = ex.Message
                });
            }
        }

        /// <summary>
        /// Lists all backup files in the backup directory
        /// </summary>
        [HttpGet("list-backups")]
        public async Task<IActionResult> ListBackups()
        {
            try
            {
                _logger.LogInformation("Listing database backups");

                if (!Directory.Exists(_backupDirectory))
                {
                    return Ok(new
                    {
                        success = true,
                        message = "Backup directory does not exist yet",
                        backups = new List<object>(),
                        backupDirectory = _backupDirectory
                    });
                }

                var backupFiles = Directory.GetFiles(_backupDirectory, "*.bak")
                    .Select(filePath => new FileInfo(filePath))
                    .OrderByDescending(file => file.CreationTime)
                    .Select(file => new
                    {
                        fileName = file.Name,
                        fullPath = file.FullName,
                        fileSizeMB = Math.Round(file.Length / (1024.0 * 1024.0), 2),
                        createdAt = file.CreationTime,
                        lastModified = file.LastWriteTime,
                        ageInDays = Math.Round((DateTime.Now - file.CreationTime).TotalDays, 1)
                    })
                    .ToList();

                var totalSizeMB = backupFiles.Sum(b => b.fileSizeMB);

                return Ok(new
                {
                    success = true,
                    message = $"Found {backupFiles.Count} backup files",
                    backups = backupFiles,
                    summary = new
                    {
                        totalBackups = backupFiles.Count,
                        totalSizeMB = Math.Round(totalSizeMB, 2),
                        backupDirectory = _backupDirectory,
                        oldestBackup = backupFiles.LastOrDefault()?.createdAt,
                        newestBackup = backupFiles.FirstOrDefault()?.createdAt
                    }
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error listing database backups");
                return StatusCode(500, new
                {
                    success = false,
                    message = "Error listing database backups",
                    details = ex.Message
                });
            }
        }

        /// <summary>
        /// Deletes a specific backup file
        /// </summary>
        [HttpDelete("delete-backup/{fileName}")]
        public async Task<IActionResult> DeleteBackup(string fileName)
        {
            try
            {
                _logger.LogInformation($"Attempting to delete backup: {fileName}");

                if (string.IsNullOrEmpty(fileName) || !fileName.EndsWith(".bak"))
                {
                    return BadRequest(new { success = false, message = "Invalid backup file name" });
                }

                // Security check - ensure filename doesn't contain path traversal
                if (fileName.Contains("..") || fileName.Contains("/") || fileName.Contains("\\"))
                {
                    return BadRequest(new { success = false, message = "Invalid file name format" });
                }

                var fullPath = Path.Combine(_backupDirectory, fileName);

                if (!System.IO.File.Exists(fullPath))
                {
                    return NotFound(new { success = false, message = "Backup file not found" });
                }

                // Get file info before deletion
                var fileInfo = new FileInfo(fullPath);
                var fileSizeMB = Math.Round(fileInfo.Length / (1024.0 * 1024.0), 2);

                // Delete the file
                System.IO.File.Delete(fullPath);

                _logger.LogInformation($"Backup file deleted successfully: {fileName}, Size: {fileSizeMB} MB");

                return Ok(new
                {
                    success = true,
                    message = "Backup file deleted successfully",
                    deletedFile = new
                    {
                        fileName = fileName,
                        fileSizeMB = fileSizeMB,
                        deletedAt = DateTime.Now
                    }
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, $"Error deleting backup file: {fileName}");
                return StatusCode(500, new
                {
                    success = false,
                    message = "Error deleting backup file",
                    details = ex.Message
                });
            }
        }

        /// <summary>
        /// Deletes old backup files based on age criteria
        /// </summary>
        [HttpPost("cleanup-old-backups")]
        public async Task<IActionResult> CleanupOldBackups([FromBody] CleanupBackupsRequest request)
        {
            try
            {
                var daysOld = request?.DaysOld ?? 30; // Default to 30 days
                var keepMinimum = request?.KeepMinimum ?? 5; // Always keep at least 5 backups

                _logger.LogInformation($"Starting cleanup of backups older than {daysOld} days, keeping minimum {keepMinimum} backups");

                if (!Directory.Exists(_backupDirectory))
                {
                    return Ok(new
                    {
                        success = true,
                        message = "No backup directory found",
                        deletedFiles = new List<object>()
                    });
                }

                var allBackups = Directory.GetFiles(_backupDirectory, "*.bak")
                    .Select(filePath => new FileInfo(filePath))
                    .OrderByDescending(file => file.CreationTime)
                    .ToList();

                if (allBackups.Count <= keepMinimum)
                {
                    return Ok(new
                    {
                        success = true,
                        message = $"Only {allBackups.Count} backups found, keeping all (minimum {keepMinimum} required)",
                        deletedFiles = new List<object>()
                    });
                }

                // Keep the newest backups and identify old ones for deletion
                var backupsToKeep = allBackups.Take(keepMinimum).ToList();
                var candidatesForDeletion = allBackups.Skip(keepMinimum)
                    .Where(file => (DateTime.Now - file.CreationTime).TotalDays > daysOld)
                    .ToList();

                var deletedFiles = new List<object>();
                double totalDeletedSizeMB = 0; // Changed from decimal to double

                foreach (var file in candidatesForDeletion)
                {
                    try
                    {
                        var fileSizeMB = Math.Round(file.Length / (1024.0 * 1024.0), 2);

                        deletedFiles.Add(new
                        {
                            fileName = file.Name,
                            fileSizeMB = fileSizeMB,
                            createdAt = file.CreationTime,
                            ageInDays = Math.Round((DateTime.Now - file.CreationTime).TotalDays, 1)
                        });

                        totalDeletedSizeMB += fileSizeMB;
                        file.Delete();

                        _logger.LogInformation($"Deleted old backup: {file.Name}, Age: {(DateTime.Now - file.CreationTime).TotalDays:F1} days");
                    }
                    catch (Exception fileEx)
                    {
                        _logger.LogError(fileEx, $"Error deleting backup file: {file.Name}");
                    }
                }

                return Ok(new
                {
                    success = true,
                    message = $"Cleanup completed. Deleted {deletedFiles.Count} old backup files",
                    summary = new
                    {
                        totalBackupsFound = allBackups.Count,
                        backupsDeleted = deletedFiles.Count,
                        backupsRemaining = allBackups.Count - deletedFiles.Count,
                        totalDeletedSizeMB = Math.Round(totalDeletedSizeMB, 2),
                        criteria = new
                        {
                            daysOld = daysOld,
                            keepMinimum = keepMinimum
                        }
                    },
                    deletedFiles = deletedFiles
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error during backup cleanup");
                return StatusCode(500, new
                {
                    success = false,
                    message = "Error during backup cleanup",
                    details = ex.Message
                });
            }
        }

        /// <summary>
        /// Restores database from a backup file
        /// </summary>
        [HttpPost("restore-backup")]
        public async Task<IActionResult> RestoreBackup([FromBody] RestoreBackupRequest request)
        {
            try
            {
                _logger.LogInformation($"Starting database restore from: {request?.FileName}");

                if (request == null || string.IsNullOrEmpty(request.FileName))
                {
                    return BadRequest(new { success = false, message = "Backup file name is required" });
                }

                // Security check
                if (request.FileName.Contains("..") || request.FileName.Contains("/") || request.FileName.Contains("\\"))
                {
                    return BadRequest(new { success = false, message = "Invalid file name format" });
                }

                var fullPath = Path.Combine(_backupDirectory, request.FileName);

                if (!System.IO.File.Exists(fullPath))
                {
                    return NotFound(new { success = false, message = "Backup file not found" });
                }

                // Get database name from connection string
                var connectionString = _configuration.GetConnectionString("DefaultConnection");
                var builder = new SqlConnectionStringBuilder(connectionString);
                var databaseName = builder.InitialCatalog;

                if (string.IsNullOrEmpty(databaseName))
                {
                    return BadRequest(new { success = false, message = "Database name not found in connection string" });
                }

                // Create restore SQL command
                var restoreSql = $@"
                    ALTER DATABASE [{databaseName}] SET SINGLE_USER WITH ROLLBACK IMMEDIATE;
                    
                    RESTORE DATABASE [{databaseName}] 
                    FROM DISK = @BackupPath
                    WITH REPLACE, 
                         STATS = 5;
                    
                    ALTER DATABASE [{databaseName}] SET MULTI_USER;";

                var startTime = DateTime.Now;

                // Execute restore
                await _context.Database.ExecuteSqlRawAsync(restoreSql,
                    new SqlParameter("@BackupPath", fullPath));

                var endTime = DateTime.Now;
                var duration = endTime - startTime;

                _logger.LogInformation($"Database restored successfully from: {request.FileName}, Duration: {duration.TotalSeconds:F1} seconds");

                return Ok(new
                {
                    success = true,
                    message = "Database restored successfully",
                    restoreDetails = new
                    {
                        fileName = request.FileName,
                        databaseName = databaseName,
                        startedAt = startTime,
                        completedAt = endTime,
                        duration = $"{duration.TotalSeconds:F1} seconds"
                    }
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, $"Error restoring database from backup: {request?.FileName}");
                return StatusCode(500, new
                {
                    success = false,
                    message = "Error restoring database from backup",
                    details = ex.Message
                });
            }
        }

        /// <summary>
        /// Gets backup directory status and information
        /// </summary>
        [HttpGet("backup-status")]
        public async Task<IActionResult> GetBackupStatus()
        {
            try
            {
                var status = new
                {
                    backupDirectory = _backupDirectory,
                    directoryExists = Directory.Exists(_backupDirectory),
                    directoryAccessible = true,
                    freeSpaceGB = 0.0,
                    totalBackups = 0,
                    totalSizeMB = 0.0,
                    lastBackup = (DateTime?)null,
                    databaseName = ""
                };

                // Get database name
                var connectionString = _configuration.GetConnectionString("DefaultConnection");
                var builder = new SqlConnectionStringBuilder(connectionString);
                status = status with { databaseName = builder.InitialCatalog };

                if (Directory.Exists(_backupDirectory))
                {
                    try
                    {
                        // Get disk space info
                        var driveInfo = new DriveInfo(Path.GetPathRoot(_backupDirectory));
                        var freeSpaceGB = Math.Round(driveInfo.AvailableFreeSpace / (1024.0 * 1024.0 * 1024.0), 2);

                        // Get backup files info
                        var backupFiles = Directory.GetFiles(_backupDirectory, "*.bak");
                        var totalSizeMB = backupFiles.Sum(file => new FileInfo(file).Length) / (1024.0 * 1024.0);
                        var lastBackup = backupFiles.Length > 0
                            ? backupFiles.Select(f => new FileInfo(f).CreationTime).Max()
                            : (DateTime?)null;

                        status = status with
                        {
                            freeSpaceGB = freeSpaceGB,
                            totalBackups = backupFiles.Length,
                            totalSizeMB = Math.Round(totalSizeMB, 2),
                            lastBackup = lastBackup
                        };
                    }
                    catch (Exception ex)
                    {
                        _logger.LogWarning(ex, "Could not get backup directory details");
                        status = status with { directoryAccessible = false };
                    }
                }

                return Ok(new
                {
                    success = true,
                    status = status
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error getting backup status");
                return StatusCode(500, new
                {
                    success = false,
                    message = "Error getting backup status",
                    details = ex.Message
                });
            }
        }

        /// <summary>
        /// Keeps only the last 14 days of backup files, deleting all older backups
        /// </summary>
        [HttpPost("cleanup-to-14-days")]
        public async Task<IActionResult> CleanupTo14Days()
        {
            try
            {
                const int daysToKeep = 14;
                _logger.LogInformation($"Starting cleanup to keep only last {daysToKeep} days of backups");

                if (!Directory.Exists(_backupDirectory))
                {
                    return Ok(new
                    {
                        success = true,
                        message = "No backup directory found",
                        deletedFiles = new List<object>()
                    });
                }

                var cutoffDate = DateTime.Now.AddDays(-daysToKeep);

                var allBackups = Directory.GetFiles(_backupDirectory, "*.bak")
                    .Select(filePath => new FileInfo(filePath))
                    .OrderByDescending(file => file.CreationTime)
                    .ToList();

                var backupsToDelete = allBackups
                    .Where(file => file.CreationTime < cutoffDate)
                    .ToList();

                if (!backupsToDelete.Any())
                {
                    return Ok(new
                    {
                        success = true,
                        message = $"No backups older than {daysToKeep} days found",
                        summary = new
                        {
                            totalBackups = allBackups.Count,
                            backupsDeleted = 0,
                            backupsRemaining = allBackups.Count,
                            cutoffDate = cutoffDate,
                            daysToKeep = daysToKeep
                        },
                        deletedFiles = new List<object>()
                    });
                }

                var deletedFiles = new List<object>();
                double totalDeletedSizeMB = 0;

                foreach (var file in backupsToDelete)
                {
                    try
                    {
                        var fileSizeMB = Math.Round(file.Length / (1024.0 * 1024.0), 2);
                        var ageInDays = Math.Round((DateTime.Now - file.CreationTime).TotalDays, 1);

                        deletedFiles.Add(new
                        {
                            fileName = file.Name,
                            fileSizeMB = fileSizeMB,
                            createdAt = file.CreationTime,
                            ageInDays = ageInDays
                        });

                        totalDeletedSizeMB += fileSizeMB;
                        file.Delete();

                        _logger.LogInformation($"Deleted backup older than {daysToKeep} days: {file.Name}, Age: {ageInDays:F1} days");
                    }
                    catch (Exception fileEx)
                    {
                        _logger.LogError(fileEx, $"Error deleting backup file: {file.Name}");
                    }
                }

                return Ok(new
                {
                    success = true,
                    message = $"Cleanup completed. Deleted {deletedFiles.Count} backup files older than {daysToKeep} days",
                    summary = new
                    {
                        totalBackupsFound = allBackups.Count,
                        backupsDeleted = deletedFiles.Count,
                        backupsRemaining = allBackups.Count - deletedFiles.Count,
                        totalDeletedSizeMB = Math.Round(totalDeletedSizeMB, 2),
                        cutoffDate = cutoffDate,
                        daysToKeep = daysToKeep
                    },
                    deletedFiles = deletedFiles
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error during 14-day backup cleanup");
                return StatusCode(500, new
                {
                    success = false,
                    message = "Error during 14-day backup cleanup",
                    details = ex.Message
                });
            }
        }

        // Request DTOs
        public class CreateBackupRequest
        {
            public string? BackupName { get; set; }
        }

        public class CleanupBackupsRequest
        {
            public int DaysOld { get; set; } = 30;
            public int KeepMinimum { get; set; } = 5;
        }

        public class RestoreBackupRequest
        {
            public string FileName { get; set; } = "";
        }
    }
}