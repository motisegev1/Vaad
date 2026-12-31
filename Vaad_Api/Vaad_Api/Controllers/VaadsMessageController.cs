using Vaad_Api.Middleware;
using Vaad_Api.Validation;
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
    [Authorize]
    public class VaadsMessageController : ControllerBase
    {
        private const string NotForumMemberMessage = "לוח הודעות הוועדים זמין לחברי ועד ומנהלי בניינים בלבד";
        private const string NotOwnerMessage = "ניתן לערוך או למחוק רק הודעות שפרסמת";

        public ApplicationDbContext _context;
        private readonly ILogger<VaadsMessageController> _logger;
        private readonly ILoggerService _loggerService;
        private readonly IBuildingAccess _access;

        public VaadsMessageController(ApplicationDbContext context, ILogger<VaadsMessageController> logger, ILoggerService loggerService, IBuildingAccess access)
        {
            _context = context;
            _logger = logger;
            _loggerService = loggerService;
            _access = access;
        }

        /// <summary>
        /// The vaads message board is shared between the committees of all buildings (by design: GetVaadsMessages
        /// lists every building's posts). Participants are admins and active managers / vaad members of any building.
        /// </summary>
        private async Task<bool> IsForumMemberAsync()
        {
            if (_access.IsAdmin(User)) return true;
            if (_access.UserId(User) is not int userId) return false;
            return await _context.UserBuildings.AnyAsync(ub => ub.UserID == userId && ub.IsActive &&
                                                              (ub.IsManager == "כן" || ub.IsVaad == "כן"));
        }

        /// <summary>Admin, the message's author, or a manager / vaad member of the message's building.</summary>
        private async Task<bool> CanAccessMessageAsync(int? messageUserId, int? messageBuildingId)
        {
            if (_access.IsAdmin(User)) return true;
            if (_access.UserId(User) is int callerId && messageUserId == callerId) return true;
            return messageBuildingId is int buildingId && await _access.CanManageAsync(User, buildingId);
        }

        // GET: api/VaadsMessage/GetVaadsMessages
        [HttpGet("GetVaadsMessages")]
        public async Task<ActionResult<IEnumerable<object>>> GetVaadsMessages()
        {
            if (!await IsForumMemberAsync()) return _access.Forbidden(NotForumMemberMessage);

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
                return StatusCode(500, "Error retrieving messages");
            }
        }

        // GET: api/VaadsMessage/{id}
        [HttpGet("{id}")]
        public async Task<ActionResult<object>> GetVaadsMessage(int id)
        {
            try
            {
                var owner = await _context.VaadsMessages
                    .Where(m => m.Id == id)
                    .Select(m => new { m.UserID, m.BuildingID })
                    .FirstOrDefaultAsync();
                if (owner == null)
                {
                    return NotFound(new { success = false, message = "ההודעה לא נמצאה" });
                }
                if (!await CanAccessMessageAsync(owner.UserID, owner.BuildingID))
                {
                    return _access.Forbidden();
                }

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
                    return NotFound(new { success = false, message = "ההודעה לא נמצאה" });
                }

                return Ok(message);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, $"Error retrieving vaads message {id}");
                return StatusCode(500, "Error retrieving message");
            }
        }

        // POST: api/VaadsMessage
        [HttpPost]
        public async Task<ActionResult<object>> CreateVaadsMessage([FromBody] CreateVaadsMessageRequest request)
        {
            try
            {
                if (!ModelState.IsValid)
                {
                    return BadRequest(ModelState);
                }

                // The author is always the caller - request.UserID is ignored
                if (_access.UserId(User) is not int callerId)
                {
                    return _access.Forbidden();
                }

                if (!await _access.CanManageAsync(User, request.BuildingID))
                {
                    return _access.Forbidden();
                }

                // Validate building exists
                var buildingExists = await _context.Buildings.AnyAsync(b => b.BuildingID == request.BuildingID);
                if (!buildingExists)
                {
                    return BadRequest(new { success = false, message = "הבניין לא נמצא" });
                }

                // Validate user exists
                var userExists = await _context.Users.AnyAsync(u => u.UserID == callerId);
                if (!userExists)
                {
                    return BadRequest(new { success = false, message = "המשתמש לא נמצא" });
                }

                var message = new VaadsMessages
                {
                    HeaderMessage = request.HeaderMessage,
                    Description = request.Description,
                    Status = request.Status ?? "פעיל",
                    UserID = callerId,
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
                return StatusCode(500, new { success = false, message = "שגיאה בשמירת ההודעה. אנא נסה שוב." });
            }
        }

        // PUT: api/VaadsMessage/{id}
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
                    return NotFound(new { success = false, message = "ההודעה לא נמצאה" });
                }

                // Only the author (or an admin) may edit a post
                var isAdmin = _access.IsAdmin(User);
                var callerId = _access.UserId(User);
                if (!isAdmin && (callerId == null || message.UserID != callerId))
                {
                    return _access.Forbidden(NotOwnerMessage);
                }

                // Moving the post to another building requires managing that building
                if (request.BuildingID.HasValue && request.BuildingID != message.BuildingID &&
                    !await _access.CanManageAsync(User, request.BuildingID.Value))
                {
                    return _access.Forbidden();
                }

                // Only an admin may reassign the author
                if (!isAdmin)
                {
                    request.UserID = null;
                }

                // Validate building exists if provided
                if (request.BuildingID.HasValue)
                {
                    var buildingExists = await _context.Buildings.AnyAsync(b => b.BuildingID == request.BuildingID.Value);
                    if (!buildingExists)
                    {
                        return BadRequest(new { success = false, message = "הבניין לא נמצא" });
                    }
                    message.BuildingID = request.BuildingID;
                }

                // Validate user exists if provided
                if (request.UserID.HasValue)
                {
                    var userExists = await _context.Users.AnyAsync(u => u.UserID == request.UserID.Value);
                    if (!userExists)
                    {
                        return BadRequest(new { success = false, message = "המשתמש לא נמצא" });
                    }
                    message.UserID = request.UserID;
                }

                message.HeaderMessage = request.HeaderMessage;
                message.Description = request.Description;
                message.Status = request.Status ?? message.Status;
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
                return StatusCode(500, new { success = false, message = "שגיאה בעדכון ההודעה. אנא נסה שוב." });
            }
        }

        // DELETE: api/VaadsMessage/{id}
        [HttpDelete("{id}")]
        public async Task<ActionResult> DeleteVaadsMessage(int id)
        {
            try
            {
                var message = await _context.VaadsMessages.FindAsync(id);
                if (message == null)
                {
                    return NotFound(new { success = false, message = "ההודעה לא נמצאה" });
                }

                // Only the author (or an admin) may delete a post
                var callerId = _access.UserId(User);
                if (!_access.IsAdmin(User) && (callerId == null || message.UserID != callerId))
                {
                    return _access.Forbidden(NotOwnerMessage);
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
                return StatusCode(500, new { success = false, message = "שגיאה במחיקת ההודעה. אנא נסה שוב." });
            }
        }

        // GET: Get all buildings for dropdown (global list - admin only)
        [Authorize(Policy = "AdminOnly")]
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
                return StatusCode(500, "Error retrieving buildings");
            }
        }

        [HttpGet("GetVaadsMessagesByBuilding/{buildingId}")]
        public async Task<ActionResult<IEnumerable<object>>> GetVaadsMessagesByBuilding(int buildingId)
        {
            if (!await _access.CanManageAsync(User, buildingId)) return _access.Forbidden();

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
                return StatusCode(500, "Error retrieving messages");
            }
        }

        // LEGACY: Old building-specific unread count (kept for backward compatibility)
        [HttpGet("GetUnreadMessagesCount/{userId}/{buildingId}")]
        public async Task<ActionResult<object>> GetUnreadMessagesCount(int userId, int buildingId)
        {
            // The route userId is ignored - always the caller
            if (_access.UserId(User) is not int callerId) return _access.Forbidden();
            userId = callerId;
            if (!await _access.CanManageAsync(User, buildingId)) return _access.Forbidden();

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
                return StatusCode(500, "Error getting unread count");
            }
        }

        // NEW: Cross-building unread check (simple boolean)
        [HttpGet("has-unread/{userId}")]
        public async Task<ActionResult<object>> HasUnreadMessages(int userId)
        {
            // The route userId is ignored - always the caller
            if (_access.UserId(User) is not int callerId) return _access.Forbidden();
            userId = callerId;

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
                return StatusCode(500, "Error checking unread messages");
            }
        }

        // Keep the old unread-count endpoint for backward compatibility
        [HttpGet("unread-count/{userId}")]
        public async Task<ActionResult<object>> GetUnreadMessagesCountCrossBuilding(int userId)
        {
            // The route userId is ignored - always the caller
            if (_access.UserId(User) is not int callerId) return _access.Forbidden();
            userId = callerId;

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
                return StatusCode(500, "Error getting unread count");
            }
        }

        // LEGACY: Old building-specific mark as read (kept for backward compatibility)
        [HttpPost("MarkMessagesAsRead/{userId}/{buildingId}"), ReadsOnly]
        public async Task<ActionResult<object>> MarkMessagesAsReadByBuilding(int userId, int buildingId)
        {
            // The route userId is ignored - always the caller
            if (_access.UserId(User) is not int callerId) return _access.Forbidden();
            userId = callerId;
            if (!await _access.CanManageAsync(User, buildingId)) return _access.Forbidden();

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
            catch (DbUpdateException ex) when (SaveGuard.IsDuplicate(ex))
            {
                // Two tabs marked them at the same moment: they are read
                return Ok(new { success = true, message = "Messages marked as read", markedCount = 0 });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, $"Error marking messages as read for user {userId} in building {buildingId}");
                return StatusCode(500, "Error marking messages as read");
            }
        }

        // NEW: Cross-building mark as read (UPDATED to handle re-reading)
        [HttpPost("mark-read/{userId}"), ReadsOnly]
        public async Task<ActionResult<object>> MarkMessagesAsReadCrossBuilding(int userId)
        {
            // The route userId is ignored - always the caller
            if (_access.UserId(User) is not int callerId) return _access.Forbidden();
            userId = callerId;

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
            catch (DbUpdateException ex) when (SaveGuard.IsDuplicate(ex))
            {
                // Two tabs marked them at the same moment: they are read
                return Ok(new { success = true, message = "Messages marked as read", markedCount = 0 });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, $"Error marking cross-building messages as read for user {userId}");
                return StatusCode(500, "Error marking messages as read");
            }
        }

        // LEGACY: Old mark as read endpoint (redirect to new implementation)
        [HttpPost("MarkMessagesAsRead/{userId}"), ReadsOnly]
        public async Task<ActionResult<object>> MarkMessagesAsRead(int userId)
        {
            // Redirect to the new cross-building implementation
            return await MarkMessagesAsReadCrossBuilding(userId);
        }

        // NEW: Reset read status for a specific message (for when answers are added)
        [HttpPost("{messageId}/reset-read-status")]
        public async Task<ActionResult<object>> ResetMessageReadStatus(int messageId, [FromBody] ResetReadStatusRequest request)
        {
            try
            {
                // Verify the message exists
                var messageExists = await _context.VaadsMessages.AnyAsync(m => m.Id == messageId);
                if (!messageExists)
                {
                    return NotFound(new { success = false, message = "ההודעה לא נמצאה" });
                }

                // Excluded user is always the caller (request.ExcludeUserId is ignored)
                if (_access.UserId(User) is not int callerId || !await IsForumMemberAsync())
                {
                    return _access.Forbidden(NotForumMemberMessage);
                }

                // Only someone taking part in the thread (author / answerer) or an admin may reset it
                var takesPart = _access.IsAdmin(User)
                    || await _context.VaadsMessages.AnyAsync(m => m.Id == messageId && m.UserID == callerId)
                    || await _context.VaadsMessageAnswers.AnyAsync(a => a.MessageID == messageId && a.UserID == callerId);
                if (!takesPart)
                {
                    return _access.Forbidden();
                }

                // Remove read status for all users except the caller (the answer author)
                var readStatusToRemove = await _context.UserMessageReadStatus
                    .Where(r => r.MessageId == messageId && r.UserID != callerId)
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

        // GET: Get all users for dropdown (global list with emails - admin only)
        [Authorize(Policy = "AdminOnly")]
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
                return StatusCode(500, "Error retrieving users");
            }
        }

        // GET: Get messages by building
        [HttpGet("GetMessagesByBuilding/{buildingId}")]
        public async Task<ActionResult<IEnumerable<object>>> GetMessagesByBuilding(int buildingId)
        {
            if (!await _access.CanManageAsync(User, buildingId)) return _access.Forbidden();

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
                return StatusCode(500, "Error retrieving messages");
            }
        }

        // GET: Get messages by status (global list across buildings - admin only)
        [Authorize(Policy = "AdminOnly")]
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
                return StatusCode(500, "Error retrieving messages");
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
                    return NotFound(new { success = false, message = "ההודעה לא נמצאה" });
                }

                // The answer author is always the caller (request.UserID is overwritten)
                if (_access.UserId(User) is not int callerId || !await IsForumMemberAsync())
                {
                    return _access.Forbidden(NotForumMemberMessage);
                }
                request.UserID = callerId;

                // Validate the user exists
                var userExists = await _context.Users.AnyAsync(u => u.UserID == request.UserID);
                if (!userExists)
                {
                    return BadRequest(new { success = false, message = "המשתמש לא נמצא" });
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
                return StatusCode(500, new { error = "Error adding answer" });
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
            public string? Status { get; set; } = "פעיל";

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
            public string? Status { get; set; }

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