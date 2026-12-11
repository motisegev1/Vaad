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

        private static List<Event> _events = new List<Event>();
        private static int _nextId = 1;

        public EventController(IConfiguration config, ApplicationDbContext context, ILoggerService loggerService)
        {
            _config = config;
            _context = context;
            _loggerService = loggerService;
        }

        // GET: api/Event/list
        [HttpGet("List/{buildingId}")]
        public ActionResult<IEnumerable<Event>> ListEvents(int buildingId)
        {
            try
            {
                _loggerService.LogInfoAsync("EventController", "ListEvents", $"Retrieving events for building ID: {buildingId}");
                var result = _context.Events.Where(x => x.BuildingID == buildingId).OrderByDescending(e => e.Id);
                return Ok(result);
            }
            catch (Exception ex)
            {
                _loggerService.LogErrorAsync("EventController", "ListEvents", ex, $"Building ID: {buildingId}");
                return StatusCode(500, new { message = "Error retrieving events", error = ex.Message });
            }
        }

        [Authorize]
        // GET: api/Event/{id}
        [HttpGet("{id}")]
        public ActionResult<Event> GetEvent(int id)
        {
            try
            {
                _loggerService.LogInfoAsync("EventController", "GetEvent", $"Retrieving event with ID: {id}");
                var eventItem = _context.Events.FirstOrDefault(e => e.Id == id);
                if (eventItem == null)
                {
                    _loggerService.LogWarningAsync("EventController", "GetEvent", $"Event not found with ID: {id}");
                    return NotFound(new { message = "Event not found" });
                }
                return Ok(eventItem);
            }
            catch (Exception ex)
            {
                _loggerService.LogErrorAsync("EventController", "GetEvent", ex, $"Event ID: {id}");
                return StatusCode(500, new { message = "Error retrieving event", error = ex.Message });
            }
        }

        [Authorize]
        // POST: api/Event/create
        [HttpPost("create")]
        public ActionResult<Event> Create([FromBody] CreateEventDto eventDto)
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
                    return BadRequest(ModelState);
                }

                var building = _context.Buildings.FirstOrDefault(x => x.BuildingID == eventDto.BuildingId);

                var newEvent = new Event
                {
                    Name = eventDto.Name,
                    Status = eventDto.Status,
                    ConfirmUsersNumber = eventDto.ConfirmUsersNumber,
                    Value = eventDto.Value,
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
                _context.SaveChanges();

                _loggerService.LogInfoAsync("EventController", "Create", $"Event created successfully with ID: {newEvent.Id}");
                return CreatedAtAction(nameof(GetEvent), new { id = newEvent.Id }, newEvent);
            }
            catch (Exception ex)
            {
                _loggerService.LogErrorAsync("EventController", "Create", ex, $"Building ID: {eventDto?.BuildingId}");
                return StatusCode(500, new { message = "Error creating event", error = ex.Message });
            }
        }
        [Authorize]
        // POST: api/Event/edit/{id}
        [HttpPost("edit/{id}")]
        public ActionResult<Event> Edit(int id, [FromBody] UpdateEventDto eventDto)
        {
            try
            {
                _loggerService.LogInfoAsync("EventController", "Edit", $"Updating event with ID: {id}");
                
                if (!ModelState.IsValid)
                {
                    _loggerService.LogWarningAsync("EventController", "Edit", "Invalid model state", ModelState.ToString());
                    return BadRequest(ModelState);
                }

                var existingEvent = _context.Events.FirstOrDefault(e => e.Id == id);
                if (existingEvent == null)
                {
                    _loggerService.LogWarningAsync("EventController", "Edit", $"Event not found with ID: {id}");
                    return NotFound(new { message = "Event not found" });
                }

                // Update the event properties
                existingEvent.Name = eventDto.Name;
                existingEvent.Status = eventDto.Status;
                existingEvent.ConfirmUsersNumber = eventDto.ConfirmUsersNumber;
                existingEvent.Value = eventDto.Value;
                existingEvent.Date = eventDto.Date;
                existingEvent.Time = eventDto.Time;
                existingEvent.Location = eventDto.Location;
                existingEvent.CreatedBy = eventDto.CreatedBy;
                existingEvent.UpdatedAt = DateTime.UtcNow;
                existingEvent.TopicsDiscussed = eventDto.TopicsDiscussed;
                existingEvent.Decisions = eventDto.Decisions;


                _context.Events.Update(existingEvent);
                _context.SaveChanges();

                _loggerService.LogInfoAsync("EventController", "Edit", $"Event updated successfully with ID: {id}");
                return Ok(existingEvent);
            }
            catch (Exception ex)
            {
                _loggerService.LogErrorAsync("EventController", "Edit", ex, $"Event ID: {id}");
                return StatusCode(500, new { message = "Error updating event", error = ex.Message });
            }
        }
        [Authorize]
        // POST: api/Event/delete/{id}
        [HttpPost("delete/{id}")]
        public ActionResult Delete(int id)
        {
            try
            {
                _loggerService.LogInfoAsync("EventController", "Delete", $"Deleting event with ID: {id}");
                
                var eventToDelete = _context.Events.FirstOrDefault(e => e.Id == id);
                if (eventToDelete == null)
                {
                    _loggerService.LogWarningAsync("EventController", "Delete", $"Event not found with ID: {id}");
                    return NotFound(new { message = "Event not found" });
                }

                _context.Remove(eventToDelete);
                _context.SaveChangesAsync();
                
                _loggerService.LogInfoAsync("EventController", "Delete", $"Event deleted successfully with ID: {id}");
                return Ok(new { message = "Event deleted successfully", id = id });
            }
            catch (Exception ex)
            {
                _loggerService.LogErrorAsync("EventController", "Delete", ex, $"Event ID: {id}");
                return StatusCode(500, new { message = "Error deleting event", error = ex.Message });
            }
        }
        [Authorize]
        // Alternative HTTP DELETE method for delete
        [HttpDelete("{id}")]
        public ActionResult DeleteAlternative(int id)
        {
            return Delete(id);
        }
    }
}
