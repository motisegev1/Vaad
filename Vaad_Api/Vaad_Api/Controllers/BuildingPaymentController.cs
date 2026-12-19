using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using System.Globalization;
using Vaad_Api.ModelDTO;
using Vaad_Api.Models;
using VaadReact.Server.Data;
using VaadReact.Server.Models;

namespace Vaad_Api.Controllers
{
    [Authorize(Policy = "AdminOnly")] // vaad-admin only (system billing of buildings)
    [ApiController]
    [Route("api/[controller]")]
    public class BuildingPaymentController : ControllerBase
    {
        private readonly ApplicationDbContext _context;

        public BuildingPaymentController(ApplicationDbContext context)
        {
            _context = context;
        }

        // GET: api/BuildingPayment
        [HttpGet]
        public async Task<ActionResult<IEnumerable<BuildingPaymentDTO>>> GetBuildingPayments()
        {
            try
            {
                var payments = await _context.BuildingPayments
                    .Include(bp => bp.Building)
                    .OrderByDescending(bp => bp.Year)
                    .ThenByDescending(bp => bp.Month)
                    .Select(bp => new BuildingPaymentDTO
                    {
                        Id = bp.Id,
                        BuildingId = bp.BuildingId,
                        Year = bp.Year,
                        Month = bp.Month,
                        Money = bp.Money,
                        CreatedDate = bp.CreatedDate,
                        UpdatedDate = bp.UpdatedDate,
                        BuildingAddress = bp.Building.Address,
                        BuildingCity = bp.Building.City,
                        MonthName = CultureInfo.GetCultureInfo("he-IL").DateTimeFormat.GetMonthName(bp.Month)
                    })
                    .ToListAsync();

                return Ok(payments);
            }
            catch (Exception ex)
            {
                return StatusCode(500, $"Internal server error: {ex.Message}");
            }
        }

        // GET: api/BuildingPayment/5
        [HttpGet("{id}")]
        public async Task<ActionResult<BuildingPaymentDTO>> GetBuildingPayment(int id)
        {
            try
            {
                var payment = await _context.BuildingPayments
                    .Include(bp => bp.Building)
                    .Where(bp => bp.Id == id)
                    .Select(bp => new BuildingPaymentDTO
                    {
                        Id = bp.Id,
                        BuildingId = bp.BuildingId,
                        Year = bp.Year,
                        Month = bp.Month,
                        Money = bp.Money,
                        CreatedDate = bp.CreatedDate,
                        UpdatedDate = bp.UpdatedDate,
                        BuildingAddress = bp.Building.Address,
                        BuildingCity = bp.Building.City,
                        MonthName = CultureInfo.GetCultureInfo("he-IL").DateTimeFormat.GetMonthName(bp.Month)
                    })
                    .FirstOrDefaultAsync();

                if (payment == null)
                {
                    return NotFound($"Payment with ID {id} not found");
                }

                return Ok(payment);
            }
            catch (Exception ex)
            {
                return StatusCode(500, $"Internal server error: {ex.Message}");
            }
        }

        // POST: api/BuildingPayment
        [HttpPost]
        public async Task<ActionResult<BuildingPaymentDTO>> CreateBuildingPayment(BuildingPaymentCreateDTO createDto)
        {
            try
            {
                // Check if building exists
                var building = await _context.Buildings.FindAsync(createDto.BuildingId);
                if (building == null)
                {
                    return BadRequest($"Building with ID {createDto.BuildingId} not found");
                }

                // Check if payment for this building, year, and month already exists
                var existingPayment = await _context.BuildingPayments
                    .FirstOrDefaultAsync(bp => bp.BuildingId == createDto.BuildingId &&
                                             bp.Year == createDto.Year &&
                                             bp.Month == createDto.Month);

                if (existingPayment != null)
                {
                    return BadRequest($"Payment for building {createDto.BuildingId} already exists for {createDto.Month}/{createDto.Year}");
                }

                var payment = new BuildingPayment
                {
                    BuildingId = createDto.BuildingId,
                    Year = createDto.Year,
                    Month = createDto.Month,
                    Money = createDto.Money,
                    CreatedDate = DateTime.Now
                };

                _context.BuildingPayments.Add(payment);
                await _context.SaveChangesAsync();

                var paymentDto = new BuildingPaymentDTO
                {
                    Id = payment.Id,
                    BuildingId = payment.BuildingId,
                    Year = payment.Year,
                    Month = payment.Month,
                    Money = payment.Money,
                    CreatedDate = payment.CreatedDate,
                    UpdatedDate = payment.UpdatedDate,
                    BuildingAddress = building.Address,
                    BuildingCity = building.City,
                    MonthName = CultureInfo.GetCultureInfo("he-IL").DateTimeFormat.GetMonthName(payment.Month)
                };

                return CreatedAtAction(nameof(GetBuildingPayment), new { id = payment.Id }, paymentDto);
            }
            catch (Exception ex)
            {
                return StatusCode(500, $"Internal server error: {ex.Message}");
            }
        }

        // PUT: api/BuildingPayment/5
        [HttpPut("{id}")]
        public async Task<IActionResult> UpdateBuildingPayment(int id, BuildingPaymentCreateDTO updateDto)
        {
            try
            {
                var payment = await _context.BuildingPayments.FindAsync(id);
                if (payment == null)
                {
                    return NotFound($"Payment with ID {id} not found");
                }

                // Check if building exists
                var building = await _context.Buildings.FindAsync(updateDto.BuildingId);
                if (building == null)
                {
                    return BadRequest($"Building with ID {updateDto.BuildingId} not found");
                }

                // Check if another payment for this building, year, and month already exists
                var existingPayment = await _context.BuildingPayments
                    .FirstOrDefaultAsync(bp => bp.Id != id &&
                                             bp.BuildingId == updateDto.BuildingId &&
                                             bp.Year == updateDto.Year &&
                                             bp.Month == updateDto.Month);

                if (existingPayment != null)
                {
                    return BadRequest($"Another payment for building {updateDto.BuildingId} already exists for {updateDto.Month}/{updateDto.Year}");
                }

                payment.BuildingId = updateDto.BuildingId;
                payment.Year = updateDto.Year;
                payment.Month = updateDto.Month;
                payment.Money = updateDto.Money;
                payment.UpdatedDate = DateTime.Now;

                await _context.SaveChangesAsync();

                return NoContent();
            }
            catch (Exception ex)
            {
                return StatusCode(500, $"Internal server error: {ex.Message}");
            }
        }

        // DELETE: api/BuildingPayment/5
        [HttpDelete("{id}")]
        public async Task<IActionResult> DeleteBuildingPayment(int id)
        {
            try
            {
                var payment = await _context.BuildingPayments.FindAsync(id);
                if (payment == null)
                {
                    return NotFound($"Payment with ID {id} not found");
                }

                _context.BuildingPayments.Remove(payment);
                await _context.SaveChangesAsync();

                return NoContent();
            }
            catch (Exception ex)
            {
                return StatusCode(500, $"Internal server error: {ex.Message}");
            }
        }

        // GET: api/BuildingPayment/building/{buildingId}
        [HttpGet("building/{buildingId}")]
        public async Task<ActionResult<IEnumerable<BuildingPaymentDTO>>> GetBuildingPaymentsByBuildingId(int buildingId)
        {
            try
            {
                var payments = await _context.BuildingPayments
                    .Include(bp => bp.Building)
                    .Where(bp => bp.BuildingId == buildingId)
                    .OrderByDescending(bp => bp.Year)
                    .ThenByDescending(bp => bp.Month)
                    .Select(bp => new BuildingPaymentDTO
                    {
                        Id = bp.Id,
                        BuildingId = bp.BuildingId,
                        Year = bp.Year,
                        Month = bp.Month,
                        Money = bp.Money,
                        CreatedDate = bp.CreatedDate,
                        UpdatedDate = bp.UpdatedDate,
                        BuildingAddress = bp.Building.Address,
                        BuildingCity = bp.Building.City,
                        MonthName = CultureInfo.GetCultureInfo("he-IL").DateTimeFormat.GetMonthName(bp.Month)
                    })
                    .ToListAsync();

                return Ok(payments);
            }
            catch (Exception ex)
            {
                return StatusCode(500, $"Internal server error: {ex.Message}");
            }
        }

        // GET: api/BuildingPayment/summary/{year}/{month}
        [HttpGet("summary/{year}/{month}")]
        public async Task<ActionResult<object>> GetPaymentSummary(int year, int month)
        {
            try
            {
                var totalAmount = await _context.BuildingPayments
                    .Where(bp => bp.Year == year && bp.Month == month)
                    .SumAsync(bp => bp.Money);

                var buildingsPaid = await _context.BuildingPayments
                    .Where(bp => bp.Year == year && bp.Month == month)
                    .CountAsync();

                var totalBuildings = await _context.Buildings.CountAsync();

                return Ok(new
                {
                    Year = year,
                    Month = month,
                    MonthName = CultureInfo.GetCultureInfo("he-IL").DateTimeFormat.GetMonthName(month),
                    TotalAmount = totalAmount,
                    BuildingsPaid = buildingsPaid,
                    TotalBuildings = totalBuildings,
                    BuildingsNotPaid = totalBuildings - buildingsPaid,
                    PaymentPercentage = totalBuildings > 0 ? (double)buildingsPaid / totalBuildings * 100 : 0
                });
            }
            catch (Exception ex)
            {
                return StatusCode(500, $"Internal server error: {ex.Message}");
            }
        }

        // GET: api/BuildingPayment/admin/dashboard
        [HttpGet("admin/dashboard")]
        public async Task<ActionResult<AdminDashboardDTO>> GetAdminDashboard()
        {
            try
            {
                var currentDate = DateTime.Now;
                var currentYear = currentDate.Year;
                var currentMonth = currentDate.Month;

                // Get total buildings count
                var totalBuildings = await _context.Buildings.CountAsync();

                // Get total users count
                var totalUsers = await _context.Users.CountAsync();

                // Get payments for current month
                var currentMonthPayments = await _context.BuildingPayments
                    .Where(bp => bp.Year == currentYear && bp.Month == currentMonth)
                    .ToListAsync();

                var totalPaymentsThisMonth = currentMonthPayments.Sum(bp => bp.Money);
                var buildingsPaidThisMonth = currentMonthPayments.Count;
                var buildingsNotPaidThisMonth = totalBuildings - buildingsPaidThisMonth;

                // Get all buildings
                var allBuildings = await _context.Buildings
                    .Select(b => new { b.BuildingID, b.Address, b.City, b.AddressNumber })
                    .ToListAsync();

                // Get all subscriptions
                var allSubscriptions = await _context.Subscriptions
                    .Select(s => new { s.BuildingID, s.TrialEndDate, s.SubscriptionStatus, s.NextPaymentDue })
                    .ToListAsync();

                // Combine the data
                var buildingPaymentStatuses = allBuildings.Select(building =>
                {
                    var payment = currentMonthPayments.FirstOrDefault(p => p.BuildingId == building.BuildingID);
                    var subscription = allSubscriptions.FirstOrDefault(s => s.BuildingID == building.BuildingID);
                    
                    return new BuildingPaymentStatusDTO
                    {
                        BuildingId = building.BuildingID,
                        Address = building.Address,
                        City = building.City,
                        AddressNumber = int.TryParse(building.AddressNumber, out int addrNum) ? addrNum : 0,
                        HasPaidThisMonth = payment != null,
                        AmountPaid = payment?.Money,
                        PaymentDate = payment?.CreatedDate,
                        NextPaymentDue = subscription?.NextPaymentDue,
                        TrialEndDate = subscription?.TrialEndDate,
                        SubscriptionStatus = subscription?.SubscriptionStatus ?? "Unknown"
                    };
                }).ToList();

                var dashboard = new AdminDashboardDTO
                {
                    TotalBuildings = totalBuildings,
                    TotalUsers = totalUsers,
                    TotalPaymentsThisMonth = totalPaymentsThisMonth,
                    BuildingsPaidThisMonth = buildingsPaidThisMonth,
                    BuildingsNotPaidThisMonth = buildingsNotPaidThisMonth,
                    BuildingPaymentStatuses = buildingPaymentStatuses
                };

                return Ok(dashboard);
            }
            catch (Exception ex)
            {
                return StatusCode(500, $"Internal server error: {ex.Message}");
            }
        }

        // GET: api/BuildingPayment/unpaid/{year}/{month}
        [HttpGet("unpaid/{year}/{month}")]
        public async Task<ActionResult<IEnumerable<BuildingPaymentStatusDTO>>> GetUnpaidBuildings(int year, int month)
        {
            try
            {
                var paidBuildingIds = await _context.BuildingPayments
                    .Where(bp => bp.Year == year && bp.Month == month)
                    .Select(bp => bp.BuildingId)
                    .ToListAsync();

                // Get unpaid buildings
                var unpaidBuildingsData = await _context.Buildings
                    .Where(b => !paidBuildingIds.Contains(b.BuildingID))
                    .Select(b => new { b.BuildingID, b.Address, b.City, b.AddressNumber })
                    .ToListAsync();

                // Get subscriptions for unpaid buildings
                var unpaidBuildingIds = unpaidBuildingsData.Select(b => b.BuildingID).ToList();
                var unpaidSubscriptions = await _context.Subscriptions
                    .Where(s => unpaidBuildingIds.Contains(s.BuildingID))
                    .Select(s => new { s.BuildingID, s.TrialEndDate, s.SubscriptionStatus, s.NextPaymentDue })
                    .ToListAsync();

                // Combine the data
                var unpaidBuildings = unpaidBuildingsData.Select(building =>
                {
                    var subscription = unpaidSubscriptions.FirstOrDefault(s => s.BuildingID == building.BuildingID);
                    
                    return new BuildingPaymentStatusDTO
                    {
                        BuildingId = building.BuildingID,
                        Address = building.Address,
                        City = building.City,
                        AddressNumber = int.TryParse(building.AddressNumber, out int addrNum) ? addrNum : 0,
                        HasPaidThisMonth = false,
                        AmountPaid = null,
                        PaymentDate = null,
                        NextPaymentDue = subscription?.NextPaymentDue,
                        TrialEndDate = subscription?.TrialEndDate,
                        SubscriptionStatus = subscription?.SubscriptionStatus ?? "Unknown"
                    };
                }).ToList();

                return Ok(unpaidBuildings);
            }
            catch (Exception ex)
            {
                return StatusCode(500, $"Internal server error: {ex.Message}");
            }
        }
    }
}