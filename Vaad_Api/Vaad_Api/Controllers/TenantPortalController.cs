using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Vaad_Api.ModelDTO;
using Vaad_Api.Services;
using VaadReact.Server.Data;
using VaadReact.Server.Models;

namespace Vaad_Api.Controllers
{
    /// <summary>
    /// Tenant portal API. Only tenant tokens (api/auth/tenant-login) are accepted, and every
    /// query is scoped to the apartment(s) the signed-in tenant is actively linked to.
    /// </summary>
    [ApiController]
    [Route("api/tenant")]
    [Authorize(AuthenticationSchemes = TenantAuth.Scheme, Policy = TenantAuth.Policy)]
    public class TenantPortalController : ControllerBase
    {
        private const int MaxCallsPerDay = 10;

        private readonly ApplicationDbContext _context;
        private readonly ITenantAccountService _accounts;

        public TenantPortalController(ApplicationDbContext context, ITenantAccountService accounts)
        {
            _context = context;
            _accounts = accounts;
        }

        private int? UserId => int.TryParse(User.FindFirst("userId")?.Value, out var id) ? id : null;
        private int? TokenApartmentId => int.TryParse(User.FindFirst("apartmentId")?.Value, out var id) ? id : null;

        // The requested apartment if the tenant is linked to it, otherwise the one from the token
        private async Task<int?> ResolveApartmentAsync(int userId, int? requested)
        {
            var apartmentId = requested ?? TokenApartmentId;
            if (apartmentId == null) return null;
            var linked = await _context.UserApartments
                .AnyAsync(ua => ua.UserID == userId && ua.ApartmentID == apartmentId && ua.IsActive);
            return linked ? apartmentId : null;
        }

        [HttpGet("summary")]
        public async Task<IActionResult> Summary([FromQuery] int? apartmentId, [FromQuery] int? year)
        {
            if (UserId is not int userId) return Unauthorized();
            var apt = await ResolveApartmentAsync(userId, apartmentId);
            if (apt == null) return Forbid();

            var summary = await _accounts.GetSummaryAsync(userId, apt.Value, year);
            if (summary == null) return Forbid();

            var openCalls = await _context.ServiceCalls
                .CountAsync(c => c.UserID == userId && c.ApartmentID == apt && !ServiceCallStatus.IsFinalStatuses.Contains(c.Status));
            var totalCalls = await _context.ServiceCalls.CountAsync(c => c.UserID == userId && c.ApartmentID == apt);

            return Ok(new
            {
                summary.FullName,
                apartment = new { id = summary.ApartmentId, number = summary.ApartmentNumber, buildingId = summary.BuildingId, buildingName = summary.BuildingName, city = summary.City },
                summary.VaadMonthly,
                balance = new { amount = summary.BalanceDue, months = summary.MissingMonths.Select(m => new { m.Year, m.Month }) },
                paidThisYear = new { year = summary.CurrentYear, amount = summary.PaidThisYear, monthsPaid = summary.MonthsPaidThisYear, monthsDue = summary.MonthsDueThisYear, lastPaymentDate = summary.LastPaymentDate },
                summary.Year,
                months = summary.Months.Select(m => new { m.Month, m.Status, m.Amount, m.PaidDate }),
                summary.AvailableYears,
                serviceCalls = new { open = openCalls, total = totalCalls }
            });
        }

        [HttpGet("service-calls")]
        public async Task<IActionResult> GetServiceCalls([FromQuery] int? apartmentId)
        {
            if (UserId is not int userId) return Unauthorized();
            var apt = await ResolveApartmentAsync(userId, apartmentId);
            if (apt == null) return Forbid();

            var calls = await _context.ServiceCalls
                .Where(c => c.UserID == userId && c.ApartmentID == apt)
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
                    replies = c.Replies.OrderBy(r => r.CreatedAt).Select(r => new
                    {
                        r.Text,
                        r.IsFromVaad,
                        r.CreatedAt
                    })
                })
                .ToListAsync();

            return Ok(calls);
        }

        [HttpPost("service-calls")]
        public async Task<IActionResult> CreateServiceCall([FromBody] CreateServiceCallDto dto, [FromQuery] int? apartmentId)
        {
            if (UserId is not int userId) return Unauthorized();
            var apt = await ResolveApartmentAsync(userId, apartmentId);
            if (apt == null) return Forbid();

            var subject = dto?.Subject?.Trim() ?? "";
            var description = dto?.Description?.Trim() ?? "";
            var category = dto?.Category?.Trim() ?? ServiceCallCategories.General;
            var urgency = dto?.Urgency?.Trim() ?? ServiceCallUrgency.Normal;

            if (subject.Length < 3 || subject.Length > 150)
                return BadRequest(new { message = "נושא הקריאה צריך להכיל 3–150 תווים." });
            if (description.Length < 5 || description.Length > 2000)
                return BadRequest(new { message = "פירוט הקריאה צריך להכיל 5–2000 תווים." });
            if (!ServiceCallCategories.All.Contains(category))
                return BadRequest(new { message = "קטגוריה לא תקינה." });
            if (!ServiceCallUrgency.All.Contains(urgency))
                return BadRequest(new { message = "רמת דחיפות לא תקינה." });

            var since = DateTime.UtcNow.AddDays(-1);
            var recent = await _context.ServiceCalls.CountAsync(c => c.UserID == userId && c.CreatedAt >= since);
            if (recent >= MaxCallsPerDay)
                return StatusCode(StatusCodes.Status429TooManyRequests, new { message = "נפתחו יותר מדי קריאות ביממה האחרונה. נסו שוב מחר." });

            var buildingId = await _context.Apartments.Where(a => a.ApartmentID == apt).Select(a => a.BuildingID).FirstAsync();
            var call = new ServiceCall
            {
                BuildingID = buildingId,
                ApartmentID = apt.Value,
                UserID = userId,
                Category = category,
                Subject = subject,
                Description = description,
                Urgency = urgency,
                Status = ServiceCallStatus.Open,
                CreatedAt = DateTime.UtcNow,
                UpdatedAt = DateTime.UtcNow
            };
            _context.ServiceCalls.Add(call);
            await _context.SaveChangesAsync();

            return Ok(new
            {
                id = call.ServiceCallID,
                call.Category,
                call.Subject,
                call.Description,
                call.Urgency,
                call.Status,
                call.CreatedAt,
                call.UpdatedAt,
                call.ClosedAt,
                replies = Array.Empty<object>()
            });
        }
    }
}
