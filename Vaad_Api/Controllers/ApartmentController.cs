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

        public ApartmentController(IConfiguration config, ApplicationDbContext context, ILoggerService loggerService)
        {
            _config = config;
            _context = context;
            _loggerService = loggerService;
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

                var apartments = await _context.Apartments
                    .Where(x => x.BuildingID == buildingId)
                    .ToArrayAsync();

                if (apartments == null)
                {
                    _loggerService.LogWarningAsync("ApartmentController", "GetListApartmentByBuildingId", $"No apartments found for building ID: {buildingId}");
                    return NotFound($"Apartments not found");
                }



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
                        ChargingStation = apartment.ChargingStation
                    });
                }
                
                _loggerService.LogInfoAsync("ApartmentController", "GetListApartmentByBuildingId", $"Retrieved {apartmentDTOs.Count} apartments for building ID: {buildingId}");
                return Ok(apartmentDTOs);
            }
            catch (Exception ex)
            {
                _loggerService.LogErrorAsync("ApartmentController", "GetListApartmentByBuildingId", ex, $"Building ID: {buildingId}");
                return StatusCode(500, $"Internal server error: {ex.Message}");
            }
        }
    }
}
