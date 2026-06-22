using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Vaad_Api.ModelDTO;
using Vaad_Api.Models;
using Vaad_Api.Services;
using VaadReact.Server.Data;

namespace Vaad_Api.Controllers
{
    [ApiController]
    [Route("api/[controller]")]
    public class PersonalInformationController : Controller
    {
        private readonly IConfiguration _config;
        public ApplicationDbContext _context;
        private readonly ILogger<PersonalInformationController> _logger;
        private readonly ILoggerService _loggerService;

        public PersonalInformationController(IConfiguration config, ApplicationDbContext context, ILogger<PersonalInformationController> logger, ILoggerService loggerService)
        {
            _config = config;
            _context = context;
            _logger = logger;
            _loggerService = loggerService;
        }

        [Authorize]
        [HttpPost("AddPersonalInformation")]
        public async Task<IActionResult> AddPersonalInformation([FromBody] PersonalInformationDTO personalInfoDto)
        {
            try
            {
                _logger.LogInformation("Adding new personal information for building {BuildingId} and user {UserId}", personalInfoDto.BuildingID, personalInfoDto.UserID);

                // Validate input
                if (personalInfoDto == null)
                {
                    return BadRequest(new { success = false, message = "נתוני המידע האישי חסרים" });
                }

                // Validate required fields
                var validationResult = ValidatePersonalInformation(personalInfoDto, isNew: true);
                if (!validationResult.IsValid)
                {
                    return BadRequest(new { success = false, message = validationResult.ErrorMessage });
                }

                // Create new personal information entity
                var personalInfo = new PersonalInformation
                {
                    Subject = personalInfoDto.Subject,
                    CreateDate = DateTime.UtcNow,
                    LongDetail = personalInfoDto.LongDetail,
                    UserName = personalInfoDto.UserName,
                    Password = personalInfoDto.Password,
                    BuildingID = personalInfoDto.BuildingID.Value,
                    UserID = personalInfoDto.UserID.Value
                };

                _context.PersonalInformation.Add(personalInfo);
                await _context.SaveChangesAsync();

                _logger.LogInformation("Personal information {Id} added successfully", personalInfo.Id);

                return Ok(new
                {
                    success = true,
                    message = "המידע האישי נוסף בהצלחה",
                    id = personalInfo.Id
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error adding personal information");
                return StatusCode(500, new
                {
                    success = false,
                    message = "שגיאה פנימית בשרת"
                });
            }
        }

        [Authorize]
        [HttpPost("UpdatePersonalInformation")]
        public async Task<IActionResult> UpdatePersonalInformation([FromBody] PersonalInformationDTO personalInfoDto)
        {
            try
            {
                _logger.LogInformation("Updating personal information {Id}", personalInfoDto.Id);

                // Validate input
                if (personalInfoDto == null || !personalInfoDto.Id.HasValue)
                {
                    return BadRequest(new { success = false, message = "מזהה המידע האישי חסר" });
                }

                // Validate required fields
                var validationResult = ValidatePersonalInformation(personalInfoDto, isNew: false);
                if (!validationResult.IsValid)
                {
                    return BadRequest(new { success = false, message = validationResult.ErrorMessage });
                }

                // Find existing personal information
                var existingPersonalInfo = await _context.PersonalInformation
                    .FirstOrDefaultAsync(p => p.Id == personalInfoDto.Id.Value);

                if (existingPersonalInfo == null)
                {
                    return NotFound(new { success = false, message = "המידע האישי לא נמצא" });
                }

                // Update personal information properties
                existingPersonalInfo.Subject = personalInfoDto.Subject;
                existingPersonalInfo.LongDetail = personalInfoDto.LongDetail;
                existingPersonalInfo.UserName = personalInfoDto.UserName;
                existingPersonalInfo.Password = personalInfoDto.Password;

                await _context.SaveChangesAsync();

                _logger.LogInformation("Personal information {Id} updated successfully", personalInfoDto.Id);

                return Ok(new
                {
                    success = true,
                    message = "המידע האישי עודכן בהצלחה"
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error updating personal information {Id}", personalInfoDto.Id);
                return StatusCode(500, new
                {
                    success = false,
                    message = "שגיאה פנימית בשרת"
                });
            }
        }

        [Authorize]
        [HttpPost("DeletePersonalInformation")]
        public async Task<IActionResult> DeletePersonalInformation([FromBody] PersonalInformationDTO request)
        {
            try
            {
                _logger.LogInformation("Deleting personal information {Id}", request.Id);

                // Validate input
                if (request == null || !request.Id.HasValue)
                {
                    return BadRequest(new { success = false, message = "מזהה המידע האישי חסר" });
                }

                // Find existing personal information
                var existingPersonalInfo = await _context.PersonalInformation
                    .FirstOrDefaultAsync(p => p.Id == request.Id.Value);

                if (existingPersonalInfo == null)
                {
                    return NotFound(new { success = false, message = "המידע האישי לא נמצא" });
                }

                // Remove personal information
                _context.PersonalInformation.Remove(existingPersonalInfo);
                await _context.SaveChangesAsync();

                _logger.LogInformation("Personal information {Id} deleted successfully", request.Id);

                return Ok(new
                {
                    success = true,
                    message = "המידע האישי נמחק בהצלחה"
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error deleting personal information {Id}", request.Id);
                return StatusCode(500, new
                {
                    success = false,
                    message = "שגיאה פנימית בשרת"
                });
            }
        }

        [HttpGet("GetPersonalInformation/{buildingId}")]
        public async Task<IActionResult> GetPersonalInformation(int buildingId)
        {
            try
            {
                _logger.LogInformation("Getting personal information for building {BuildingId}", buildingId);

                if (buildingId <= 0)
                {
                    return BadRequest(new { success = false, message = "מזהה בניין לא תקין" });
                }

                // Get personal information for the building
                var personalInfoList = await _context.PersonalInformation
                    .Where(p => p.BuildingID == buildingId)
                    .OrderByDescending(p => p.CreateDate)
                    .Select(p => new PersonalInformationDTO
                    {
                        Id = p.Id,
                        Subject = p.Subject,
                        CreateDate = p.CreateDate,
                        LongDetail = p.LongDetail,
                        UserName = p.UserName,
                        Password = p.Password,
                        BuildingID = p.BuildingID,
                        UserID = p.UserID
                    })
                    .ToListAsync();

                _logger.LogInformation("Found {PersonalInfoCount} personal information items for building {BuildingId}", personalInfoList.Count, buildingId);

                return Ok(new
                {
                    success = true,
                    personalInformation = personalInfoList,
                    count = personalInfoList.Count
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error getting personal information for building {BuildingId}", buildingId);
                return StatusCode(500, new
                {
                    success = false,
                    message = "שגיאה פנימית בשרת",
                    personalInformation = new List<PersonalInformationDTO>()
                });
            }
        }

        [Authorize]
        [HttpGet("GetPersonalInformationItem/{id}")]
        public async Task<IActionResult> GetPersonalInformationItem(int id)
        {
            try
            {
                _logger.LogInformation("Getting personal information item {Id}", id);

                var personalInfo = await _context.PersonalInformation
                    .Where(p => p.Id == id)
                    .Select(p => new PersonalInformationDTO
                    {
                        Id = p.Id,
                        Subject = p.Subject,
                        CreateDate = p.CreateDate,
                        LongDetail = p.LongDetail,
                        UserName = p.UserName,
                        Password = p.Password,
                        BuildingID = p.BuildingID,
                        UserID = p.UserID
                    })
                    .FirstOrDefaultAsync();

                if (personalInfo == null)
                {
                    return NotFound(new { success = false, message = "המידע האישי לא נמצא" });
                }

                return Ok(new { success = true, personalInformation = personalInfo });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error getting personal information item {Id}", id);
                return StatusCode(500, new
                {
                    success = false,
                    message = "שגיאה פנימית בשרת"
                });
            }
        }

        #region Private Methods

        private ValidationResult ValidatePersonalInformation(PersonalInformationDTO personalInfo, bool isNew)
        {
            if (string.IsNullOrWhiteSpace(personalInfo.Subject))
            {
                return new ValidationResult(false, "נושא המידע האישי הוא שדה חובה");
            }

            if (personalInfo.Subject?.Length > 50)
            {
                return new ValidationResult(false, "נושא המידע האישי לא יכול להיות ארוך מ-50 תווים");
            }

            if (isNew)
            {
                if (!personalInfo.BuildingID.HasValue || personalInfo.BuildingID.Value <= 0)
                {
                    return new ValidationResult(false, "מזהה בניין הוא שדה חובה");
                }

                if (!personalInfo.UserID.HasValue || personalInfo.UserID.Value <= 0)
                {
                    return new ValidationResult(false, "מזהה משתמש הוא שדה חובה");
                }
            }

            return new ValidationResult(true, string.Empty);
        }

        #endregion

        #region Helper Classes

        private class ValidationResult
        {
            public bool IsValid { get; }
            public string ErrorMessage { get; }

            public ValidationResult(bool isValid, string errorMessage)
            {
                IsValid = isValid;
                ErrorMessage = errorMessage;
            }
        }

        #endregion
    }
}

// DTO Class (add this to your ModelDTO folder)
public class PersonalInformationDTO
{
    public int? Id { get; set; }
    public string Subject { get; set; }
    public DateTime CreateDate { get; set; }
    public string? LongDetail { get; set; }
    public string? UserName { get; set; }
    public string? Password { get; set; }
    public int? BuildingID { get; set; }
    public int? UserID { get; set; }
}