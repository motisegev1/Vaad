using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using VaadReact.Server.Data;
using System.Text;
using Microsoft.EntityFrameworkCore;
using System.Security.Claims;
using Vaad_Api.Services;

namespace Vaad_Api.Controllers
{
    [Authorize]
    [ApiController]
    [Route("api/[controller]")]
    public class UploadImageController : ControllerBase
    {
        private readonly ApplicationDbContext _context;
        private readonly ILogger<UploadImageController> _logger;
        private readonly ILoggerService _loggerService;

        public UploadImageController(ApplicationDbContext context, ILogger<UploadImageController> logger, ILoggerService loggerService)
        {
            _context = context;
            _logger = logger;
            _loggerService = loggerService;
        }

        public class UploadImageRequest
        {
            public IFormFile File { get; set; } = null!;
            public int BuildingId { get; set; }
            public string? Description { get; set; }
            public string? SubFolder { get; set; } = "general"; // "receipts", "expenses", "general", "profiles"
            public int? UserId { get; set; } // Add UserId for profile pictures
        }

        // NEW: Save email content as file
        public class SaveEmailContentRequest
        {
            public string EmailContent { get; set; } = string.Empty;
            public int BuildingId { get; set; }
            public string? SubFolder { get; set; } = "receipts"; // Default to receipts for payment emails
            public string? FileName { get; set; }
            public string? PaymentId { get; set; }
            public string? ReferenceNumber { get; set; }
            public string? Description { get; set; }
        }

        [HttpPost("SaveEmailContent")]
        public async Task<IActionResult> SaveEmailContent([FromBody] SaveEmailContentRequest request)
        {
            try
            {
                _logger.LogInformation("SaveEmailContent called with BuildingId: {BuildingId}, SubFolder: {SubFolder}, PaymentId: {PaymentId}",
                    request.BuildingId, request.SubFolder, request.PaymentId);

                if (string.IsNullOrEmpty(request.EmailContent))
                {
                    _logger.LogWarning("No email content provided in request");
                    return BadRequest(new { success = false, message = "Email content is required" });
                }

                if (request.BuildingId <= 0)
                {
                    _logger.LogWarning("Invalid buildingId in request: {BuildingId}", request.BuildingId);
                    return BadRequest(new { success = false, message = "Valid buildingId is required" });
                }

                // Generate folder structure - Updated to use C: drive
                var now = DateTime.Now;
                var monthlyFolder = $"{now.Month:D2}{now.Year}"; // Format: 012025, 022025, etc.
                var baseImagePath = @"c:\images"; // Updated to C: drive
                var subFolder = request.SubFolder ?? "receipts";
                var fullFolderPath = Path.Combine(baseImagePath, subFolder, monthlyFolder);

                _logger.LogInformation("Target folder: {FolderPath}", fullFolderPath);

                // Create directory if it doesn't exist
                if (!Directory.Exists(fullFolderPath))
                {
                    _logger.LogInformation("Creating directory: {FolderPath}", fullFolderPath);
                    Directory.CreateDirectory(fullFolderPath);
                    _logger.LogInformation("Directory created successfully: {FolderPath}", fullFolderPath);
                }

                // Generate unique filename
                var timestamp = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
                var fileName = request.FileName;

                if (string.IsNullOrEmpty(fileName))
                {
                    var identifier = !string.IsNullOrEmpty(request.PaymentId) ? $"payment_{request.PaymentId}" :
                                   !string.IsNullOrEmpty(request.ReferenceNumber) ? $"ref_{request.ReferenceNumber}" :
                                   "email";
                    fileName = $"{identifier}_{timestamp}.html";
                }
                else if (!fileName.EndsWith(".html", StringComparison.OrdinalIgnoreCase))
                {
                    fileName += ".html";
                }

                var filePath = Path.Combine(fullFolderPath, fileName);

                _logger.LogInformation("Saving email content to: {FilePath}", filePath);

                // Save email content as HTML file
                await System.IO.File.WriteAllTextAsync(filePath, request.EmailContent, Encoding.UTF8);

                _logger.LogInformation("Email content saved successfully: {FilePath}", filePath);

                return Ok(new
                {
                    success = true,
                    message = "Email content saved successfully",
                    data = new
                    {
                        fileName = fileName,
                        filePath = filePath,
                        fileSize = Encoding.UTF8.GetBytes(request.EmailContent).Length,
                        monthlyFolder = monthlyFolder,
                        subFolder = subFolder,
                        buildingId = request.BuildingId,
                        relativePath = Path.Combine(subFolder, monthlyFolder, fileName),
                        paymentId = request.PaymentId,
                        referenceNumber = request.ReferenceNumber
                    }
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error saving email content");
                _loggerService.LogErrorAsync("UploadImageController", "UploadAndSaveEmailContent", ex);
                return StatusCode(500, new
                {
                    success = false,
                    message = "Internal server error",
                    error = ex.Message
                });
            }
        }

        [HttpPost("AddImage")]
        [Consumes("multipart/form-data")]
        [ProducesResponseType(StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status400BadRequest)]
        [ProducesResponseType(StatusCodes.Status500InternalServerError)]
        public async Task<IActionResult> AddImage([FromForm] UploadImageRequest request)
        {
            try
            {
                _logger.LogInformation("AddImage called with model - buildingId: {BuildingId}, SubFolder: {SubFolder}, UserId: {UserId}",
                    request.BuildingId, request.SubFolder, request.UserId);
                _logger.LogInformation("File info - Name: {FileName}, Size: {FileSize}",
                    request.File?.FileName, request.File?.Length);

                if (request.File == null || request.File.Length == 0)
                {
                    _logger.LogWarning("No file provided in request");
                    return BadRequest(new { success = false, message = "No file provided" });
                }

                if (request.BuildingId <= 0)
                {
                    _logger.LogWarning("Invalid buildingId in request: {BuildingId}", request.BuildingId);
                    return BadRequest(new { success = false, message = "Valid buildingId is required" });
                }

                _logger.LogInformation("Processing file: {FileName}, Size: {FileSize}, BuildingId: {BuildingId}",
                    request.File.FileName, request.File.Length, request.BuildingId);

                // Basic file validation
                var allowedExtensions = new[] { ".jpg", ".jpeg", ".png", ".gif", ".pdf" };
                var fileExtension = Path.GetExtension(request.File.FileName).ToLowerInvariant();

                if (!allowedExtensions.Contains(fileExtension))
                {
                    _logger.LogWarning("Invalid file type: {Extension}", fileExtension);
                    return BadRequest(new { success = false, message = "Invalid file type. Allowed: jpg, jpeg, png, gif, pdf" });
                }

                // Check file size (10MB limit for general files, 5MB for profiles)
                var maxFileSize = request.SubFolder == "profiles" ? 5 * 1024 * 1024 : 10 * 1024 * 1024;
                if (request.File.Length > maxFileSize)
                {
                    var maxSizeMB = maxFileSize / (1024 * 1024);
                    _logger.LogWarning("File too large: {FileSize}, Max: {MaxSize}", request.File.Length, maxFileSize);
                    return BadRequest(new { success = false, message = $"File size exceeds {maxSizeMB}MB limit" });
                }

                // Generate folder structure - Updated to use C: drive
                var now = DateTime.Now;
                var monthlyFolder = $"{now.Month:D2}{now.Year}"; // Format: 012025, 022025, etc.
                var baseImagePath = @"c:\images"; // Updated to C: drive
                var subFolder = request.SubFolder ?? "general";
                var fullFolderPath = Path.Combine(baseImagePath, subFolder, monthlyFolder);

                _logger.LogInformation("Target folder: {FolderPath}", fullFolderPath);

                // Create directory if it doesn't exist (including all parent directories)
                if (!Directory.Exists(fullFolderPath))
                {
                    _logger.LogInformation("Creating directory structure: {FolderPath}", fullFolderPath);
                    try
                    {
                        Directory.CreateDirectory(fullFolderPath);
                        _logger.LogInformation("Directory structure created successfully: {FolderPath}", fullFolderPath);
                    }
                    catch (Exception dirEx)
                    {
                        _logger.LogError(dirEx, "Failed to create directory: {FolderPath}", fullFolderPath);
                        throw new Exception($"Failed to create directory structure: {dirEx.Message}");
                    }
                }

                // Generate unique filename with user identifier for profiles
                var timestamp = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
                var fileName = request.SubFolder == "profiles" && request.UserId.HasValue
                    ? $"profile_user_{request.UserId}_{timestamp}{fileExtension}"
                    : $"{subFolder}_{timestamp}{fileExtension}";

                var filePath = Path.Combine(fullFolderPath, fileName);

                _logger.LogInformation("Saving file to: {FilePath}", filePath);

                // Save file
                try
                {
                    using (var stream = new FileStream(filePath, FileMode.Create))
                    {
                        await request.File.CopyToAsync(stream);
                    }
                    _logger.LogInformation("File saved successfully: {FilePath}", filePath);
                }
                catch (Exception fileEx)
                {
                    _logger.LogError(fileEx, "Failed to save file: {FilePath}", filePath);
                    throw new Exception($"Failed to save file: {fileEx.Message}");
                }

                // If this is a profile picture, update the user's ProfileImagePath in the database
                if (request.SubFolder == "profiles" && request.UserId.HasValue)
                {
                    try
                    {
                        _logger.LogInformation("Updating user {UserId} profile image path to: {FilePath}", request.UserId, filePath);

                        var user = await _context.Users.FirstOrDefaultAsync(u => u.UserID == request.UserId.Value);
                        if (user != null)
                        {
                            // Delete old profile picture if it exists
                            if (!string.IsNullOrEmpty(user.ProfileImagePath) && System.IO.File.Exists(user.ProfileImagePath))
                            {
                                try
                                {
                                    System.IO.File.Delete(user.ProfileImagePath);
                                    _logger.LogInformation("Old profile picture deleted: {OldPath}", user.ProfileImagePath);
                                }
                                catch (Exception deleteEx)
                                {
                                    _logger.LogWarning(deleteEx, "Failed to delete old profile picture: {OldPath}", user.ProfileImagePath);
                                }
                            }

                            // Update user with new profile image path
                            user.ProfileImagePath = filePath;
                            _context.Users.Update(user);
                            await _context.SaveChangesAsync();

                            _logger.LogInformation("User profile image path updated successfully for user {UserId}", request.UserId);
                        }
                        else
                        {
                            _logger.LogWarning("User not found with ID: {UserId}", request.UserId);
                        }
                    }
                    catch (Exception dbEx)
                    {
                        _logger.LogError(dbEx, "Error updating user profile image path in database");
                        // Don't fail the entire operation, just log the error
                    }
                }

                return Ok(new
                {
                    success = true,
                    message = "File uploaded successfully",
                    data = new
                    {
                        fileName = fileName,
                        filePath = filePath,
                        fileSize = request.File.Length,
                        monthlyFolder = monthlyFolder,
                        subFolder = subFolder,
                        buildingId = request.BuildingId,
                        relativePath = Path.Combine(subFolder, monthlyFolder, fileName),
                        userId = request.UserId
                    }
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error uploading image with model");
                _loggerService.LogErrorAsync("UploadImageController", "UploadImageWithModel", ex, $"Building ID: {request?.BuildingId}");
                return StatusCode(500, new
                {
                    success = false,
                    message = "Internal server error",
                    error = ex.Message
                });
            }
        }

        [HttpPost("DeleteImage")]
        public async Task<IActionResult> DeleteImage([FromBody] DeleteImageRequest request)
        {
            try
            {
                _logger.LogInformation("DeleteImage called with FilePath: {FilePath}, UserId: {UserId}",
                    request?.FilePath, request?.UserId);

                if (request == null || string.IsNullOrEmpty(request.FilePath))
                {
                    return BadRequest(new { success = false, message = "File path is required" });
                }

                // Delete the physical file
                if (System.IO.File.Exists(request.FilePath))
                {
                    System.IO.File.Delete(request.FilePath);
                    _logger.LogInformation("File deleted: {FilePath}", request.FilePath);
                }

                // If this is a profile picture deletion, update the user record
                if (request.UserId.HasValue)
                {
                    try
                    {
                        var user = await _context.Users.FirstOrDefaultAsync(u => u.UserID == request.UserId.Value);
                        if (user != null && user.ProfileImagePath == request.FilePath)
                        {
                            user.ProfileImagePath = null;
                            _context.Users.Update(user);
                            await _context.SaveChangesAsync();
                            _logger.LogInformation("User profile image path cleared for user {UserId}", request.UserId);
                        }
                    }
                    catch (Exception dbEx)
                    {
                        _logger.LogError(dbEx, "Error clearing user profile image path in database");
                    }
                }

                return Ok(new { success = true, message = "File deleted successfully" });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error deleting image");
                _loggerService.LogErrorAsync("UploadImageController", "DeleteImage", ex, $"File name: {request.FilePath}");
                return StatusCode(500, new
                {
                    success = false,
                    message = "Internal server error",
                    error = ex.Message
                });
            }
        }

        [HttpGet("GetImage")]
        public async Task<IActionResult> GetImage([FromQuery] string filePath)
        {
            try
            {
                _logger.LogInformation("GetImage called with FilePath: {FilePath}", filePath);

                if (string.IsNullOrEmpty(filePath))
                {
                    return BadRequest(new { success = false, message = "File path is required" });
                }

                if (!System.IO.File.Exists(filePath))
                {
                    _logger.LogWarning("File not found: {FilePath}", filePath);
                    return NotFound(new { success = false, message = "File not found" });
                }

                var fileBytes = await System.IO.File.ReadAllBytesAsync(filePath);
                var contentType = GetContentType(filePath);
                var fileName = Path.GetFileName(filePath);

                _logger.LogInformation("Returning file: {FileName}, Size: {Size}", fileName, fileBytes.Length);

                // Set proper headers for download
                Response.Headers.Add("Content-Disposition", $"attachment; filename=\"{fileName}\"");

                return File(fileBytes, contentType, fileName);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error retrieving image");
                return StatusCode(500, new
                {
                    success = false,
                    message = "Internal server error",
                    error = ex.Message
                });
            }
        }

        [HttpGet("ViewImage")]
        public async Task<IActionResult> ViewImage([FromQuery] string filePath)
        {
            try
            {
                _logger.LogInformation("ViewImage called with FilePath: {FilePath}", filePath);

                if (string.IsNullOrEmpty(filePath))
                {
                    return BadRequest(new { success = false, message = "File path is required" });
                }

                if (!System.IO.File.Exists(filePath))
                {
                    _logger.LogWarning("File not found: {FilePath}", filePath);
                    return NotFound(new { success = false, message = "File not found" });
                }

                var fileBytes = await System.IO.File.ReadAllBytesAsync(filePath);
                var contentType = GetContentType(filePath);

                _logger.LogInformation("Returning file for view: {FilePath}, Size: {Size}", filePath, fileBytes.Length);

                // Return file for inline viewing (not download)
                return File(fileBytes, contentType);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error viewing image");
                return StatusCode(500, new
                {
                    success = false,
                    message = "Internal server error",
                    error = ex.Message
                });
            }
        }

        [HttpPost("CreateFolderImage")]
        public async Task<IActionResult> CreateFolderImage([FromBody] CreateFolderRequest request)
        {
            try
            {
                _logger.LogInformation("CreateFolderImage called with SubFolder: {SubFolder}, TargetDate: {TargetDate}",
                    request.SubFolder, request.TargetDate);

                var now = request.TargetDate ?? DateTime.Now;
                var monthlyFolder = $"{now.Month:D2}{now.Year}"; // Updated format
                var baseImagePath = @"d:\images"; // Updated to D: drive
                var subFolder = request.SubFolder ?? "general";
                var folderPath = Path.Combine(baseImagePath, subFolder, monthlyFolder);

                _logger.LogInformation("Target folder: {FolderPath}", folderPath);

                try
                {
                    if (!Directory.Exists(folderPath))
                    {
                        Directory.CreateDirectory(folderPath);
                        _logger.LogInformation("Folder created: {FolderPath}", folderPath);
                    }
                    else
                    {
                        _logger.LogInformation("Folder already exists: {FolderPath}", folderPath);
                    }
                }
                catch (Exception dirEx)
                {
                    _logger.LogError(dirEx, "Failed to create folder: {FolderPath}", folderPath);
                    throw new Exception($"Failed to create folder structure: {dirEx.Message}");
                }

                return Ok(new
                {
                    success = true,
                    message = "Folder operation completed",
                    folderPath = folderPath,
                    folderName = monthlyFolder,
                    subFolder = subFolder,
                    exists = Directory.Exists(folderPath)
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error creating folder");
                return StatusCode(500, new
                {
                    success = false,
                    message = "Internal server error",
                    error = ex.Message
                });
            }
        }

        [HttpGet("GetFolderContents")]
        public async Task<IActionResult> GetFolderContents([FromQuery] string? folderName = null, [FromQuery] string? subFolder = null)
        {
            try
            {
                _logger.LogInformation("GetFolderContents called with folderName: {FolderName}, subFolder: {SubFolder}",
                    folderName, subFolder);

                string folderPath;
                var baseImagePath = @"d:\images"; // Updated to D: drive
                var targetSubFolder = subFolder ?? "general";

                if (string.IsNullOrEmpty(folderName))
                {
                    // Get current month folder
                    var now = DateTime.Now;
                    var monthlyFolder = $"{now.Month:D2}{now.Year}"; // Updated format
                    folderPath = Path.Combine(baseImagePath, targetSubFolder, monthlyFolder);
                }
                else
                {
                    folderPath = Path.Combine(baseImagePath, targetSubFolder, folderName);
                }

                _logger.LogInformation("Looking for folder: {FolderPath}", folderPath);

                if (!Directory.Exists(folderPath))
                {
                    _logger.LogWarning("Folder not found: {FolderPath}", folderPath);
                    return NotFound(new { success = false, message = "Folder not found" });
                }

                var files = Directory.GetFiles(folderPath)
                    .Select(filePath => new
                    {
                        fileName = Path.GetFileName(filePath),
                        filePath = filePath,
                        fileSize = new FileInfo(filePath).Length,
                        createdDate = System.IO.File.GetCreationTime(filePath),
                        extension = Path.GetExtension(filePath),
                        relativePath = Path.GetRelativePath(baseImagePath, filePath)
                    })
                    .OrderByDescending(f => f.createdDate)
                    .ToList();

                _logger.LogInformation("Found {FileCount} files in folder: {FolderPath}", files.Count, folderPath);

                return Ok(new
                {
                    success = true,
                    folderPath = folderPath,
                    folderName = Path.GetFileName(folderPath),
                    subFolder = targetSubFolder,
                    fileCount = files.Count,
                    files = files
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error getting folder contents");
                return StatusCode(500, new
                {
                    success = false,
                    message = "Internal server error",
                    error = ex.Message
                });
            }
        }

        [HttpGet("GetAllFolders")]
        public async Task<IActionResult> GetAllFolders([FromQuery] string? subFolder = null)
        {
            try
            {
                _logger.LogInformation("GetAllFolders called for subFolder: {SubFolder}", subFolder);

                var baseImagePath = @"d:\images"; // Updated to D: drive
                var targetSubFolder = subFolder ?? "general";
                var searchPath = Path.Combine(baseImagePath, targetSubFolder);

                if (!Directory.Exists(searchPath))
                {
                    try
                    {
                        Directory.CreateDirectory(searchPath);
                        _logger.LogInformation("Created base directory: {SearchPath}", searchPath);
                    }
                    catch (Exception dirEx)
                    {
                        _logger.LogError(dirEx, "Failed to create base directory: {SearchPath}", searchPath);
                        throw new Exception($"Failed to create base directory: {dirEx.Message}");
                    }
                }

                var folders = Directory.GetDirectories(searchPath)
                    .Select(folderPath => new
                    {
                        folderName = Path.GetFileName(folderPath),
                        folderPath = folderPath,
                        createdDate = Directory.GetCreationTime(folderPath),
                        fileCount = Directory.GetFiles(folderPath).Length,
                        subFolder = targetSubFolder
                    })
                    .OrderByDescending(f => f.createdDate)
                    .ToList();

                _logger.LogInformation("Found {FolderCount} folders in base path", folders.Count);

                return Ok(new
                {
                    success = true,
                    basePath = searchPath,
                    subFolder = targetSubFolder,
                    folderCount = folders.Count,
                    folders = folders
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error getting all folders");
                return StatusCode(500, new
                {
                    success = false,
                    message = "Internal server error",
                    error = ex.Message
                });
            }
        }

        // Test endpoint for folder creation
        [HttpGet("TestFolder")]
        public IActionResult TestFolder()
        {
            try
            {
                var now = DateTime.Now;
                var monthlyFolder = $"{now.Month:D2}{now.Year}"; // Updated format
                var baseImagePath = @"d:\images"; // Updated to D: drive
                var folderPath = Path.Combine(baseImagePath, "general", monthlyFolder);

                // Test folder creation
                bool folderCreated = false;
                string creationMessage = "";

                if (!Directory.Exists(folderPath))
                {
                    try
                    {
                        Directory.CreateDirectory(folderPath);
                        folderCreated = true;
                        creationMessage = "Folder created successfully";
                    }
                    catch (Exception ex)
                    {
                        creationMessage = $"Failed to create folder: {ex.Message}";
                    }
                }
                else
                {
                    creationMessage = "Folder already exists";
                }

                return Ok(new
                {
                    message = "Folder test completed",
                    currentDate = now,
                    monthlyFolder = monthlyFolder,
                    baseImagePath = baseImagePath,
                    fullPath = folderPath,
                    baseExists = Directory.Exists(baseImagePath),
                    fullExists = Directory.Exists(folderPath),
                    folderCreated = folderCreated,
                    creationMessage = creationMessage
                });
            }
            catch (Exception ex)
            {
                return StatusCode(500, new
                {
                    error = ex.Message,
                    stackTrace = ex.StackTrace
                });
            }
        }

        private string GetContentType(string filePath)
        {
            var extension = Path.GetExtension(filePath).ToLowerInvariant();

            if (extension == ".jpg" || extension == ".jpeg") return "image/jpeg";
            if (extension == ".png") return "image/png";
            if (extension == ".gif") return "image/gif";
            if (extension == ".pdf") return "application/pdf";
            if (extension == ".html") return "text/html";

            return "application/octet-stream";
        }
    }

    public class DeleteImageRequest
    {
        public string FilePath { get; set; } = string.Empty;
        public int? UserId { get; set; } // Add UserId for profile picture deletions
    }

    public class CreateFolderRequest
    {
        public string? CustomFolderName { get; set; }
        public DateTime? TargetDate { get; set; }
        public string? SubFolder { get; set; } = "general"; // "receipts", "expenses", "general", "profiles"
    }
}