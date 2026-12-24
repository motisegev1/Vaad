using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using System.ComponentModel.DataAnnotations;
using Vaad_Api.Models;
using Vaad_Api.Services;
using VaadReact.Server.Data;
using VaadReact.Server.Models;

namespace Vaad_Api.Controllers
{
    [ApiController]
    [Route("api/[controller]")]
    [Authorize]
    public class MessageController : ControllerBase
    {
        public ApplicationDbContext _context;
        private readonly ILogger<PaymentController> _logger;
        private readonly IEmailService _emailService;
        private readonly ILoggerService _loggerService;
        private readonly IBuildingAccess _access;

        public MessageController(ApplicationDbContext context, ILogger<PaymentController> logger, IEmailService emailService, ILoggerService loggerService, IBuildingAccess access)
        {
            _context = context;
            _logger = logger;
            _emailService = emailService;
            _loggerService = loggerService;
            _access = access;
        }

        // GET: api/Message/GetMessages/{buildingId}
        // Read by the public external dashboard too: staff JWT of the building or a signed dashboard token.
        [AllowAnonymous]
        [HttpGet("GetMessages/{buildingId}")]
        public async Task<ActionResult<IEnumerable<object>>> GetMessages(int buildingId)
        {
            if (!await _access.CanReadBuildingAsync(HttpContext, buildingId)) return _access.Forbidden();

            try
            {
                _loggerService.LogInfoAsync("MessageController", "GetMessages", $"Retrieving messages for building ID: {buildingId}");
                
                var messages = await _context.VaadMessages
                    .Where(m => m.BuildingId == buildingId)
                    .OrderByDescending(m => m.Cretae)
                    .Select(m => new
                    {
                        id = m.Id,
                        title = m.Title,
                        body = m.Body,
                        createDate = m.Cretae,
                        buildingId = m.BuildingId
                    })
                    .ToListAsync();

                _loggerService.LogInfoAsync("MessageController", "GetMessages", $"Retrieved {messages.Count} messages for building ID: {buildingId}");
                return Ok(messages);
            }
            catch (Exception ex)
            {
                _loggerService.LogErrorAsync("MessageController", "GetMessages", ex, $"Building ID: {buildingId}");
                return StatusCode(500, "Error retrieving messages");
            }
        }

        // GET: api/Message/{id}
        [Authorize]
        [HttpGet("{id}")]
        public async Task<ActionResult<object>> GetMessage(int id)
        {
            try
            {
                _loggerService.LogInfoAsync("MessageController", "GetMessage", $"Retrieving message with ID: {id}");
                
                var message = await _context.VaadMessages
                    .Where(m => m.Id == id)
                    .Select(m => new
                    {
                        id = m.Id,
                        title = m.Title,
                        body = m.Body,
                        createDate = m.Cretae,
                        buildingId = m.BuildingId
                    })
                    .FirstOrDefaultAsync();

                if (message == null)
                {
                    _loggerService.LogWarningAsync("MessageController", "GetMessage", $"Message not found with ID: {id}");
                    return NotFound(new { success = false, message = "ההודעה לא נמצאה" });
                }

                if (message.buildingId is not int messageBuildingId || !await _access.CanManageAsync(User, messageBuildingId))
                {
                    return _access.Forbidden();
                }

                return Ok(message);
            }
            catch (Exception ex)
            {
                _loggerService.LogErrorAsync("MessageController", "GetMessage", ex, $"Message ID: {id}");
                return StatusCode(500, "Error retrieving message");
            }
        }

        // POST: api/Message
        [Authorize]
        [HttpPost]
        public async Task<ActionResult<object>> CreateMessage([FromBody] CreateMessageRequest request)
        {
            try
            {
                if (!ModelState.IsValid)
                {
                    return BadRequest(ModelState);
                }

                if (!await _access.CanManageAsync(User, request.BuildingId))
                {
                    return _access.Forbidden();
                }

                // Validate building exists
                var buildingExists = await _context.Buildings.AnyAsync(b => b.BuildingID == request.BuildingId);
                if (!buildingExists)
                {
                    return BadRequest(new { success = false, message = "הבניין לא נמצא" });
                }

                var message = new VaadMessage
                {
                    Title = request.Title,
                    Body = request.Body,
                    BuildingId = request.BuildingId,
                    Cretae = DateTime.Now
                };

                _context.VaadMessages.Add(message);
                await _context.SaveChangesAsync();

                var result = new
                {
                    id = message.Id,
                    title = message.Title,
                    body = message.Body,
                    createDate = message.Cretae,
                    buildingId = message.BuildingId
                };

                return CreatedAtAction(nameof(GetMessage), new { id = message.Id }, result);
            }
            catch (Exception ex)
            {
                _loggerService.LogErrorAsync("MessageController", "CreateMessage", ex, $"Building ID: {request?.BuildingId}");
                return StatusCode(500, new { success = false, message = "שגיאה בשמירת ההודעה. אנא נסה שוב." });
            }
        }

        // PUT: api/Message/{id}
        [Authorize]
        [HttpPut("{id}")]
        public async Task<ActionResult<object>> UpdateMessage(int id, [FromBody] UpdateMessageRequest request)
        {
            try
            {
                if (!ModelState.IsValid)
                {
                    return BadRequest(ModelState);
                }

                var message = await _context.VaadMessages.FindAsync(id);
                if (message == null)
                {
                    return NotFound(new { success = false, message = "ההודעה לא נמצאה" });
                }

                if (message.BuildingId is not int messageBuildingId || !await _access.CanManageAsync(User, messageBuildingId))
                {
                    return _access.Forbidden();
                }

                message.Title = request.Title;
                message.Body = request.Body;

                await _context.SaveChangesAsync();

                var result = new
                {
                    id = message.Id,
                    title = message.Title,
                    body = message.Body,
                    createDate = message.Cretae,
                    buildingId = message.BuildingId
                };

                return Ok(result);
            }
            catch (Exception ex)
            {
                _loggerService.LogErrorAsync("MessageController", "UpdateMessage", ex, $"Message ID: {id}");
                return StatusCode(500, new { success = false, message = "שגיאה בעדכון ההודעה. אנא נסה שוב." });
            }
        }

        // DELETE: api/Message/{id}
        [Authorize]
        [HttpDelete("{id}")]
        public async Task<ActionResult> DeleteMessage(int id)
        {
            try
            {
                var message = await _context.VaadMessages.FindAsync(id);
                if (message == null)
                {
                    return NotFound(new { success = false, message = "ההודעה לא נמצאה" });
                }

                if (message.BuildingId is not int messageBuildingId || !await _access.CanManageAsync(User, messageBuildingId))
                {
                    return _access.Forbidden();
                }

                _context.VaadMessages.Remove(message);
                await _context.SaveChangesAsync();

                return Ok(new { message = "Message deleted successfully" });
            }
            catch (Exception ex)
            {
                _loggerService.LogErrorAsync("MessageController", "DeleteMessage", ex, $"Message ID: {id}");
                return StatusCode(500, new { success = false, message = "שגיאה במחיקת ההודעה. אנא נסה שוב." });
            }
        }

        // NEW: Send message via email to all building users
        [Authorize]
        [HttpPost("SendMessageEmails")]
        public async Task<ActionResult> SendMessageEmails([FromBody] SendMessageEmailsRequest request)
        {
            try
            {
                _logger.LogInformation($"SendMessageEmails called for building: {request.BuildingId}, message: {request.MessageId}");

                if (string.IsNullOrEmpty(request.BuildingId) || request.MessageId <= 0)
                {
                    return BadRequest(new { success = false, message = "חסרים פרטים לשליחת ההודעה" });
                }

                // Parse building ID to integer
                if (!int.TryParse(request.BuildingId, out int buildingIdInt))
                {
                    return BadRequest(new { success = false, message = "הבניין אינו תקין" });
                }

                if (!await _access.CanManageAsync(User, buildingIdInt))
                {
                    return _access.Forbidden();
                }

                // Get the message
                var message = await _context.VaadMessages
                    .FirstOrDefaultAsync(m => m.Id == request.MessageId && m.BuildingId == buildingIdInt);

                if (message == null)
                {
                    return NotFound(new { success = false, message = "Message not found" });
                }

                // Get building information
                var building = await _context.Buildings.FirstOrDefaultAsync(b => b.BuildingID == buildingIdInt);
                var buildingAddress = building?.Address ?? "לא צוין";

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
                        var success = await _emailService.SendMessageEmailAsync(
                            user.Email,
                            user.FullName ?? "דייר",
                            message.Title,
                            message.Body,
                            message.Cretae,
                            buildingAddress
                        );

                        if (success)
                        {
                            successCount++;
                        }
                    }
                    catch (Exception ex)
                    {
                        _logger.LogError(ex, $"Failed to send message email to user {user.UserID}");
                    }
                }

                return Ok(new
                {
                    success = true,
                    message = $"ההודעה נשלחה ל-{successCount} מתוך {totalCount} דיירים בהצלחה",
                    sentCount = successCount,
                    totalCount = totalCount
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error sending message emails");
                _loggerService.LogErrorAsync("MessageController", "SendMessageEmails", ex, $"Building ID: {request?.BuildingId}, Message ID: {request?.MessageId}");
                return StatusCode(500, new { success = false, message = "אירעה שגיאה בשרת. אנא נסה שוב." });
            }
        }


    }

    // Request DTOs
    public class CreateMessageRequest
    {
        [Required]
        public string Title { get; set; }

        [Required]
        public string Body { get; set; }

        [Required]
        public int BuildingId { get; set; }
    }

    public class UpdateMessageRequest
    {
        [Required]
        public string Title { get; set; }

        [Required]
        public string Body { get; set; }
    }

    public class SendMessageEmailsRequest
    {
        public string BuildingId { get; set; }
        public int MessageId { get; set; }
    }
}