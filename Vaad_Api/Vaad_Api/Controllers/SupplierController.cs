using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using System.ComponentModel.DataAnnotations;
using Vaad_Api.ModelDTO;
using Vaad_Api.Services;
using VaadReact.Server.Data;
using VaadReact.Server.Models;

namespace Vaad_Api.Controllers
{

    [Authorize]
    [ApiController]
    [Route("api/[controller]")]
    public class SupplierController : ControllerBase
    {
        private readonly ApplicationDbContext _context;
        private readonly ILoggerService _loggerService;

        public SupplierController(ApplicationDbContext context, ILoggerService loggerService)
        {
            _context = context;
            _loggerService = loggerService;
        }

        // GET: api/Supplier
        [Authorize(Policy = "AdminOnly")] // vaad-admin only
        [HttpGet]
        public async Task<ActionResult<PagedResult<SupplierDTO>>> GetSuppliers(
            [FromQuery] int page = 1,
            [FromQuery] int pageSize = 10,
            [FromQuery] string? search = null)
        {
            try
            {
                var query = _context.Suppliers.AsQueryable();

                // Apply search filter
                if (!string.IsNullOrEmpty(search))
                {
                    search = search.ToLower();
                    query = query.Where(s =>
                        s.Name.ToLower().Contains(search) ||
                        (s.ContactPerson != null && s.ContactPerson.ToLower().Contains(search)) ||
                        (s.Phone != null && s.Phone.Contains(search)) ||
                        (s.Email != null && s.Email.ToLower().Contains(search)) ||
                        (s.ServiceType != null && s.ServiceType.ToLower().Contains(search))
                    );
                }

                var totalCount = await query.CountAsync();
                var totalPages = (int)Math.Ceiling((double)totalCount / pageSize);

                var suppliers = await query
                    .OrderBy(s => s.Priority) // Order by priority first (lower numbers first)
                    .ThenBy(s => s.Name) // Then by name
                    .Skip((page - 1) * pageSize)
                    .Take(pageSize)
                    .Select(s => new SupplierDTO
                    {
                        SupplierID = s.SupplierID,
                        Name = s.Name,
                        ContactPerson = s.ContactPerson,
                        Phone = s.Phone,
                        Email = s.Email,
                        ServiceType = s.ServiceType,
                        Priority = s.Priority
                    })
                    .ToListAsync();

                var result = new PagedResult<SupplierDTO>
                {
                    Items = suppliers,
                    TotalCount = totalCount,
                    Page = page,
                    PageSize = pageSize,
                    TotalPages = totalPages,
                    HasNextPage = page < totalPages,
                    HasPreviousPage = page > 1
                };

                return Ok(result);
            }
            catch (Exception ex)
            {
                _loggerService.LogErrorAsync("SupplierController", "GetSuppliers", ex, $"Page: {page}, PageSize: {pageSize}, Search: {search}");
                return StatusCode(500, new { success = false, message = "אירעה שגיאה בשרת. אנא נסה שוב." });
            }
        }

        // GET: api/Supplier/5
        [HttpGet("{id}")]
        public async Task<ActionResult<SupplierDTO>> GetSupplier(int id)
        {
            try
            {
                _loggerService.LogInfoAsync("SupplierController", "GetSupplier", $"Retrieving supplier with ID: {id}");
                var supplier = await _context.Suppliers
                    .Where(s => s.SupplierID == id)
                    .Select(s => new SupplierDTO
                    {
                        SupplierID = s.SupplierID,
                        Name = s.Name,
                        ContactPerson = s.ContactPerson,
                        Phone = s.Phone,
                        Email = s.Email,
                        ServiceType = s.ServiceType,
                        Priority = s.Priority
                    })
                    .FirstOrDefaultAsync();

                if (supplier == null)
                {
                    return NotFound(new { message = "הספק לא נמצא" });
                }

                return Ok(supplier);
            }
            catch (Exception ex)
            {
                _loggerService.LogErrorAsync("SupplierController", "GetSupplier", ex, $"Supplier ID: {id}");
                return StatusCode(500, new { success = false, message = "אירעה שגיאה בשרת. אנא נסה שוב." });
            }
        }

        // POST: api/Supplier
        [Authorize(Policy = "AdminOnly")] // vaad-admin only
        [HttpPost]
        public async Task<ActionResult<SupplierDTO>> CreateSupplier(SupplierCreateDTO createDto)
        {
            try
            {
                // Check if supplier with same name already exists
                var existingSupplier = await _context.Suppliers
                    .FirstOrDefaultAsync(s => s.Name.ToLower() == createDto.Name.ToLower());

                if (existingSupplier != null)
                {
                    return BadRequest(new { message = $"כבר קיים ספק בשם {createDto.Name}" });
                }

                var supplier = new Supplier
                {
                    Name = createDto.Name,
                    ContactPerson = createDto.ContactPerson,
                    Phone = createDto.Phone,
                    Email = createDto.Email,
                    ServiceType = createDto.ServiceType,
                    Priority = createDto.Priority ?? 10 // Default to 10 if not specified
                };

                _context.Suppliers.Add(supplier);
                await _context.SaveChangesAsync();

                var supplierDto = new SupplierDTO
                {
                    SupplierID = supplier.SupplierID,
                    Name = supplier.Name,
                    ContactPerson = supplier.ContactPerson,
                    Phone = supplier.Phone,
                    Email = supplier.Email,
                    ServiceType = supplier.ServiceType,
                    Priority = supplier.Priority
                };

                return CreatedAtAction(nameof(GetSupplier), new { id = supplier.SupplierID }, supplierDto);
            }
            catch (Exception ex)
            {
                _loggerService.LogErrorAsync("SupplierController", "CreateSupplier", ex, $"Supplier Name: {createDto?.Name}");
                return StatusCode(500, new { success = false, message = "אירעה שגיאה בשרת. אנא נסה שוב." });
            }
        }

        // PUT: api/Supplier/5
        [Authorize(Policy = "AdminOnly")] // vaad-admin only
        [HttpPut("{id}")]
        public async Task<IActionResult> UpdateSupplier(int id, SupplierCreateDTO updateDto)
        {
            try
            {
                var supplier = await _context.Suppliers.FindAsync(id);
                if (supplier == null)
                {
                    return NotFound(new { message = "הספק לא נמצא" });
                }

                // Check if another supplier with same name exists
                var existingSupplier = await _context.Suppliers
                    .FirstOrDefaultAsync(s => s.SupplierID != id && s.Name.ToLower() == updateDto.Name.ToLower());

                if (existingSupplier != null)
                {
                    return BadRequest(new { message = $"כבר קיים ספק בשם {updateDto.Name}" });
                }

                supplier.Name = updateDto.Name;
                supplier.ContactPerson = updateDto.ContactPerson;
                supplier.Phone = updateDto.Phone;
                supplier.Email = updateDto.Email;
                supplier.ServiceType = updateDto.ServiceType;
                supplier.Priority = updateDto.Priority ?? supplier.Priority; // Keep existing if not provided

                await _context.SaveChangesAsync();

                return NoContent();
            }
            catch (Exception ex)
            {
                _loggerService.LogErrorAsync("SupplierController", "UpdateSupplier", ex, $"Supplier ID: {id}, Supplier Name: {updateDto?.Name}");
                return StatusCode(500, new { success = false, message = "אירעה שגיאה בשרת. אנא נסה שוב." });
            }
        }

        // DELETE: api/Supplier/5
        [Authorize(Policy = "AdminOnly")] // vaad-admin only
        [HttpDelete("{id}")]
        public async Task<IActionResult> DeleteSupplier(int id)
        {
            try
            {
                var supplier = await _context.Suppliers.FindAsync(id);
                if (supplier == null)
                {
                    return NotFound(new { message = "הספק לא נמצא" });
                }

                // Check if supplier has associated expenses
                var hasExpenses = await _context.Expenses.AnyAsync(e => e.SupplierID == id);
                if (hasExpenses)
                {
                    return BadRequest(new { message = "אי אפשר למחוק ספק שמקושרות אליו הוצאות" });
                }

                _context.Suppliers.Remove(supplier);
                await _context.SaveChangesAsync();

                return NoContent();
            }
            catch (Exception ex)
            {
                _loggerService.LogErrorAsync("SupplierController", "DeleteSupplier", ex, $"Supplier ID: {id}");
                return StatusCode(500, new { success = false, message = "אירעה שגיאה בשרת. אנא נסה שוב." });
            }
        }

        // GET: api/Supplier/all
        [HttpGet("all")]
        public async Task<ActionResult<IEnumerable<SupplierDTO>>> GetAllSuppliers()
        {
            try
            {
                var suppliers = await _context.Suppliers
                    .OrderBy(s => s.Priority) // Order by priority first (lower numbers first)
                    .ThenBy(s => s.Name) // Then by name
                    .Select(s => new SupplierDTO
                    {
                        SupplierID = s.SupplierID,
                        Name = s.Name,
                        ContactPerson = s.ContactPerson,
                        Phone = s.Phone,
                        Email = s.Email,
                        ServiceType = s.ServiceType,
                        Priority = s.Priority
                    })
                    .ToListAsync();

                return Ok(suppliers);
            }
            catch (Exception ex)
            {
                _loggerService.LogErrorAsync("SupplierController", "GetAllSuppliers", ex);
                return StatusCode(500, new { success = false, message = "אירעה שגיאה בשרת. אנא נסה שוב." });
            }
        }

        // GET: api/Supplier/service-types
        [HttpGet("service-types")]
        public async Task<ActionResult<IEnumerable<string>>> GetServiceTypes()
        {
            try
            {
                var serviceTypes = await _context.Suppliers
                    .Where(s => !string.IsNullOrEmpty(s.ServiceType))
                    .Select(s => s.ServiceType)
                    .Distinct()
                    .OrderBy(st => st)
                    .ToListAsync();

                return Ok(serviceTypes);
            }
            catch (Exception ex)
            {
                _loggerService.LogErrorAsync("SupplierController", "GetServiceTypes", ex);
                return StatusCode(500, new { success = false, message = "אירעה שגיאה בשרת. אנא נסה שוב." });
            }
        }
    }
}

// Updated DTOs with Priority support
namespace Vaad_Api.ModelDTO
{
    public class SupplierDTO
    {
        public int SupplierID { get; set; }
        public string Name { get; set; }
        public string? ContactPerson { get; set; }
        public string? Phone { get; set; }
        public string? Email { get; set; }
        public string? ServiceType { get; set; }
        public int Priority { get; set; } = 10;
    }

    public class SupplierCreateDTO
    {
        private string _name = "";

        [Required]
        [StringLength(200)]
        public string Name { get => _name; set => _name = value?.Trim()!; }

        [StringLength(200)]
        public string? ContactPerson { get; set; }

        [StringLength(20)]
        public string? Phone { get; set; }

        private string? _email;

        [EmailAddress]
        [StringLength(200)]
        public string? Email { get => _email; set => _email = string.IsNullOrWhiteSpace(value) ? null : value.Trim(); } // "" is not an invalid address

        [StringLength(100)]
        public string? ServiceType { get; set; }

        [Range(1, 99)]
        public int? Priority { get; set; } = 10;
    }

    public class PagedResult<T>
    {
        public List<T> Items { get; set; } = new List<T>();
        public int TotalCount { get; set; }
        public int Page { get; set; }
        public int PageSize { get; set; }
        public int TotalPages { get; set; }
        public bool HasNextPage { get; set; }
        public bool HasPreviousPage { get; set; }
    }

}