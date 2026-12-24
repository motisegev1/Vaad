using Vaad_Api.Validation;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Vaad_Api.Services;
using VaadReact.Server.Data;
using VaadReact.Server.Models;

namespace Vaad_Api.Controllers
{
    [Authorize]
    [ApiController]
    [Route("api/[controller]")]
    public class BankController : Controller
    {
        private readonly ApplicationDbContext _context;
        private readonly ILogger<BankController> _logger;
        private readonly IBuildingAccess _access;

        public BankController(ApplicationDbContext context, ILogger<BankController> logger, IBuildingAccess access)
        {
            _context = context;
            _logger = logger;
            _access = access;
        }

        // Reads: admin, or any active member of the building
        private async Task<bool> IsBuildingMemberAsync(int buildingId)
        {
            if (_access.IsAdmin(User)) return true;
            if (_access.UserId(User) is not int userId) return false;
            return await _context.UserBuildings.AnyAsync(ub => ub.UserID == userId && ub.BuildingID == buildingId && ub.IsActive);
        }

        // GET: api/Bank/building/{buildingId}
        [HttpGet("building/{buildingId}")]
        public async Task<IActionResult> GetBanksByBuilding(int buildingId)
        {
            try
            {
                if (!await _access.CanManageAsync(User, buildingId)) return _access.Forbidden();

                var banks = await _context.Banks
                    .Where(b => b.BuildingID == buildingId)
                    .OrderByDescending(b => b.Year)
                    .ThenByDescending(b => b.Month)
                    .Select(b => new
                    {
                        b.Id,
                        b.BankName,
                        b.Year,
                        b.Month,
                        b.MoneyLeft,
                        b.BuildingID,
                        b.CreatedAt
                    })
                    .ToListAsync();

                return Ok(banks);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error getting banks for building {BuildingId}", buildingId);
                return StatusCode(500, "שגיאה בטעינת נתוני הבנק");
            }
        }

        // GET: api/Bank/{id}
        [HttpGet("{id}")]
        public async Task<IActionResult> GetBank(int id)
        {
            try
            {
                var bank = await _context.Banks
                    .Where(b => b.Id == id)
                    .Select(b => new
                    {
                        b.Id,
                        b.BankName,
                        b.Year,
                        b.Month,
                        b.MoneyLeft,
                        b.BuildingID,
                        b.CreatedAt
                    })
                    .FirstOrDefaultAsync();

                if (bank == null)
                {
                    return NotFound("רשומת בנק לא נמצאה");
                }

                if (!await _access.CanManageAsync(User, bank.BuildingID)) return _access.Forbidden();

                return Ok(bank);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error getting bank {Id}", id);
                return StatusCode(500, "שגיאה בטעינת נתוני הבנק");
            }
        }

        // null = not sent (update) or valid
        private static string? BankError(string? name, int? year, int? month, decimal? money)
        {
            if (name?.Trim().Length > 100) return "שם הבנק ארוך מדי (עד 100 תווים)";
            if (year is int y && !InputRules.IsYear(y)) return "השנה אינה תקינה";
            if (month is < 1 or > 12) return "החודש אינו תקין";
            if (money is decimal m && Math.Abs(m) > 1_000_000_000m) return "הסכום שהוזן גדול מדי";
            return null;
        }

        // POST: api/Bank
        [HttpPost]
        public async Task<IActionResult> CreateBank([FromBody] BankCreateDTO dto)
        {
            try
            {
                if (string.IsNullOrWhiteSpace(dto.BankName))
                {
                    return BadRequest("שם הבנק הוא שדה חובה");
                }

                if (dto.BuildingID <= 0)
                {
                    return BadRequest("מזהה בניין לא תקין");
                }

                if (BankError(dto.BankName, dto.Year, dto.Month, dto.MoneyLeft) is string invalid) return BadRequest(new { message = invalid });

                if (!await _access.CanManageAsync(User, dto.BuildingID)) return _access.Forbidden();

                var bank = new Bank
                {
                    BankName = dto.BankName.Trim(),
                    Year = dto.Year,
                    Month = dto.Month,
                    MoneyLeft = dto.MoneyLeft,
                    BuildingID = dto.BuildingID,
                    CreatedAt = DateTime.Now
                };

                _context.Banks.Add(bank);
                await _context.SaveChangesAsync();

                return Ok(new
                {
                    bank.Id,
                    bank.BankName,
                    bank.Year,
                    bank.Month,
                    bank.MoneyLeft,
                    bank.BuildingID,
                    bank.CreatedAt
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error creating bank");
                return StatusCode(500, "שגיאה ביצירת רשומת בנק");
            }
        }

        // PUT: api/Bank/{id}
        [HttpPut("{id}")]
        public async Task<IActionResult> UpdateBank(int id, [FromBody] BankUpdateDTO dto)
        {
            try
            {
                var bank = await _context.Banks.FindAsync(id);
                if (bank == null)
                {
                    return NotFound("רשומת בנק לא נמצאה");
                }

                if (!await _access.CanManageAsync(User, bank.BuildingID)) return _access.Forbidden();

                if (BankError(dto.BankName, dto.Year, dto.Month, dto.MoneyLeft) is string invalid) return BadRequest(new { message = invalid });

                if (!string.IsNullOrWhiteSpace(dto.BankName))
                {
                    bank.BankName = dto.BankName.Trim();
                }

                if (dto.Year.HasValue)
                {
                    bank.Year = dto.Year.Value;
                }

                if (dto.Month.HasValue)
                {
                    bank.Month = dto.Month.Value;
                }

                if (dto.MoneyLeft.HasValue)
                {
                    bank.MoneyLeft = dto.MoneyLeft.Value;
                }

                await _context.SaveChangesAsync();

                return Ok(new
                {
                    bank.Id,
                    bank.BankName,
                    bank.Year,
                    bank.Month,
                    bank.MoneyLeft,
                    bank.BuildingID,
                    bank.CreatedAt
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error updating bank {Id}", id);
                return StatusCode(500, "שגיאה בעדכון רשומת בנק");
            }
        }

        // DELETE: api/Bank/{id}
        // POST: api/Bank/delete/{id}  (alternative to avoid IIS WebDAV blocking DELETE in production)
        [HttpDelete("{id}")]
        [HttpPost("delete/{id}")]
        public async Task<IActionResult> DeleteBank(int id)
        {
            try
            {
                var bank = await _context.Banks.FindAsync(id);
                if (bank == null)
                {
                    return NotFound("רשומת בנק לא נמצאה");
                }

                if (!await _access.CanManageAsync(User, bank.BuildingID)) return _access.Forbidden();

                _context.Banks.Remove(bank);
                await _context.SaveChangesAsync();

                return Ok(new { message = "רשומת בנק נמחקה בהצלחה" });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error deleting bank {Id}", id);
                return StatusCode(500, "שגיאה במחיקת רשומת בנק");
            }
        }

        // GET: api/Bank/latest/{buildingId}
        [HttpGet("latest/{buildingId}")]
        public async Task<IActionResult> GetLatestBank(int buildingId)
        {
            try
            {
                if (!await IsBuildingMemberAsync(buildingId)) return _access.Forbidden();

                var bank = await _context.Banks
                    .Where(b => b.BuildingID == buildingId)
                    .OrderByDescending(b => b.Year)
                    .ThenByDescending(b => b.Month)
                    .Select(b => new
                    {
                        b.Id,
                        b.BankName,
                        b.Year,
                        b.Month,
                        b.MoneyLeft,
                        b.BuildingID,
                        b.CreatedAt
                    })
                    .FirstOrDefaultAsync();

                return Ok(bank);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error getting latest bank for building {BuildingId}", buildingId);
                return StatusCode(500, "שגיאה בטעינת נתוני הבנק");
            }
        }

        // GET: api/Bank/external/latest/{buildingId} - For External Dashboard (staff JWT of the building or a signed dashboard token)
        [AllowAnonymous]
        [HttpGet("external/latest/{buildingId}")]
        public async Task<IActionResult> GetLatestBankExternal(int buildingId)
        {
            try
            {
                if (!await _access.CanReadBuildingAsync(HttpContext, buildingId)) return _access.Forbidden();

                var bank = await _context.Banks
                    .Where(b => b.BuildingID == buildingId)
                    .OrderByDescending(b => b.Year)
                    .ThenByDescending(b => b.Month)
                    .Select(b => new
                    {
                        b.Id,
                        b.BankName,
                        b.Year,
                        b.Month,
                        b.MoneyLeft,
                        b.BuildingID,
                        b.CreatedAt
                    })
                    .FirstOrDefaultAsync();

                return Ok(bank);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error getting latest bank for building {BuildingId} (external)", buildingId);
                return StatusCode(500, "שגיאה בטעינת נתוני הבנק");
            }
        }
    }

    // DTOs
    public class BankCreateDTO
    {
        public string BankName { get; set; } = string.Empty;
        public int Year { get; set; }
        public int Month { get; set; }
        public decimal MoneyLeft { get; set; }
        public int BuildingID { get; set; }
    }

    public class BankUpdateDTO
    {
        public string? BankName { get; set; }
        public int? Year { get; set; }
        public int? Month { get; set; }
        public decimal? MoneyLeft { get; set; }
    }
}
