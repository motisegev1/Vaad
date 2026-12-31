using Vaad_Api.Middleware;
using Vaad_Api.Validation;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using System.ComponentModel.DataAnnotations;
using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using Vaad_Api.ModelDTO;
using Vaad_Api.Models;
using Vaad_Api.Services;
using VaadReact.Server.Data;
using VaadReact.Server.Models;

namespace Vaad_Api.Controllers
{

    [ApiController]
    [Route("api/[controller]")]
    public class BuildingController : Controller
    {
        private readonly IConfiguration _config;
        public ApplicationDbContext _context;
        private readonly ISubscriptionService _subscriptionService;
        private readonly ILoggerService _loggerService;
        private readonly IBuildingAccess _access;

        public BuildingController(IConfiguration config, ApplicationDbContext context,
            ISubscriptionService subscriptionService, ILoggerService loggerService, IBuildingAccess access)
        {
            _config = config;
            _context = context;
            _subscriptionService = subscriptionService;
            _loggerService = loggerService;
            _access = access;
        }

        /// <summary>
        /// Any active member of the building (whatever the role), or a system admin. For reads a member needs
        /// right after login (the building's own details / subscription state).
        /// </summary>
        private async Task<bool> IsMemberAsync(int buildingId)
        {
            if (_access.IsAdmin(User)) return true;
            if (_access.UserId(User) is not int userId) return false;
            return await _context.UserBuildings.AnyAsync(ub => ub.UserID == userId && ub.BuildingID == buildingId && ub.IsActive);
        }

        [Authorize]
        [HttpGet("{buildingId}")]
        public async Task<IActionResult> GetBuildingInfo(int buildingId)
        {
            try
            {
                if (!await IsMemberAsync(buildingId)) return _access.Forbidden();

                await _loggerService.LogInfoAsync("BuildingController", "GetBuildingInfo", 
                    $"Getting building info for BuildingID: {buildingId}");
                
                var building = await _context.Buildings
                    .FirstOrDefaultAsync(b => b.BuildingID == buildingId);

                if (building == null)
                {
                    await _loggerService.LogWarningAsync("BuildingController", "GetBuildingInfo", 
                        $"Building not found for BuildingID: {buildingId}");
                    return NotFound(new { success = false, message = "Building not found" });
                }

                return Ok(new
                {
                    success = true,
                    data = new
                    {
                        buildingId = building.BuildingID,
                        address = building.Address,
                        createDate = building.CreateDate, // Adjust field name based on your model
                        accountNumber = building.AccountNumber,
                        bankNumber = building.BankNumber,
                        bankName = building.BankName,
                        bankAccountName = building.BankAccountName     // Add other building properties as needed
                    }
                });
            }
            catch (Exception ex)
            {
                return StatusCode(500, new
                {
                    success = false,
                    message = "Error retrieving building information"
                });
            }
        }

        // Creates a building with no owner: system admins only. Users add their own building via add-for-user;
        // no client calls this (fetchBuilding.createBuilding is unused).
        [Authorize(Policy = "AdminOnly")]
        [HttpPost("create")]
        public async Task<IActionResult> Create([FromBody] BuildingDTO building)
        {
            try
            {
                var (city, address, addressNumber) = (building.City, building.Address, building.AddressNumber);
                if (InputRules.NewBuilding(ref city!, ref address!, ref addressNumber!, building.NumApartments, building.NumFloors) is string invalid)
                {
                    return BadRequest(new { success = false, message = invalid });
                }
                (building.City, building.Address, building.AddressNumber) = (city!, address!, addressNumber!);

                Building buildingTemp = new Building();

                buildingTemp.NumFloors = building.NumFloors;
                buildingTemp.Address = building.Address;
                buildingTemp.AddressNumber = building.AddressNumber;
                buildingTemp.City = building.City;
                buildingTemp.NumApartments = building.NumApartments;
                buildingTemp.ZipCode = building.ZipCode ?? "";
                // Bank account properties
                buildingTemp.AccountNumber = building.AccountNumber;
                buildingTemp.BankNumber = building.BankNumber;
                buildingTemp.BankName = building.BankName;
                buildingTemp.BankAccountName = building.BankAccountName;

                if (building.CreateDate.HasValue && InputRules.IsDate(building.CreateDate.Value))
                {
                    buildingTemp.CreateDate = building.CreateDate.Value;
                }
                else
                {
                    buildingTemp.CreateDate = DateTime.Now;
                }

                _context.Buildings.Add(buildingTemp);
                await _context.SaveChangesAsync();

                // **NEW: Automatically create subscription for the new building**
                try
                {
                    await _subscriptionService.CreateBuildingSubscription(buildingTemp.BuildingID);
                    Console.WriteLine($"Subscription created for new building {buildingTemp.BuildingID}");
                }
                catch (Exception subscriptionEx)
                {
                    Console.WriteLine($"Warning: Failed to create subscription for building {buildingTemp.BuildingID}: {subscriptionEx.Message}");
                    // Don't fail the building creation if subscription creation fails
                }

                return Ok();
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { success = false, message = "אירעה שגיאה בשרת. אנא נסה שוב." });
            }
        }

        // NEW: Create building for logged-in user (from Add Building button)
        [Authorize]
        [HttpPost("add-for-user"), OwnAccount]
        public async Task<IActionResult> AddBuildingForUser([FromBody] AddBuildingForUserDTO buildingData)
        {
            try
            {
                // Get user ID from JWT token
                var userIdClaim = User.FindFirst("userId")?.Value;
                if (string.IsNullOrEmpty(userIdClaim) || !int.TryParse(userIdClaim, out int userId))
                {
                    return Unauthorized(new { message = "משתמש לא מחובר" });
                }

                var (city, address, addressNumber) = (buildingData.City, buildingData.Address, buildingData.AddressNumber);
                if (InputRules.NewBuilding(ref city!, ref address!, ref addressNumber!, buildingData.NumApartments, buildingData.NumFloors) is string invalid)
                {
                    return BadRequest(new { message = invalid });
                }
                (buildingData.City, buildingData.Address, buildingData.AddressNumber) = (city!, address!, addressNumber!);

                // Check if building already exists
                var existingBuilding = await _context.Buildings.FirstOrDefaultAsync(b =>
                    b.City == buildingData.City &&
                    b.Address == buildingData.Address &&
                    b.AddressNumber == buildingData.AddressNumber);

                if (existingBuilding != null)
                {
                    var alreadyMember = await _context.UserBuildings.AnyAsync(ub =>
                        ub.UserID == userId && ub.BuildingID == existingBuilding.BuildingID && ub.IsActive);
                    if (alreadyMember)
                    {
                        return BadRequest(new { message = "אתה כבר משויך לבניין זה" });
                    }

                    // Never join an existing building (let alone as its manager) just by knowing its address:
                    // its manager / vaad must add you
                    return Conflict(new
                    {
                        message = "הבניין כבר רשום במערכת. כדי להצטרף אליו, בקש ממנהל הבניין או מחבר הוועד להוסיף אותך.",
                        buildingExists = true
                    });
                }

                // All or nothing: a building saved without its apartments / manager would block the next attempt
                var buildingId = await _context.Database.CreateExecutionStrategy().ExecuteAsync(async () =>
                {
                _context.ChangeTracker.Clear();
                await using var transaction = await _context.Database.BeginTransactionAsync();
                await _context.LockBuildingCreationAsync();
                // Again, now that no one else can add it at the same moment (double click, two members)
                if (await _context.Buildings.AnyAsync(b => b.City == buildingData.City && b.Address == buildingData.Address &&
                                                           b.AddressNumber == buildingData.AddressNumber)) return 0;

                // Create new building
                var building = new Building
                {
                    City = buildingData.City,
                    Address = buildingData.Address,
                    AddressNumber = buildingData.AddressNumber,
                    NumApartments = buildingData.NumApartments ?? 0,
                    NumFloors = buildingData.NumFloors ?? 0,
                    ZipCode = buildingData.ZipCode ?? "",
                    CreateDate = DateTime.Now
                };

                await _context.Buildings.AddAsync(building);
                await _context.SaveChangesAsync();

                // Create apartments for the new building
                if (building.NumApartments > 0)
                {
                    var apartments = new List<Apartment>();
                    for (int i = 1; i <= building.NumApartments; i++)
                    {
                        apartments.Add(new Apartment
                        {
                            BuildingID = building.BuildingID,
                            Number = i.ToString(),
                            Floor = 0,
                            VaadMonthly = 0,
                            ParkingNumber = ""
                        });
                    }
                    await _context.Apartments.AddRangeAsync(apartments);
                }

                // Create UserBuilding relationship
                var newUserBuilding = new UserBuilding
                {
                    UserID = userId,
                    BuildingID = building.BuildingID,
                    CreatedDate = DateTime.UtcNow,
                    IsActive = true,
                    IsManager = "כן",
                    IsVaad = "כן",
                    IsTenant = "לא"
                };

                await _context.UserBuildings.AddAsync(newUserBuilding);
                await _context.SaveChangesAsync();
                await transaction.CommitAsync();
                return building.BuildingID;
                });

                if (buildingId == 0)
                {
                    return Conflict(new { message = "הבניין כבר רשום במערכת. רענן את הדף ובדוק את רשימת הבניינים שלך.", buildingExists = true });
                }

                // Create subscription for the new building  
                var subscriptionCreated = await _subscriptionService.CreateBuildingSubscription(buildingId);
                if (!subscriptionCreated)
                {
                    // Log the error but don't fail the building creation
                    Console.WriteLine($"Warning: Failed to create subscription for building {buildingId}");
                }

                return Ok(new 
                { 
                    message = "הבניין נוצר בהצלחה! התקבל מנוי ניסיון ל-14 יום",
                    buildingId,
                    isNewBuilding = true
                });
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine(ex);
                return StatusCode(500, new { message = "שגיאה ביצירת הבניין" });
            }
        }

        [Authorize]
        [HttpGet("check-access/{buildingId}")]
        public async Task<IActionResult> CheckBuildingAccess(int buildingId)
        {
            try
            {
                if (!await IsMemberAsync(buildingId)) return _access.Forbidden();

                var hasAccess = await _subscriptionService.CheckBuildingAccess(buildingId);
                var subscription = await _subscriptionService.GetBuildingSubscription(buildingId);

                if (subscription == null)
                {
                    return Ok(new
                    {
                        success = true,
                        hasAccess = false,
                        message = "No subscription found for this building",
                        requiresSetup = true
                    });
                }

                string reason = "";
                if (!hasAccess)
                {
                    if (subscription.SubscriptionStatus == "Trial" && DateTime.Now > subscription.TrialEndDate)
                    {
                        reason = "Trial period expired";
                    }
                    else if (subscription.SubscriptionStatus == "Overdue")
                    {
                        reason = "Payment overdue";
                    }
                    else if (subscription.SubscriptionStatus == "Suspended")
                    {
                        reason = "Subscription suspended";
                    }
                    else
                    {
                        reason = "Subscription inactive";
                    }
                }

                return Ok(new
                {
                    success = true,
                    hasAccess = hasAccess,
                    reason = reason,
                    subscriptionStatus = subscription.SubscriptionStatus,
                    trialEndDate = subscription.TrialEndDate,
                    nextPaymentDue = subscription.NextPaymentDue
                });
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { success = false, message = "Error checking building access" });
            }
        }

        // Add endpoint to get building with subscription info
        [Authorize]
        [HttpGet("with-subscription/{buildingId}")]
        public async Task<IActionResult> GetBuildingWithSubscription(int buildingId)
        {
            try
            {
                if (!await IsMemberAsync(buildingId)) return _access.Forbidden();

                var building = await _context.Buildings
                    .FirstOrDefaultAsync(b => b.BuildingID == buildingId);

                if (building == null)
                {
                    return NotFound(new { success = false, message = "Building not found" });
                }

                var subscription = await _subscriptionService.GetBuildingSubscription(buildingId);
                var hasAccess = subscription != null ? await _subscriptionService.CheckBuildingAccess(buildingId) : false;

                var result = new
                {
                    success = true,
                    building = new
                    {
                        buildingId = building.BuildingID,
                        address = building.Address,
                        city = building.City,
                        addressNumber = building.AddressNumber,
                        numFloors = building.NumFloors,
                        numApartments = building.NumApartments,
                        createDate = building.CreateDate,
                        accountNumber = building.AccountNumber,
                        bankNumber = building.BankNumber,
                        bankName = building.BankName,
                        bankAccountName = building.BankAccountName
                    },
                    subscription = subscription != null ? new
                    {
                        subscriptionId = subscription.SubscriptionID,
                        status = subscription.SubscriptionStatus,
                        trialStartDate = subscription.TrialStartDate,
                        trialEndDate = subscription.TrialEndDate,
                        lastPaymentDate = subscription.LastPaymentDate,
                        nextPaymentDue = subscription.NextPaymentDue,
                        monthlyPrice = subscription.MonthlyPrice,
                        hasAccess = hasAccess,
                        daysRemaining = subscription.SubscriptionStatus == "Trial"
                            ? Math.Max(0, (subscription.TrialEndDate - DateTime.Now).Days)
                            : 0
                    } : null
                };

                return Ok(result);
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { success = false, message = "Error retrieving building information" });
            }
        }

        [Authorize]
        [HttpGet("get")]
        public async Task<ActionResult<BuildingDTO>> GetBuildingByUserId(int? userId) // Changed from BuildingDTO to Building
        {
            try
            {
                if (userId == null)
                {
                    return BadRequest("User ID cannot be null");
                }

                // Only the user himself or a system admin
                if (!_access.IsAdmin(User) && _access.UserId(User) != userId)
                {
                    return _access.Forbidden("אין לך הרשאה לצפות בבניין של משתמש זה");
                }

                var buildingUser = await _context.UserBuildings
                    .Where(x => x.UserID == userId && x.IsActive)
                    .FirstOrDefaultAsync();

                if (buildingUser == null)
                {
                    return NotFound($"User with ID {userId} has no associated building");
                }

                var building = await _context.Buildings
                    .FirstOrDefaultAsync(x => x.BuildingID == buildingUser.BuildingID);

                if (building == null)
                {
                    return NotFound("Building not found");
                }

                var buildingDTO = new BuildingDTO()
                {
                    BuildingID = building.BuildingID,
                    Address = building.Address,
                    City = building.City,
                    NumFloors = building.NumFloors,
                    AddressNumber = building.AddressNumber,
                    NumApartments = building.NumApartments,
                    AccountNumber = building.AccountNumber,
                    BankNumber = building.BankNumber,
                    BankName = building.BankName,
                    BankAccountName = building.BankAccountName
                };

                return Ok(buildingDTO);
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { success = false, message = "אירעה שגיאה בשרת. אנא נסה שוב." });
            }
        }

        [Authorize]
        [HttpGet("getBuildingById")]
        public async Task<ActionResult<BuildingDTO>> GetBuildingById(int? buildingId) // Changed from BuildingDTO to Building
        {
            try
            {
                if (buildingId == null)
                {
                    return BadRequest("User ID cannot be null");
                }

                if (!await IsMemberAsync(buildingId.Value)) return _access.Forbidden();

                var buildingUser = await _context.UserBuildings
                    .Where(x => x.BuildingID == buildingId)
                    .FirstOrDefaultAsync();

                if (buildingUser == null)
                {
                    return NotFound($"User with ID {buildingId} has no associated building");
                }

                var building = await _context.Buildings
                    .FirstOrDefaultAsync(x => x.BuildingID == buildingUser.BuildingID);

                if (building == null)
                {
                    return NotFound("Building not found");
                }

                var buildingDTO = new BuildingDTO()
                {
                    BuildingID = building.BuildingID,
                    Address = building.Address,
                    City = building.City,
                    NumFloors = building.NumFloors,
                    AddressNumber = building.AddressNumber,
                    NumApartments = building.NumApartments,
                    ZipCode = building.ZipCode,
                    CreateDate = building.CreateDate,
                    AccountNumber = building.AccountNumber,
                    BankNumber = building.BankNumber,
                    BankName = building.BankName,
                    BankAccountName = building.BankAccountName
                };

                return Ok(buildingDTO);
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { success = false, message = "אירעה שגיאה בשרת. אנא נסה שוב." });
            }
        }

        // UPDATED: Only return buildings where user has IsVaad = "כן" OR IsManager = "כן"
        [Authorize]
        [HttpGet("getUserBuildings/{userId}")]
        public async Task<ActionResult<IEnumerable<BuildingDTO>>> GetUserBuildings(int userId)
        {
            try
            {
                if (userId <= 0)
                {
                    return BadRequest("User ID must be greater than 0");
                }

                // Buildings incl. bank details: only the user himself or a system admin
                var isAdmin = User.FindFirst("isAdmin")?.Value == "true";
                if (!isAdmin && (!int.TryParse(User.FindFirst("userId")?.Value, out var callerId) || callerId != userId))
                {
                    return StatusCode(403, new { message = "אין לך הרשאה לצפות בבניינים של משתמש זה" });
                }

                var userBuildings = await _context.UserBuildings
                    .Where(ub => ub.UserID == userId &&
                                ub.IsActive &&
                                (ub.IsVaad == "כן" || ub.IsManager == "כן")) // FILTER BY PERMISSIONS
                    .Include(ub => ub.Building)
                    .Select(ub => new BuildingDTO
                    {
                        BuildingID = ub.Building.BuildingID,
                        Address = ub.Building.Address,
                        City = ub.Building.City,
                        NumFloors = ub.Building.NumFloors,
                        AddressNumber = ub.Building.AddressNumber,
                        NumApartments = ub.Building.NumApartments,
                        ZipCode = ub.Building.ZipCode,
                        CreateDate = ub.Building.CreateDate,
                        AccountNumber = ub.Building.AccountNumber,
                        BankNumber = ub.Building.BankNumber,
                        BankName = ub.Building.BankName,
                        BankAccountName = ub.Building.BankAccountName,
                        // Include user's roles for this building
                        UserRoles = new
                        {
                            IsVaad = ub.IsVaad,
                            IsManager = ub.IsManager,
                            IsTenant = ub.IsTenant,
                            ViewOnly = ub.ViewOnly
                        }
                    })
                    .ToListAsync();

                if (!userBuildings.Any())
                {
                    return Ok(new List<BuildingDTO>()); // Return empty list instead of NotFound
                }

                return Ok(userBuildings);
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { success = false, message = "אירעה שגיאה בשרת. אנא נסה שוב." });
            }
        }

        // Every building in the system (with bank details): system admins only
        // (vaad-admin, and the client's admin "בחר בניין לכניסה").
        [Authorize(Policy = "AdminOnly")]
        [HttpGet("admin/buildings")]
        public async Task<ActionResult<PagedResult<BuildingDTO>>> GetBuildingsForAdmin(
            [FromQuery] int page = 1,
            [FromQuery] int pageSize = 10,
            [FromQuery] string? search = null)
        {
            try
            {
                page = Math.Max(1, page);
                pageSize = Math.Clamp(pageSize, 1, 1000);
                var query = _context.Buildings.AsQueryable();

                // Apply search filter
                if (!string.IsNullOrEmpty(search))
                {
                    search = search.ToLower();
                    query = query.Where(b =>
                        b.Address.ToLower().Contains(search) ||
                        b.City.ToLower().Contains(search) ||
                        b.AddressNumber.ToString().Contains(search)
                    );
                }

                var totalCount = await query.CountAsync();
                var totalPages = (int)Math.Ceiling((double)totalCount / pageSize);

                var buildings = await query
                    .OrderBy(b => b.City)
                    .ThenBy(b => b.Address)
                    .ThenBy(b => b.AddressNumber)
                    .Skip((page - 1) * pageSize)
                    .Take(pageSize)
                    .Select(b => new BuildingDTO
                    {
                        BuildingID = b.BuildingID,
                        Address = b.Address,
                        City = b.City,
                        NumFloors = b.NumFloors,
                        AddressNumber = b.AddressNumber,
                        NumApartments = b.NumApartments,
                        ZipCode = b.ZipCode,
                        CreateDate = b.CreateDate,
                        AccountNumber = b.AccountNumber,
                        BankNumber = b.BankNumber,
                        BankName = b.BankName,
                        BankAccountName = b.BankAccountName
                    })
                    .ToListAsync();

                var result = new PagedResult<BuildingDTO>
                {
                    Items = buildings,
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
                return StatusCode(500, new { success = false, message = "אירעה שגיאה בשרת. אנא נסה שוב." });
            }
        }

        // Adds apartments until the building has as many as are registered (and paid for), using the first free numbers.
        // Never removes any. The caller saves.
        private async Task AddMissingApartmentsAsync(Building building)
        {
            var numbers = await _context.Apartments
                .Where(a => a.BuildingID == building.BuildingID)
                .Select(a => a.Number)
                .ToListAsync();
            var taken = numbers.Select(n => n?.Trim()).ToHashSet();
            var missing = building.NumApartments - numbers.Count;
            for (var i = 1; missing > 0; i++)
            {
                if (taken.Contains(i.ToString())) continue;
                _context.Apartments.Add(new Apartment { BuildingID = building.BuildingID, Number = i.ToString(), Floor = 0, VaadMonthly = 0, ParkingNumber = "" });
                missing--;
            }
        }

        // NEW: Update building for admin
        [Authorize]
        [HttpPut("admin/buildings/{id}")]
        public async Task<IActionResult> UpdateBuilding(int id, [FromBody] BuildingUpdateDTO updateDto)
        {
            try
            {
                // Only a system admin, or an active vaad member / manager of this building (bank details are here)
                if (!await _access.CanManageAsync(User, id))
                {
                    return _access.Forbidden("רק ועד הבית או מנהל הבניין יכולים לעדכן את פרטי הבניין");
                }

                var building = await _context.Buildings.FindAsync(id);
                if (building == null)
                {
                    return NotFound(new { success = false, message = "הבניין לא נמצא" });
                }

                if (InputRules.ApartmentsChange(building.NumApartments, updateDto.NumApartments) is string invalid)
                {
                    return BadRequest(new { success = false, message = invalid });
                }
                // The subscription price follows the apartment count: a vaad may only raise it
                if (updateDto.NumApartments < building.NumApartments && !_access.IsAdmin(User))
                {
                    return BadRequest(new { success = false, message = $"אי אפשר להקטין את מספר הדירות (רשומות {building.NumApartments}). לשינוי יש לפנות לתמיכה." });
                }

                // Update building properties
                building.Address = updateDto.Address.Trim();
                building.City = updateDto.City.Trim();
                building.AddressNumber = updateDto.AddressNumber.Trim();
                building.NumFloors = updateDto.NumFloors;
                building.NumApartments = updateDto.NumApartments;
                building.ZipCode = updateDto.ZipCode?.Trim() ?? "0";
                if (updateDto.CreateDate is DateTime createDate && InputRules.IsDate(createDate)) building.CreateDate = createDate; // else unchanged
                // Update bank account properties
                building.AccountNumber = updateDto.AccountNumber;
                building.BankNumber = updateDto.BankNumber;
                building.BankName = updateDto.BankName;
                building.BankAccountName = updateDto.BankAccountName;

                await AddMissingApartmentsAsync(building);
                await _context.SaveChangesAsync();

                return NoContent();
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { success = false, message = "אירעה שגיאה בשרת. אנא נסה שוב." });
            }
        }
    }
}

// Add this DTO to your ModelDTO namespace
namespace Vaad_Api.ModelDTO
{
    public class BuildingUpdateDTO
    {
        [Required]
        [StringLength(200)]
        public string Address { get; set; }
        public DateTime? CreateDate { get; set; }

        [Required]
        [StringLength(100)]
        public string City { get; set; }

        // Text: "12א" is a valid house number. A JSON number is accepted too.
        [Required]
        [StringLength(10)]
        public string AddressNumber { get; set; }

        // 0 = not known (optional at registration)
        [Range(0, 200)]
        public int NumFloors { get; set; }

        [Required]
        [Range(1, 1000)]
        public int NumApartments { get; set; }

        [StringLength(10)]
        public string? ZipCode { get; set; }

        // Bank Account Properties
        [StringLength(20)]
        public string? AccountNumber { get; set; }
        [StringLength(3)]
        public string? BankNumber { get; set; }
        [StringLength(100)]
        public string? BankName { get; set; }
        [StringLength(100)]
        public string? BankAccountName { get; set; }
    }

    // DTO for adding building by logged-in user
    public class AddBuildingForUserDTO
    {
        [Required]
        public string City { get; set; }
        
        [Required]
        public string Address { get; set; }
        
        [Required]
        public string AddressNumber { get; set; }
        
        public int? NumApartments { get; set; }
        public int? NumFloors { get; set; }
        public string? ZipCode { get; set; }
    }
}