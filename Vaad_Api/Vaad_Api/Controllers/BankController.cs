using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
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

        public BankController(ApplicationDbContext context, ILogger<BankController> logger)
        {
            _context = context;
            _logger = logger;
        }

        // GET: api/Bank/building/{buildingId}
        [HttpGet("building/{buildingId}")]
        public async Task<IActionResult> GetBanksByBuilding(int buildingId)
        {
            try
            {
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

                return Ok(bank);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error getting bank {Id}", id);
                return StatusCode(500, "שגיאה בטעינת נתוני הבנק");
            }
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

                var bank = new Bank
                {
                    BankName = dto.BankName,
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

                if (!string.IsNullOrWhiteSpace(dto.BankName))
                {
                    bank.BankName = dto.BankName;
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

        // GET: api/Bank/external/latest/{buildingId} - For External Dashboard (no auth required)
        [AllowAnonymous]
        [HttpGet("external/latest/{buildingId}")]
        public async Task<IActionResult> GetLatestBankExternal(int buildingId)
        {
            try
            {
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
