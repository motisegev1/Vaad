using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using System.Security.Cryptography;
using System.Text;
using Vaad_Api.Models;
using Vaad_Api.Services;
using VaadReact.Server.Data;
using VaadReact.Server.Models;

namespace Vaad_Api.Controllers
{
    [ApiController]
    [Route("api/[controller]")]
    [AllowAnonymous] // ADD THIS - Explicitly allow anonymous access to entire controller
    public class ApproversController : ControllerBase
    {
        private readonly ApplicationDbContext _context;
        private readonly IEmailService _emailService;
        private readonly IConfiguration _configuration;
        private readonly ILogger<ExternalDashboardController> _logger;
        private readonly IPhoneNumberService _phoneNumberService;
        private readonly ILoggerService _loggerService;

        // Encryption key - should be stored in appsettings.json in production
        private readonly string _encryptionKey;

        public ApproversController(
            ApplicationDbContext context,
            IEmailService emailService,
            IConfiguration configuration,
            ILogger<ExternalDashboardController> logger,
            IPhoneNumberService phoneNumberService,
            ILoggerService loggerService)
        {
            _context = context;
            _emailService = emailService;
            _configuration = configuration;
            _logger = logger;
            _phoneNumberService = phoneNumberService;
            _loggerService = loggerService;

            // Get encryption key from configuration
            _encryptionKey = _configuration["EncryptionKey"] ?? "your-32-character-secret-key-here!";
        }

        // Replace your existing AcceptedApproved method with this completed version

        [HttpGet("AcceptedApproved")]
        public async Task<IActionResult> AcceptedApproved([FromQuery] string buildingId, [FromQuery] string userId, [FromQuery] string eventName, [FromQuery] string dateTime)
        {
            try
            {
                _logger.LogInformation($"AcceptedApproved called with buildingId: {buildingId}, userId: {userId}, eventName: {eventName}");

                // Validate required parameters
                if (string.IsNullOrEmpty(buildingId) || string.IsNullOrEmpty(userId) || string.IsNullOrEmpty(eventName))
                {
                    return BadRequest("Missing required parameters");
                }

                // Decrypt building ID
                var decryptedBuildingId = DecryptString(buildingId);
                _logger.LogInformation($"Decrypted building ID: {decryptedBuildingId}");

                // Parse user ID and building ID
                if (!int.TryParse(userId, out int userIdInt) || !int.TryParse(decryptedBuildingId, out int buildingIdInt))
                {
                    return BadRequest("Invalid user ID or building ID format");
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
            <div class='message'>{message}</div>
            <div class='event-details'>
                <div class='event-name'>📅 {eventName}</div>
                <div class='event-datetime'>🕒 {dateTime}</div>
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
            <div class='message'>{errorMessage}</div>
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

                // Encrypt building ID for the approval link
                var encryptedBuildingId = EncryptString(request.BuildingId);

                // Get base URL from configuration or request
                var baseUrl = $"{Request.Scheme}://{Request.Host}";

                // Parse building ID to integer
                if (!int.TryParse(request.BuildingId, out int buildingIdInt))
                {
                    return BadRequest(new { success = false, message = "Invalid building ID format" });
                }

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
                        var success = await _emailService.SendEventInvitationEmailAsync(
                            user.Email,
                            user.FullName ?? "דייר",
                            user.UserID.ToString(),
                            request.EventName,
                            request.DateTime,
                            encryptedBuildingId,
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

        [HttpGet("ApproveEventWithPhone")]
        public async Task<IActionResult> ApproveEventWithPhone([FromQuery] string buildingId, [FromQuery] string eventName, [FromQuery] string dateTime)
        {
            try
            {
                _logger.LogInformation($"ApproveEventWithPhone called with buildingId: {buildingId}, eventName: {eventName}, dateTime: {dateTime}");

                // Validate required parameters
                if (string.IsNullOrEmpty(buildingId) || string.IsNullOrEmpty(eventName) || string.IsNullOrEmpty(dateTime))
                {
                    return BadRequest("Missing required parameters");
                }

                // Parse building ID
                if (!int.TryParse(buildingId, out int buildingIdInt))
                {
                    return BadRequest("Invalid building ID format");
                }

                // Get building information for display
                var building = await _context.Buildings.FirstOrDefaultAsync(b => b.BuildingID == buildingIdInt);
                if (building == null)
                {
                    return NotFound("Building not found");
                }

                // Generate the approval form HTML
                var htmlResponse = GeneratePhoneApprovalForm(buildingId, eventName, dateTime, building.Address ?? "כתובת לא זמינה");

                return Content(htmlResponse, "text/html; charset=utf-8");
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error displaying phone approval form");
                var errorHtml = GenerateErrorPage("אירעה שגיאה בטעינת הטופס");
                return Content(errorHtml, "text/html; charset=utf-8");
            }
        }

        [HttpPost("SubmitPhoneApproval")]
        public async Task<IActionResult> SubmitPhoneApproval([FromForm] PhoneApprovalRequest request)
        {
            try
            {
                _logger.LogInformation($"SubmitPhoneApproval called with buildingId: {request.BuildingId}, phone: {request.PhoneNumber}");

                // Validate required parameters
                if (string.IsNullOrEmpty(request.BuildingId) || string.IsNullOrEmpty(request.EventName) ||
                    string.IsNullOrEmpty(request.DateTime) || string.IsNullOrEmpty(request.PhoneNumber))
                {
                    _logger.LogWarning("Missing required parameters in SubmitPhoneApproval");
                    return BadRequest("Missing required parameters");
                }

                // Parse building ID
                if (!int.TryParse(request.BuildingId, out int buildingIdInt))
                {
                    _logger.LogWarning($"Invalid building ID format: {request.BuildingId}");
                    return BadRequest("Invalid building ID format");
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
                    var userName = user?.FullName ?? $"דייר ({cleanPhoneNumber})";
                    message = $"שלום {userName}, כבר אישרת הגעה לאירוע '{request.EventName}' בתאריך {request.DateTime}";
                    _logger.LogInformation($"Duplicate approval attempt blocked for user/phone: {user?.UserID}/{cleanPhoneNumber}");
                }
                else
                {
                    // Create new approval record
                    var approval = new EventApproval
                    {
                        UserId = user?.UserID ?? 0, // Use 0 if user not found, or make UserId nullable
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

                    var userName = user?.FullName ?? "דייר";
                    message = $"תודה {userName}! אישרת הגעה לאירוע '{request.EventName}' בתאריך {request.DateTime}";
                    _logger.LogInformation($"Phone {cleanPhoneNumber} approved event '{request.EventName}' for building {buildingIdInt}");
                }

                // Return success page
                var htmlResponse = GenerateApprovalConfirmationPage(message, request.EventName, request.DateTime,
                    user?.FullName ?? "דייר", existingApproval != null);

                return Content(htmlResponse, "text/html; charset=utf-8");
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, $"Error processing phone approval: {ex.Message}");
                var errorHtml = GenerateErrorPage($"אירעה שגיאה בעת עיבוד האישור: {ex.Message}");
                return Content(errorHtml, "text/html; charset=utf-8");
            }
        }




        // Generate the phone approval form HTML
        private string GeneratePhoneApprovalForm(string buildingId, string eventName, string dateTime, string buildingAddress)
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
            <div class='building-address'>📍 {buildingAddress}</div>
            <div class='header-subtitle'>אישור הגעה לאירוע</div>
        </div>
        
        <div class='content'>
            <div class='event-details'>
                <div class='event-name'>🎉 {eventName}</div>
                <div class='event-datetime'>📅 {dateTime}</div>
            </div>
            
            <form method='POST' action='/api/Approvers/SubmitPhoneApproval'>
                <input type='hidden' name='BuildingId' value='{buildingId}' />
                <input type='hidden' name='EventName' value='{eventName}' />
                <input type='hidden' name='DateTime' value='{dateTime}' />
                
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
        }

    }
}
