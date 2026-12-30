using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Vaad_Api.ModelDTO;
using Vaad_Api.Services;
using VaadReact.Server.Data;
using VaadReact.Server.Models;

namespace Vaad_Api.Controllers
{
    [ApiController]
    [Route("api/[controller]")]
    public class ApartmentController : Controller
    {
        private readonly IConfiguration _config;
        public ApplicationDbContext _context;
        private readonly ILoggerService _loggerService;
        private readonly IBuildingAccess _access;

        public ApartmentController(IConfiguration config, ApplicationDbContext context, ILoggerService loggerService, IBuildingAccess access)
        {
            _config = config;
            _context = context;
            _loggerService = loggerService;
            _access = access;
        }

        [Authorize]
        [HttpGet("list")]
        public async Task<ActionResult<ApartmentDTO>> GetListApartmentByBuildingId(int? buildingId) // Changed from BuildingDTO to Building
        {
            try
            {
                _loggerService.LogInfoAsync("ApartmentController", "GetListApartmentByBuildingId", $"Retrieving apartments for building ID: {buildingId}");
                
                if (buildingId == null)
                {
                    _loggerService.LogWarningAsync("ApartmentController", "GetListApartmentByBuildingId", "Building ID is null");
                    return BadRequest("BuildingId ID cannot be null");
                }

                // Only the building's managers / vaad (or a system admin)
                if (!await _access.CanManageAsync(User, buildingId.Value)) return _access.Forbidden();

                var apartments = await _context.Apartments
                    .Where(x => x.BuildingID == buildingId)
                    .ToArrayAsync();

                if (apartments == null)
                {
                    _loggerService.LogWarningAsync("ApartmentController", "GetListApartmentByBuildingId", $"No apartments found for building ID: {buildingId}");
                    return NotFound($"Apartments not found");
                }



                var links = (await _context.UserApartments.AsNoTracking()
                        .Where(ua => ua.IsActive && ua.ApartmentID != null && ua.Apartment.BuildingID == buildingId)
                        .OrderBy(ua => ua.UserApartmentID)
                        .Select(ua => new { ApartmentID = ua.ApartmentID!.Value, ua.UserID, ua.User.FullName, ua.RelationshipType, ua.VaadMonthly })
                        .ToListAsync())
                    .ToLookup(ua => ua.ApartmentID);
                var defaultMonthly = await _context.Buildings
                    .Where(x => x.BuildingID == buildingId)
                    .Select(x => x.DefaultVaadMonthly)
                    .FirstOrDefaultAsync() ?? 0;

                List<ApartmentDTO> apartmentDTOs = new List<ApartmentDTO>();

                foreach (var apartment in apartments)
                {
                    apartmentDTOs.Add(new ApartmentDTO
                    {
                        ApartmentID = apartment.ApartmentID,
                        BuildingID = apartment.BuildingID,
                        Number = apartment.Number,
                        Floor = apartment.Floor,
                        ParkingNumber = apartment.ParkingNumber,
                        ChargingStation = apartment.ChargingStation,
                        // Same order as PaymentController.GetVaadMonthlySimple: residents, apartment, building default
                        VaadMonthly = links[apartment.ApartmentID].Select(l => l.VaadMonthly ?? 0).Append(apartment.VaadMonthly ?? 0)
                            .FirstOrDefault(fee => fee > 0, defaultMonthly),
                        Residents = links[apartment.ApartmentID]
                            .Select(l => new ApartmentResidentDTO { UserID = l.UserID, FullName = l.FullName, RelationshipType = l.RelationshipType })
                            .ToList()
                    });
                }
                
                _loggerService.LogInfoAsync("ApartmentController", "GetListApartmentByBuildingId", $"Retrieved {apartmentDTOs.Count} apartments for building ID: {buildingId}");
                return Ok(apartmentDTOs);
            }
            catch (Exception ex)
            {
                _loggerService.LogErrorAsync("ApartmentController", "GetListApartmentByBuildingId", ex, $"Building ID: {buildingId}");
                return StatusCode(500, "Internal server error");
            }
        }
    }
}
