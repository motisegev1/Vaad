using Vaad_Api.Middleware;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Vaad_Api.ModelDTO;
using Vaad_Api.Models;
using Vaad_Api.Services;
using VaadReact.Server.Data;

namespace Vaad_Api.Controllers
{
    /*
     * "כספת מידע לבניין": passwords, key locations, entry codes and procedures of a building.
     * Only system admins and active managers / vaad members of the item's building may read or change it.
     */
    [ApiController]
    [Authorize]
    [Route("api/[controller]")]
    public class PersonalInformationController : Controller
    {
        public static readonly HashSet<string> Categories = new() { "access", "security", "network", "procedures" };

        private int? CurrentUserId => int.TryParse(User.FindFirst("userId")?.Value, out var id) ? id : null;

        private async Task<bool> CanAccessBuildingAsync(int? buildingId)
        {
            if (buildingId is not > 0) return false;
            if (User.FindFirst("isAdmin")?.Value == "true") return true;
            if (CurrentUserId is not int userId) return false;
            if (await SubscriptionLock.IsLockedForRequestAsync(HttpContext, buildingId.Value)) return false;
            var write = ViewOnlyMiddleware.IsWrite(HttpContext); // a view-only user may only read
            return await _context.UserBuildings.AnyAsync(ub => ub.UserID == userId && ub.BuildingID == buildingId && ub.IsActive &&
                                                              (ub.IsManager == "כן" || ub.IsVaad == "כן") &&
                                                              (!write || !ub.ViewOnly));
        }

        private ObjectResult Forbidden() =>
            StatusCode(403, new { success = false, message = "הכספת זמינה לחברי הוועד ולמנהלי הבניין בלבד" });

        private readonly IConfiguration _config;
        public ApplicationDbContext _context;
        private readonly ILogger<PersonalInformationController> _logger;
        private readonly ILoggerService _loggerService;
        private readonly IVaultCrypto _vault; // passwords are stored encrypted (AES-GCM), decrypted only in responses

        public PersonalInformationController(IConfiguration config, ApplicationDbContext context, ILogger<PersonalInformationController> logger, ILoggerService loggerService, IVaultCrypto vault)
        {
            _vault = vault;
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

                if (!await CanAccessBuildingAsync(personalInfoDto.BuildingID)) return Forbidden();

                // Create new personal information entity (the author is the caller, not what the client sent)
                var personalInfo = new PersonalInformation
                {
                    Subject = personalInfoDto.Subject.Trim(),
                    Category = personalInfoDto.Category,
                    CreateDate = DateTime.UtcNow,
                    LongDetail = personalInfoDto.LongDetail?.Trim(),
                    UserName = string.IsNullOrWhiteSpace(personalInfoDto.UserName) ? null : personalInfoDto.UserName.Trim(),
                    Password = string.IsNullOrEmpty(personalInfoDto.Password) ? null : _vault.Encrypt(personalInfoDto.Password),
                    BuildingID = personalInfoDto.BuildingID.Value,
                    UserID = CurrentUserId ?? personalInfoDto.UserID!.Value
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
                if (!await CanAccessBuildingAsync(existingPersonalInfo.BuildingID)) return Forbidden();

                // Update personal information properties
                existingPersonalInfo.Subject = personalInfoDto.Subject.Trim();
                existingPersonalInfo.Category = personalInfoDto.Category;
                existingPersonalInfo.LongDetail = personalInfoDto.LongDetail?.Trim();
                existingPersonalInfo.UserName = string.IsNullOrWhiteSpace(personalInfoDto.UserName) ? null : personalInfoDto.UserName.Trim();
                existingPersonalInfo.Password = string.IsNullOrEmpty(personalInfoDto.Password) ? null : _vault.Encrypt(personalInfoDto.Password);
                existingPersonalInfo.UpdatedDate = DateTime.UtcNow;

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
                if (!await CanAccessBuildingAsync(existingPersonalInfo.BuildingID)) return Forbidden();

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
                if (!await CanAccessBuildingAsync(buildingId)) return Forbidden();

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
                        Category = p.Category,
                        UpdatedDate = p.UpdatedDate,
                        UserName = p.UserName,
                        Password = p.Password,
                        BuildingID = p.BuildingID,
                        UserID = p.UserID
                    })
                    .ToListAsync();
                foreach (var item in personalInfoList) item.Password = _vault.Decrypt(item.Password);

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
                        Category = p.Category,
                        UpdatedDate = p.UpdatedDate,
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
                if (!await CanAccessBuildingAsync(personalInfo.BuildingID)) return Forbidden();
                personalInfo.Password = _vault.Decrypt(personalInfo.Password);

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

            if (personalInfo.Category != null && !Categories.Contains(personalInfo.Category))
            {
                return new ValidationResult(false, "קטגוריה לא תקינה");
            }

            if (string.IsNullOrWhiteSpace(personalInfo.LongDetail))
            {
                return new ValidationResult(false, "יש להזין פירוט, מיקום או הוראות הפעלה");
            }

            if (isNew)
            {
                if (!personalInfo.BuildingID.HasValue || personalInfo.BuildingID.Value <= 0)
                {
                    return new ValidationResult(false, "מזהה בניין הוא שדה חובה");
                }

                if (CurrentUserId == null && (!personalInfo.UserID.HasValue || personalInfo.UserID.Value <= 0))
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
    public string? Category { get; set; }
    public DateTime? UpdatedDate { get; set; }
    public string? UserName { get; set; }
    public string? Password { get; set; }
    public int? BuildingID { get; set; }
    public int? UserID { get; set; }
}