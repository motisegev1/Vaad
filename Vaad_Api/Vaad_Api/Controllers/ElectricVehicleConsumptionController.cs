using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using VaadReact.Server.Data;
using VaadReact.Server.Models;
using Vaad_Api.Services;
using Vaad_Api.ModelDTO;

namespace Vaad_Api.Controllers
{
    [ApiController]
    [Route("api/[controller]")]
    public class ElectricVehicleConsumptionController : ControllerBase
    {
        private readonly ApplicationDbContext _context;
        private readonly ILogger<ElectricVehicleConsumptionController> _logger;
        private readonly ILoggerService _loggerService;
        private readonly IBuildingAccess _access;

        public ElectricVehicleConsumptionController(
            ApplicationDbContext context,
            ILogger<ElectricVehicleConsumptionController> logger,
            ILoggerService loggerService,
            IBuildingAccess access)
        {
            _context = context;
            _logger = logger;
            _loggerService = loggerService;
            _access = access;
        }

        // Every building's consumption rows - system admins only
        [Authorize(Policy = "AdminOnly")]
        [HttpGet]
        public async Task<ActionResult<IEnumerable<ElectricVehicleConsumption>>> GetAll()
        {
            try
            {
                await _loggerService.LogInfoAsync("ElectricVehicleConsumptionController", "GetAll", "Fetching all electric vehicle consumptions");

                var consumptions = await _context.ElectricVehicleConsumptions
                    .Include(e => e.User)
                    .Include(e => e.UserApartment)
                    .ToListAsync();

                return Ok(consumptions);
            }
            catch (Exception ex)
            {
                await _loggerService.LogErrorAsync("ElectricVehicleConsumptionController", "GetAll", ex);
                return StatusCode(500, new { message = "Error fetching electric vehicle consumptions" });
            }
        }

        // GET: api/ElectricVehicleConsumption/building/{buildingId}
        [Authorize]
        [HttpGet("building/{buildingId}")]
        public async Task<ActionResult<IEnumerable<ElectricVehicleConsumptionDTO>>> GetByBuildingId(int buildingId)
        {
            try
            {
                if (!await _access.CanManageAsync(User, buildingId)) return _access.Forbidden();

                await _loggerService.LogInfoAsync("ElectricVehicleConsumptionController", "GetByBuildingId", $"Fetching consumptions for building: {buildingId}");

                var consumptions = await _context.ElectricVehicleConsumptions
                    .Where(e => e.BuildingID == buildingId)
                    .OrderByDescending(e => e.Date)
                    .Select(e => new ElectricVehicleConsumptionDTO
                    {
                        Id = e.Id,
                        Date = e.Date,
                        Counter = e.Counter,
                        PowerConsumption = e.PowerConsumption,
                        ParkingNumber = e.ParkingNumber,
                        PhoneNumber = e.PhoneNumber,
                        TotalPowerConsumptionPerMonth = e.TotalPowerConsumptionPerMonth,
                        TotalMoneyNeedPay = e.TotalMoneyNeedPay,
                        DateCharged = e.DateCharged,
                        TotalMoneyPaid = e.TotalMoneyPaid,
                        BuildingID = e.BuildingID,
                        ApartmentNumber = e.ApartmentNumber,
                        UserID = e.UserID,
                        UserName = e.UserName
                    })
                    .ToListAsync();

                return Ok(consumptions);
            }
            catch (Exception ex)
            {
                await _loggerService.LogErrorAsync("ElectricVehicleConsumptionController", "GetByBuildingId", ex);
                return StatusCode(500, new { message = "Error fetching building consumptions" });
            }
        }

        [Authorize]
        [HttpGet("{id}")]
        public async Task<ActionResult<ElectricVehicleConsumptionDTO>> GetById(int id)
        {
            try
            {
                var consumption = await _context.ElectricVehicleConsumptions
                    .Where(e => e.Id == id)
                    .Select(e => new ElectricVehicleConsumptionDTO
                    {
                        Id = e.Id,
                        Date = e.Date,
                        Counter = e.Counter,
                        PowerConsumption = e.PowerConsumption,
                        ParkingNumber = e.ParkingNumber,
                        PhoneNumber = e.PhoneNumber,
                        TotalPowerConsumptionPerMonth = e.TotalPowerConsumptionPerMonth,
                        TotalMoneyNeedPay = e.TotalMoneyNeedPay,
                        DateCharged = e.DateCharged,
                        TotalMoneyPaid = e.TotalMoneyPaid,
                        BuildingID = e.BuildingID,
                        ApartmentNumber = e.ApartmentNumber,
                        UserID = e.UserID,
                        UserName = e.UserName
                    })
                    .FirstOrDefaultAsync();

                if (consumption == null)
                {
                    return NotFound(new { message = $"Consumption with ID {id} not found" });
                }

                if (!await _access.CanManageAsync(User, consumption.BuildingID)) return _access.Forbidden();

                return Ok(consumption);
            }
            catch (Exception ex)
            {
                await _loggerService.LogErrorAsync("ElectricVehicleConsumptionController", "GetById", ex);
                return StatusCode(500, new { message = "Error fetching consumption" });
            }
        }

        [Authorize]
        [HttpPost]
        public async Task<ActionResult<ElectricVehicleConsumption>> Create([FromBody] CreateElectricVehicleConsumptionDTO dto)
        {
            try
            {
                if (dto == null)
                {
                    return BadRequest(new { message = "Consumption data is required" });
                }

                if (!await _access.CanManageAsync(User, dto.BuildingID)) return _access.Forbidden();

                // The resident must belong to the same building
                if (!await _context.UserBuildings.AnyAsync(ub => ub.UserID == dto.UserID && ub.BuildingID == dto.BuildingID))
                {
                    return BadRequest(new { message = "המשתמש אינו משויך לבניין זה" });
                }

                var consumption = new ElectricVehicleConsumption
                {
                    Date = dto.Date,
                    Counter = dto.Counter,
                    PowerConsumption = dto.PowerConsumption,
                    ParkingNumber = dto.ParkingNumber,
                    PhoneNumber = dto.PhoneNumber,
                    TotalPowerConsumptionPerMonth = dto.TotalPowerConsumptionPerMonth,
                    TotalMoneyNeedPay = dto.TotalMoneyNeedPay,
                    DateCharged = dto.DateCharged,
                    TotalMoneyPaid = dto.TotalMoneyPaid,
                    BuildingID = dto.BuildingID,
                    ApartmentNumber = dto.ApartmentNumber,
                    UserID = dto.UserID,
                    UserName = dto.UserName
                };

                _context.ElectricVehicleConsumptions.Add(consumption);
                await _context.SaveChangesAsync();

                return CreatedAtAction(nameof(GetById), new { id = consumption.Id }, consumption);
            }
            catch (Exception ex)
            {
                await _loggerService.LogErrorAsync("ElectricVehicleConsumptionController", "Create", ex);
                return StatusCode(500, new { message = "Error creating consumption" });
            }
        }

        [Authorize]
        [HttpPut("{id}")]
        public async Task<IActionResult> Update(int id, [FromBody] UpdateElectricVehicleConsumptionDTO dto)
        {
            try
            {
                if (id != dto.Id)
                {
                    return BadRequest(new { message = "ID mismatch" });
                }

                var consumption = await _context.ElectricVehicleConsumptions.FindAsync(id);
                if (consumption == null)
                {
                    return NotFound(new { message = $"Consumption with ID {id} not found" });
                }

                if (!await _access.CanManageAsync(User, consumption.BuildingID)) return _access.Forbidden();

                // Update fields
                consumption.Date = dto.Date;
                consumption.Counter = dto.Counter;
                consumption.PowerConsumption = dto.PowerConsumption;
                consumption.ParkingNumber = dto.ParkingNumber;
                consumption.PhoneNumber = dto.PhoneNumber;
                consumption.TotalPowerConsumptionPerMonth = dto.TotalPowerConsumptionPerMonth;
                consumption.TotalMoneyNeedPay = dto.TotalMoneyNeedPay;
                consumption.DateCharged = dto.DateCharged;
                consumption.TotalMoneyPaid = dto.TotalMoneyPaid;

                await _context.SaveChangesAsync();

                return NoContent();
            }
            catch (Exception ex)
            {
                await _loggerService.LogErrorAsync("ElectricVehicleConsumptionController", "Update", ex);
                return StatusCode(500, new { message = "Error updating consumption" });
            }
        }

        [Authorize]
        [HttpDelete("{id}")]
        public async Task<IActionResult> Delete(int id)
        {
            try
            {
                var consumption = await _context.ElectricVehicleConsumptions.FindAsync(id);
                if (consumption == null)
                {
                    return NotFound(new { message = $"Consumption with ID {id} not found" });
                }

                if (!await _access.CanManageAsync(User, consumption.BuildingID)) return _access.Forbidden();

                _context.ElectricVehicleConsumptions.Remove(consumption);
                await _context.SaveChangesAsync();

                return NoContent();
            }
            catch (Exception ex)
            {
                await _loggerService.LogErrorAsync("ElectricVehicleConsumptionController", "Delete", ex);
                return StatusCode(500, new { message = "Error deleting consumption" });
            }
        }
    }
}
