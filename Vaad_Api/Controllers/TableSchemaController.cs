using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Vaad_Api.Services;
using VaadReact.Server.Data;

namespace Vaad_Api.Controllers
{
    [ApiController]
    [Route("api/[controller]")]
    public class TableSchemaController : ControllerBase
    {
        private readonly ApplicationDbContext _context;
        private readonly ILoggerService _loggerService;

        public TableSchemaController(ApplicationDbContext context, ILoggerService loggerService)
        {
            _context = context;
            _loggerService = loggerService;
        }

        /// <summary>
        /// Get related tables and their columns for a specific table
        /// Returns only tables that have a relationship with the specified table
        /// </summary>
        // TODO: Re-enable [Authorize] after testing
        // [Authorize]
        [HttpGet("GetRelatedTablesSchema/{tableName}")]
        public async Task<ActionResult<object>> GetRelatedTablesSchema(string tableName)
        {
            try
            {
                await _loggerService.LogInfoAsync("TableSchemaController", "GetRelatedTablesSchema", $"Getting related tables schema for: {tableName}");

                var relatedTables = GetRelatedTablesForTable(tableName);

                if (relatedTables == null || !relatedTables.Any())
                {
                    await _loggerService.LogWarningAsync("TableSchemaController", "GetRelatedTablesSchema", $"No related tables found for: {tableName}");
                    return NotFound(new { message = $"No related tables found for table: {tableName}" });
                }

                await _loggerService.LogInfoAsync("TableSchemaController", "GetRelatedTablesSchema", $"Returning {relatedTables.Count()} related tables for {tableName}");
                return Ok(new { tables = relatedTables });
            }
            catch (Exception ex)
            {
                await _loggerService.LogErrorAsync("TableSchemaController", "GetRelatedTablesSchema", ex, $"TableName: {tableName}");
                return StatusCode(500, new { message = "Internal server error occurred while getting table schema." });
            }
        }

        /// <summary>
        /// Get all available tables in the database
        /// </summary>
        // TODO: Re-enable [Authorize] after testing
        // [Authorize]
        [HttpGet("GetAllTables")]
        public async Task<ActionResult<object>> GetAllTables()
        {
            try
            {
                await _loggerService.LogInfoAsync("TableSchemaController", "GetAllTables", "Getting all available tables");

                var allTables = new List<object>
                {
                    new { TableName = "Users", DisplayName = "משתמשים" },
                    new { TableName = "Apartments", DisplayName = "דירות" },
                    new { TableName = "Buildings", DisplayName = "בניינים" },
                    new { TableName = "UserApartments", DisplayName = "משתמשים-דירות" },
                    new { TableName = "UserBuildings", DisplayName = "משתמשים-בניינים" },
                    new { TableName = "Announcements", DisplayName = "הודעות" },
                    new { TableName = "Events", DisplayName = "אירועים" },
                    new { TableName = "Expenses", DisplayName = "הוצאות" },
                    new { TableName = "BuildingPayments", DisplayName = "תשלומים" },
                    new { TableName = "ElectricVehicleConsumption", DisplayName = "צריכת רכב חשמלי" }
                };

                await _loggerService.LogInfoAsync("TableSchemaController", "GetAllTables", $"Returning {allTables.Count} tables");
                return Ok(new { tables = allTables });
            }
            catch (Exception ex)
            {
                await _loggerService.LogErrorAsync("TableSchemaController", "GetAllTables", ex, "");
                return StatusCode(500, new { message = "Internal server error occurred while getting tables." });
            }
        }

        /// <summary>
        /// Returns the related tables and columns for a given table
        /// This is based on EF navigation properties and relationships
        /// </summary>
        private IEnumerable<object> GetRelatedTablesForTable(string tableName)
        {
            switch (tableName.ToLower())
            {
                case "users":
                    return new List<object>
                    {
                        new
                        {
                            TableName = "UserApartments",
                            DisplayName = "דירות משתמש",
                            RelationshipType = "OneToMany",
                            Columns = new[]
                            {
                                new { Name = "TenantName", DisplayName = "שם דייר", Type = "string" },
                                new { Name = "TenantPhone", DisplayName = "טלפון דייר", Type = "string" },
                                new { Name = "RelationshipType", DisplayName = "סוג קשר", Type = "string" },
                                new { Name = "IsActive", DisplayName = "פעיל", Type = "bool" }
                            }
                        },
                        new
                        {
                            TableName = "UserBuildings",
                            DisplayName = "בניינים של משתמש",
                            RelationshipType = "OneToMany",
                            Columns = new[]
                            {
                                new { Name = "IsManager", DisplayName = "מנהל", Type = "string" },
                                new { Name = "IsVaad", DisplayName = "ועד", Type = "string" },
                                new { Name = "IsTenant", DisplayName = "דייר", Type = "string" },
                                new { Name = "IsActive", DisplayName = "פעיל", Type = "bool" }
                            }
                        },
                        new
                        {
                            TableName = "Apartment",
                            DisplayName = "דירה",
                            RelationshipType = "ManyToOne",
                            Columns = new[]
                            {
                                new { Name = "Number", DisplayName = "מספר דירה", Type = "string" },
                                new { Name = "Floor", DisplayName = "קומה", Type = "int" },
                                new { Name = "ParkingNumber", DisplayName = "מספר חניה", Type = "string" },
                                new { Name = "VaadMonthly", DisplayName = "ועד חודשי", Type = "int" },
                                new { Name = "ChargingStation", DisplayName = "עמדת טעינה", Type = "bool" }
                            }
                        },
                        new
                        {
                            TableName = "Building",
                            DisplayName = "בניין",
                            RelationshipType = "ManyToOne",
                            Columns = new[]
                            {
                                new { Name = "Address", DisplayName = "כתובת", Type = "string" },
                                new { Name = "AddressNumber", DisplayName = "מספר בית", Type = "string" },
                                new { Name = "City", DisplayName = "עיר", Type = "string" },
                                new { Name = "ZipCode", DisplayName = "מיקוד", Type = "string" },
                                new { Name = "NumFloors", DisplayName = "מספר קומות", Type = "int" },
                                new { Name = "NumApartments", DisplayName = "מספר דירות", Type = "int" },
                                new { Name = "BankName", DisplayName = "שם בנק", Type = "string" },
                                new { Name = "BankNumber", DisplayName = "מספר בנק", Type = "string" },
                                new { Name = "AccountNumber", DisplayName = "מספר חשבון", Type = "string" }
                            }
                        }
                    };

                case "apartments":
                    return new List<object>
                    {
                        new
                        {
                            TableName = "Building",
                            DisplayName = "בניין",
                            RelationshipType = "ManyToOne",
                            Columns = new[]
                            {
                                new { Name = "Address", DisplayName = "כתובת", Type = "string" },
                                new { Name = "City", DisplayName = "עיר", Type = "string" },
                                new { Name = "NumFloors", DisplayName = "מספר קומות", Type = "int" }
                            }
                        },
                        new
                        {
                            TableName = "UserApartments",
                            DisplayName = "דיירים בדירה",
                            RelationshipType = "OneToMany",
                            Columns = new[]
                            {
                                new { Name = "TenantName", DisplayName = "שם דייר", Type = "string" },
                                new { Name = "TenantPhone", DisplayName = "טלפון דייר", Type = "string" },
                                new { Name = "RelationshipType", DisplayName = "סוג קשר", Type = "string" }
                            }
                        }
                    };

                case "buildings":
                    return new List<object>
                    {
                        new
                        {
                            TableName = "Apartments",
                            DisplayName = "דירות",
                            RelationshipType = "OneToMany",
                            Columns = new[]
                            {
                                new { Name = "Number", DisplayName = "מספר דירה", Type = "string" },
                                new { Name = "Floor", DisplayName = "קומה", Type = "int" },
                                new { Name = "VaadMonthly", DisplayName = "ועד חודשי", Type = "int" }
                            }
                        },
                        new
                        {
                            TableName = "UserBuildings",
                            DisplayName = "משתמשים בבניין",
                            RelationshipType = "OneToMany",
                            Columns = new[]
                            {
                                new { Name = "IsManager", DisplayName = "מנהל", Type = "string" },
                                new { Name = "IsVaad", DisplayName = "ועד", Type = "string" }
                            }
                        }
                    };

                default:
                    return Enumerable.Empty<object>();
            }
        }
    }
}
