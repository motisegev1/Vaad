using Vaad_Api.Middleware;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using VaadReact.Server.Data;
using System.Text;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using Vaad_Api.Services;

namespace Vaad_Api.Controllers
{
    // Files live under ImagesRoot\{subFolder}\{MMYYYY}\{generated name}. Every path that comes from a client is
    // resolved and must stay inside ImagesRoot, and reading / deleting a file needs rights on the building of the
    // record (expense / payment / task / profile) that references it.
    [Authorize]
    [ApiController]
    [Route("api/[controller]")]
    public class UploadImageController : ControllerBase
    {
        private readonly ApplicationDbContext _context;
        private readonly ILogger<UploadImageController> _logger;
        private readonly ILoggerService _loggerService;

        private const string ImagesRoot = @"c:\images";

        // Sub-folders the clients use; anything else is stored under "general"
        private static readonly HashSet<string> AllowedSubFolders = new(StringComparer.OrdinalIgnoreCase)
        {
            "general", "receipts", "expenses", "tasks", "profiles", "documents", "payments", "events", "messages", "notifications", "users"
        };

        private static readonly string[] AllowedUploadExtensions = { ".jpg", ".jpeg", ".png", ".gif", ".pdf" };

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
            public int? UserId { get; set; } // Profile pictures: must be the caller (admins may set anyone's)
        }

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

        /* ---------- access helpers ---------- */

        private bool IsAdmin => User.FindFirst("isAdmin")?.Value == "true";
        private int? CurrentUserId => int.TryParse(User.FindFirst("userId")?.Value, out var id) ? id : null;

        private async Task<bool> CanManageBuildingAsync(int buildingId)
        {
            if (IsAdmin) return true;
            if (CurrentUserId is not int userId) return false;
            if (await SubscriptionLock.IsLockedForRequestAsync(HttpContext, buildingId)) return false;
            var write = ViewOnlyMiddleware.IsWrite(HttpContext); // a view-only user may only read
            return await _context.UserBuildings.AnyAsync(ub => ub.UserID == userId && ub.BuildingID == buildingId && ub.IsActive &&
                                                              (ub.IsManager == "כן" || ub.IsVaad == "כן") &&
                                                              (!write || !ub.ViewOnly));
        }

        private ObjectResult Forbidden() => StatusCode(403, new { success = false, message = "אין לך הרשאה לקובץ זה" });

        private static string SafeSubFolder(string? subFolder, string fallback) =>
            !string.IsNullOrWhiteSpace(subFolder) && AllowedSubFolders.Contains(subFolder.Trim()) ? subFolder.Trim().ToLowerInvariant() : fallback;

        // Only letters, digits, '-' and '_' survive in a client-supplied name part
        private static string SafeNamePart(string? value) =>
            Regex.Replace(value ?? "", @"[^A-Za-z0-9_\-]", "").Trim('-', '_');

        // The full path, or null when it is empty or points outside ImagesRoot (e.g. "..\" or another drive)
        private static string? ResolveInsideRoot(string? filePath)
        {
            if (string.IsNullOrWhiteSpace(filePath)) return null;
            try
            {
                var root = Path.GetFullPath(ImagesRoot).TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar;
                var full = Path.GetFullPath(Path.IsPathRooted(filePath) ? filePath : Path.Combine(ImagesRoot, filePath));
                return full.StartsWith(root, StringComparison.OrdinalIgnoreCase) ? full : null;
            }
            catch
            {
                return null;
            }
        }

        // May the caller read (or delete) this file? Decided by the records that reference it:
        //   expense / payment / task -> manager or vaad of that building;
        //   profile picture -> anyone signed in may view it, only its owner (or an admin) may delete it;
        //   referenced by nothing (just uploaded, not saved yet) -> any signed-in staff user.
        private async Task<bool> CanAccessFileAsync(string requestedPath, string fullPath, bool forDelete)
        {
            if (IsAdmin) return true;
            var paths = new[] { requestedPath, fullPath }.Distinct(StringComparer.OrdinalIgnoreCase).ToList();

            var buildingIds = new List<int>();
            buildingIds.AddRange(await _context.Expenses
                .Where(e => e.ReceiptImageURL != null && paths.Contains(e.ReceiptImageURL))
                .Select(e => e.BuildingID).ToListAsync());
            buildingIds.AddRange(await _context.Tasks
                .Where(t => t.TaskImageURL != null && t.BuildingID != null && paths.Contains(t.TaskImageURL))
                .Select(t => t.BuildingID!.Value).ToListAsync());
            buildingIds.AddRange(await _context.Payments
                .Where(p => (p.ReceiptFilePath != null && paths.Contains(p.ReceiptFilePath)) ||
                            (p.EmailFilePath != null && paths.Contains(p.EmailFilePath)))
                .Join(_context.Apartments, p => p.ApartmentID, a => a.ApartmentID, (p, a) => a.BuildingID)
                .ToListAsync());

            var profileOwners = await _context.Users
                .Where(u => u.ProfileImagePath != null && paths.Contains(u.ProfileImagePath))
                .Select(u => u.UserID).ToListAsync();

            if (buildingIds.Count == 0 && profileOwners.Count == 0)
            {
                return true; // not referenced by any record
            }

            foreach (var buildingId in buildingIds.Distinct())
            {
                if (await CanManageBuildingAsync(buildingId)) return true;
            }

            if (profileOwners.Count > 0)
            {
                return !forDelete || (CurrentUserId is int me && profileOwners.Contains(me));
            }

            return false;
        }

        private static string GetContentType(string filePath)
        {
            var extension = Path.GetExtension(filePath).ToLowerInvariant();

            if (extension == ".jpg" || extension == ".jpeg") return "image/jpeg";
            if (extension == ".png") return "image/png";
            if (extension == ".gif") return "image/gif";
            if (extension == ".pdf") return "application/pdf";
            if (extension == ".html") return "text/html";

            return "application/octet-stream";
        }

        // Stored e-mail HTML is shown in a sandbox (no scripts, own origin), so it can never act as the app
        private void AddSafeViewHeaders(string filePath)
        {
            Response.Headers["X-Content-Type-Options"] = "nosniff";
            if (Path.GetExtension(filePath).Equals(".html", StringComparison.OrdinalIgnoreCase))
            {
                Response.Headers["Content-Security-Policy"] = "sandbox; default-src 'none'; img-src * data:; style-src 'unsafe-inline'";
            }
        }

        /* ---------- endpoints ---------- */

        [HttpPost("SaveEmailContent")]
        public async Task<IActionResult> SaveEmailContent([FromBody] SaveEmailContentRequest request)
        {
            try
            {
                if (string.IsNullOrEmpty(request.EmailContent))
                {
                    return BadRequest(new { success = false, message = "לא התקבל תוכן" });
                }

                if (request.BuildingId <= 0)
                {
                    return BadRequest(new { success = false, message = "לא נבחר בניין" });
                }

                if (!await CanManageBuildingAsync(request.BuildingId))
                {
                    return Forbidden();
                }

                var now = DateTime.Now;
                var monthlyFolder = $"{now.Month:D2}{now.Year}"; // Format: 012025, 022025, etc.
                var subFolder = SafeSubFolder(request.SubFolder, "receipts");
                var fullFolderPath = Path.Combine(ImagesRoot, subFolder, monthlyFolder);
                Directory.CreateDirectory(fullFolderPath);

                // The name is always generated here; a client name only contributes safe characters
                var timestamp = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
                var requestedName = SafeNamePart(Path.GetFileNameWithoutExtension(request.FileName ?? ""));
                var identifier = requestedName.Length > 0 ? requestedName
                    : !string.IsNullOrEmpty(SafeNamePart(request.PaymentId)) ? $"payment_{SafeNamePart(request.PaymentId)}"
                    : !string.IsNullOrEmpty(SafeNamePart(request.ReferenceNumber)) ? $"ref_{SafeNamePart(request.ReferenceNumber)}"
                    : "email";
                var fileName = $"{identifier}_{timestamp}.html";
                var filePath = Path.Combine(fullFolderPath, fileName);

                await System.IO.File.WriteAllTextAsync(filePath, request.EmailContent, Encoding.UTF8);

                return Ok(new
                {
                    success = true,
                    message = "Email content saved successfully",
                    data = new
                    {
                        fileName,
                        filePath,
                        fileSize = Encoding.UTF8.GetBytes(request.EmailContent).Length,
                        monthlyFolder,
                        subFolder,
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
                await _loggerService.LogErrorAsync("UploadImageController", "SaveEmailContent", ex);
                return StatusCode(500, new { success = false, message = "אירעה שגיאה בשרת. אנא נסה שוב." });
            }
        }

        [HttpPost("AddImage"), OwnAccount]
        [Consumes("multipart/form-data")]
        [ProducesResponseType(StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status400BadRequest)]
        [ProducesResponseType(StatusCodes.Status500InternalServerError)]
        public async Task<IActionResult> AddImage([FromForm] UploadImageRequest request)
        {
            try
            {
                if (request.File == null || request.File.Length == 0)
                {
                    return BadRequest(new { success = false, message = "לא נבחר קובץ" });
                }

                if (request.BuildingId <= 0)
                {
                    return BadRequest(new { success = false, message = "לא נבחר בניין" });
                }

                var subFolder = SafeSubFolder(request.SubFolder, "general");
                var isProfile = subFolder == "profiles";

                // Profile picture: your own (an admin may set anyone's). Any other file: a building you manage.
                int? profileUserId = null;
                if (isProfile)
                {
                    profileUserId = request.UserId ?? CurrentUserId;
                    if (profileUserId == null || (!IsAdmin && profileUserId != CurrentUserId))
                    {
                        return Forbidden();
                    }
                }
                else if (!await CanManageBuildingAsync(request.BuildingId))
                {
                    return Forbidden();
                }

                var fileExtension = Path.GetExtension(request.File.FileName).ToLowerInvariant();
                if (!AllowedUploadExtensions.Contains(fileExtension))
                {
                    return BadRequest(new { success = false, message = "סוג הקובץ אינו נתמך. אפשר להעלות jpg, png, gif או pdf" });
                }

                // 10MB limit for general files, 5MB for profiles
                var maxFileSize = isProfile ? 5 * 1024 * 1024 : 10 * 1024 * 1024;
                if (request.File.Length > maxFileSize)
                {
                    return BadRequest(new { success = false, message = $"הקובץ גדול מ-{maxFileSize / (1024 * 1024)}MB" });
                }

                var now = DateTime.Now;
                var monthlyFolder = $"{now.Month:D2}{now.Year}";
                var fullFolderPath = Path.Combine(ImagesRoot, subFolder, monthlyFolder);
                Directory.CreateDirectory(fullFolderPath);

                // Unique, server-generated name (the random part keeps two uploads in the same second apart)
                var timestamp = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
                var random = Guid.NewGuid().ToString("N")[..8];
                var fileName = isProfile
                    ? $"profile_user_{profileUserId}_{timestamp}_{random}{fileExtension}"
                    : $"{subFolder}_{timestamp}_{random}{fileExtension}";
                var filePath = Path.Combine(fullFolderPath, fileName);

                using (var stream = new FileStream(filePath, FileMode.CreateNew))
                {
                    await request.File.CopyToAsync(stream);
                }

                if (isProfile)
                {
                    try
                    {
                        var user = await _context.Users.FirstOrDefaultAsync(u => u.UserID == profileUserId);
                        if (user != null)
                        {
                            // Delete the old picture - only when it is inside the images folder
                            var oldPath = ResolveInsideRoot(user.ProfileImagePath);
                            if (oldPath != null && System.IO.File.Exists(oldPath))
                            {
                                try { System.IO.File.Delete(oldPath); }
                                catch (Exception deleteEx) { _logger.LogWarning(deleteEx, "Failed to delete old profile picture"); }
                            }

                            user.ProfileImagePath = filePath;
                            await _context.SaveChangesAsync();
                        }
                    }
                    catch (Exception dbEx)
                    {
                        _logger.LogError(dbEx, "Error updating user profile image path in database");
                    }
                }

                return Ok(new
                {
                    success = true,
                    message = "File uploaded successfully",
                    data = new
                    {
                        fileName,
                        filePath,
                        fileSize = request.File.Length,
                        monthlyFolder,
                        subFolder,
                        buildingId = request.BuildingId,
                        relativePath = Path.Combine(subFolder, monthlyFolder, fileName),
                        userId = profileUserId
                    }
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error uploading image");
                await _loggerService.LogErrorAsync("UploadImageController", "AddImage", ex, $"Building ID: {request?.BuildingId}");
                return StatusCode(500, new { success = false, message = "אירעה שגיאה בשרת. אנא נסה שוב." });
            }
        }

        [HttpPost("DeleteImage"), OwnAccount]
        public async Task<IActionResult> DeleteImage([FromBody] DeleteImageRequest request)
        {
            try
            {
                if (request == null || string.IsNullOrEmpty(request.FilePath))
                {
                    return BadRequest(new { success = false, message = "לא נבחר קובץ" });
                }

                var fullPath = ResolveInsideRoot(request.FilePath);
                if (fullPath == null)
                {
                    return BadRequest(new { success = false, message = "הקובץ לא נמצא" });
                }

                if (!await CanAccessFileAsync(request.FilePath, fullPath, forDelete: true))
                {
                    return Forbidden();
                }

                if (System.IO.File.Exists(fullPath))
                {
                    System.IO.File.Delete(fullPath);
                }

                // A profile picture: clear it from its owner's record
                var owner = await _context.Users.FirstOrDefaultAsync(u => u.ProfileImagePath == request.FilePath || u.ProfileImagePath == fullPath);
                if (owner != null)
                {
                    owner.ProfileImagePath = null;
                    await _context.SaveChangesAsync();
                }

                return Ok(new { success = true, message = "File deleted successfully" });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error deleting image");
                await _loggerService.LogErrorAsync("UploadImageController", "DeleteImage", ex);
                return StatusCode(500, new { success = false, message = "אירעה שגיאה בשרת. אנא נסה שוב." });
            }
        }

        [HttpGet("GetImage")]
        public async Task<IActionResult> GetImage([FromQuery] string filePath)
        {
            try
            {
                var fullPath = ResolveInsideRoot(filePath);
                if (fullPath == null)
                {
                    return BadRequest(new { success = false, message = "הקובץ לא נמצא" });
                }

                if (!System.IO.File.Exists(fullPath))
                {
                    return NotFound(new { success = false, message = "הקובץ לא נמצא" });
                }

                if (!await CanAccessFileAsync(filePath, fullPath, forDelete: false))
                {
                    return Forbidden();
                }

                var fileBytes = await System.IO.File.ReadAllBytesAsync(fullPath);
                var fileName = Path.GetFileName(fullPath);
                AddSafeViewHeaders(fullPath);

                // File(..., fileName) sends it as an attachment (download)
                return File(fileBytes, GetContentType(fullPath), fileName);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error getting image");
                return StatusCode(500, new { success = false, message = "אירעה שגיאה בשרת. אנא נסה שוב." });
            }
        }

        [HttpGet("ViewImage")]
        public async Task<IActionResult> ViewImage([FromQuery] string filePath)
        {
            try
            {
                var fullPath = ResolveInsideRoot(filePath);
                if (fullPath == null)
                {
                    return BadRequest(new { success = false, message = "הקובץ לא נמצא" });
                }

                if (!System.IO.File.Exists(fullPath))
                {
                    return NotFound(new { success = false, message = "הקובץ לא נמצא" });
                }

                if (!await CanAccessFileAsync(filePath, fullPath, forDelete: false))
                {
                    return Forbidden();
                }

                var fileBytes = await System.IO.File.ReadAllBytesAsync(fullPath);
                AddSafeViewHeaders(fullPath);

                // Inline viewing (not download)
                return File(fileBytes, GetContentType(fullPath));
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error viewing image");
                return StatusCode(500, new { success = false, message = "אירעה שגיאה בשרת. אנא נסה שוב." });
            }
        }
    }

    public class DeleteImageRequest
    {
        public string FilePath { get; set; } = string.Empty;
        public int? UserId { get; set; } // Ignored: a profile picture's owner comes from the database
    }
}
