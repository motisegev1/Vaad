using Google.Apis.Gmail.v1;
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
    public class VaadsMessageController : ControllerBase
    {
        public ApplicationDbContext _context;
        private readonly ILogger<VaadsMessageController> _logger;
        private readonly ILoggerService _loggerService;

        public VaadsMessageController(ApplicationDbContext context, ILogger<VaadsMessageController> logger, ILoggerService loggerService)
        {
            _context = context;
            _logger = logger;
            _loggerService = loggerService;
        }

        // GET: api/VaadsMessage/GetVaadsMessages
        // Add this method to your VaadsMessageController.cs class
        // Place it after the constructor and before the existing GetVaadsMessage method

        // GET: api/VaadsMessage/GetVaadsMessages
        [Authorize]
        [HttpGet("GetVaadsMessages")]
        public async Task<ActionResult<IEnumerable<object>>> GetVaadsMessages()
        {
            try
            {
                var messages = await _context.VaadsMessages
                    .Include(m => m.User)
                    .Include(m => m.Building)
                    .OrderByDescending(m => m.CreateDate)
                    .Select(m => new
                    {
                        id = m.Id,
                        headerMessage = m.HeaderMessage,
                        description = m.Description,
                        status = m.Status,
                        createDate = m.CreateDate,
                        updatedDate = m.UpdatedDate,
                        userID = m.UserID,
                        buildingID = m.BuildingID,
                        user = m.User != null ? new
                        {
                            userID = m.User.UserID,
                            fullName = m.User.FullName,
                            email = m.User.Email
                        } : null,
                        building = m.Building != null ? new
                        {
                            buildingID = m.Building.BuildingID,
                            address = m.Building.Address
                        } : null,
                        // FIXED: Include User in the answers query
                        answers = _context.VaadsMessageAnswers
                            .Include(a => a.User) // Add this Include
                            .Where(a => a.MessageID == m.Id)
                            .Select(a => new
                            {
                                id = a.AnswerID,
                                text = a.AnswerText,
                                userID = a.UserID,
                                userName = a.User != null ? a.User.FullName : "משתמש לא ידוע", // Handle null user
                                createdAt = a.CreateDate
                            })
                            .OrderBy(a => a.createdAt)
                            .ToList()
                    })
                    .ToListAsync();

                return Ok(messages);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error retrieving all vaads messages");
                return StatusCode(500, $"Error retrieving messages: {ex.Message}");
            }
        }

        // GET: api/VaadsMessage/{id}
        [Authorize]
        [HttpGet("{id}")]
        public async Task<ActionResult<object>> GetVaadsMessage(int id)
        {
            try
            {
                var message = await _context.VaadsMessages
                    .Include(m => m.User)
                    .Include(m => m.Building)
                    .Where(m => m.Id == id)
                    .Select(m => new
                    {
                        id = m.Id,
                        headerMessage = m.HeaderMessage,
                        description = m.Description,
                        status = m.Status,
                        createDate = m.CreateDate,
                        updatedDate = m.UpdatedDate,
                        userID = m.UserID,
                        buildingID = m.BuildingID,
                        user = m.User != null ? new
                        {
                            userID = m.User.UserID,
                            fullName = m.User.FullName,
                            email = m.User.Email
                        } : null,
                        building = m.Building != null ? new
                        {
                            buildingID = m.Building.BuildingID,
                            address = m.Building.Address
                        } : null
                    })
                    .FirstOrDefaultAsync();

                if (message == null)
                {
                    return NotFound("Message not found");
                }

                return Ok(message);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, $"Error retrieving vaads message {id}");
                return StatusCode(500, $"Error retrieving message: {ex.Message}");
            }
        }

        // POST: api/VaadsMessage
        [Authorize]
        [HttpPost]
        public async Task<ActionResult<object>> CreateVaadsMessage([FromBody] CreateVaadsMessageRequest request)
        {
            try
            {
                if (!ModelState.IsValid)
                {
                    return BadRequest(ModelState);
                }

                // Validate building exists
                var buildingExists = await _context.Buildings.AnyAsync(b => b.BuildingID == request.BuildingID);
                if (!buildingExists)
                {
                    return BadRequest("Building not found");
                }

                // Validate user exists
                var userExists = await _context.Users.AnyAsync(u => u.UserID == request.UserID);
                if (!userExists)
                {
                    return BadRequest("User not found");
                }

                var message = new VaadsMessages
                {
                    HeaderMessage = request.HeaderMessage,
                    Description = request.Description,
                    Status = request.Status ?? "פעיל",
                    UserID = request.UserID,
                    BuildingID = request.BuildingID,
                    CreateDate = DateTime.Now
                };

                _context.VaadsMessages.Add(message);
                await _context.SaveChangesAsync();

                // Fetch the created message with related data
                var createdMessage = await _context.VaadsMessages
                    .Include(m => m.User)
                    .Include(m => m.Building)
                    .Where(m => m.Id == message.Id)
                    .Select(m => new
                    {
                        id = m.Id,
                        headerMessage = m.HeaderMessage,
                        description = m.Description,
                        status = m.Status,
                        createDate = m.CreateDate,
                        updatedDate = m.UpdatedDate,
                        userID = m.UserID,
                        buildingID = m.BuildingID,
                        user = m.User != null ? new
                        {
                            userID = m.User.UserID,
                            fullName = m.User.FullName,
                            email = m.User.Email
                        } : null,
                        building = m.Building != null ? new
                        {
                            buildingID = m.Building.BuildingID,
                            address = m.Building.Address
                        } : null
                    })
                    .FirstOrDefaultAsync();

                return CreatedAtAction(nameof(GetVaadsMessage), new { id = message.Id }, createdMessage);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error creating vaads message");
                return StatusCode(500, $"Error creating message: {ex.Message}");
            }
        }

        // PUT: api/VaadsMessage/{id}
        [Authorize]
        [HttpPut("{id}")]
        public async Task<ActionResult<object>> UpdateVaadsMessage(int id, [FromBody] UpdateVaadsMessageRequest request)
        {
            try
            {
                if (!ModelState.IsValid)
                {
                    return BadRequest(ModelState);
                }

                var message = await _context.VaadsMessages.FindAsync(id);
                if (message == null)
                {
                    return NotFound("Message not found");
                }

                // Validate building exists if provided
                if (request.BuildingID.HasValue)
                {
                    var buildingExists = await _context.Buildings.AnyAsync(b => b.BuildingID == request.BuildingID.Value);
                    if (!buildingExists)
                    {
                        return BadRequest("Building not found");
                    }
                    message.BuildingID = request.BuildingID;
                }

                // Validate user exists if provided
                if (request.UserID.HasValue)
                {
                    var userExists = await _context.Users.AnyAsync(u => u.UserID == request.UserID.Value);
                    if (!userExists)
                    {
                        return BadRequest("User not found");
                    }
                    message.UserID = request.UserID;
                }

                message.HeaderMessage = request.HeaderMessage;
                message.Description = request.Description;
                message.Status = request.Status;
                message.UpdatedDate = DateTime.Now;

                await _context.SaveChangesAsync();

                // Fetch the updated message with related data
                var updatedMessage = await _context.VaadsMessages
                    .Include(m => m.User)
                    .Include(m => m.Building)
                    .Where(m => m.Id == id)
                    .Select(m => new
                    {
                        id = m.Id,
                        headerMessage = m.HeaderMessage,
                        description = m.Description,
                        status = m.Status,
                        createDate = m.CreateDate,
                        updatedDate = m.UpdatedDate,
                        userID = m.UserID,
                        buildingID = m.BuildingID,
                        user = m.User != null ? new
                        {
                            userID = m.User.UserID,
                            fullName = m.User.FullName,
                            email = m.User.Email
                        } : null,
                        building = m.Building != null ? new
                        {
                            buildingID = m.Building.BuildingID,
                            address = m.Building.Address
                        } : null
                    })
                    .FirstOrDefaultAsync();

                return Ok(updatedMessage);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, $"Error updating vaads message {id}");
                return StatusCode(500, $"Error updating message: {ex.Message}");
            }
        }

        // DELETE: api/VaadsMessage/{id}
        [Authorize]
        [HttpDelete("{id}")]
        public async Task<ActionResult> DeleteVaadsMessage(int id)
        {
            try
            {
                var message = await _context.VaadsMessages.FindAsync(id);
                if (message == null)
                {
                    return NotFound("Message not found");
                }

                // Also delete any read status records for this message
                var readStatusRecords = await _context.UserMessageReadStatus
                    .Where(r => r.MessageId == id)
                    .ToListAsync();

                if (readStatusRecords.Any())
                {
                    _context.UserMessageReadStatus.RemoveRange(readStatusRecords);
                }

                // Also delete any answers for this message
                var answers = await _context.VaadsMessageAnswers
                    .Where(a => a.MessageID == id)
                    .ToListAsync();

                if (answers.Any())
                {
                    _context.VaadsMessageAnswers.RemoveRange(answers);
                }

                _context.VaadsMessages.Remove(message);
                await _context.SaveChangesAsync();

                return Ok(new { message = "Message deleted successfully" });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, $"Error deleting vaads message {id}");
                return StatusCode(500, $"Error deleting message: {ex.Message}");
            }
        }

        // GET: Get all buildings for dropdown
        [Authorize]
        [HttpGet("GetBuildings")]
        public async Task<ActionResult<IEnumerable<object>>> GetBuildings()
        {
            try
            {
                var buildings = await _context.Buildings
                    .OrderBy(b => b.Address)
                    .Select(b => new
                    {
                        buildingID = b.BuildingID,
                        address = b.Address
                    })
                    .ToListAsync();

                return Ok(buildings);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error retrieving buildings");
                return StatusCode(500, $"Error retrieving buildings: {ex.Message}");
            }
        }

        [HttpGet("GetVaadsMessagesByBuilding/{buildingId}")]
        public async Task<ActionResult<IEnumerable<object>>> GetVaadsMessagesByBuilding(int buildingId)
        {
            try
            {
                var messages = await _context.VaadsMessages
                    .Include(m => m.User)
                    .Include(m => m.Building)
                    .Where(m => m.BuildingID == buildingId)
                    .OrderByDescending(m => m.CreateDate)
                    .Select(m => new
                    {
                        id = m.Id,
                        headerMessage = m.HeaderMessage,
                        description = m.Description,
                        status = m.Status,
                        createDate = m.CreateDate,
                        updatedDate = m.UpdatedDate,
                        userID = m.UserID,
                        buildingID = m.BuildingID,
                        user = m.User != null ? new
                        {
                            userID = m.User.UserID,
                            fullName = m.User.FullName,
                            email = m.User.Email
                        } : null,
                        building = m.Building != null ? new
                        {
                            buildingID = m.Building.BuildingID,
                            address = m.Building.Address
                        } : null,
                        // FIXED: Include actual answers from database with User
                        answers = _context.VaadsMessageAnswers
                            .Include(a => a.User) // Add this Include
                            .Where(a => a.MessageID == m.Id)
                            .Select(a => new
                            {
                                id = a.AnswerID,
                                text = a.AnswerText,
                                userID = a.UserID,
                                userName = a.User != null ? a.User.FullName : "משתמש לא ידוע", // Handle null user
                                createdAt = a.CreateDate
                            })
                            .OrderBy(a => a.createdAt)
                            .ToList()
                    })
                    .ToListAsync();

                return Ok(messages);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, $"Error retrieving vaads messages for building {buildingId}");
                return StatusCode(500, $"Error retrieving messages: {ex.Message}");
            }
        }

        // LEGACY: Old building-specific unread count (kept for backward compatibility)
        [HttpGet("GetUnreadMessagesCount/{userId}/{buildingId}")]
        public async Task<ActionResult<object>> GetUnreadMessagesCount(int userId, int buildingId)
        {
            try
            {
                // Count all messages in this building that the user hasn't read
                var totalMessagesInBuilding = await _context.VaadsMessages
                    .Where(m => m.BuildingID == buildingId)
                    .CountAsync();

                var readMessagesInBuilding = await _context.UserMessageReadStatus
                    .Where(r => r.UserID == userId && r.Message.BuildingID == buildingId)
                    .CountAsync();

                var unreadCount = totalMessagesInBuilding - readMessagesInBuilding;
                unreadCount = Math.Max(0, unreadCount); // Ensure non-negative

                return Ok(new { unreadCount = unreadCount });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, $"Error getting unread messages count for user {userId} in building {buildingId}");
                return StatusCode(500, $"Error getting unread count: {ex.Message}");
            }
        }

        // NEW: Cross-building unread check (simple boolean)
        [HttpGet("has-unread/{userId}")]
        public async Task<ActionResult<object>> HasUnreadMessages(int userId)
        {
            try
            {
                // Check if user has any unread messages
                var hasUnread = await _context.VaadsMessages
                    .AnyAsync(m => !_context.UserMessageReadStatus
                        .Any(r => r.UserID == userId &&
                                 r.MessageId == m.Id &&
                                 r.ReadAt >= (m.UpdatedDate ?? m.CreateDate)));

                return Ok(new { hasUnread = hasUnread });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, $"Error checking unread messages for user {userId}");
                return StatusCode(500, $"Error checking unread messages: {ex.Message}");
            }
        }

        // Keep the old unread-count endpoint for backward compatibility
        [HttpGet("unread-count/{userId}")]
        public async Task<ActionResult<object>> GetUnreadMessagesCountCrossBuilding(int userId)
        {
            try
            {
                var hasUnread = await _context.VaadsMessages
                    .AnyAsync(m => !_context.UserMessageReadStatus
                        .Any(r => r.UserID == userId &&
                                 r.MessageId == m.Id &&
                                 r.ReadAt >= (m.UpdatedDate ?? m.CreateDate)));

                // Return both hasUnread boolean and count for compatibility
                var unreadCount = hasUnread ? 1 : 0; // Simple: 1 if any unread, 0 if none

                return Ok(new { hasUnread = hasUnread, unreadCount = unreadCount });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, $"Error getting cross-building unread messages count for user {userId}");
                return StatusCode(500, $"Error getting unread count: {ex.Message}");
            }
        }

        // LEGACY: Old building-specific mark as read (kept for backward compatibility)
        [HttpPost("MarkMessagesAsRead/{userId}/{buildingId}")]
        public async Task<ActionResult<object>> MarkMessagesAsReadByBuilding(int userId, int buildingId)
        {
            try
            {
                // Get all messages in this building that the user hasn't read yet
                var unreadMessageIds = await _context.VaadsMessages
                    .Where(m => m.BuildingID == buildingId)
                    .Where(m => !_context.UserMessageReadStatus
                        .Any(r => r.UserID == userId && r.MessageId == m.Id))
                    .Select(m => m.Id)
                    .ToListAsync();

                // Mark them as read
                var readStatusRecords = unreadMessageIds.Select(messageId => new UserMessageReadStatus
                {
                    UserID = userId,
                    MessageId = messageId,
                    ReadAt = DateTime.Now
                }).ToList();

                if (readStatusRecords.Any())
                {
                    await _context.UserMessageReadStatus.AddRangeAsync(readStatusRecords);
                    await _context.SaveChangesAsync();
                }

                return Ok(new { success = true, message = "Messages marked as read", markedCount = readStatusRecords.Count });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, $"Error marking messages as read for user {userId} in building {buildingId}");
                return StatusCode(500, $"Error marking messages as read: {ex.Message}");
            }
        }

        // NEW: Cross-building mark as read (UPDATED to handle re-reading)
        [HttpPost("mark-read/{userId}")]
        public async Task<ActionResult<object>> MarkMessagesAsReadCrossBuilding(int userId)
        {
            try
            {
                var currentTime = DateTime.Now;

                // Get all messages that need to be marked as read
                var messagesToMark = await _context.VaadsMessages
                    .Where(m => !_context.UserMessageReadStatus
                        .Any(r => r.UserID == userId &&
                                 r.MessageId == m.Id &&
                                 r.ReadAt >= (m.UpdatedDate ?? m.CreateDate)))
                    .ToListAsync();

                // Remove old read status records for these messages and user
                var existingReadStatus = await _context.UserMessageReadStatus
                    .Where(r => r.UserID == userId && messagesToMark.Select(m => m.Id).Contains(r.MessageId))
                    .ToListAsync();

                if (existingReadStatus.Any())
                {
                    _context.UserMessageReadStatus.RemoveRange(existingReadStatus);
                }

                // Add new read status records with current timestamp
                var newReadStatusRecords = messagesToMark.Select(message => new UserMessageReadStatus
                {
                    UserID = userId,
                    MessageId = message.Id,
                    ReadAt = currentTime
                }).ToList();

                if (newReadStatusRecords.Any())
                {
                    await _context.UserMessageReadStatus.AddRangeAsync(newReadStatusRecords);
                    await _context.SaveChangesAsync();
                }

                return Ok(new { success = true, message = "Messages marked as read", markedCount = newReadStatusRecords.Count });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, $"Error marking cross-building messages as read for user {userId}");
                return StatusCode(500, $"Error marking messages as read: {ex.Message}");
            }
        }

        // LEGACY: Old mark as read endpoint (redirect to new implementation)
        [HttpPost("MarkMessagesAsRead/{userId}")]
        public async Task<ActionResult<object>> MarkMessagesAsRead(int userId)
        {
            // Redirect to the new cross-building implementation
            return await MarkMessagesAsReadCrossBuilding(userId);
        }

        // NEW: Reset read status for a specific message (for when answers are added)
        [Authorize]
        [HttpPost("{messageId}/reset-read-status")]
        public async Task<ActionResult<object>> ResetMessageReadStatus(int messageId, [FromBody] ResetReadStatusRequest request)
        {
            try
            {
                // Verify the message exists
                var messageExists = await _context.VaadsMessages.AnyAsync(m => m.Id == messageId);
                if (!messageExists)
                {
                    return NotFound("Message not found");
                }

                // Remove read status for all users except the one specified (usually the answer author)
                var readStatusToRemove = await _context.UserMessageReadStatus
                    .Where(r => r.MessageId == messageId && r.UserID != request.ExcludeUserId)
                    .ToListAsync();

                if (readStatusToRemove.Any())
                {
                    _context.UserMessageReadStatus.RemoveRange(readStatusToRemove);
                    await _context.SaveChangesAsync();
                }

                _logger.LogInformation($"Reset read status for message {messageId}, affecting {readStatusToRemove.Count} users");

                return Ok(new { success = true, usersReset = readStatusToRemove.Count });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error resetting read status for message {MessageId}", messageId);
                return StatusCode(500, "An error occurred while resetting read status");
            }
        }

        // GET: Get all users for dropdown
        [Authorize]
        [HttpGet("GetUsers")]
        public async Task<ActionResult<IEnumerable<object>>> GetUsers()
        {
            try
            {
                var users = await _context.Users
                    .Where(u => !string.IsNullOrEmpty(u.Email))
                    .OrderBy(u => u.FullName)
                    .Select(u => new
                    {
                        userID = u.UserID,
                        fullName = u.FullName,
                        email = u.Email
                    })
                    .ToListAsync();

                return Ok(users);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error retrieving users");
                return StatusCode(500, $"Error retrieving users: {ex.Message}");
            }
        }

        // GET: Get messages by building
        [HttpGet("GetMessagesByBuilding/{buildingId}")]
        public async Task<ActionResult<IEnumerable<object>>> GetMessagesByBuilding(int buildingId)
        {
            try
            {
                var messages = await _context.VaadsMessages
                    .Include(m => m.User)
                    .Include(m => m.Building)
                    .Where(m => m.BuildingID == buildingId)
                    .OrderByDescending(m => m.CreateDate)
                    .Select(m => new
                    {
                        id = m.Id,
                        headerMessage = m.HeaderMessage,
                        description = m.Description,
                        status = m.Status,
                        createDate = m.CreateDate,
                        updatedDate = m.UpdatedDate,
                        userID = m.UserID,
                        buildingID = m.BuildingID,
                        user = m.User != null ? new
                        {
                            userID = m.User.UserID,
                            fullName = m.User.FullName,
                            email = m.User.Email
                        } : null,
                        building = m.Building != null ? new
                        {
                            buildingID = m.Building.BuildingID,
                            address = m.Building.Address
                        } : null
                    })
                    .ToListAsync();

                return Ok(messages);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, $"Error retrieving messages for building {buildingId}");
                return StatusCode(500, $"Error retrieving messages: {ex.Message}");
            }
        }

        // GET: Get messages by status
        [HttpGet("GetMessagesByStatus/{status}")]
        public async Task<ActionResult<IEnumerable<object>>> GetMessagesByStatus(string status)
        {
            try
            {
                var messages = await _context.VaadsMessages
                    .Include(m => m.User)
                    .Include(m => m.Building)
                    .Where(m => m.Status == status)
                    .OrderByDescending(m => m.CreateDate)
                    .Select(m => new
                    {
                        id = m.Id,
                        headerMessage = m.HeaderMessage,
                        description = m.Description,
                        status = m.Status,
                        createDate = m.CreateDate,
                        updatedDate = m.UpdatedDate,
                        userID = m.UserID,
                        buildingID = m.BuildingID,
                        user = m.User != null ? new
                        {
                            userID = m.User.UserID,
                            fullName = m.User.FullName,
                            email = m.User.Email
                        } : null,
                        building = m.Building != null ? new
                        {
                            buildingID = m.Building.BuildingID,
                            address = m.Building.Address
                        } : null
                    })
                    .ToListAsync();

                return Ok(messages);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, $"Error retrieving messages with status {status}");
                return StatusCode(500, $"Error retrieving messages: {ex.Message}");
            }
        }

        // POST: Add answer to a VaadsMessage (UPDATED to handle notifications)
        [HttpPost("{messageId}/answer")]
        public async Task<IActionResult> AddAnswer(int messageId, [FromBody] AddAnswerRequest request)
        {
            try
            {
                // Validate the message exists
                var messageExists = await _context.VaadsMessages.AnyAsync(m => m.Id == messageId);
                if (!messageExists)
                {
                    return NotFound("Message not found");
                }

                // Validate the user exists  
                var userExists = await _context.Users.AnyAsync(u => u.UserID == request.UserID);
                if (!userExists)
                {
                    return BadRequest("User not found");
                }

                // Use execution strategy for transaction handling
                var strategy = _context.Database.CreateExecutionStrategy();

                var result = await strategy.ExecuteAsync(async () =>
                {
                    using (var transaction = _context.Database.BeginTransaction())
                    {
                        try
                        {
                            // Create the answer
                            var answer = new VaadsMessageAnswers
                            {
                                MessageID = messageId,
                                UserID = request.UserID, // FIXED: Use UserID instead of UserId
                                AnswerText = request.AnswerText,
                                CreateDate = DateTime.Now
                            };

                            _context.VaadsMessageAnswers.Add(answer);

                            // Update or create read status for the user who answered
                            var readStatus = await _context.UserMessageReadStatus
                                .FirstOrDefaultAsync(r => r.MessageId == messageId && r.UserID == request.UserID);

                            if (readStatus == null)
                            {
                                readStatus = new UserMessageReadStatus
                                {
                                    MessageId = messageId,
                                    UserID = request.UserID, // FIXED: Use UserID instead of UserId
                                    ReadAt = DateTime.Now
                                };
                                _context.UserMessageReadStatus.Add(readStatus);
                            }
                            else
                            {
                                // Update existing read status
                                readStatus.ReadAt = DateTime.Now;
                                _context.UserMessageReadStatus.Update(readStatus);
                            }

                            // Save all changes
                            await _context.SaveChangesAsync();
                            await transaction.CommitAsync();

                            return answer;
                        }
                        catch
                        {
                            await transaction.RollbackAsync();
                            throw;
                        }
                    }
                });

                // Return the answer details
                return Ok(new
                {
                    success = true,
                    answerId = result.AnswerID,
                    answer = new
                    {
                        id = result.AnswerID,
                        text = result.AnswerText,
                        userID = result.UserID,
                        createdAt = result.CreateDate
                    }
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error adding answer to message {MessageId}", messageId);
                return StatusCode(500, new { error = "Error adding answer: " + ex.Message });
            }
        }

        // Request DTOs
        public class CreateVaadsMessageRequest
        {
            [Required]
            [MaxLength(200)]
            public string HeaderMessage { get; set; }

            [Required]
            [MaxLength(1000)]
            public string Description { get; set; }

            [MaxLength(50)]
            public string Status { get; set; } = "פעיל";

            [Required]
            public int UserID { get; set; }

            [Required]
            public int BuildingID { get; set; }
        }

        public class UpdateVaadsMessageRequest
        {
            [Required]
            [MaxLength(200)]
            public string HeaderMessage { get; set; }

            [Required]
            [MaxLength(1000)]
            public string Description { get; set; }

            [MaxLength(50)]
            public string Status { get; set; }

            public int? UserID { get; set; }

            public int? BuildingID { get; set; }
        }

        public class AddAnswerRequest
        {
            [Required]
            [MaxLength(1000)]
            public string AnswerText { get; set; }

            [Required]
            public int UserID { get; set; }  // Keep this as UserID (uppercase)
        }

        // NEW: Request model for resetting read status
        public class ResetReadStatusRequest
        {
            [Required]
            public int ExcludeUserId { get; set; }
        }
    }
}