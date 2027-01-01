using Vaad_Api.Middleware;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Vaad_Api.ModelDTO;
using VaadReact.Server.Data;
using VaadReact.Server.Models;

namespace Vaad_Api.Controllers
{
    /// <summary>Vaad side of service calls: list, reply and change status. Vaad/manager of the building only.</summary>
    [ApiController]
    [Route("api/[controller]")]
    [Authorize]
    public class ServiceCallsController : ControllerBase
    {
        private readonly ApplicationDbContext _context;

        public ServiceCallsController(ApplicationDbContext context)
        {
            _context = context;
        }

        private int? UserId => int.TryParse(User.FindFirst("userId")?.Value, out var id) ? id : null;

        private async Task<bool> IsVaadOfBuildingAsync(int userId, int buildingId) =>
            !await SubscriptionLock.IsLockedForRequestAsync(HttpContext, buildingId) &&
            await _context.UserBuildings.AnyAsync(ub => ub.UserID == userId && ub.BuildingID == buildingId && ub.IsActive &&
                                                  (ub.IsVaad == "כן" || ub.IsManager == "כן") &&
                                                  (!ViewOnlyMiddleware.IsWrite(HttpContext) || !ub.ViewOnly));

        [HttpGet("building/{buildingId:int}")]
        public async Task<IActionResult> GetForBuilding(int buildingId, [FromQuery] string? status)
        {
            if (UserId is not int userId) return Unauthorized();
            if (!await IsVaadOfBuildingAsync(userId, buildingId)) return Forbid();

            var query = _context.ServiceCalls.Where(c => c.BuildingID == buildingId);
            if (!string.IsNullOrEmpty(status) && ServiceCallStatus.All.Contains(status))
                query = query.Where(c => c.Status == status);

            var calls = await query
                .OrderByDescending(c => c.CreatedAt)
                .Select(c => new
                {
                    id = c.ServiceCallID,
                    c.Category,
                    c.Subject,
                    c.Description,
                    c.Urgency,
                    c.Status,
                    c.CreatedAt,
                    c.UpdatedAt,
                    c.ClosedAt,
                    apartmentNumber = c.Apartment.Number,
                    tenantName = c.User.FullName,
                    tenantPhone = c.User.Phone,
                    replies = c.Replies.OrderBy(r => r.CreatedAt).Select(r => new
                    {
                        r.Text,
                        r.IsFromVaad,
                        r.CreatedAt,
                        authorName = r.Author.FullName
                    })
                })
                .ToListAsync();

            return Ok(calls);
        }

        [HttpGet("building/{buildingId:int}/open-count")]
        public async Task<IActionResult> OpenCount(int buildingId)
        {
            if (UserId is not int userId) return Unauthorized();
            if (!await IsVaadOfBuildingAsync(userId, buildingId)) return Forbid();
            var count = await _context.ServiceCalls
                .CountAsync(c => c.BuildingID == buildingId && (c.Status == ServiceCallStatus.Open || c.Status == ServiceCallStatus.InProgress));
            return Ok(new { count });
        }

        [HttpPost("{id:int}/reply")]
        public async Task<IActionResult> Reply(int id, [FromBody] ServiceCallReplyDto dto)
        {
            if (UserId is not int userId) return Unauthorized();
            var call = await _context.ServiceCalls.FirstOrDefaultAsync(c => c.ServiceCallID == id);
            if (call == null) return NotFound(new { message = "הקריאה לא נמצאה." });
            if (!await IsVaadOfBuildingAsync(userId, call.BuildingID)) return Forbid();

            var text = dto?.Text?.Trim() ?? "";
            if (text.Length < 1 || text.Length > 2000)
                return BadRequest(new { message = "תוכן התגובה צריך להכיל 1–2000 תווים." });
            if (!string.IsNullOrEmpty(dto?.Status) && !ServiceCallStatus.All.Contains(dto.Status))
                return BadRequest(new { message = "סטטוס לא תקין." });

            _context.ServiceCallReplies.Add(new ServiceCallReply
            {
                ServiceCallID = call.ServiceCallID,
                AuthorUserID = userId,
                IsFromVaad = true,
                Text = text,
                CreatedAt = DateTime.UtcNow
            });

            var newStatus = !string.IsNullOrEmpty(dto?.Status) ? dto!.Status! :
                call.Status == ServiceCallStatus.Open ? ServiceCallStatus.InProgress : call.Status;
            ApplyStatus(call, newStatus);
            await _context.SaveChangesAsync();
            return Ok(new { id = call.ServiceCallID, call.Status, call.UpdatedAt, call.ClosedAt });
        }

        [HttpPost("{id:int}/status")]
        public async Task<IActionResult> SetStatus(int id, [FromBody] ServiceCallStatusDto dto)
        {
            if (UserId is not int userId) return Unauthorized();
            if (dto?.Status == null || !ServiceCallStatus.All.Contains(dto.Status))
                return BadRequest(new { message = "סטטוס לא תקין." });
            var call = await _context.ServiceCalls.FirstOrDefaultAsync(c => c.ServiceCallID == id);
            if (call == null) return NotFound(new { message = "הקריאה לא נמצאה." });
            if (!await IsVaadOfBuildingAsync(userId, call.BuildingID)) return Forbid();

            ApplyStatus(call, dto.Status);
            await _context.SaveChangesAsync();
            return Ok(new { id = call.ServiceCallID, call.Status, call.UpdatedAt, call.ClosedAt });
        }

        private static void ApplyStatus(ServiceCall call, string status)
        {
            call.Status = status;
            call.UpdatedAt = DateTime.UtcNow;
            call.ClosedAt = ServiceCallStatus.IsFinal(status) ? (call.ClosedAt ?? DateTime.UtcNow) : null;
        }
    }
}
