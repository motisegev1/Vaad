using Vaad_Api.Middleware;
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
    public class ManagementCompanyController : Controller
    {
        public ApplicationDbContext _context;
        private readonly ILogger<ManagementCompanyController> _logger;
        private readonly IEmailService _emailService;
        private readonly IBuildingAccess _access;

        public ManagementCompanyController(ApplicationDbContext context, ILogger<ManagementCompanyController> logger, IEmailService emailService,
            IBuildingAccess access)
        {
            _context = context;
            _logger = logger;
            _emailService = emailService;
            _access = access;
        }

        [HttpPost("AddManagment")]
        public async Task<IActionResult> AddManagment([FromBody] CreateManagementCompanyDTO dto)
        {
            try
            {
                _logger.LogInformation("Adding new management company for building: {BuildingID}", dto.BuildingID);

                // Validate model state
                if (!ModelState.IsValid)
                {
                    var errors = ModelState.Values
                        .SelectMany(v => v.Errors)
                        .Select(e => e.ErrorMessage)
                        .ToList();
                    return BadRequest(new { message = string.Join(", ", errors) });
                }

                if (!await _access.CanManageAsync(User, dto.BuildingID)) return _access.Forbidden();

                // Check if building exists
                var building = await _context.Buildings.FindAsync(dto.BuildingID);
                if (building == null)
                {
                    return BadRequest(new { message = "הבניין לא נמצא במערכת" });
                }

                dto.Name = dto.Name.Trim();
                dto.Email = dto.Email?.Trim();

                // Check for duplicate company name in the same building
                var existingCompany = await _context.ManagementCompanys
                    .Where(mc => mc.BuildingID == dto.BuildingID &&
                                mc.Name.ToLower() == dto.Name.ToLower())
                    .FirstOrDefaultAsync();

                if (existingCompany != null)
                {
                    return BadRequest(new { message = "כבר קיימת חברת ניהול עם שם זה בבניין" });
                }

                // Validate email format if provided
                if (!string.IsNullOrEmpty(dto.Email))
                {
                    try
                    {
                        var addr = new System.Net.Mail.MailAddress(dto.Email);
                        if (addr.Address != dto.Email)
                        {
                            return BadRequest(new { message = "כתובת דוא\"ל לא תקינה" });
                        }
                    }
                    catch
                    {
                        return BadRequest(new { message = "כתובת דוא\"ל לא תקינה" });
                    }
                }

                // Create new management company from DTO
                var newCompany = new ManagementCompanys
                {
                    Name = dto.Name?.Trim(),
                    ContactPerson = dto.ContactPerson?.Trim(),
                    Phone = dto.Phone?.Trim(),
                    Email = dto.Email?.Trim(),
                    Address = dto.Address?.Trim(),
                    BuildingID = dto.BuildingID,
                    IsActive = dto.IsActive // Add IsActive field
                };

                _context.ManagementCompanys.Add(newCompany);
                await _context.SaveChangesAsync();

                _logger.LogInformation("Management company added successfully with ID: {ManagementCompanyID}", newCompany.ManagementCompanyID);

                // Return response DTO
                var response = new ManagementCompanyResponseDTO
                {
                    ManagementCompanyID = newCompany.ManagementCompanyID,
                    Name = newCompany.Name,
                    ContactPerson = newCompany.ContactPerson,
                    Phone = newCompany.Phone,
                    Email = newCompany.Email,
                    Address = newCompany.Address,
                    BuildingID = newCompany.BuildingID,
                    IsActive = newCompany.IsActive
                };

                return Ok(new
                {
                    message = "חברת הניהול נוספה בהצלחה",
                    ManagementCompanyID = newCompany.ManagementCompanyID,
                    managementCompany = response
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error adding management company: {Message}", ex.Message);
                return StatusCode(500, new { message = "שגיאה בהוספת חברת הניהול" });
            }
        }

        [HttpPost("GetListManagmentByBuildingId"), ReadsOnly]
        public async Task<IActionResult> GetListManagmentByBuildingId([FromBody] GetManagementCompaniesRequest request)
        {
            try
            {
                _logger.LogInformation("Getting management companies list for building: {BuildingID}", request.BuildingId);

                if (request.BuildingId <= 0)
                {
                    return BadRequest(new { message = "מזהה בניין לא תקין" });
                }

                if (!await _access.CanManageAsync(User, request.BuildingId)) return _access.Forbidden();

                var managementCompanies = await _context.ManagementCompanys
                    .Where(mc => mc.BuildingID == request.BuildingId)
                    .OrderBy(mc => mc.Name)
                    .Select(mc => new ManagementCompanyResponseDTO
                    {
                        ManagementCompanyID = mc.ManagementCompanyID,
                        Name = mc.Name,
                        ContactPerson = mc.ContactPerson,
                        Phone = mc.Phone,
                        Email = mc.Email,
                        Address = mc.Address,
                        BuildingID = mc.BuildingID,
                        IsActive = mc.IsActive
                    })
                    .ToListAsync();

                _logger.LogInformation("Found {Count} management companies for building {BuildingID}",
                    managementCompanies.Count, request.BuildingId);

                return Ok(managementCompanies);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error getting management companies list: {Message}", ex.Message);
                return StatusCode(500, new { message = "שגיאה בקבלת רשימת חברות הניהול" });
            }
        }

        [HttpPost("UpdateManagment")]
        public async Task<IActionResult> UpdateManagment([FromBody] UpdateManagementCompanyDTO dto)
        {
            try
            {
                _logger.LogInformation("Updating management company: {ManagementCompanyID}", dto.ManagementCompanyID);

                // Validate model state
                if (!ModelState.IsValid)
                {
                    var errors = ModelState.Values
                        .SelectMany(v => v.Errors)
                        .Select(e => e.ErrorMessage)
                        .ToList();
                    return BadRequest(new { message = string.Join(", ", errors) });
                }

                // Find existing management company
                var existingCompany = await _context.ManagementCompanys.FindAsync(dto.ManagementCompanyID);
                if (existingCompany == null)
                {
                    return NotFound(new { message = "חברת הניהול לא נמצאה" });
                }

                if (!await _access.CanManageAsync(User, existingCompany.BuildingID)) return _access.Forbidden();

                // A company stays in its building - moving it to another building is not allowed
                if (dto.BuildingID != 0 && dto.BuildingID != existingCompany.BuildingID)
                {
                    return BadRequest(new { message = "לא ניתן להעביר חברת ניהול לבניין אחר" });
                }

                dto.Name = dto.Name.Trim();
                dto.Email = dto.Email?.Trim();

                // Check for duplicate name (excluding current company)
                var duplicateCompany = await _context.ManagementCompanys
                    .Where(mc => mc.BuildingID == existingCompany.BuildingID &&
                                mc.Name.ToLower() == dto.Name.ToLower() &&
                                mc.ManagementCompanyID != dto.ManagementCompanyID)
                    .FirstOrDefaultAsync();

                if (duplicateCompany != null)
                {
                    return BadRequest(new { message = "כבר קיימת חברת ניהול עם שם זה בבניין" });
                }

                // Validate email format if provided
                if (!string.IsNullOrEmpty(dto.Email))
                {
                    try
                    {
                        var addr = new System.Net.Mail.MailAddress(dto.Email);
                        if (addr.Address != dto.Email)
                        {
                            return BadRequest(new { message = "כתובת דוא\"ל לא תקינה" });
                        }
                    }
                    catch
                    {
                        return BadRequest(new { message = "כתובת דוא\"ל לא תקינה" });
                    }
                }

                // Update the company
                existingCompany.Name = dto.Name?.Trim();
                existingCompany.ContactPerson = dto.ContactPerson?.Trim();
                existingCompany.Phone = dto.Phone?.Trim();
                existingCompany.Email = dto.Email?.Trim();
                existingCompany.Address = dto.Address?.Trim();
                existingCompany.IsActive = dto.IsActive; // Update IsActive field

                await _context.SaveChangesAsync();

                _logger.LogInformation("Management company updated successfully: {ManagementCompanyID}", dto.ManagementCompanyID);

                // Return response DTO
                var response = new ManagementCompanyResponseDTO
                {
                    ManagementCompanyID = existingCompany.ManagementCompanyID,
                    Name = existingCompany.Name,
                    ContactPerson = existingCompany.ContactPerson,
                    Phone = existingCompany.Phone,
                    Email = existingCompany.Email,
                    Address = existingCompany.Address,
                    BuildingID = existingCompany.BuildingID,
                    IsActive = existingCompany.IsActive
                };

                return Ok(new
                {
                    message = "חברת הניהול עודכנה בהצלחה",
                    managementCompany = response
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error updating management company: {Message}", ex.Message);
                return StatusCode(500, new { message = "שגיאה בעדכון חברת הניהול" });
            }
        }

        [HttpPost("DeleteManagment")]
        public async Task<IActionResult> DeleteManagment([FromBody] DeleteManagementCompanyRequest request)
        {
            try
            {
                _logger.LogInformation("Deleting management company: {ManagementCompanyID}", request.ManagementCompanyID);

                if (request.ManagementCompanyID <= 0)
                {
                    return BadRequest(new { message = "מזהה חברת הניהול לא תקין" });
                }

                var managementCompany = await _context.ManagementCompanys.FindAsync(request.ManagementCompanyID);
                if (managementCompany == null)
                {
                    return NotFound(new { message = "חברת הניהול לא נמצאה" });
                }

                if (!await _access.CanManageAsync(User, managementCompany.BuildingID)) return _access.Forbidden();

                _context.ManagementCompanys.Remove(managementCompany);
                await _context.SaveChangesAsync();

                _logger.LogInformation("Management company deleted successfully: {ManagementCompanyID}", request.ManagementCompanyID);

                return Ok(new { message = "חברת הניהול נמחקה בהצלחה" });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error deleting management company: {Message}", ex.Message);
                return StatusCode(500, new { message = "שגיאה במחיקת חברת הניהול" });
            }
        }

        // Toggle Active Status endpoint
        [HttpPost("ToggleActiveStatus")]
        public async Task<IActionResult> ToggleActiveStatus([FromBody] ToggleActiveStatusRequest request)
        {
            try
            {
                _logger.LogInformation("Toggling active status for management company: {ManagementCompanyID}", request.ManagementCompanyID);

                if (request.ManagementCompanyID <= 0)
                {
                    return BadRequest(new { message = "מזהה חברת הניהול לא תקין" });
                }

                var managementCompany = await _context.ManagementCompanys.FindAsync(request.ManagementCompanyID);
                if (managementCompany == null)
                {
                    return NotFound(new { message = "חברת הניהול לא נמצאה" });
                }

                if (!await _access.CanManageAsync(User, managementCompany.BuildingID)) return _access.Forbidden();

                // Toggle the active status
                managementCompany.IsActive = !managementCompany.IsActive;
                await _context.SaveChangesAsync();

                _logger.LogInformation("Management company status updated to: {IsActive}", managementCompany.IsActive);

                return Ok(new
                {
                    message = managementCompany.IsActive ? "חברת הניהול הופעלה בהצלחה" : "חברת הניהול הושבתה בהצלחה",
                    isActive = managementCompany.IsActive
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error toggling management company status: {Message}", ex.Message);
                return StatusCode(500, new { message = "שגיאה בשינוי סטטוס חברת הניהול" });
            }
        }
    }

    // Updated DTOs with IsActive field
    public class CreateManagementCompanyDTO
    {
        [System.ComponentModel.DataAnnotations.Required(ErrorMessage = "שם החברה הוא שדה חובה")]
        [System.ComponentModel.DataAnnotations.StringLength(200)]
        public string Name { get; set; }
        public string? ContactPerson { get; set; }
        public string? Phone { get; set; }
        public string? Email { get; set; }
        public string? Address { get; set; }
        public int BuildingID { get; set; }
        public bool IsActive { get; set; } = true; // Default to active
    }

    public class UpdateManagementCompanyDTO
    {
        public int ManagementCompanyID { get; set; }
        [System.ComponentModel.DataAnnotations.Required(ErrorMessage = "שם החברה הוא שדה חובה")]
        [System.ComponentModel.DataAnnotations.StringLength(200)]
        public string Name { get; set; }
        public string? ContactPerson { get; set; }
        public string? Phone { get; set; }
        public string? Email { get; set; }
        public string? Address { get; set; }
        public int BuildingID { get; set; }
        public bool IsActive { get; set; }
    }

    public class ManagementCompanyResponseDTO
    {
        public int ManagementCompanyID { get; set; }
        public string Name { get; set; }
        public string? ContactPerson { get; set; }
        public string? Phone { get; set; }
        public string? Email { get; set; }
        public string? Address { get; set; }
        public int BuildingID { get; set; }
        public bool IsActive { get; set; }
    }

    // Request DTOs
    public class GetManagementCompaniesRequest
    {
        public int BuildingId { get; set; }
    }

    public class DeleteManagementCompanyRequest
    {
        public int ManagementCompanyID { get; set; }
    }

    public class ToggleActiveStatusRequest
    {
        public int ManagementCompanyID { get; set; }
    }
}