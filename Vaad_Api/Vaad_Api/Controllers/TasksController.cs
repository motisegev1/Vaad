using Vaad_Api.Validation;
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
    public class TasksController : Controller
    {
        private readonly IConfiguration _config;
        public ApplicationDbContext _context;
        private readonly ILogger<TasksController> _logger;
        private readonly ILoggerService _loggerService;
        private readonly IBuildingAccess _access;

        public TasksController(IConfiguration config, ApplicationDbContext context, ILogger<TasksController> logger, ILoggerService loggerService, IBuildingAccess access)
        {
            _config = config;
            _context = context;
            _logger = logger;
            _loggerService = loggerService;
            _access = access;
        }

        // A task without a building can only be touched by a system admin
        private async Task<bool> CanManageTaskAsync(Tasks task) =>
            task.BuildingID is int buildingId ? await _access.CanManageAsync(User, buildingId) : _access.IsAdmin(User);
        [Authorize]
        [HttpPost("AddTask")]
        public async Task<IActionResult> AddTask([FromBody] TasksDTO taskDto)
        {
            try
            {
                _logger.LogInformation("Adding new task for building {BuildingId}", taskDto.BuildingID);

                // Validate input
                if (taskDto == null)
                {
                    return BadRequest(new { success = false, message = "נתוני המשימה חסרים" });
                }

                // Validate input
                if (!taskDto.BuildingID.HasValue)
                {
                    return BadRequest(new { success = false, message = "חסר מזהה ביניין" });
                }

                if (!await _access.CanManageAsync(User, taskDto.BuildingID.Value)) return _access.Forbidden();

                // Validate required fields
                var validationResult = ValidateTask(taskDto, isNew: true);
                if (!validationResult.IsValid)
                {
                    return BadRequest(new { success = false, message = validationResult.ErrorMessage });
                }

                // Create new task entity
                var task = new Tasks
                {
                    BuildingID = taskDto.BuildingID.Value,
                    Date = taskDto.Date,
                    Priority = string.IsNullOrEmpty(taskDto.Priority) ? "בינוני" : taskDto.Priority,
                    Status = string.IsNullOrEmpty(taskDto.Status) ? "פתוח" : taskDto.Status,
                    Description = taskDto.Description,
                    TaskImageURL = taskDto.TaskImageURL,
                    TaskUser = taskDto.TaskUser,
                    CreatedDate = DateTime.UtcNow
                };

                _context.Tasks.Add(task);
                await _context.SaveChangesAsync();

                _logger.LogInformation("Task {TaskId} added successfully", task.TasksID);

                return Ok(new
                {
                    success = true,
                    message = "המשימה נוספה בהצלחה",
                    taskId = task.TasksID
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error adding task");
                _loggerService.LogErrorAsync("TasksController", "AddTask", ex, $"Building ID: {taskDto?.BuildingID}");
                return StatusCode(500, new
                {
                    success = false,
                    message = "שגיאה פנימית בשרת"
                });
            }
        }
        [Authorize]
        [HttpPost("UpdateTask")]
        public async Task<IActionResult> UpdateTask([FromBody] TasksDTO taskDto)
        {
            try
            {
                _logger.LogInformation("Updating task {TaskId}", taskDto.TasksID);

                // Validate input
                if (taskDto == null || !taskDto.TasksID.HasValue)
                {
                    return BadRequest(new { success = false, message = "מזהה המשימה חסר" });
                }

                // Validate required fields
                var validationResult = ValidateTask(taskDto, isNew: false);
                if (!validationResult.IsValid)
                {
                    return BadRequest(new { success = false, message = validationResult.ErrorMessage });
                }

                // Find existing task
                var existingTask = await _context.Tasks
                    .FirstOrDefaultAsync(t => t.TasksID == taskDto.TasksID.Value);

                if (existingTask == null)
                {
                    return NotFound(new { success = false, message = "המשימה לא נמצאה" });
                }

                if (!await CanManageTaskAsync(existingTask)) return _access.Forbidden();

                // Update task properties
                existingTask.Date = taskDto.Date;
                existingTask.Priority = string.IsNullOrEmpty(taskDto.Priority) ? existingTask.Priority : taskDto.Priority;
                existingTask.Status = string.IsNullOrEmpty(taskDto.Status) ? existingTask.Status : taskDto.Status;
                existingTask.Description = taskDto.Description;
                existingTask.TaskImageURL = taskDto.TaskImageURL;
                existingTask.TaskUser = taskDto.TaskUser;
                existingTask.UpdatedDate = DateTime.UtcNow;

                await _context.SaveChangesAsync();

                _logger.LogInformation("Task {TaskId} updated successfully", taskDto.TasksID);

                return Ok(new
                {
                    success = true,
                    message = "המשימה עודכנה בהצלחה"
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error updating task {TaskId}", taskDto.TasksID);
                _loggerService.LogErrorAsync("TasksController", "UpdateTask", ex, $"Task ID: {taskDto?.TasksID}");
                return StatusCode(500, new
                {
                    success = false,
                    message = "שגיאה פנימית בשרת"
                });
            }
        }
        [Authorize]
        [HttpPost("DeleteTask")]
        public async Task<IActionResult> DeleteTask([FromBody] TasksDTO request)
        {
            try
            {
                _logger.LogInformation("Deleting task {TaskId}", request.TasksID);

                // Validate input
                if (request == null || !request.TasksID.HasValue)
                {
                    return BadRequest(new { success = false, message = "מזהה המשימה חסר" });
                }

                // Find existing task
                var existingTask = await _context.Tasks
                    .FirstOrDefaultAsync(t => t.TasksID == request.TasksID.Value);

                if (existingTask == null)
                {
                    return NotFound(new { success = false, message = "המשימה לא נמצאה" });
                }

                if (!await CanManageTaskAsync(existingTask)) return _access.Forbidden();

                // Remove task
                _context.Tasks.Remove(existingTask);
                await _context.SaveChangesAsync();

                _logger.LogInformation("Task {TaskId} deleted successfully", request.TasksID);

                return Ok(new
                {
                    success = true,
                    message = "המשימה נמחקה בהצלחה"
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error deleting task {TaskId}", request.TasksID);
                _loggerService.LogErrorAsync("TasksController", "DeleteTask", ex, $"Task ID: {request?.TasksID}");
                return StatusCode(500, new
                {
                    success = false,
                    message = "שגיאה פנימית בשרת"
                });
            }
        }

        // Also read by the public external dashboard (signed X-Dashboard-Token)
        [AllowAnonymous]
        [HttpGet("GetTasks/{buildingId}")]
        public async Task<IActionResult> GetTasks(int buildingId)
        {
            try
            {
                _logger.LogInformation("Getting tasks for building {BuildingId}", buildingId);

                if (buildingId <= 0)
                {
                    return BadRequest(new { success = false, message = "מזהה בניין לא תקין" });
                }

                if (!await _access.CanReadBuildingAsync(HttpContext, buildingId)) return _access.Forbidden();

                // A dashboard link holder gets only the open tasks the screen lists: no images or assignees
                if (!await _access.CanManageAsync(User, buildingId))
                {
                    var openTasks = await _context.Tasks
                        .Where(t => t.BuildingID == buildingId && t.Status != "הושלם")
                        .OrderByDescending(t => t.CreatedDate)
                        .Select(t => new { t.TasksID, t.Date, t.Priority, t.Status, t.Description })
                        .ToListAsync();
                    return Ok(new { success = true, tasks = openTasks, count = openTasks.Count });
                }

                // Get tasks for the building
                var tasks = await _context.Tasks
                    .Where(t => t.BuildingID == buildingId)
                    .OrderByDescending(t => t.CreatedDate)
                    .Select(t => new TasksDTO
                    {
                        TasksID = t.TasksID,
                        BuildingID = t.BuildingID,
                        Date = t.Date,
                        Priority = t.Priority,
                        Status = t.Status,
                        Description = t.Description,
                        TaskImageURL = t.TaskImageURL,
                        TaskUser = t.TaskUser
                    })
                    .ToListAsync();

                _logger.LogInformation("Found {TaskCount} tasks for building {BuildingId}", tasks.Count, buildingId);

                return Ok(new
                {
                    success = true,
                    tasks = tasks,
                    count = tasks.Count
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error getting tasks for building {BuildingId}", buildingId);
                _loggerService.LogErrorAsync("TasksController", "GetTasks", ex, $"Building ID: {buildingId}");
                return StatusCode(500, new
                {
                    success = false,
                    message = "שגיאה פנימית בשרת",
                    tasks = new List<TasksDTO>()
                });
            }
        }
        [Authorize]
        // Optional: Get single task by ID
        [HttpGet("GetTask/{taskId}")]
        public async Task<IActionResult> GetTask(int taskId)
        {
            try
            {
                _logger.LogInformation("Getting task {TaskId}", taskId);

                var task = await _context.Tasks
                    .Where(t => t.TasksID == taskId)
                    .Select(t => new TasksDTO
                    {
                        TasksID = t.TasksID,
                        BuildingID = t.BuildingID,
                        Date = t.Date,
                        Priority = t.Priority,
                        Status = t.Status,
                        Description = t.Description,
                        TaskImageURL = t.TaskImageURL,
                        TaskUser = t.TaskUser
                    })
                    .FirstOrDefaultAsync();

                if (task == null)
                {
                    return NotFound(new { success = false, message = "המשימה לא נמצאה" });
                }

                var allowed = task.BuildingID is int taskBuildingId
                    ? await _access.CanManageAsync(User, taskBuildingId)
                    : _access.IsAdmin(User);
                if (!allowed) return _access.Forbidden();

                return Ok(new { success = true, task = task });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error getting task {TaskId}", taskId);
                _loggerService.LogErrorAsync("TasksController", "GetTask", ex, $"Task ID: {taskId}");
                return StatusCode(500, new
                {
                    success = false,
                    message = "שגיאה פנימית בשרת"
                });
            }
        }
        [Authorize]
        // Optional: Get tasks by status
        [HttpGet("GetTasksByStatus/{buildingId}/{status}")]
        public async Task<IActionResult> GetTasksByStatus(int buildingId, string status)
        {
            try
            {
                _logger.LogInformation("Getting tasks for building {BuildingId} with status {Status}", buildingId, status);

                if (!await _access.CanManageAsync(User, buildingId)) return _access.Forbidden();

                var tasks = await _context.Tasks
                    .Where(t => t.BuildingID == buildingId && t.Status == status)
                    .OrderByDescending(t => t.CreatedDate)
                    .Select(t => new TasksDTO
                    {
                        TasksID = t.TasksID,
                        BuildingID = t.BuildingID,
                        Date = t.Date,
                        Priority = t.Priority,
                        Status = t.Status,
                        Description = t.Description,
                        TaskImageURL = t.TaskImageURL,
                        TaskUser = t.TaskUser
                    })
                    .ToListAsync();

                return Ok(new
                {
                    success = true,
                    tasks = tasks,
                    count = tasks.Count
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error getting tasks by status for building {BuildingId}", buildingId);
                _loggerService.LogErrorAsync("TasksController", "GetTasksByStatus", ex, $"Building ID: {buildingId}, Status: {status}");
                return StatusCode(500, new
                {
                    success = false,
                    message = "שגיאה פנימית בשרת",
                    tasks = new List<TasksDTO>()
                });
            }
        }

        #region Private Methods

        private ValidationResult ValidateTask(TasksDTO task, bool isNew)
        {
            if (string.IsNullOrWhiteSpace(task.Description))
            {
                return new ValidationResult(false, "תיאור המשימה הוא שדה חובה");
            }

            if (string.IsNullOrWhiteSpace(task.TaskUser))
            {
                return new ValidationResult(false, "שם האחראי הוא שדה חובה");
            }

            if (task.Description.Length > 1000)
            {
                return new ValidationResult(false, "תיאור המשימה ארוך מדי (עד 1,000 תווים)");
            }

            if (task.TaskUser.Length > 100)
            {
                return new ValidationResult(false, "שם האחראי ארוך מדי (עד 100 תווים)");
            }

            if (isNew && (!task.BuildingID.HasValue || task.BuildingID.Value <= 0))
            {
                return new ValidationResult(false, "מזהה בניין הוא שדה חובה");
            }

            if (!InputRules.IsDate(task.Date))
            {
                return new ValidationResult(false, "תאריך יעד הוא שדה חובה");
            }

            // Validate priority values
            var validPriorities = new[] { "נמוך", "בינוני", "גבוה" };
            if (!string.IsNullOrEmpty(task.Priority) && !validPriorities.Contains(task.Priority))
            {
                return new ValidationResult(false, "ערך עדיפות לא תקין");
            }

            // Validate status values
            var validStatuses = new[] { "פתוח", "בטיפול", "הושלם" };
            if (!string.IsNullOrEmpty(task.Status) && !validStatuses.Contains(task.Status))
            {
                return new ValidationResult(false, "ערך סטטוס לא תקין");
            }

            // Validate URL format if provided
            if (!string.IsNullOrEmpty(task.TaskImageURL))
            {
                if (!Uri.TryCreate(task.TaskImageURL, UriKind.Absolute, out _))
                {
                    return new ValidationResult(false, "קישור התמונה אינו תקין");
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
