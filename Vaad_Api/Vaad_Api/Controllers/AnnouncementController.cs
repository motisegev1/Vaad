using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using System.ComponentModel.DataAnnotations;
using Vaad_Api.ModelDTO;
using Vaad_Api.Services;
using VaadReact.Server.Data;
using VaadReact.Server.Models;

namespace Vaad_Api.Controllers
{
    // Staff app only (the tenant portal does not read announcements through this controller).
    [ApiController]
    [Route("api/[controller]")]
    [Authorize]
    public class AnnouncementController : Controller
    {
        private const string NotOwnerMessage = "ניתן לערוך או למחוק רק הודעות שפרסמת";

        private readonly IConfiguration _config;
        public ApplicationDbContext _context;
        private readonly ILoggerService _loggerService;
        private readonly IBuildingAccess _access;

        public AnnouncementController(IConfiguration config, ApplicationDbContext context, ILoggerService loggerService, IBuildingAccess access)
        {
            _config = config;
            _context = context;
            _loggerService = loggerService;
            _access = access;
        }

        /// <summary>Admin, or the announcement's author who still manages its building.</summary>
        private async Task<bool> CanChangeAsync(Announcement announcement)
        {
            if (!await _access.CanManageAsync(User, announcement.BuildingID)) return false;
            return _access.IsAdmin(User) || _access.UserId(User) == announcement.PostedByUserID;
        }

        [HttpGet("GetAnnouncement")]
        public async Task<ActionResult<IEnumerable<AnnouncementResponseDTO>>> GetAnnouncement(int buildingId)
        {
            if (!await _access.CanManageAsync(User, buildingId)) return _access.Forbidden();

            try
            {
                _loggerService.LogInfoAsync("AnnouncementController", "GetAnnouncement", $"Retrieving announcements for building ID: {buildingId}");
                
                var announcements = await _context.Announcements
                    .Where(a => a.BuildingID == buildingId)
                    .Include(a => a.PostedByUser)
                    .Include(a => a.Building)
                    .OrderByDescending(a => a.DatePosted)
                    .Select(a => new AnnouncementResponseDTO
                    {
                        AnnouncementID = a.AnnouncementID,
                        BuildingID = a.BuildingID,
                        PostedByUserID = a.PostedByUserID,
                        Title = a.Title,
                        Content = a.Content,
                        DatePosted = a.DatePosted,
                        PostedByUserName = a.PostedByUser.FullName,
                        PostedByUserEmail = a.PostedByUser.Email,
                        BuildingAddress = a.Building.Address
                    })
                    .ToListAsync();

                _loggerService.LogInfoAsync("AnnouncementController", "GetAnnouncement", $"Retrieved {announcements.Count} announcements for building ID: {buildingId}");
                return Ok(announcements);
            }
            catch (Exception ex)
            {
                _loggerService.LogErrorAsync("AnnouncementController", "GetAnnouncement", ex, $"Building ID: {buildingId}");
                return StatusCode(500, new { message = "An error occurred while retrieving announcements" });
            }
        }

        [HttpPost("AddAnnouncement")]
        public async Task<ActionResult<object>> AddAnnouncement([FromBody] CreateAnnouncementDTO announcementDto)
        {
            try
            {
                // Validate the input
                if (announcementDto == null)
                {
                    return BadRequest(new { message = "Announcement data is required" });
                }

                if (!ModelState.IsValid)
                {
                    return BadRequest(ModelState);
                }

                // The author is always the caller (PostedByUserID from the body is ignored)
                if (_access.UserId(User) is not int callerId)
                {
                    return _access.Forbidden();
                }
                announcementDto.PostedByUserID = callerId;

                if (!await _access.CanManageAsync(User, announcementDto.BuildingID))
                {
                    return _access.Forbidden();
                }

                // Verify that the building exists
                var building = await _context.Buildings.FindAsync(announcementDto.BuildingID);
                if (building == null)
                {
                    return BadRequest(new { message = "Invalid building ID" });
                }

                // Verify that the user exists
                var user = await _context.Users.FindAsync(announcementDto.PostedByUserID);
                if (user == null)
                {
                    return BadRequest(new { message = "Invalid user ID" });
                }

                // Create new announcement
                var announcement = new Announcement
                {
                    BuildingID = announcementDto.BuildingID,
                    PostedByUserID = announcementDto.PostedByUserID,
                    Title = announcementDto.Title.Trim(),
                    Content = announcementDto.Content.Trim(),
                    DatePosted = DateTime.Now
                };

                _context.Announcements.Add(announcement);
                await _context.SaveChangesAsync();

                return Ok(new
                {
                    message = "Announcement added successfully",
                    announcementId = announcement.AnnouncementID,
                    datePosted = announcement.DatePosted
                });
            }
            catch (Exception ex)
            {
                _loggerService.LogErrorAsync("AnnouncementController", "AddAnnouncement", ex, $"Building ID: {announcementDto?.BuildingID}, User ID: {announcementDto?.PostedByUserID}");
                return StatusCode(500, new { message = "An error occurred while adding the announcement" });
            }
        }

        [HttpPost("UpdateAnnouncement")]
        public async Task<ActionResult<object>> UpdateAnnouncement([FromBody] UpdateAnnouncementDTO announcementDto)
        {
            try
            {
                // Validate the input
                if (announcementDto == null)
                {
                    return BadRequest(new { message = "Announcement data is required" });
                }

                if (!ModelState.IsValid)
                {
                    return BadRequest(ModelState);
                }

                // Find the existing announcement
                var existingAnnouncement = await _context.Announcements.FindAsync(announcementDto.AnnouncementID);
                if (existingAnnouncement == null)
                {
                    return NotFound(new { message = "Announcement not found" });
                }

                // Verify that the caller (from the token, not the body) may update this announcement
                if (!await CanChangeAsync(existingAnnouncement))
                {
                    return _access.Forbidden(NotOwnerMessage);
                }

                // Update the announcement
                existingAnnouncement.Title = announcementDto.Title.Trim();
                existingAnnouncement.Content = announcementDto.Content.Trim();
                // Note: We don't update DatePosted, BuildingID, or PostedByUserID for updates

                _context.Announcements.Update(existingAnnouncement);
                await _context.SaveChangesAsync();

                return Ok(new
                {
                    message = "Announcement updated successfully",
                    announcementId = existingAnnouncement.AnnouncementID
                });
            }
            catch (Exception ex)
            {
                _loggerService.LogErrorAsync("AnnouncementController", "UpdateAnnouncement", ex, $"Announcement ID: {announcementDto?.AnnouncementID}, User ID: {announcementDto?.PostedByUserID}");
                return StatusCode(500, new { message = "An error occurred while updating the announcement" });
            }
        }

        [HttpPost("DeleteAnnouncement")]
        public async Task<ActionResult<object>> DeleteAnnouncement([FromBody] DeleteAnnouncementRequest request)
        {
            try
            {
                if (request == null || request.AnnouncementId <= 0)
                {
                    return BadRequest(new { message = "Valid announcement ID is required" });
                }

                // Find the announcement
                var announcement = await _context.Announcements.FindAsync(request.AnnouncementId);
                if (announcement == null)
                {
                    return NotFound(new { message = "Announcement not found" });
                }

                // Verify that the caller (from the token; request.UserId is ignored) may delete this announcement
                if (!await CanChangeAsync(announcement))
                {
                    return _access.Forbidden(NotOwnerMessage);
                }

                _context.Announcements.Remove(announcement);
                await _context.SaveChangesAsync();

                return Ok(new
                {
                    message = "Announcement deleted successfully",
                    announcementId = request.AnnouncementId
                });
            }
            catch (Exception ex)
            {
                _loggerService.LogErrorAsync("AnnouncementController", "DeleteAnnouncement", ex, $"Announcement ID: {request?.AnnouncementId}, User ID: {request?.UserId}");
                return StatusCode(500, new { message = "An error occurred while deleting the announcement" });
            }
        }

        // Alternative delete method using query parameter (simpler approach)
        [HttpDelete("DeleteAnnouncement/{announcementId}")]
        public async Task<ActionResult<object>> DeleteAnnouncementById(int announcementId, [FromQuery] int? userId = null)
        {
            try
            {
                if (announcementId <= 0)
                {
                    return BadRequest(new { message = "Valid announcement ID is required" });
                }

                // Find the announcement
                var announcement = await _context.Announcements.FindAsync(announcementId);
                if (announcement == null)
                {
                    return NotFound(new { message = "Announcement not found" });
                }

                // Verify that the caller (from the token; the userId query value is ignored) may delete this announcement
                if (!await CanChangeAsync(announcement))
                {
                    return _access.Forbidden(NotOwnerMessage);
                }

                _context.Announcements.Remove(announcement);
                await _context.SaveChangesAsync();

                return Ok(new
                {
                    message = "Announcement deleted successfully",
                    announcementId = announcementId
                });
            }
            catch (Exception ex)
            {
                _loggerService.LogErrorAsync("AnnouncementController", "DeleteAnnouncementById", ex, $"Announcement ID: {announcementId}, User ID: {userId}");
                return StatusCode(500, new { message = "An error occurred while deleting the announcement" });
            }
        }
    }
}

// Additional DTO for delete request
public class DeleteAnnouncementRequest
{
    public int AnnouncementId { get; set; }
    public int? UserId { get; set; } // Optional: for permission checking
}

// DTO for creating new announcements
public class CreateAnnouncementDTO
{
    [Required]
    public int BuildingID { get; set; }

    [Required]
    public int PostedByUserID { get; set; }

    [Required]
    [StringLength(200)]
    public string Title { get; set; }

    [Required]
    [StringLength(1000)]
    public string Content { get; set; }
}

// DTO for updating announcements
public class UpdateAnnouncementDTO
{
    [Required]
    public int AnnouncementID { get; set; }

    [Required]
    public int PostedByUserID { get; set; } // For permission checking

    [Required]
    [StringLength(200)]
    public string Title { get; set; }

    [Required]
    [StringLength(1000)]
    public string Content { get; set; }
}

// DTO for returning announcement data (with user and building info)
public class AnnouncementResponseDTO
{
    public int AnnouncementID { get; set; }
    public int BuildingID { get; set; }
    public int PostedByUserID { get; set; }
    public string Title { get; set; }
    public string Content { get; set; }
    public DateTime DatePosted { get; set; }

    // User information (to avoid circular reference)
    public string PostedByUserName { get; set; }
    public string PostedByUserEmail { get; set; }

    // Building information (to avoid circular reference)
    public string BuildingAddress { get; set; }
}