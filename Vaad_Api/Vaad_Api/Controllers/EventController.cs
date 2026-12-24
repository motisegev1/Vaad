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
    public class EventController : Controller
    {
        private readonly IConfiguration _config;
        public ApplicationDbContext _context;
        private readonly ILoggerService _loggerService;
        private readonly IBuildingAccess _access;

        public EventController(IConfiguration config, ApplicationDbContext context, ILoggerService loggerService, IBuildingAccess access)
        {
            _config = config;
            _context = context;
            _loggerService = loggerService;
            _access = access;
        }

        // GET: api/Event/list - also read by the public external dashboard (signed X-Dashboard-Token)
        [AllowAnonymous]
        [HttpGet("List/{buildingId}")]
        public async Task<ActionResult<IEnumerable<Event>>> ListEvents(int buildingId)
        {
            try
            {
                if (!await _access.CanReadBuildingAsync(HttpContext, buildingId)) return _access.Forbidden();

                _loggerService.LogInfoAsync("EventController", "ListEvents", $"Retrieving events for building ID: {buildingId}");
                var result = await _context.Events.Where(x => x.BuildingID == buildingId).OrderByDescending(e => e.Id).ToListAsync();
                return Ok(result);
            }
            catch (Exception ex)
            {
                _loggerService.LogErrorAsync("EventController", "ListEvents", ex, $"Building ID: {buildingId}");
                return StatusCode(500, new { message = "Error retrieving events" });
            }
        }

        [Authorize]
        // GET: api/Event/{id}
        [HttpGet("{id}")]
        public async Task<ActionResult<Event>> GetEvent(int id)
        {
            try
            {
                _loggerService.LogInfoAsync("EventController", "GetEvent", $"Retrieving event with ID: {id}");
                var eventItem = await _context.Events.FirstOrDefaultAsync(e => e.Id == id);
                if (eventItem == null)
                {
                    _loggerService.LogWarningAsync("EventController", "GetEvent", $"Event not found with ID: {id}");
                    return NotFound(new { message = "האירוע לא נמצא" });
                }
                if (!await _access.CanManageAsync(User, eventItem.BuildingID)) return _access.Forbidden();
                return Ok(eventItem);
            }
            catch (Exception ex)
            {
                _loggerService.LogErrorAsync("EventController", "GetEvent", ex, $"Event ID: {id}");
                return StatusCode(500, new { message = "Error retrieving event" });
            }
        }

        [Authorize]
        // POST: api/Event/create
        [HttpPost("create")]
        public async Task<ActionResult<Event>> Create([FromBody] CreateEventDto eventDto)
        {
            try
            {
                _loggerService.LogInfoAsync("EventController", "Create", $"Creating event for building ID: {eventDto?.BuildingId}");
                
                if (!ModelState.IsValid)
                {
                    _loggerService.LogWarningAsync("EventController", "Create", "Invalid model state", ModelState.ToString());
                    return BadRequest(ModelState);
                }

                if (eventDto.BuildingId == 0)
                {
                    _loggerService.LogWarningAsync("EventController", "Create", "Building ID is 0");
                    return BadRequest(new { message = "לא נבחר בניין" });
                }

                if (InputRules.ParseDate(eventDto.Date) == null) return BadRequest(new { message = "התאריך אינו תקין" });

                if (!await _access.CanManageAsync(User, eventDto.BuildingId)) return _access.Forbidden();

                var building = await _context.Buildings.FirstOrDefaultAsync(x => x.BuildingID == eventDto.BuildingId);

                var newEvent = new Event
                {
                    Name = eventDto.Name,
                    Status = eventDto.Status,
                    ConfirmUsersNumber = eventDto.ConfirmUsersNumber,
                    Value = eventDto.Value ?? "",
                    Date = eventDto.Date,
                    Time = eventDto.Time,
                    Location = eventDto.Location,
                    CreatedBy = eventDto.CreatedBy,
                    CreatedAt = DateTime.UtcNow,
                    UpdatedAt = DateTime.UtcNow,
                    BuildingID = eventDto.BuildingId,
                    Building = building,
                    TopicsDiscussed = eventDto.TopicsDiscussed,
                    Decisions = eventDto.Decisions
                };

                _context.Add(newEvent);
                await _context.SaveChangesAsync();

                _loggerService.LogInfoAsync("EventController", "Create", $"Event created successfully with ID: {newEvent.Id}");
                return CreatedAtAction(nameof(GetEvent), new { id = newEvent.Id }, newEvent);
            }
            catch (Exception ex)
            {
                _loggerService.LogErrorAsync("EventController", "Create", ex, $"Building ID: {eventDto?.BuildingId}");
                return StatusCode(500, new { message = "שגיאה ביצירת האירוע. אנא נסה שוב." });
            }
        }
        [Authorize]
        // POST: api/Event/edit/{id}
        [HttpPost("edit/{id}")]
        public async Task<ActionResult<Event>> Edit(int id, [FromBody] UpdateEventDto eventDto)
        {
            try
            {
                _loggerService.LogInfoAsync("EventController", "Edit", $"Updating event with ID: {id}");
                
                if (!ModelState.IsValid)
                {
                    _loggerService.LogWarningAsync("EventController", "Edit", "Invalid model state", ModelState.ToString());
                    return BadRequest(ModelState);
                }

                var existingEvent = await _context.Events.FirstOrDefaultAsync(e => e.Id == id);
                if (existingEvent == null)
                {
                    _loggerService.LogWarningAsync("EventController", "Edit", $"Event not found with ID: {id}");
                    return NotFound(new { message = "האירוע לא נמצא" });
                }

                if (!await _access.CanManageAsync(User, existingEvent.BuildingID)) return _access.Forbidden();

                if (InputRules.ParseDate(eventDto.Date) == null) return BadRequest(new { message = "התאריך אינו תקין" });

                // Update the event properties
                existingEvent.Name = eventDto.Name;
                existingEvent.Status = eventDto.Status;
                existingEvent.ConfirmUsersNumber = eventDto.ConfirmUsersNumber;
                existingEvent.Value = eventDto.Value ?? "";
                existingEvent.Date = eventDto.Date;
                existingEvent.Time = eventDto.Time;
                existingEvent.Location = eventDto.Location;
                existingEvent.CreatedBy = eventDto.CreatedBy;
                existingEvent.UpdatedAt = DateTime.UtcNow;
                existingEvent.TopicsDiscussed = eventDto.TopicsDiscussed;
                existingEvent.Decisions = eventDto.Decisions;


                _context.Events.Update(existingEvent);
                await _context.SaveChangesAsync();

                _loggerService.LogInfoAsync("EventController", "Edit", $"Event updated successfully with ID: {id}");
                return Ok(existingEvent);
            }
            catch (Exception ex)
            {
                _loggerService.LogErrorAsync("EventController", "Edit", ex, $"Event ID: {id}");
                return StatusCode(500, new { message = "שגיאה בעדכון האירוע. אנא נסה שוב." });
            }
        }
        [Authorize]
        // POST: api/Event/delete/{id}
        [HttpPost("delete/{id}")]
        public async Task<ActionResult> Delete(int id)
        {
            try
            {
                _loggerService.LogInfoAsync("EventController", "Delete", $"Deleting event with ID: {id}");

                var eventToDelete = await _context.Events.FirstOrDefaultAsync(e => e.Id == id);
                if (eventToDelete == null)
                {
                    _loggerService.LogWarningAsync("EventController", "Delete", $"Event not found with ID: {id}");
                    return NotFound(new { message = "האירוע לא נמצא" });
                }

                if (!await _access.CanManageAsync(User, eventToDelete.BuildingID)) return _access.Forbidden();

                _context.Remove(eventToDelete);
                await _context.SaveChangesAsync();
                
                _loggerService.LogInfoAsync("EventController", "Delete", $"Event deleted successfully with ID: {id}");
                return Ok(new { message = "האירוע נמחק בהצלחה", id = id });
            }
            catch (Exception ex)
            {
                _loggerService.LogErrorAsync("EventController", "Delete", ex, $"Event ID: {id}");
                return StatusCode(500, new { message = "שגיאה במחיקת האירוע. אנא נסה שוב." });
            }
        }
        [Authorize]
        // Alternative HTTP DELETE method for delete
        [HttpDelete("{id}")]
        public Task<ActionResult> DeleteAlternative(int id)
        {
            return Delete(id);
        }
    }
}
