using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Vaad_Api.ModelDTO;
using Vaad_Api.Models;
using VaadReact.Server.Data;

namespace Vaad_Api.Controllers
{
    [ApiController]
    [Route("api/[controller]")]
    public class ExternalTaskController : ControllerBase
    {
        private readonly ApplicationDbContext _context;
        private readonly ILogger<ExternalTaskController> _logger;
        private readonly IConfiguration _config;

        public ExternalTaskController(ApplicationDbContext context, ILogger<ExternalTaskController> logger, IConfiguration config)
        {
            _context = context;
            _logger = logger;
            _config = config;
        }

        /// <summary>
        /// Test endpoint to verify controller is working
        /// </summary>
        [HttpGet("Test")]
        public IActionResult TestEndpoint()
        {
            return Ok(new
            {
                success = true,
                message = "ExternalTask controller is working!",
                timestamp = DateTime.UtcNow,
                version = "1.0"
            });
        }

        /// <summary>
        /// Generate external task link (for internal use)
        /// </summary>
        [HttpPost("GenerateLink")]
        public IActionResult GenerateExternalTaskLink([FromBody] GenerateLinkDTO request)
        {
            try
            {
                if (request == null || request.BuildingId <= 0 || request.TaskId <= 0)
                {
                    return BadRequest(new { success = false, message = "פרטי המשימה לא תקינים" });
                }

                string encryptedBuildingId = EncryptionHelper.EncryptBuildingId(request.BuildingId);

                // FIXED: Use frontend URL instead of API URL
                // Get frontend URL from configuration or use default
                string frontendUrl = _config["FrontendUrl"] ?? "https://bildiapp.com"; // Update this to your actual frontend domain

                // Generate external URL pointing to your React app
                string externalUrl = $"{frontendUrl}/#/external-task/{request.TaskId}/{encryptedBuildingId}";

                _logger.LogInformation("Generated external link for Building {BuildingId}, Task {TaskId}: {ExternalUrl}",
                    request.BuildingId, request.TaskId, externalUrl);

                return Ok(new
                {
                    success = true,
                    externalUrl = externalUrl,
                    taskId = request.TaskId,
                    encryptedBuildingId = encryptedBuildingId
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error generating external task link");
                return StatusCode(500, new
                {
                    success = false,
                    message = "שגיאה ביצירת הקישור החיצוני"
                });
            }
        }

        /// <summary>
        /// Get task details using task ID and encrypted building ID - No authentication required
        /// </summary>
        [HttpGet("GetTask/{taskId}/{encryptedBuildingId}")]
        public async Task<IActionResult> GetExternalTask(int taskId, string encryptedBuildingId)
        {
            try
            {
                _logger.LogInformation("Getting external task {TaskId} with encrypted building ID", taskId);

                if (taskId <= 0 || string.IsNullOrEmpty(encryptedBuildingId))
                {
                    return BadRequest(new { success = false, message = "קישור לא תקין" });
                }

                // Decrypt the building ID
                int buildingId = EncryptionHelper.DecryptBuildingId(encryptedBuildingId);

                _logger.LogInformation("Decrypted external task access: Building {BuildingId}, Task {TaskId}", buildingId, taskId);

                // Get task with building information
                var task = await _context.Tasks
                    .Where(t => t.TasksID == taskId && t.BuildingID == buildingId && t.Status != "הושלם")
                    .Join(_context.Buildings,
                          task => task.BuildingID,
                          building => building.BuildingID,
                          (task, building) => new
                          {
                              Task = new TasksDTO
                              {
                                  TasksID = task.TasksID,
                                  BuildingID = task.BuildingID,
                                  Date = task.Date,
                                  Priority = task.Priority,
                                  Status = task.Status,
                                  Description = task.Description,
                                  TaskImageURL = task.TaskImageURL,
                                  TaskUser = task.TaskUser
                              },
                              Building = new
                              {
                                  BuildingID = building.BuildingID,
                                  Address = building.Address,
                                  City = building.City
                              }
                          })
                    .FirstOrDefaultAsync();

                if (task == null)
                {
                    return NotFound(new { success = false, message = "המשימה לא נמצאה או שהקישור אינו תקין" });
                }

                return Ok(new
                {
                    success = true,
                    task = task.Task,
                    building = task.Building,
                    taskId = taskId,
                    encryptedBuildingId = encryptedBuildingId
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error getting external task {TaskId}", taskId);
                return BadRequest(new
                {
                    success = false,
                    message = "קישור לא תקין או פג תוקף"
                });
            }
        }

        /// <summary>
        /// Update task using task ID and encrypted building ID - No authentication required
        /// </summary>
        [HttpPost("UpdateTask/{taskId}/{encryptedBuildingId}")]
        public async Task<IActionResult> UpdateExternalTask(int taskId, string encryptedBuildingId, [FromBody] ExternalTaskUpdateDTO updateDto)
        {
            try
            {
                _logger.LogInformation("Updating external task {TaskId} with encrypted building ID", taskId);

                if (taskId <= 0 || string.IsNullOrEmpty(encryptedBuildingId))
                {
                    return BadRequest(new { success = false, message = "קישור לא תקין" });
                }

                if (updateDto == null)
                {
                    return BadRequest(new { success = false, message = "נתוני העדכון חסרים" });
                }

                // Decrypt the building ID
                int buildingId = EncryptionHelper.DecryptBuildingId(encryptedBuildingId);

                _logger.LogInformation("Updating external task: Building {BuildingId}, Task {TaskId}", buildingId, taskId);

                // Validate required fields
                var validationResult = ValidateExternalTaskUpdate(updateDto);
                if (!validationResult.IsValid)
                {
                    return BadRequest(new { success = false, message = validationResult.ErrorMessage });
                }

                // Find existing task
                var existingTask = await _context.Tasks
                    .FirstOrDefaultAsync(t => t.TasksID == taskId && t.BuildingID == buildingId);

                if (existingTask == null)
                {
                    return NotFound(new { success = false, message = "המשימה לא נמצאה או שהקישור אינו תקין" });
                }

                // Update allowed fields (external users can only update certain fields)
                existingTask.Status = updateDto.Status ?? existingTask.Status;
                existingTask.TaskUser = updateDto.TaskUser ?? existingTask.TaskUser;
                existingTask.UpdatedDate = DateTime.UtcNow;

                // Add update note if provided
                if (!string.IsNullOrEmpty(updateDto.UpdateNote))
                {
                    existingTask.Description += $"\n\n[עדכון חיצוני - {DateTime.Now:dd/MM/yyyy HH:mm}]: {updateDto.UpdateNote}";
                }

                await _context.SaveChangesAsync();

                _logger.LogInformation("External task {TaskId} updated successfully", taskId);

                return Ok(new
                {
                    success = true,
                    message = "המשימה עודכנה בהצלחה"
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error updating external task {TaskId}", taskId);
                return BadRequest(new
                {
                    success = false,
                    message = "קישור לא תקין או פג תוקף"
                });
            }
        }

        #region Private Methods

        private ValidationResult ValidateExternalTaskUpdate(ExternalTaskUpdateDTO updateDto)
        {
            // Validate status values if provided
            if (!string.IsNullOrEmpty(updateDto.Status))
            {
                var validStatuses = new[] { "פתוח", "בטיפול", "הושלם" };
                if (!validStatuses.Contains(updateDto.Status))
                {
                    return new ValidationResult(false, "ערך סטטוס לא תקין");
                }
            }

            // Validate that at least one field is being updated
            if (string.IsNullOrEmpty(updateDto.Status) &&
                string.IsNullOrEmpty(updateDto.TaskUser) &&
                string.IsNullOrEmpty(updateDto.UpdateNote))
            {
                return new ValidationResult(false, "נדרש לפחות שדה אחד לעדכון");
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

        public class ExternalTaskUpdateDTO
        {
            public string? Status { get; set; }
            public string? TaskUser { get; set; }
            public string? UpdateNote { get; set; }
        }

        public class GenerateLinkDTO
        {
            public int BuildingId { get; set; }
            public int TaskId { get; set; }
        }

        #endregion
    }
}