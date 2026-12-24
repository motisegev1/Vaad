using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using System.Security.Cryptography;
using System.Text;
using Microsoft.IdentityModel.Tokens;
using Vaad_Api.Models;
using Vaad_Api.Services;
using VaadReact.Server.Data;
using VaadReact.Server.Models;

namespace Vaad_Api.Controllers
{
    /// <summary>
    /// Event attendance approvals.
    ///
    /// Management actions require a staff JWT for the building. The resident-facing link actions
    /// (AcceptedApproved, ApproveEventWithPhone, SubmitPhoneApproval) are anonymous, but every link carries an
    /// HMAC signature ("sig") over exactly what it may approve, so a link can't be edited to approve for another
    /// user / building / event:
    ///   - email link:    buildingId = "{AES(buildingId)}.{HMAC('email'|buildingId|userId|eventName|dateTime)}"
    ///   - WhatsApp link: sig = HMAC('phone'|buildingId||eventName|dateTime), issued by GetEventApprovalLink.
    /// </summary>
    [ApiController]
    [Route("api/[controller]")]
    [Authorize]
    public class ApproversController : ControllerBase
    {
        private const string InvalidLinkMessage = "הקישור אינו תקף או שפג תוקפו. בקשו מוועד הבית לשלוח הזמנה חדשה.";

        private readonly ApplicationDbContext _context;
        private readonly IEmailService _emailService;
        private readonly IConfiguration _configuration;
        private readonly ILogger<ExternalDashboardController> _logger;
        private readonly IPhoneNumberService _phoneNumberService;
        private readonly ILoggerService _loggerService;
        private readonly IBuildingAccess _access;

        // Encryption key - should be stored in appsettings.json in production
        private readonly string _encryptionKey;

        public ApproversController(
            ApplicationDbContext context,
            IEmailService emailService,
            IConfiguration configuration,
            ILogger<ExternalDashboardController> logger,
            IPhoneNumberService phoneNumberService,
            ILoggerService loggerService,
            IBuildingAccess access)
        {
            _context = context;
            _emailService = emailService;
            _configuration = configuration;
            _logger = logger;
            _phoneNumberService = phoneNumberService;
            _loggerService = loggerService;
            _access = access;

            // Get encryption key from configuration
            _encryptionKey = _configuration["EncryptionKey"] ?? "your-32-character-secret-key-here!";
        }

        /* ---------- approval-link signatures ---------- */

        private byte[] LinkKey()
        {
            static bool IsReal(string? v) => !string.IsNullOrWhiteSpace(v) && v.Length >= 32 &&
                !v.StartsWith("YOUR_", StringComparison.OrdinalIgnoreCase) && !v.StartsWith("your-", StringComparison.OrdinalIgnoreCase);

            var secret = _configuration["EncryptionKey"];
            if (!IsReal(secret)) secret = _configuration["Jwt:Key"];
            if (!IsReal(secret)) throw new InvalidOperationException("No approval-link secret is configured (EncryptionKey or Jwt:Key)");
            return HMACSHA256.HashData(Encoding.UTF8.GetBytes(secret!), Encoding.UTF8.GetBytes("bildi-event-approval-link"));
        }

        private string SignLink(string purpose, int buildingId, string userId, string eventName, string dateTime)
        {
            // Length-prefixed fields, so values can't be shifted between fields
            var payload = string.Join("|", new[] { purpose, buildingId.ToString(), userId ?? "", eventName ?? "", dateTime ?? "" }
                .Select(v => $"{v.Length}:{v}"));
            var mac = HMACSHA256.HashData(LinkKey(), Encoding.UTF8.GetBytes(payload)).AsSpan(0, 16).ToArray();
            return Base64UrlEncoder.Encode(mac);
        }

        private bool VerifyLink(string? sig, string purpose, int buildingId, string userId, string eventName, string dateTime)
        {
            if (string.IsNullOrWhiteSpace(sig)) return false;
            try
            {
                var expected = Encoding.ASCII.GetBytes(SignLink(purpose, buildingId, userId, eventName, dateTime));
                var given = Encoding.ASCII.GetBytes(sig.Trim());
                return CryptographicOperations.FixedTimeEquals(expected, given);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Approval link verification failed");
                return false;
            }
        }

        private static string H(string? value) => System.Net.WebUtility.HtmlEncode(value ?? string.Empty);

        private ContentResult HtmlPage(string html) => Content(html, "text/html; charset=utf-8");

        // Resident clicks the per-user link from the invitation email
        [AllowAnonymous]
        [HttpGet("AcceptedApproved")]
        public async Task<IActionResult> AcceptedApproved([FromQuery] string buildingId, [FromQuery] string userId, [FromQuery] string eventName, [FromQuery] string dateTime)
        {
            try
            {
                _logger.LogInformation($"AcceptedApproved called with userId: {userId}, eventName: {eventName}");

                // Validate required parameters
                if (string.IsNullOrEmpty(buildingId) || string.IsNullOrEmpty(userId) || string.IsNullOrEmpty(eventName))
                {
                    return HtmlPage(GenerateErrorPage(InvalidLinkMessage));
                }

                // buildingId = "{encrypted building id}.{signature}"
                var parts = buildingId.Split('.');
                if (parts.Length != 2)
                {
                    return HtmlPage(GenerateErrorPage(InvalidLinkMessage));
                }

                // Decrypt building ID
                string decryptedBuildingId;
                try
                {
                    decryptedBuildingId = DecryptString(parts[0]);
                }
                catch
                {
                    return HtmlPage(GenerateErrorPage(InvalidLinkMessage));
                }

                // Parse user ID and building ID
                if (!int.TryParse(userId, out int userIdInt) || !int.TryParse(decryptedBuildingId, out int buildingIdInt))
                {
                    return HtmlPage(GenerateErrorPage(InvalidLinkMessage));
                }

                // The signature binds building, user, event name and date - none of them can be edited in the link
                if (!VerifyLink(parts[1], "email", buildingIdInt, userId, eventName, dateTime ?? ""))
                {
                    _logger.LogWarning($"Rejected approval link with a bad signature (user {userIdInt}, building {buildingIdInt})");
                    return HtmlPage(GenerateErrorPage(InvalidLinkMessage));
                }

                // Verify user belongs to this building
                var userBuilding = _context.UserBuildings
                    .FirstOrDefault(ub => ub.UserID == userIdInt
                                          && ub.BuildingID == buildingIdInt
                                          && ub.IsActive
                                          && (ub.EndDate == null || ub.EndDate > DateTime.Now));

                if (userBuilding == null)
                {
                    return Unauthorized("User not authorized for this building");
                }

                // Get user details for display
                var user = _context.Users.FirstOrDefault(u => u.UserID == userIdInt);
                if (user == null)
                {
                    return NotFound("User not found");
                }

                // Check if user already approved this event
                var existingApproval = _context.EventApprovals
                    .FirstOrDefault(ea => ea.UserId == userIdInt
                                          && ea.EventName == eventName
                                          && ea.DateTime == dateTime
                                          && ea.BuildingId == buildingIdInt);

                string message;
                if (existingApproval != null)
                {
                    message = $"שלום {user.FullName}, כבר אישרת הגעה לאירוע '{eventName}' בתאריך {dateTime}";
                }
                else
                {
                    // Create new approval record
                    var approval = new EventApproval
                    {
                        UserId = userIdInt,
                        BuildingId = buildingIdInt,
                        EventName = eventName,
                        DateTime = dateTime,
                        ApprovedAt = DateTime.Now,
                        UserName = user.FullName,
                        PhoneNumber = user.Phone
                    };

                    _context.EventApprovals.Add(approval);
                    await _context.SaveChangesAsync();

                    // NEW: Auto-update the confirmUsersNumber in Events table
                    try
                    {
                        // Parse the dateTime to separate date and time
                        var dateTimeParts = dateTime.Split(' ');
                        if (dateTimeParts.Length >= 2)
                        {
                            var datePart = dateTimeParts[0];
                            var timePart = dateTimeParts[1];

                            // Find the corresponding event
                            var eventToUpdate = _context.Events
                                .FirstOrDefault(e => e.BuildingID == buildingIdInt
                                                     && e.Name == eventName
                                                     && e.Date == datePart
                                                     && e.Time == timePart);

                            if (eventToUpdate != null)
                            {
                                // Count all approvals for this event
                                var newApprovalCount = _context.EventApprovals
                                    .Count(ea => ea.BuildingId == buildingIdInt
                                                 && ea.EventName == eventName
                                                 && ea.DateTime == dateTime);

                                // Update the count
                                eventToUpdate.ConfirmUsersNumber = newApprovalCount;
                                await _context.SaveChangesAsync();

                                _logger.LogInformation($"Updated event '{eventName}' approval count to {newApprovalCount}");
                            }
                        }
                    }
                    catch (Exception ex)
                    {
                        _logger.LogWarning(ex, "Failed to auto-update event approval count, but approval was saved successfully");
                    }

                    message = $"תודה {user.FullName}! אישרת הגעה לאירוע '{eventName}' בתאריך {dateTime}";
                    _logger.LogInformation($"User {userIdInt} approved event '{eventName}' for building {buildingIdInt}");
                }



                // Return a nice HTML page instead of JSON
                var htmlResponse = GenerateApprovalConfirmationPage(message, eventName, dateTime, user.FullName, existingApproval != null);

                return Content(htmlResponse, "text/html; charset=utf-8");
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error processing event approval");
                _loggerService.LogErrorAsync("ApproversController", "AcceptedApproved", ex, $"Building ID: {buildingId}, User ID: {userId}, Event: {eventName}");
                var errorHtml = GenerateErrorPage("אירעה שגיאה בעת עיבוד האישור");
                return Content(errorHtml, "text/html; charset=utf-8");
            }
        }

        // Method 1: Get approval count for a specific event
        [HttpGet("GetApprovalCount")]
        public async Task<IActionResult> GetApprovalCount([FromQuery] int buildingId, [FromQuery] string eventName, [FromQuery] string dateTime)
        {
            if (!await _access.CanManageAsync(User, buildingId)) return _access.Forbidden();

            try
            {
                var approvalCount = _context.EventApprovals
                    .Count(ea => ea.BuildingId == buildingId
                                 && ea.EventName == eventName
                                 && ea.DateTime == dateTime);

                return Ok(new
                {
                    success = true,
                    approvalCount = approvalCount,
                    buildingId = buildingId,
                    eventName = eventName,
                    dateTime = dateTime
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error getting approval count");
                return StatusCode(500, new { success = false, message = "Internal server error" });
            }
        }

        // Method 2: Update confirmUsersNumber field in Event table
        [HttpPost("UpdateEventApprovalCount")]
        public async Task<IActionResult> UpdateEventApprovalCount([FromBody] UpdateApprovalCountRequest request)
        {
            // The event is looked up within request.BuildingId, so checking that building covers the event
            if (request == null) return BadRequest(new { success = false, message = "Missing required parameters" });
            if (!await _access.CanManageAsync(User, request.BuildingId)) return _access.Forbidden();

            try
            {
                // Get the approval count from EventApprovals
                var approvalCount = _context.EventApprovals
                    .Count(ea => ea.BuildingId == request.BuildingId
                                 && ea.EventName == request.EventName
                                 && ea.DateTime == request.DateTime);

                // Find the event in your Event table and update it
                var eventToUpdate = _context.Events
                    .FirstOrDefault(e => e.BuildingID == request.BuildingId
                                         && e.Name == request.EventName
                                         && e.Date == request.Date
                                         && e.Time == request.Time);

                if (eventToUpdate != null)
                {
                    eventToUpdate.ConfirmUsersNumber = approvalCount;
                    await _context.SaveChangesAsync();

                    return Ok(new
                    {
                        success = true,
                        message = "Event approval count updated successfully",
                        approvalCount = approvalCount
                    });
                }
                else
                {
                    return NotFound(new { success = false, message = "Event not found" });
                }
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error updating event approval count");
                return StatusCode(500, new { success = false, message = "Internal server error" });
            }
        }

        // Method 3: Get all events with their current approval counts for a building
        [HttpGet("GetEventsWithApprovalCounts")]
        public async Task<IActionResult> GetEventsWithApprovalCounts([FromQuery] int buildingId)
        {
            if (!await _access.CanManageAsync(User, buildingId)) return _access.Forbidden();

            try
            {
                var eventsWithCounts = _context.Events
                    .Where(e => e.BuildingID == buildingId)
                    .Select(e => new
                    {
                        e.Id,
                        e.Name,
                        e.Date,
                        e.Time,
                        e.Location,
                        e.Status,
                        e.ConfirmUsersNumber, // Current stored count
                        ActualApprovalCount = _context.EventApprovals
                            .Count(ea => ea.BuildingId == buildingId
                                         && ea.EventName == e.Name
                                         && ea.DateTime == e.Date + " " + e.Time),
                        ApprovalUsers = _context.EventApprovals
                            .Where(ea => ea.BuildingId == buildingId
                                         && ea.EventName == e.Name
                                         && ea.DateTime == e.Date + " " + e.Time)
                            .Select(ea => new { ea.UserId, ea.UserName, ea.ApprovedAt })
                            .ToList()
                    })
                    .ToList();

                return Ok(new
                {
                    success = true,
                    events = eventsWithCounts,
                    buildingId = buildingId
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error getting events with approval counts");
                return StatusCode(500, new { success = false, message = "Internal server error" });
            }
        }

        // Method 4: Sync all event approval counts for a building
        [HttpPost("SyncAllEventApprovalCounts")]
        public async Task<IActionResult> SyncAllEventApprovalCounts([FromQuery] int buildingId)
        {
            if (!await _access.CanManageAsync(User, buildingId)) return _access.Forbidden();

            try
            {
                var events = _context.Events.Where(e => e.BuildingID == buildingId).ToList();
                var updatedCount = 0;

                foreach (var evt in events)
                {
                    var dateTime = $"{evt.Date} {evt.Time}";
                    var approvalCount = _context.EventApprovals
                        .Count(ea => ea.BuildingId == buildingId
                                     && ea.EventName == evt.Name
                                     && ea.DateTime == dateTime);

                    if (evt.ConfirmUsersNumber != approvalCount)
                    {
                        evt.ConfirmUsersNumber = approvalCount;
                        updatedCount++;
                    }
                }

                await _context.SaveChangesAsync();

                return Ok(new
                {
                    success = true,
                    message = $"Synced approval counts for {updatedCount} events",
                    updatedCount = updatedCount,
                    totalEvents = events.Count
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error syncing event approval counts");
                return StatusCode(500, new { success = false, message = "Internal server error" });
            }
        }

        // Request model for updating approval count
        public class UpdateApprovalCountRequest
        {
            public int BuildingId { get; set; }
            public string EventName { get; set; }
            public string DateTime { get; set; }
            public string Date { get; set; }
            public string Time { get; set; }
        }

        // Add this method to your ApproversController to get approval counts

        [HttpGet("GetEventApprovals")]
        public async Task<IActionResult> GetEventApprovals([FromQuery] string buildingId, [FromQuery] string eventName, [FromQuery] string dateTime)
        {
            try
            {
                _logger.LogInformation($"GetEventApprovals called for building: {buildingId}, event: {eventName}");

                if (string.IsNullOrEmpty(buildingId) || string.IsNullOrEmpty(eventName))
                {
                    return BadRequest(new { success = false, message = "Missing required parameters" });
                }

                if (!int.TryParse(buildingId, out int buildingIdInt))
                {
                    return BadRequest(new { success = false, message = "Invalid building ID format" });
                }

                if (!await _access.CanManageAsync(User, buildingIdInt))
                {
                    return _access.Forbidden();
                }

                // Get all approvals for this event
                var approvals = _context.EventApprovals
                    .Where(ea => ea.BuildingId == buildingIdInt
                                 && ea.EventName == eventName
                                 && (string.IsNullOrEmpty(dateTime) || ea.DateTime == dateTime))
                    .Select(ea => new
                    {
                        ea.Id,
                        ea.UserId,
                        ea.UserName,
                        ea.ApprovedAt,
                        ea.DateTime
                    })
                    .OrderBy(ea => ea.ApprovedAt)
                    .ToList();

                // Get total users in building for percentage calculation
                var totalUsers = _context.UserBuildings
                    .Count(ub => ub.BuildingID == buildingIdInt
                                 && ub.IsActive
                                 && (ub.EndDate == null || ub.EndDate > DateTime.Now));

                var approvalCount = approvals.Count;
                var approvalPercentage = totalUsers > 0 ? Math.Round((double)approvalCount / totalUsers * 100, 1) : 0;

                return Ok(new
                {
                    success = true,
                    approvals = approvals,
                    approvalCount = approvalCount,
                    totalUsers = totalUsers,
                    approvalPercentage = approvalPercentage,
                    eventName = eventName,
                    dateTime = dateTime
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error getting event approvals");
                return StatusCode(500, new { success = false, message = "Internal server error" });
            }
        }

        // Add these helper methods to generate HTML responses

        private string GenerateApprovalConfirmationPage(string message, string eventName, string dateTime, string userName, bool alreadyApproved)
        {
            var statusIcon = alreadyApproved ? "ℹ️" : "✅";
            var statusColor = alreadyApproved ? "#3b82f6" : "#10b981";

            return $@"
    <!DOCTYPE html>
    <html dir='rtl' lang='he'>
    <head>
        <meta charset='UTF-8'>
        <meta name='viewport' content='width=device-width, initial-scale=1.0'>
        <title>אישור הגעה לאירוע</title>
        <style>
            body {{
                font-family: 'Segoe UI', Tahoma, Geneva, Verdana, Arial, sans-serif;
                direction: rtl;
                text-align: center;
                background: linear-gradient(135deg, #f1f5f9 0%, #e2e8f0 100%);
                margin: 0;
                padding: 2rem;
                min-height: 100vh;
                display: flex;
                align-items: center;
                justify-content: center;
            }}
            .container {{
                background: white;
                padding: 3rem 2rem;
                border-radius: 1rem;
                box-shadow: 0 10px 25px rgba(0, 0, 0, 0.1);
                max-width: 500px;
                width: 100%;
            }}
            .icon {{
                font-size: 4rem;
                margin-bottom: 1rem;
            }}
            .title {{
                color: {statusColor};
                font-size: 1.5rem;
                font-weight: bold;
                margin-bottom: 1rem;
            }}
            .message {{
                color: #374151;
                font-size: 1.1rem;
                line-height: 1.6;
                margin-bottom: 2rem;
            }}
            .event-details {{
                background: #f8fafc;
                padding: 1.5rem;
                border-radius: 0.5rem;
                border: 1px solid #e2e8f0;
                margin-bottom: 2rem;
            }}
            .event-name {{
                font-weight: bold;
                color: #1e40af;
                font-size: 1.2rem;
                margin-bottom: 0.5rem;
            }}
            .event-datetime {{
                color: #64748b;
                font-size: 1rem;
            }}
            .footer {{
                color: #64748b;
                font-size: 0.875rem;
                margin-top: 2rem;
                padding-top: 1rem;
                border-top: 1px solid #e2e8f0;
            }}
            @media (max-width: 640px) {{
                body {{ padding: 1rem; }}
                .container {{ padding: 2rem 1.5rem; }}
                .icon {{ font-size: 3rem; }}
                .title {{ font-size: 1.25rem; }}
                .message {{ font-size: 1rem; }}
            }}
        </style>
    </head>
    <body>
        <div class='container'>
            <div class='icon'>{statusIcon}</div>
            <div class='title'>{(alreadyApproved ? "כבר אושר" : "אישור בוצע בהצלחה!")}</div>
            <div class='message'>{H(message)}</div>
            <div class='event-details'>
                <div class='event-name'>📅 {H(eventName)}</div>
                <div class='event-datetime'>🕒 {H(dateTime)}</div>
            </div>
            <div class='footer'>
                © 2025 מערכת ניהול ועד בית<br>
                תודה על השתתפותך!
            </div>
        </div>
    </body>
    </html>";
        }

        private string GenerateErrorPage(string errorMessage)
        {
            return $@"
    <!DOCTYPE html>
    <html dir='rtl' lang='he'>
    <head>
        <meta charset='UTF-8'>
        <meta name='viewport' content='width=device-width, initial-scale=1.0'>
        <title>שגיאה</title>
        <style>
            body {{
                font-family: 'Segoe UI', Tahoma, Geneva, Verdana, Arial, sans-serif;
                direction: rtl;
                text-align: center;
                background: linear-gradient(135deg, #fee2e2 0%, #fecaca 100%);
                margin: 0;
                padding: 2rem;
                min-height: 100vh;
                display: flex;
                align-items: center;
                justify-content: center;
            }}
            .container {{
                background: white;
                padding: 3rem 2rem;
                border-radius: 1rem;
                box-shadow: 0 10px 25px rgba(0, 0, 0, 0.1);
                max-width: 500px;
                width: 100%;
                border: 1px solid #fca5a5;
            }}
            .icon {{ font-size: 4rem; margin-bottom: 1rem; }}
            .title {{ color: #dc2626; font-size: 1.5rem; font-weight: bold; margin-bottom: 1rem; }}
            .message {{ color: #374151; font-size: 1.1rem; line-height: 1.6; }}
        </style>
    </head>
    <body>
        <div class='container'>
            <div class='icon'>❌</div>
            <div class='title'>שגיאה</div>
            <div class='message'>{H(errorMessage)}</div>
        </div>
    </body>
    </html>";
        }


        // Add this method to the ApproversController class, after the DecryptString method

        // SOLUTION 1: Update your EncryptString method to use URL-safe Base64
        private string EncryptString(string plainText)
        {
            try
            {
                using (Aes aesAlg = Aes.Create())
                {
                    aesAlg.Key = Encoding.UTF8.GetBytes(_encryptionKey.PadRight(32).Substring(0, 32));
                    aesAlg.IV = new byte[16]; // Use zero IV for simplicity

                    ICryptoTransform encryptor = aesAlg.CreateEncryptor(aesAlg.Key, aesAlg.IV);

                    using (MemoryStream msEncrypt = new MemoryStream())
                    {
                        using (CryptoStream csEncrypt = new CryptoStream(msEncrypt, encryptor, CryptoStreamMode.Write))
                        {
                            using (StreamWriter swEncrypt = new StreamWriter(csEncrypt))
                            {
                                swEncrypt.Write(plainText);
                            }
                        }
                        var base64 = Convert.ToBase64String(msEncrypt.ToArray());

                        // Convert to URL-safe Base64
                        return base64.Replace('+', '-').Replace('/', '_').Replace("=", "");
                    }
                }
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error encrypting string");
                throw;
            }
        }

        // Add this new endpoint to send emails to all users in a building
        [HttpPost("SendEventInvitations")]
        public async Task<IActionResult> SendEventInvitations([FromBody] SendEventInvitationsRequest request)
        {
            try
            {
                _logger.LogInformation($"SendEventInvitations called for building: {request.BuildingId}");

                if (string.IsNullOrEmpty(request.BuildingId) || string.IsNullOrEmpty(request.EventName) || string.IsNullOrEmpty(request.DateTime))
                {
                    return BadRequest(new { success = false, message = "Missing required parameters" });
                }

                // Parse building ID to integer
                if (!int.TryParse(request.BuildingId, out int buildingIdInt))
                {
                    return BadRequest(new { success = false, message = "Invalid building ID format" });
                }

                if (!await _access.CanManageAsync(User, buildingIdInt))
                {
                    return _access.Forbidden();
                }

                // Invitations (and the signed links in them) are only issued for a real event of this building
                var eventExists = await _context.Events.AnyAsync(e => e.BuildingID == buildingIdInt
                                                                     && e.Name == request.EventName
                                                                     && (e.Date + " " + e.Time) == request.DateTime);
                if (!eventExists)
                {
                    return NotFound(new { success = false, message = "האירוע לא נמצא בבניין זה" });
                }

                // Fail fast (500) when no link-signing secret is configured, instead of failing per recipient
                _ = LinkKey();

                // Encrypt building ID for the approval link
                var encryptedBuildingId = EncryptString(buildingIdInt.ToString());

                // Get base URL from configuration or request
                var baseUrl = $"{Request.Scheme}://{Request.Host}";

                // Get all active users for this building from UserBuildings table
                var users = _context.Users
                    .Join(_context.UserBuildings,
                          user => user.UserID,
                          userBuilding => userBuilding.UserID,
                          (user, userBuilding) => new { User = user, UserBuilding = userBuilding })
                    .Where(joined => joined.UserBuilding.BuildingID == buildingIdInt
                                     && joined.UserBuilding.IsActive
                                     && (joined.UserBuilding.EndDate == null || joined.UserBuilding.EndDate > DateTime.Now)
                                     && !string.IsNullOrEmpty(joined.User.Email))
                    .Select(joined => joined.User)
                    .Distinct()
                    .ToList();

                var successCount = 0;
                var totalCount = users.Count;

                foreach (var user in users)
                {
                    try
                    {
                        // Per-recipient link: "{encrypted building}.{signature over building|user|event|date}"
                        var userIdText = user.UserID.ToString();
                        var signedBuildingId = $"{encryptedBuildingId}.{SignLink("email", buildingIdInt, userIdText, request.EventName, request.DateTime)}";

                        var success = await _emailService.SendEventInvitationEmailAsync(
                            user.Email,
                            user.FullName ?? "דייר",
                            userIdText,
                            request.EventName,
                            request.DateTime,
                            signedBuildingId,
                            baseUrl
                        );

                        if (success)
                        {
                            successCount++;
                        }
                    }
                    catch (Exception ex)
                    {
                        _logger.LogError(ex, $"Failed to send email to user {user.UserID}");
                    }
                }

                return Ok(new
                {
                    success = true,
                    message = $"Sent {successCount} out of {totalCount} invitations successfully",
                    sentCount = successCount,
                    totalCount = totalCount
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error sending event invitations");
                _loggerService.LogErrorAsync("ApproversController", "SendEventInvitations", ex, $"Event Name: {request.EventName}");
                return StatusCode(500, new { success = false, message = "Internal server error" });
            }
        }

        private string DecryptString(string cipherText)
        {
            try
            {
                _logger.LogInformation($"Attempting to decrypt: {cipherText}");

                // Convert from URL-safe Base64 back to regular Base64
                var base64 = cipherText.Replace('-', '+').Replace('_', '/');

                // Add padding if needed
                switch (base64.Length % 4)
                {
                    case 2: base64 += "=="; break;
                    case 3: base64 += "="; break;
                }

                _logger.LogInformation($"Converted to standard Base64: {base64}");

                using (Aes aesAlg = Aes.Create())
                {
                    aesAlg.Key = Encoding.UTF8.GetBytes(_encryptionKey.PadRight(32).Substring(0, 32));
                    aesAlg.IV = new byte[16]; // Use zero IV for simplicity

                    ICryptoTransform decryptor = aesAlg.CreateDecryptor(aesAlg.Key, aesAlg.IV);

                    using (MemoryStream msDecrypt = new MemoryStream(Convert.FromBase64String(base64)))
                    {
                        using (CryptoStream csDecrypt = new CryptoStream(msDecrypt, decryptor, CryptoStreamMode.Read))
                        {
                            using (StreamReader srDecrypt = new StreamReader(csDecrypt))
                            {
                                return srDecrypt.ReadToEnd();
                            }
                        }
                    }
                }
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, $"Error decrypting string: {cipherText}");
                throw;
            }
        }
        // Add this request model class at the end of the file (outside the controller class)
        public class SendEventInvitationsRequest
        {
            public string BuildingId { get; set; }
            public string EventName { get; set; }
            public string DateTime { get; set; }
        }

        // Add these methods to your ApproversController.cs class

        // Staff: get the signature for the shareable (WhatsApp) phone-approval link of one event
        [HttpGet("GetEventApprovalLink")]
        public async Task<IActionResult> GetEventApprovalLink([FromQuery] int eventId)
        {
            try
            {
                var evt = await _context.Events.AsNoTracking().FirstOrDefaultAsync(e => e.Id == eventId);
                if (evt == null)
                {
                    return NotFound(new { success = false, message = "האירוע לא נמצא" });
                }

                if (!await _access.CanManageAsync(User, evt.BuildingID))
                {
                    return _access.Forbidden();
                }

                var dateTime = $"{evt.Date} {evt.Time}";
                var sig = SignLink("phone", evt.BuildingID, "", evt.Name, dateTime);
                var link = $"{Request.Scheme}://{Request.Host}/api/Approvers/ApproveEventWithPhone" +
                           $"?buildingId={evt.BuildingID}&eventName={Uri.EscapeDataString(evt.Name)}" +
                           $"&dateTime={Uri.EscapeDataString(dateTime)}&sig={Uri.EscapeDataString(sig)}";

                return Ok(new { success = true, sig, link, buildingId = evt.BuildingID, eventName = evt.Name, dateTime });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error creating event approval link");
                return StatusCode(500, new { success = false, message = "שגיאה ביצירת קישור האישור" });
            }
        }

        // Resident opens the shared (WhatsApp) link - shows the phone form
        [AllowAnonymous]
        [HttpGet("ApproveEventWithPhone")]
        public async Task<IActionResult> ApproveEventWithPhone([FromQuery] string buildingId, [FromQuery] string eventName, [FromQuery] string dateTime, [FromQuery] string? sig = null)
        {
            try
            {
                _logger.LogInformation($"ApproveEventWithPhone called with buildingId: {buildingId}, eventName: {eventName}, dateTime: {dateTime}");

                // Validate required parameters
                if (string.IsNullOrEmpty(buildingId) || string.IsNullOrEmpty(eventName) || string.IsNullOrEmpty(dateTime))
                {
                    return HtmlPage(GenerateErrorPage(InvalidLinkMessage));
                }

                // Parse building ID
                if (!int.TryParse(buildingId, out int buildingIdInt))
                {
                    return HtmlPage(GenerateErrorPage(InvalidLinkMessage));
                }

                // The link must have been issued by the building's staff (GetEventApprovalLink)
                if (!VerifyLink(sig, "phone", buildingIdInt, "", eventName, dateTime))
                {
                    return HtmlPage(GenerateErrorPage(InvalidLinkMessage));
                }

                // Get building information for display
                var building = await _context.Buildings.FirstOrDefaultAsync(b => b.BuildingID == buildingIdInt);
                if (building == null)
                {
                    return HtmlPage(GenerateErrorPage(InvalidLinkMessage));
                }

                // Generate the approval form HTML
                var htmlResponse = GeneratePhoneApprovalForm(buildingIdInt.ToString(), eventName, dateTime, building.Address ?? "כתובת לא זמינה", sig!);

                return Content(htmlResponse, "text/html; charset=utf-8");
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error displaying phone approval form");
                var errorHtml = GenerateErrorPage("אירעה שגיאה בטעינת הטופס");
                return Content(errorHtml, "text/html; charset=utf-8");
            }
        }

        // Resident submits the phone form from the shared link
        [AllowAnonymous]
        [HttpPost("SubmitPhoneApproval")]
        public async Task<IActionResult> SubmitPhoneApproval([FromForm] PhoneApprovalRequest request)
        {
            try
            {
                _logger.LogInformation($"SubmitPhoneApproval called with buildingId: {request.BuildingId}");

                // Validate required parameters
                if (string.IsNullOrEmpty(request.BuildingId) || string.IsNullOrEmpty(request.EventName) ||
                    string.IsNullOrEmpty(request.DateTime) || string.IsNullOrEmpty(request.PhoneNumber))
                {
                    _logger.LogWarning("Missing required parameters in SubmitPhoneApproval");
                    return HtmlPage(GenerateErrorPage("חסרים פרטים בטופס"));
                }

                // Parse building ID
                if (!int.TryParse(request.BuildingId, out int buildingIdInt))
                {
                    _logger.LogWarning($"Invalid building ID format: {request.BuildingId}");
                    return HtmlPage(GenerateErrorPage(InvalidLinkMessage));
                }

                // Building / event name / date come from the signed link - they can't be edited in the form
                if (!VerifyLink(request.Sig, "phone", buildingIdInt, "", request.EventName, request.DateTime))
                {
                    return HtmlPage(GenerateErrorPage(InvalidLinkMessage));
                }

                // Clean and validate phone number
                var cleanPhoneNumber = _phoneNumberService.CleanPhoneNumber(request.PhoneNumber);
                if (string.IsNullOrEmpty(cleanPhoneNumber))
                {
                    _logger.LogWarning($"Invalid phone number: {request.PhoneNumber}");
                    var errorHtml = GenerateErrorPage("מספר טלפון לא תקין. אנא הזן מספר טלפון ישראלי תקין.");
                    return Content(errorHtml, "text/html; charset=utf-8");
                }

                _logger.LogInformation($"Cleaned phone number: {cleanPhoneNumber}");

                // Check if there's a user with this phone number in the building
                var user = await _context.Users
                    .Where(u => u.Phone == cleanPhoneNumber)
                    .Join(_context.UserBuildings,
                          user => user.UserID,
                          userBuilding => userBuilding.UserID,
                          (user, userBuilding) => new { User = user, UserBuilding = userBuilding })
                    .Where(joined => joined.UserBuilding.BuildingID == buildingIdInt
                                     && joined.UserBuilding.IsActive
                                     && (joined.UserBuilding.EndDate == null || joined.UserBuilding.EndDate > DateTime.Now))
                    .Select(joined => joined.User)
                    .FirstOrDefaultAsync();

                _logger.LogInformation($"User found: {user?.FullName ?? "None"} (ID: {user?.UserID})");

                // IMPROVED VALIDATION: Check for existing approvals by both UserId and PhoneNumber
                EventApproval existingApproval = null;

                if (user != null)
                {
                    // If user is found, check by UserId first (this catches approvals via email link)
                    existingApproval = await _context.EventApprovals
                        .FirstOrDefaultAsync(ea => ea.UserId == user.UserID
                                                  && ea.EventName == request.EventName
                                                  && ea.DateTime == request.DateTime
                                                  && ea.BuildingId == buildingIdInt);

                    if (existingApproval != null)
                    {
                        _logger.LogInformation($"User {user.UserID} already approved this event via UserId");
                    }
                }

                // If no approval found by UserId, check by phone number
                if (existingApproval == null)
                {
                    existingApproval = await _context.EventApprovals
                        .FirstOrDefaultAsync(ea => ea.PhoneNumber == cleanPhoneNumber
                                                  && ea.EventName == request.EventName
                                                  && ea.DateTime == request.DateTime
                                                  && ea.BuildingId == buildingIdInt);

                    if (existingApproval != null)
                    {
                        _logger.LogInformation($"Phone {cleanPhoneNumber} already approved this event");
                    }
                }

                string message;
                if (existingApproval != null)
                {
                    // Don't echo the resident's name: anyone holding the shared link could otherwise look up
                    // names by typing phone numbers
                    message = $"אישור ההגעה עבור מספר טלפון זה כבר נרשם לאירוע '{request.EventName}' בתאריך {request.DateTime}";
                    _logger.LogInformation($"Duplicate approval attempt blocked for user/phone: {user?.UserID}/{cleanPhoneNumber}");
                }
                else
                {
                    // The approval row must belong to a user (foreign key)
                    if (user == null)
                    {
                        return HtmlPage(GenerateErrorPage("מספר הטלפון לא נמצא ברשימת הדיירים של הבניין. בדוק את המספר או פנה לוועד הבית."));
                    }

                    // Create new approval record
                    var approval = new EventApproval
                    {
                        UserId = user.UserID,
                        BuildingId = buildingIdInt,
                        EventName = request.EventName,
                        DateTime = request.DateTime,
                        ApprovedAt = DateTime.Now,
                        UserName = user?.FullName ?? $"דייר ({cleanPhoneNumber})",
                        PhoneNumber = cleanPhoneNumber
                    };

                    _logger.LogInformation($"Creating approval record for {approval.UserName}");

                    _context.EventApprovals.Add(approval);
                    await _context.SaveChangesAsync();

                    _logger.LogInformation("Approval record saved successfully");

                    // Auto-update the confirmUsersNumber in Events table
                    try
                    {
                        var dateTimeParts = request.DateTime.Split(' ');
                        if (dateTimeParts.Length >= 2)
                        {
                            var datePart = dateTimeParts[0];
                            var timePart = dateTimeParts[1];

                            _logger.LogInformation($"Looking for event: Building={buildingIdInt}, Name={request.EventName}, Date={datePart}, Time={timePart}");

                            var eventToUpdate = await _context.Events
                                .FirstOrDefaultAsync(e => e.BuildingID == buildingIdInt
                                                         && e.Name == request.EventName
                                                         && e.Date == datePart
                                                         && e.Time == timePart);

                            if (eventToUpdate != null)
                            {
                                var newApprovalCount = await _context.EventApprovals
                                    .CountAsync(ea => ea.BuildingId == buildingIdInt
                                                     && ea.EventName == request.EventName
                                                     && ea.DateTime == request.DateTime);

                                eventToUpdate.ConfirmUsersNumber = newApprovalCount;
                                await _context.SaveChangesAsync();

                                _logger.LogInformation($"Updated event '{request.EventName}' approval count to {newApprovalCount}");
                            }
                            else
                            {
                                _logger.LogWarning($"Event not found for update: Building={buildingIdInt}, Name={request.EventName}, Date={datePart}, Time={timePart}");
                            }
                        }
                        else
                        {
                            _logger.LogWarning($"Invalid DateTime format: {request.DateTime}");
                        }
                    }
                    catch (Exception ex)
                    {
                        _logger.LogWarning(ex, "Failed to auto-update event approval count, but approval was saved successfully");
                    }

                    message = $"תודה! אישור ההגעה לאירוע '{request.EventName}' בתאריך {request.DateTime} נרשם";
                    _logger.LogInformation($"Phone {cleanPhoneNumber} approved event '{request.EventName}' for building {buildingIdInt}");
                }

                // Return success page
                var htmlResponse = GenerateApprovalConfirmationPage(message, request.EventName, request.DateTime,
                    "דייר", existingApproval != null);

                return Content(htmlResponse, "text/html; charset=utf-8");
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error processing phone approval");
                var errorHtml = GenerateErrorPage("אירעה שגיאה בעת עיבוד האישור");
                return Content(errorHtml, "text/html; charset=utf-8");
            }
        }




        // Generate the phone approval form HTML
        private string GeneratePhoneApprovalForm(string buildingId, string eventName, string dateTime, string buildingAddress, string sig)
        {
            return $@"
<!DOCTYPE html>
<html dir='rtl' lang='he'>
<head>
    <meta charset='UTF-8'>
    <meta name='viewport' content='width=device-width, initial-scale=1.0'>
    <title>אישור הגעה לאירוע</title>
    <style>
        body {{
            font-family: 'Segoe UI', Tahoma, Geneva, Verdana, Arial, sans-serif;
            direction: rtl;
            background: linear-gradient(135deg, #f1f5f9 0%, #e2e8f0 100%);
            margin: 0;
            padding: 1rem;
            min-height: 100vh;
        }}
        .container {{
            max-width: 500px;
            margin: 2rem auto;
            background: white;
            border-radius: 1rem;
            box-shadow: 0 10px 25px rgba(0, 0, 0, 0.1);
            overflow: hidden;
        }}
        .header {{
            background: linear-gradient(135deg, #3b82f6 0%, #8b5cf6 100%);
            color: white;
            padding: 2rem;
            text-align: center;
        }}
        .building-address {{
            font-size: 1.2rem;
            font-weight: bold;
            margin-bottom: 0.5rem;
        }}
        .header-subtitle {{
            opacity: 0.9;
            font-size: 0.9rem;
        }}
        .content {{
            padding: 2rem;
        }}
        .event-details {{
            background: #f8fafc;
            padding: 1.5rem;
            border-radius: 0.5rem;
            margin-bottom: 2rem;
            border: 1px solid #e2e8f0;
        }}
        .event-name {{
            font-size: 1.3rem;
            font-weight: bold;
            color: #1e40af;
            margin-bottom: 0.5rem;
        }}
        .event-datetime {{
            color: #64748b;
            font-size: 1rem;
        }}
        .form-group {{
            margin-bottom: 1.5rem;
        }}
        .form-label {{
            display: block;
            margin-bottom: 0.5rem;
            font-weight: 600;
            color: #374151;
        }}
        .form-input {{
            width: 100%;
            padding: 0.75rem 1rem;
            border: 1px solid #e2e8f0;
            border-radius: 0.5rem;
            font-size: 1rem;
            box-sizing: border-box;
            direction: ltr;
            text-align: right;
        }}
        .form-input:focus {{
            outline: none;
            border-color: #3b82f6;
            box-shadow: 0 0 0 3px rgba(59, 130, 246, 0.1);
        }}
        .submit-button {{
            width: 100%;
            background: linear-gradient(135deg, #10b981 0%, #059669 100%);
            color: white;
            border: none;
            padding: 1rem;
            border-radius: 0.5rem;
            font-size: 1.1rem;
            font-weight: 600;
            cursor: pointer;
            transition: all 0.2s ease;
        }}
        .submit-button:hover {{
            transform: translateY(-1px);
            box-shadow: 0 6px 20px rgba(16, 185, 129, 0.4);
        }}
        .phone-hint {{
            font-size: 0.875rem;
            color: #64748b;
            margin-top: 0.5rem;
        }}
        .footer {{
            background: #f8fafc;
            padding: 1rem 2rem;
            text-align: center;
            color: #64748b;
            font-size: 0.875rem;
            border-top: 1px solid #e2e8f0;
        }}
        @media (max-width: 640px) {{
            .container {{ margin: 1rem; }}
            .header {{ padding: 1.5rem; }}
            .content {{ padding: 1.5rem; }}
            .building-address {{ font-size: 1.1rem; }}
        }}
    </style>
</head>
<body>
    <div class='container'>
        <div class='header'>
            <div class='building-address'>📍 {H(buildingAddress)}</div>
            <div class='header-subtitle'>אישור הגעה לאירוע</div>
        </div>

        <div class='content'>
            <div class='event-details'>
                <div class='event-name'>🎉 {H(eventName)}</div>
                <div class='event-datetime'>📅 {H(dateTime)}</div>
            </div>

            <form method='POST' action='/api/Approvers/SubmitPhoneApproval'>
                <input type='hidden' name='BuildingId' value='{H(buildingId)}' />
                <input type='hidden' name='EventName' value='{H(eventName)}' />
                <input type='hidden' name='DateTime' value='{H(dateTime)}' />
                <input type='hidden' name='Sig' value='{H(sig)}' />
                
                <div class='form-group'>
                    <label for='phoneNumber' class='form-label'>מספר טלפון *</label>
                    <input 
                        type='tel' 
                        id='phoneNumber' 
                        name='PhoneNumber' 
                        class='form-input' 
                        placeholder='050-1234567'
                        required
                        pattern='[0-9-]*'
                    />
                    <div class='phone-hint'>הזן מספר טלפון ישראלי (לדוגמה: 050-1234567)</div>
                </div>
                
                <button type='submit' class='submit-button'>
                    ✅ אשר הגעה
                </button>
            </form>
        </div>
        
        <div class='footer'>
            © 2025 מערכת ניהול ועד בית
        </div>
    </div>
</body>
</html>";
        }

        // Request model for phone approval
        public class PhoneApprovalRequest
        {
            public string BuildingId { get; set; }
            public string EventName { get; set; }
            public string DateTime { get; set; }
            public string PhoneNumber { get; set; }
            public string? Sig { get; set; }
        }

    }
}
