using Vaad_Api.Middleware;
using brevo_csharp.Model;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using System.Data;
using System.Numerics;
using System.Threading.Tasks;
using Vaad_Api.ModelDTO;
using Vaad_Api.Models;
using Vaad_Api.Services;
using Vaad_Api.Validation;
using VaadReact.Server.Data;
using VaadReact.Server.Models;

namespace Vaad_Api.Controllers
{
    [ApiController]
    [Route("api/[controller]")]
    public class UsersController : ControllerBase
    {
        public ApplicationDbContext _context;
        private readonly IPhoneNumberService _phoneNumberService;
        private readonly ILoggerService _loggerService;
        private readonly INationalIdService _nationalIdService;
        private readonly IBuildingAccess _access;
        
        public UsersController(ApplicationDbContext context, IPhoneNumberService phoneNumberService, ILoggerService loggerService,
            INationalIdService nationalIdService, IBuildingAccess access)
        {
            _context = context;
            _phoneNumberService = phoneNumberService;
            _loggerService = loggerService;
            _nationalIdService = nationalIdService;
            _access = access;
        }

        private const string UserForbiddenMessage = "אין לך הרשאה לצפות בפרטי משתמש זה";

        private bool IsAdminCaller => User.FindFirst("isAdmin")?.Value == "true";

        // True when the caller is a system admin, or an active manager / vaad member of at least one building the user
        // is active in (for reads about a user - his details, his delete dependencies).
        private async Task<bool> ManagesAnyUserBuildingAsync(int userId)
        {
            if (IsAdminCaller) return true;
            if (CurrentUserId is not int callerId) return false;
            var userBuildingIds = await _context.UserBuildings.Where(ub => ub.UserID == userId && ub.IsActive).Select(ub => ub.BuildingID)
                .Concat(_context.UserApartments.Where(ua => ua.UserID == userId && ua.IsActive && ua.BuildingID != null).Select(ua => ua.BuildingID!.Value))
                .Distinct()
                .ToListAsync();
            if (userBuildingIds.Count == 0) return false;
            var shared = await _context.UserBuildings
                .Where(ub => ub.UserID == callerId && ub.IsActive && (ub.IsManager == "כן" || ub.IsVaad == "כן") &&
                             userBuildingIds.Contains(ub.BuildingID))
                .Select(ub => ub.BuildingID)
                .Distinct()
                .ToListAsync();
            foreach (var id in shared)
            {
                if (!await SubscriptionLock.IsLockedForRequestAsync(HttpContext, id)) return true;
            }
            return false;
        }

        private const string InvalidNationalIdMessage = "מספר תעודת הזהות אינו תקין";
        private const string NationalIdNotConfiguredMessage = "לא ניתן לשמור תעודת זהות: חסרה הגדרה בשרת. אפשר לשמור בלי תעודת הזהות ולפנות לתמיכה";
        private const string StaffEmailRequiredMessage = "חבר ועד או מנהל חייב כתובת דוא\"ל לכניסה למערכת";

        // E-mail is optional for residents: null/whitespace becomes "" (the column is not nullable).
        private static string NormalizeEmail(string email) => (email ?? "").Trim();

        private int? CurrentUserId => int.TryParse(User.FindFirst("userId")?.Value, out var id) ? id : null;

        // True when the caller is a system admin, or an active manager / vaad member of the building.
        private async Task<bool> CanManageBuildingUsersAsync(int buildingId)
        {
            if (User.FindFirst("isAdmin")?.Value == "true") return true;
            if (CurrentUserId is not int userId) return false;
            if (await SubscriptionLock.IsLockedForRequestAsync(HttpContext, buildingId)) return false;
            var write = ViewOnlyMiddleware.IsWrite(HttpContext); // a view-only user may only read
            return await _context.UserBuildings.AnyAsync(ub => ub.UserID == userId && ub.BuildingID == buildingId && ub.IsActive &&
                                                              (ub.IsManager == "כן" || ub.IsVaad == "כן") &&
                                                              (!write || !ub.ViewOnly));
        }

        // Deleting a user touches every building he belongs to, so the caller must manage all of them
        // (a system admin may delete anyone). A user with no building at all can be deleted by an admin only.
        private async Task<bool> CanDeleteUserAsync(Users user)
        {
            if (User.FindFirst("isAdmin")?.Value == "true") return true;
            var buildingIds = user.UserBuildings.Where(ub => ub.IsActive).Select(ub => ub.BuildingID)
                .Concat(user.UserApartments.Where(ua => ua.IsActive && ua.BuildingID.HasValue).Select(ua => ua.BuildingID!.Value))
                .Distinct()
                .ToList();
            if (buildingIds.Count == 0) return false;
            foreach (var buildingId in buildingIds)
            {
                if (!await CanManageBuildingUsersAsync(buildingId)) return false;
            }
            return true;
        }

        // True when the caller (admin, or manager / vaad of EVERY building the user is active in) may change the
        // user's own account data - e-mail, password, national ID. A user in no building: allowOrphan decides.
        private async Task<bool> ManagesAllUserBuildingsAsync(int userId, bool allowOrphan)
        {
            if (User.FindFirst("isAdmin")?.Value == "true") return true;
            var buildingIds = await _context.UserBuildings.Where(ub => ub.UserID == userId && ub.IsActive).Select(ub => ub.BuildingID)
                .Concat(_context.UserApartments.Where(ua => ua.UserID == userId && ua.IsActive && ua.BuildingID != null).Select(ua => ua.BuildingID!.Value))
                .Distinct()
                .ToListAsync();
            if (buildingIds.Count == 0) return allowOrphan;
            foreach (var buildingId in buildingIds)
            {
                if (!await CanManageBuildingUsersAsync(buildingId)) return false;
            }
            return true;
        }

        private const string DeleteUserForbiddenMessage =
            "אין לך הרשאה למחוק משתמש זה. המשתמש משויך לבניין שאינו בניהולך - ניתן להסיר אותו מהבניין שלך בלבד";

        // Whose details are kept as the apartment's owner: an owner's own, or what was typed for a renter
        private static (string? Name, string? Phone) OwnerDetails(UserAddUpdateDTO u) =>
            u.RelationshipType == "שוכר" ? (u.OwnerName, u.OwnerPhone) : (u.FullName, u.Phone);

        private static bool SameName(string? a, string? b)
        {
            static string Clean(string? name) => string.Join(' ', (name ?? "").Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));
            return string.Equals(Clean(a), Clean(b), StringComparison.OrdinalIgnoreCase);
        }

        // The person who already has this e-mail or phone (a household may share a phone: the same name comes first).
        // A deleted user is found only when no active one is; he is not restored here.
        private async Task<(Users? User, string MatchedBy)> FindPersonAsync(string? email, string? phone, string? fullName)
        {
            var deletedUsers = _context.Users.IgnoreQueryFilters()
                .Where(u => EF.Property<bool>(u, ApplicationDbContext.IsDeletedProperty))
                .OrderByDescending(u => u.UserID);
            foreach (var users in new IQueryable<Users>[] { _context.Users.OrderBy(u => u.UserID), deletedUsers })
            {
                if (!string.IsNullOrWhiteSpace(email))
                {
                    var byEmail = await users.Where(u => u.Email == email).ToListAsync();
                    if (byEmail.Count > 0) return (byEmail.FirstOrDefault(u => SameName(u.FullName, fullName)) ?? byEmail[0], "email");
                }
                if (!string.IsNullOrWhiteSpace(phone) && phone != "000-0000000")
                {
                    var byPhone = await users.Where(u => u.Phone == phone).ToListAsync();
                    if (byPhone.Count > 0) return (byPhone.FirstOrDefault(u => SameName(u.FullName, fullName)) ?? byPhone[0], "phone");
                }
            }
            return (null, "");
        }

        // The e-mail / phone belongs to someone with another name. His name is told only to the building he belongs (or belonged) to.
        private async Task<(string Message, string? Name, string? Apartment)> DescribeExistingPersonAsync(Users person, string matchedBy, int? buildingId)
        {
            var what = matchedBy == "email" ? "כתובת הדוא\"ל" : "מספר הטלפון";
            var belongs = matchedBy == "email" ? "שייכת" : "שייך";
            var link = await _context.UserApartments.IgnoreQueryFilters()
                .Where(ua => ua.UserID == person.UserID && ua.BuildingID == buildingId)
                .OrderByDescending(ua => ua.IsActive).ThenByDescending(ua => ua.UserApartmentID)
                .Select(ua => new { ua.IsActive, ua.Apartment.Number })
                .FirstOrDefaultAsync();
            var inBuilding = link != null ||
                await _context.UserBuildings.IgnoreQueryFilters().AnyAsync(ub => ub.UserID == person.UserID && ub.BuildingID == buildingId);
            if (!inBuilding) return ($"{what} כבר {belongs} לאדם אחר במערכת", null, null);

            var apartment = link?.IsActive == true && !_context.IsSoftDeleted(person) ? link.Number : null;
            return ($"{what} כבר {belongs} ל{person.FullName}{(apartment != null ? $", דירה {apartment}" : "")}", person.FullName, apartment);
        }

        // One monthly fee per apartment: the apartment itself and everyone linked to it
        private async System.Threading.Tasks.Task SetApartmentFeeAsync(Apartment apartment, int? fee)
        {
            if (fee is not int amount) return; // not sent = unchanged
            apartment.VaadMonthly = amount;
            var links = await _context.UserApartments.Where(ua => ua.ApartmentID == apartment.ApartmentID && ua.IsActive).ToListAsync();
            foreach (var link in links) link.VaadMonthly = amount;
        }

        // Message for the user when a national ID was sent but cannot be saved, else null.
        // The permission of a manager / vaad member, after his roles were set: what was sent; not sent = unchanged, and a
        // role given now starts with full access. Whoever has no role has no permission to keep
        private static void ApplyViewOnly(UserBuilding link, bool wasStaff, bool? viewOnly)
        {
            var isStaff = link.IsManager == "כן" || link.IsVaad == "כן";
            link.ViewOnly = isStaff && (viewOnly ?? (wasStaff && link.ViewOnly));
        }

        private string? NationalIdError(UserAddUpdateDTO dto)
        {
            if (string.IsNullOrWhiteSpace(dto.NationalId)) return null;
            if (_nationalIdService.Normalize(dto.NationalId) == null) return InvalidNationalIdMessage;
            if (_nationalIdService.IsConfigured) return null;
            Console.Error.WriteLine("NationalId:Pepper is not configured - national IDs cannot be saved");
            return NationalIdNotConfiguredMessage;
        }

        // Hashes (or clears) the national ID on the entity and wipes the plain value from the DTO.
        // Returns true when the entity changed.
        private bool ApplyNationalId(Users user, UserAddUpdateDTO dto)
        {
            try
            {
                if (dto.ClearNationalId == true)
                {
                    user.NationalIdHash = null;
                    return true;
                }
                if (!string.IsNullOrWhiteSpace(dto.NationalId))
                {
                    user.NationalIdHash = _nationalIdService.Hash(dto.NationalId);
                    return true;
                }
                return false;
            }
            finally
            {
                dto.NationalId = null;
            }
        }

        [Authorize]
        [HttpPost("GetUserByEmail")]
        [ReadsOnly]
        public async Task<ActionResult<Users>> GetUserByEmail([FromBody] string email)
        {
            try
            {
                await _loggerService.LogInfoAsync("UsersController", "GetUserByEmail", $"Getting user by email: {email}");
                
                Users user = new Users();
                user = await _context.Users.FirstOrDefaultAsync(x => x.Email == email);
                // Only the user himself (or a system admin) - otherwise the endpoint would tell who is registered
                if (!IsAdminCaller && (user == null || user.UserID != CurrentUserId))
                {
                    return StatusCode(403, new { message = UserForbiddenMessage });
                }
                if (user != null)
                {
                    await _loggerService.LogInfoAsync("UsersController", "GetUserByEmail", $"User found for email: {email}");
                    return Ok(user);
                }
                else
                {
                    await _loggerService.LogWarningAsync("UsersController", "GetUserByEmail", $"User not found for email: {email}");
                    return NotFound(new { message = $"User with email: {email} not found." });
                }
            }
            catch (Exception ex)
            {
                await _loggerService.LogErrorAsync("UsersController", "GetUserByEmail", ex, $"Email: {email}");
                throw;
            }
        }

        [Authorize]
        [HttpPost("GetUserById")]
        [ReadsOnly]
        public async Task<ActionResult<Users>> GetUserById([FromBody] int userID)
        {
            try
            {
                await _loggerService.LogInfoAsync("UsersController", "GetUserById", $"Getting user by ID: {userID}");
                
                // The user himself, a system admin, or a manager / vaad member of one of the user's buildings
                if (CurrentUserId != userID && !await ManagesAnyUserBuildingAsync(userID))
                {
                    return StatusCode(403, new { message = UserForbiddenMessage });
                }

                Users user = new Users();
                user = await _context.Users.FirstOrDefaultAsync(x => x.UserID == userID);
                if (user != null)
                {
                    await _loggerService.LogInfoAsync("UsersController", "GetUserById", $"User found for ID: {userID}");
                    return Ok(user);
                }
                else
                {
                    await _loggerService.LogWarningAsync("UsersController", "GetUserById", $"User not found for ID: {userID}");
                    return NotFound(new { message = $"User with ID {userID} not found." });
                }
            }
            catch (Exception ex)
            {
                await _loggerService.LogErrorAsync("UsersController", "GetUserById", ex, $"UserID: {userID}");
                throw;
            }
        }

        //[Authorize(Policy = "ManagerOnly")]
        [Authorize]
        [HttpGet("GetUsers/{buildingId}")]
        public async Task<ActionResult<IEnumerable<object>>> GetUsers(int buildingId)
        {
            try
            {
                // Resident list (phones, e-mails) only for the building's managers / vaad members and admins
                if (!await CanManageBuildingUsersAsync(buildingId))
                {
                    return StatusCode(403, new { message = "אין לך הרשאה לצפות בדיירי בניין זה" });
                }

                var usersWithApartments = await _context.Users
                   .Include(u => u.UserApartments.Where(ua => ua.IsActive == true && ua.BuildingID == buildingId))
                       .ThenInclude(ua => ua.Apartment)
                   .Include(u => u.UserBuildings.Where(ub => ub.IsActive == true && ub.BuildingID == buildingId))
                   .Where(u => u.UserBuildings.Any(ub => ub.BuildingID == buildingId && ub.IsActive == true))
                   .Select(u => new
                   {
                       userID = u.UserID,
                       fullName = u.FullName,
                       email = u.Email,
                       phone = u.Phone,
                       hasNationalId = u.NationalIdHash != null, // only a flag, never the ID or its hash
                       // Get building-specific roles from UserBuildings table only
                       isVaad = u.UserBuildings
                           .Where(ub => ub.BuildingID == buildingId && ub.IsActive)
                           .Select(ub => ub.IsVaad)
                           .FirstOrDefault() ?? "לא",
                       isTenant = u.UserBuildings
                           .Where(ub => ub.BuildingID == buildingId && ub.IsActive)
                           .Select(ub => ub.IsTenant)
                           .FirstOrDefault() ?? "לא",
                       isManager = u.UserBuildings
                           .Where(ub => ub.BuildingID == buildingId && ub.IsActive)
                           .Select(ub => ub.IsManager)
                           .FirstOrDefault() ?? "לא",
                       viewOnly = u.UserBuildings
                           .Where(ub => ub.BuildingID == buildingId && ub.IsActive)
                           .Select(ub => ub.ViewOnly)
                           .FirstOrDefault(),
                       apartmentID = u.UserApartments
                           .Where(ua => ua.IsActive == true && ua.BuildingID == buildingId)
                           .Select(ua => ua.ApartmentID)
                           .FirstOrDefault(),
                       apartmentNumber = u.UserApartments
                           .Where(ua => ua.IsActive == true && ua.BuildingID == buildingId)
                           .Select(ua => ua.Apartment.Number)
                           .FirstOrDefault(),
                       floorNumber = u.UserApartments
                           .Where(ua => ua.IsActive == true && ua.BuildingID == buildingId)
                           .Select(ua => ua.Apartment.Floor)
                           .FirstOrDefault(),
                       relationshipType = u.UserApartments
                           .Where(ua => ua.IsActive == true && ua.BuildingID == buildingId)
                           .Select(ua => ua.RelationshipType)
                           .FirstOrDefault(),
                       // ADD THIS LINE - VaadMonthly from UserApartment
                       vaadMonthly = u.UserApartments
                           .Where(ua => ua.IsActive == true && ua.BuildingID == buildingId)
                           .Select(ua => ua.VaadMonthly)
                           .FirstOrDefault(),
                       // Added OwnerName and OwnerPhone properties
                       ownerName = u.UserApartments
                           .Where(ua => ua.IsActive == true && ua.BuildingID == buildingId)
                           .Select(ua => ua.OwnerName)
                           .FirstOrDefault(),
                       ownerPhone = u.UserApartments
                           .Where(ua => ua.IsActive == true && ua.BuildingID == buildingId)
                           .Select(ua => ua.OwnerPhone)
                           .FirstOrDefault(),
                       tenantName = u.UserApartments
                           .Where(ua => ua.IsActive == true && ua.BuildingID == buildingId)
                           .Select(ua => ua.TenantName)
                           .FirstOrDefault(),
                       tenantPhone = u.UserApartments
                           .Where(ua => ua.IsActive == true && ua.BuildingID == buildingId)
                           .Select(ua => ua.TenantPhone)
                           .FirstOrDefault(),
                       parkingNumber = u.UserApartments
                           .Where(ua => ua.IsActive == true && ua.BuildingID == buildingId)
                           .Select(ua => ua.Apartment.ParkingNumber)
                           .FirstOrDefault(),
                       chargingStation = u.UserApartments
                           .Where(ua => ua.IsActive == true && ua.BuildingID == buildingId)
                           .Select(ua => ua.Apartment.ChargingStation)
                           .FirstOrDefault(),
                       buildingID = buildingId,
                       userBuildingCreatedDate = u.UserBuildings
                           .Where(ub => ub.BuildingID == buildingId && ub.IsActive == true)
                           .Select(ub => ub.CreatedDate)
                           .FirstOrDefault(),
                       userBuildingEndDate = u.UserBuildings
                           .Where(ub => ub.BuildingID == buildingId && ub.IsActive == true)
                           .Select(ub => ub.EndDate)
                           .FirstOrDefault()
                   })
                   .ToListAsync();
                return Ok(usersWithApartments);
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine(ex);
                return NotFound(new { message = "UsersController GetUsers" });
            }
        }

        /// <summary>
        /// Get users with dynamically selected custom columns from related tables
        /// </summary>
        [Authorize]
        [HttpGet("GetUsersWithCustomColumns/{buildingId}")]
        public async Task<ActionResult<IEnumerable<object>>> GetUsersWithCustomColumns(int buildingId)
        {
            try
            {
                // Resident list (phones, e-mails, bank details) only for the building's managers / vaad members and admins
                if (!await CanManageBuildingUsersAsync(buildingId))
                {
                    return StatusCode(403, new { message = "אין לך הרשאה לצפות בדיירי בניין זה" });
                }

                await _loggerService.LogInfoAsync("UsersController", "GetUsersWithCustomColumns", $"Getting users with custom columns for building: {buildingId}");

                var usersWithData = await _context.Users
                   .Include(u => u.UserApartments.Where(ua => ua.IsActive == true && ua.BuildingID == buildingId))
                       .ThenInclude(ua => ua.Apartment)
                           .ThenInclude(a => a.Building)
                   .Include(u => u.UserBuildings.Where(ub => ub.IsActive == true && ub.BuildingID == buildingId))
                       .ThenInclude(ub => ub.Building)
                   .Where(u => u.UserBuildings.Any(ub => ub.BuildingID == buildingId && ub.IsActive == true))
                   .Select(u => new
                   {
                       // Base user fields
                       userID = u.UserID,
                       fullName = u.FullName,
                       email = u.Email,
                       phone = u.Phone,
                       hasNationalId = u.NationalIdHash != null, // only a flag, never the ID or its hash

                       // UserBuildings fields
                       isVaad = u.UserBuildings
                           .Where(ub => ub.BuildingID == buildingId && ub.IsActive)
                           .Select(ub => ub.IsVaad)
                           .FirstOrDefault() ?? "לא",
                       isTenant = u.UserBuildings
                           .Where(ub => ub.BuildingID == buildingId && ub.IsActive)
                           .Select(ub => ub.IsTenant)
                           .FirstOrDefault() ?? "לא",
                       isManager = u.UserBuildings
                           .Where(ub => ub.BuildingID == buildingId && ub.IsActive)
                           .Select(ub => ub.IsManager)
                           .FirstOrDefault() ?? "לא",
                       viewOnly = u.UserBuildings
                           .Where(ub => ub.BuildingID == buildingId && ub.IsActive)
                           .Select(ub => ub.ViewOnly)
                           .FirstOrDefault(),

                       // UserApartments fields
                       apartmentID = u.UserApartments
                           .Where(ua => ua.IsActive == true && ua.BuildingID == buildingId)
                           .Select(ua => ua.ApartmentID)
                           .FirstOrDefault(),
                       apartmentNumber = u.UserApartments
                           .Where(ua => ua.IsActive == true && ua.BuildingID == buildingId)
                           .Select(ua => ua.Apartment.Number)
                           .FirstOrDefault(),
                       floorNumber = u.UserApartments
                           .Where(ua => ua.IsActive == true && ua.BuildingID == buildingId)
                           .Select(ua => ua.Apartment.Floor)
                           .FirstOrDefault(),
                       relationshipType = u.UserApartments
                           .Where(ua => ua.IsActive == true && ua.BuildingID == buildingId)
                           .Select(ua => ua.RelationshipType)
                           .FirstOrDefault(),
                       vaadMonthly = u.UserApartments
                           .Where(ua => ua.IsActive == true && ua.BuildingID == buildingId)
                           .Select(ua => ua.VaadMonthly)
                           .FirstOrDefault(),
                       ownerName = u.UserApartments
                           .Where(ua => ua.IsActive == true && ua.BuildingID == buildingId)
                           .Select(ua => ua.OwnerName)
                           .FirstOrDefault(),
                       ownerPhone = u.UserApartments
                           .Where(ua => ua.IsActive == true && ua.BuildingID == buildingId)
                           .Select(ua => ua.OwnerPhone)
                           .FirstOrDefault(),
                       tenantName = u.UserApartments
                           .Where(ua => ua.IsActive == true && ua.BuildingID == buildingId)
                           .Select(ua => ua.TenantName)
                           .FirstOrDefault(),
                       tenantPhone = u.UserApartments
                           .Where(ua => ua.IsActive == true && ua.BuildingID == buildingId)
                           .Select(ua => ua.TenantPhone)
                           .FirstOrDefault(),

                       // Apartment fields (custom columns)
                       apartment_parkingNumber = u.UserApartments
                           .Where(ua => ua.IsActive == true && ua.BuildingID == buildingId)
                           .Select(ua => ua.Apartment.ParkingNumber)
                           .FirstOrDefault(),
                       apartment_chargingStation = u.UserApartments
                           .Where(ua => ua.IsActive == true && ua.BuildingID == buildingId)
                           .Select(ua => ua.Apartment.ChargingStation)
                           .FirstOrDefault(),
                       apartment_vaadMonthly = u.UserApartments
                           .Where(ua => ua.IsActive == true && ua.BuildingID == buildingId)
                           .Select(ua => ua.Apartment.VaadMonthly)
                           .FirstOrDefault(),
                       apartment_floor = u.UserApartments
                           .Where(ua => ua.IsActive == true && ua.BuildingID == buildingId)
                           .Select(ua => ua.Apartment.Floor)
                           .FirstOrDefault(),
                       apartment_number = u.UserApartments
                           .Where(ua => ua.IsActive == true && ua.BuildingID == buildingId)
                           .Select(ua => ua.Apartment.Number)
                           .FirstOrDefault(),

                       // Building fields (custom columns)
                       building_address = u.UserBuildings
                           .Where(ub => ub.BuildingID == buildingId && ub.IsActive)
                           .Select(ub => ub.Building.Address)
                           .FirstOrDefault(),
                       building_addressNumber = u.UserBuildings
                           .Where(ub => ub.BuildingID == buildingId && ub.IsActive)
                           .Select(ub => ub.Building.AddressNumber)
                           .FirstOrDefault(),
                       building_city = u.UserBuildings
                           .Where(ub => ub.BuildingID == buildingId && ub.IsActive)
                           .Select(ub => ub.Building.City)
                           .FirstOrDefault(),
                       building_zipCode = u.UserBuildings
                           .Where(ub => ub.BuildingID == buildingId && ub.IsActive)
                           .Select(ub => ub.Building.ZipCode)
                           .FirstOrDefault(),
                       building_numFloors = u.UserBuildings
                           .Where(ub => ub.BuildingID == buildingId && ub.IsActive)
                           .Select(ub => ub.Building.NumFloors)
                           .FirstOrDefault(),
                       building_numApartments = u.UserBuildings
                           .Where(ub => ub.BuildingID == buildingId && ub.IsActive)
                           .Select(ub => ub.Building.NumApartments)
                           .FirstOrDefault(),
                       building_bankName = u.UserBuildings
                           .Where(ub => ub.BuildingID == buildingId && ub.IsActive)
                           .Select(ub => ub.Building.BankName)
                           .FirstOrDefault(),
                       building_bankNumber = u.UserBuildings
                           .Where(ub => ub.BuildingID == buildingId && ub.IsActive)
                           .Select(ub => ub.Building.BankNumber)
                           .FirstOrDefault(),
                       building_accountNumber = u.UserBuildings
                           .Where(ub => ub.BuildingID == buildingId && ub.IsActive)
                           .Select(ub => ub.Building.AccountNumber)
                           .FirstOrDefault(),

                       // UserApartments relationship fields (custom columns)
                       userapartments_tenantName = u.UserApartments
                           .Where(ua => ua.IsActive == true && ua.BuildingID == buildingId)
                           .Select(ua => ua.TenantName)
                           .FirstOrDefault(),
                       userapartments_tenantPhone = u.UserApartments
                           .Where(ua => ua.IsActive == true && ua.BuildingID == buildingId)
                           .Select(ua => ua.TenantPhone)
                           .FirstOrDefault(),
                       userapartments_relationshipType = u.UserApartments
                           .Where(ua => ua.IsActive == true && ua.BuildingID == buildingId)
                           .Select(ua => ua.RelationshipType)
                           .FirstOrDefault(),
                       userapartments_isActive = u.UserApartments
                           .Where(ua => ua.IsActive == true && ua.BuildingID == buildingId)
                           .Select(ua => ua.IsActive)
                           .FirstOrDefault(),

                       // UserBuildings relationship fields (custom columns)
                       userbuildings_isManager = u.UserBuildings
                           .Where(ub => ub.BuildingID == buildingId && ub.IsActive)
                           .Select(ub => ub.IsManager)
                           .FirstOrDefault(),
                       userbuildings_isVaad = u.UserBuildings
                           .Where(ub => ub.BuildingID == buildingId && ub.IsActive)
                           .Select(ub => ub.IsVaad)
                           .FirstOrDefault(),
                       userbuildings_isTenant = u.UserBuildings
                           .Where(ub => ub.BuildingID == buildingId && ub.IsActive)
                           .Select(ub => ub.IsTenant)
                           .FirstOrDefault(),
                       userbuildings_isActive = u.UserBuildings
                           .Where(ub => ub.BuildingID == buildingId && ub.IsActive)
                           .Select(ub => ub.IsActive)
                           .FirstOrDefault(),

                       buildingID = buildingId,
                       userBuildingCreatedDate = u.UserBuildings
                           .Where(ub => ub.BuildingID == buildingId && ub.IsActive == true)
                           .Select(ub => ub.CreatedDate)
                           .FirstOrDefault(),
                       userBuildingEndDate = u.UserBuildings
                           .Where(ub => ub.BuildingID == buildingId && ub.IsActive == true)
                           .Select(ub => ub.EndDate)
                           .FirstOrDefault()
                   })
                   .ToListAsync();

                await _loggerService.LogInfoAsync("UsersController", "GetUsersWithCustomColumns", $"Returning {usersWithData.Count} users with custom columns");
                return Ok(usersWithData);
            }
            catch (Exception ex)
            {
                await _loggerService.LogErrorAsync("UsersController", "GetUsersWithCustomColumns", ex, $"BuildingID: {buildingId}");
                return StatusCode(500, new { message = "Internal server error occurred while getting users with custom columns" });
            }
        }

        [Authorize]
        [HttpGet("GetUsersByUserId")]
        public async Task<ActionResult<IEnumerable<Users>>> GetUsersByUserId(int userId)
        {
            try
            {
                // A user's building links (roles) - the user himself or a system admin
                if (CurrentUserId != userId && !IsAdminCaller)
                {
                    return StatusCode(403, new { message = UserForbiddenMessage });
                }

                var listUsers = await _context.UserBuildings.Where(x => x.UserID == userId).ToListAsync();
                return Ok(listUsers);
            }
            catch (Exception ex)
            {
                return NotFound(new { message = $"UsersController GetUsers: {ex} ." });
            }
        }

        [Authorize]
        [HttpPost("UpdateUser")]
        [OwnAccount] // his own profile; other users and roles need CanManageBuildingUsersAsync
        public async Task<ActionResult<object>> UpdateUser([FromBody] UserAddUpdateDTO _users)
        {
            try
            {
                if (_users == null || !_users.UserID.HasValue)
                {
                    return BadRequest(new { message = "נתוני המשתמש או מזהה המשתמש חסרים" });
                }

                if (NationalIdError(_users) is string nationalIdError)
                {
                    return BadRequest(new { message = nationalIdError });
                }

                var user = await _context.Users
                    .Include(u => u.UserApartments)
                    .Include(u => u.UserBuildings)
                    .FirstOrDefaultAsync(x => x.UserID == _users.UserID);

                if (user == null)
                {
                    return NotFound(new { message = "המשתמש לא נמצא במערכת" });
                }

                _users.FullName = (_users.FullName ?? user.FullName)?.Trim(); // not sent = unchanged
                if (string.IsNullOrEmpty(_users.FullName))
                {
                    return BadRequest(new { message = "שם מלא הוא שדה חובה" });
                }
                if (InputRules.Resident(_users, user.Email) is string invalid)
                {
                    return BadRequest(new { message = invalid });
                }

                // Who may change what:
                //   the user himself - own name, phone, e-mail, password, ID (never his roles or building/apartment links);
                //   a system admin, or an active manager / vaad member of BuildingId - users of that building incl. roles.
                var isAdmin = User.FindFirst("isAdmin")?.Value == "true";
                var isSelf = CurrentUserId == user.UserID;
                var canManageBuilding = _users.BuildingId.HasValue && await CanManageBuildingUsersAsync(_users.BuildingId.Value);
                if (!isSelf)
                {
                    var targetInBuilding = _users.BuildingId.HasValue &&
                        (user.UserBuildings.Any(ub => ub.BuildingID == _users.BuildingId) ||
                         user.UserApartments.Any(ua => ua.BuildingID == _users.BuildingId));
                    if (!canManageBuilding || (!isAdmin && !targetInBuilding))
                    {
                        return StatusCode(403, new { message = "אין לך הרשאה לעדכן משתמש זה" });
                    }
                }

                // As in UpdateUserManager: whoever edits stays an editor, so a building is never left without one
                if (isSelf && !isAdmin && canManageBuilding && _users.ViewOnly == true)
                {
                    return BadRequest(new { message = "אי אפשר לשנות את ההרשאה של עצמך לצפייה בלבד" });
                }

                // E-mail is optional for residents; an empty one never clashes with another user
                _users.Email = NormalizeEmail(_users.Email);
                if (_users.Email.Length > 0)
                {
                    var existingUserWithEmail = await _context.Users
                        .FirstOrDefaultAsync(u => u.Email == _users.Email && u.UserID != _users.UserID);

                    if (existingUserWithEmail != null)
                    {
                        return BadRequest(new { message = "כתובת דוא\"ל זו כבר קיימת במערכת" });
                    }
                }
                else
                {
                    // Managers and vaad members log in with their e-mail, so they must keep one
                    bool Yes(string v) => v == "כן";
                    var rolesChangeHere = canManageBuilding && _users.BuildingId.HasValue;
                    var staffHere = rolesChangeHere &&
                        (Yes(_users.IsManager) || Yes(_users.IsVaad) ||
                         user.UserBuildings.Any(ub => ub.IsActive && ub.BuildingID == _users.BuildingId &&
                             ((_users.IsManager == null && Yes(ub.IsManager)) || (_users.IsVaad == null && Yes(ub.IsVaad)))));
                    var staffElsewhere = user.UserBuildings.Any(ub => ub.IsActive &&
                        (!rolesChangeHere || ub.BuildingID != _users.BuildingId) &&
                        (Yes(ub.IsManager) || Yes(ub.IsVaad)));
                    if (staffHere || staffElsewhere)
                    {
                        return BadRequest(new { message = StaffEmailRequiredMessage });
                    }
                }

                if (!string.IsNullOrEmpty(_users.Phone) && _users.Phone != "000-0000000")
                {
                    _users.Phone = SafeCleanPhoneNumber(_users.Phone);
                }
                else if (string.IsNullOrEmpty(_users.Phone))
                {
                    // Provide default phone if none provided to avoid null constraint violation
                    _users.Phone = "000-0000000";
                }

                // Update basic user information (Users table no longer has role properties)
                user.Email = _users.Email;
                user.FullName = _users.FullName;
                user.Phone = _users.Phone;
                ApplyNationalId(user, _users);

                if (!string.IsNullOrEmpty(_users.PasswordHash))
                {
                    user.PasswordHash = BCrypt.Net.BCrypt.HashPassword(_users.PasswordHash);
                }

                // Update building-specific roles in UserBuildings table (managers / vaad / admin only - not from the profile)
                if (_users.BuildingId.HasValue && canManageBuilding)
                {
                    var userBuildingRelation = await _context.UserBuildings
                        .FirstOrDefaultAsync(ub => ub.UserID == user.UserID &&
                                                 ub.BuildingID == _users.BuildingId &&
                                                 ub.IsActive == true);

                    if (userBuildingRelation != null)
                    {
                        // Update building-specific roles (a role that was not sent keeps its value)
                        var wasStaff = userBuildingRelation.IsManager == "כן" || userBuildingRelation.IsVaad == "כן";
                        userBuildingRelation.IsManager = _users.IsManager ?? userBuildingRelation.IsManager;
                        userBuildingRelation.IsVaad = _users.IsVaad ?? userBuildingRelation.IsVaad;
                        userBuildingRelation.IsTenant = _users.IsTenant ?? userBuildingRelation.IsTenant;
                        ApplyViewOnly(userBuildingRelation, wasStaff, _users.ViewOnly);
                        _context.UserBuildings.Update(userBuildingRelation);
                    }
                    else
                    {
                        // Create new UserBuilding relationship if it doesn't exist
                        var newUserBuilding = new UserBuilding
                        {
                            UserID = user.UserID,
                            BuildingID = _users.BuildingId.Value,
                            CreatedDate = DateTime.UtcNow,
                            IsActive = true,
                            IsManager = _users.IsManager ?? "לא",
                            IsVaad = _users.IsVaad ?? "לא",
                            IsTenant = _users.IsTenant ?? "לא"
                        };
                        ApplyViewOnly(newUserBuilding, false, _users.ViewOnly);
                        await _context.UserBuildings.AddAsync(newUserBuilding);
                    }
                }

                string apartmentNumber = null;
                int? apartmentId = null;
                string ownerName = null;
                string ownerPhone = null;
                string tenantName = null;
                string tenantPhone = null;

                // Handle apartment relationships (managers / vaad / admin only)
                if (_users.ApartmentID.HasValue && _users.BuildingId.HasValue && canManageBuilding)
                {
                    var targetBuilding = await _context.Buildings.FirstOrDefaultAsync(x => x.BuildingID == _users.BuildingId);
                    if (targetBuilding == null)
                    {
                        return BadRequest(new { message = "הבניין לא נמצא במערכת" });
                    }

                    var newApartment = await _context.Apartments
                        .FirstOrDefaultAsync(x => x.ApartmentID == _users.ApartmentID && x.BuildingID == _users.BuildingId);

                    if (newApartment == null)
                    {
                        return BadRequest(new { message = "הדירה שנבחרה לא נמצאה בבניין הספציפי" });
                    }

                    // A user with several apartments: the one being edited, not just the first
                    var existingApartmentRelation = await _context.UserApartments
                        .OrderByDescending(ua => ua.ApartmentID == _users.ApartmentID)
                        .FirstOrDefaultAsync(ua => ua.UserID == user.UserID &&
                                                 ua.BuildingID == _users.BuildingId &&
                                                 ua.IsActive == true);

                    if (existingApartmentRelation != null)
                    {
                        if (existingApartmentRelation.ApartmentID != _users.ApartmentID)
                        {
                            existingApartmentRelation.ApartmentID = _users.ApartmentID.Value;
                        }

                        existingApartmentRelation.RelationshipType = _users.RelationshipType == "שוכר" ? "שוכר" : "בעלים";
                        existingApartmentRelation.VaadMonthly = _users.VaadMonthly ?? existingApartmentRelation.VaadMonthly;
                        // Update OwnerName and OwnerPhone
                        (existingApartmentRelation.OwnerName, existingApartmentRelation.OwnerPhone) = OwnerDetails(_users);
                        existingApartmentRelation.TenantName = _users.FullName;
                        existingApartmentRelation.TenantPhone = _users.Phone;
                        _context.UserApartments.Update(existingApartmentRelation);

                        ownerName = existingApartmentRelation.OwnerName;
                        ownerPhone = existingApartmentRelation.OwnerPhone;
                        tenantName = existingApartmentRelation.TenantName;
                        tenantPhone = existingApartmentRelation.TenantPhone;
                    }
                    else
                    {
                        var newUserApartment = new UserApartment
                        {
                            UserID = user.UserID,
                            ApartmentID = _users.ApartmentID.Value,
                            RelationshipType = _users.RelationshipType == "שוכר" ? "שוכר" : "בעלים",
                            BuildingID = _users.BuildingId.Value,
                            StartDate = DateTime.Now,
                            IsActive = true,
                            VaadMonthly = _users.VaadMonthly,
                            // Add OwnerName and OwnerPhone
                            OwnerName = OwnerDetails(_users).Name,
                            OwnerPhone = OwnerDetails(_users).Phone,
                            TenantName = _users.FullName,
                            TenantPhone = _users.Phone
                        };
                        _context.UserApartments.Add(newUserApartment);

                        ownerName = newUserApartment.OwnerName;
                        ownerPhone = newUserApartment.OwnerPhone;
                        tenantName = newUserApartment.TenantName;
                        tenantPhone = newUserApartment.TenantPhone;
                    }

                    if (_users.FloorNumber.HasValue)
                    {
                        newApartment.Floor = (int)_users.FloorNumber;
                    }
                    await SetApartmentFeeAsync(newApartment, _users.VaadMonthly);

                    // Parking and charging station: not sent = unchanged, "" clears the parking
                    newApartment.ParkingNumber = _users.ParkingNumber ?? newApartment.ParkingNumber;
                    newApartment.ChargingStation = _users.ChargingStation ?? newApartment.ChargingStation;
                    _context.Update(newApartment);

                    apartmentNumber = newApartment.Number;
                    apartmentId = newApartment.ApartmentID;
                }

                if (user.Email == null)
                {
                    user.Email = "";
                }

                _context.Update(user);
                await _context.SaveChangesAsync();

                // Get building-specific roles for response
                var buildingRoles = await _context.UserBuildings
                    .Where(ub => ub.UserID == user.UserID && ub.BuildingID == _users.BuildingId && ub.IsActive)
                    .FirstOrDefaultAsync();

                var userBuildings = await _context.UserBuildings
                    .Where(ub => ub.UserID == user.UserID && ub.IsActive == true)
                    .Include(ub => ub.Building)
                    .Select(ub => new
                    {
                        BuildingID = ub.BuildingID,
                        BuildingName = ub.Building.Address ?? "ללא שם"
                    })
                    .ToListAsync();

                var response = new
                {
                    UserID = user.UserID,
                    FullName = user.FullName,
                    Email = user.Email,
                    Phone = user.Phone,
                    // Return building-specific roles
                    IsVaad = buildingRoles?.IsVaad ?? "לא",
                    IsTenant = buildingRoles?.IsTenant ?? "לא",
                    IsManager = buildingRoles?.IsManager ?? "לא",
                    RelationshipType = _users.RelationshipType,
                    ApartmentNumber = apartmentNumber ?? "לא צוין",
                    ApartmentID = apartmentId,
                    BuildingId = _users.BuildingId,
                    UserBuildings = userBuildings,
                    FloorNumber = _users.FloorNumber,
                    // Add OwnerName and OwnerPhone to response
                    OwnerName = ownerName,
                    OwnerPhone = ownerPhone,
                    TenantName = tenantName,
                    TenantPhone = tenantPhone,
                    ParkingNumber = _users.ParkingNumber,
                    ChargingStation = _users.ChargingStation
                };

                return Ok(response);
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine(ex);
                return BadRequest(new { message = "שגיאה בעדכון המשתמש. אנא נסה שוב." });
            }
        }

        [Authorize(Policy = "ManagerOnly")]
        [HttpPost("AddUserManager")]
        public async Task<ActionResult<object>> AddUserManager([FromBody] UserBuildingOnlyDTO _user)
        {
            try
            {
                _user.Email = _user.Email?.Trim();
                _user.FullName = _user.FullName?.Trim();
                if (string.IsNullOrEmpty(_user.Email) || string.IsNullOrEmpty(_user.FullName) ||
                    string.IsNullOrWhiteSpace(_user.Phone) || !_user.BuildingId.HasValue)
                {
                    return BadRequest(new { message = "חסרים נתונים חובה (שם מלא, אימייל, טלפון, מזהה בניין)" });
                }
                if (!InputRules.IsEmail(_user.Email))
                {
                    return BadRequest(new { message = "כתובת המייל אינה תקינה" });
                }

                if (!await CanManageBuildingUsersAsync(_user.BuildingId.Value))
                {
                    return StatusCode(403, new { message = "אין לך הרשאה לנהל משתמשים בבניין זה" });
                }

                // Clean phone number if provided
                if (!string.IsNullOrEmpty(_user.Phone) && _user.Phone != "000-0000000")
                {
                    _user.Phone = SafeCleanPhoneNumber(_user.Phone);
                }
                else if (string.IsNullOrEmpty(_user.Phone))
                {
                    _user.Phone = "000-0000000";
                }

                // Check if building exists
                var building = await _context.Buildings
                    .FirstOrDefaultAsync(x => x.BuildingID == _user.BuildingId);
                if (building == null)
                {
                    return BadRequest(new { message = "הבניין שצוין לא נמצא" });
                }

                // Same e-mail = same login, so the same person. Only the phone matches: it may be someone else of the same
                // household, and he would get access to the building - so the form asks who it is and sends again
                var (existingUser, matchedBy) = await FindPersonAsync(_user.Email, _user.Phone, _user.FullName);
                if (existingUser != null && matchedBy == "phone")
                {
                    if (_user.ExistingPerson == "new")
                    {
                        existingUser = await _context.ReviveDeletedUserAsync(_user.Email, null); // his own deleted account, if any
                    }
                    else if (_user.ExistingPerson != "same")
                    {
                        var (message, existingName, existingApartment) = await DescribeExistingPersonAsync(existingUser, matchedBy, _user.BuildingId);
                        // Which e-mail he will log in with is asked too. His present one is told only to whoever sees it anyway
                        var canChangeEmail = await ManagesAllUserBuildingsAsync(existingUser.UserID, allowOrphan: false);
                        var knowsEmail = canChangeEmail || await _context.UserBuildings.AnyAsync(ub =>
                            ub.UserID == existingUser.UserID && ub.BuildingID == _user.BuildingId && ub.IsActive);
                        return Conflict(new
                        {
                            code = "person_exists", matchedBy, message, existingName, existingApartment, canChangeEmail,
                            currentEmail = knowsEmail ? existingUser.Email : null
                        });
                    }
                }

                // His link to this building: a resident gets the permission on it and stays a resident of his apartment
                UserBuilding? existingUserBuilding = null;
                if (existingUser != null)
                {
                    existingUserBuilding = await _context.UserBuildings
                        .FirstOrDefaultAsync(ub => ub.UserID == existingUser.UserID &&
                                                 ub.BuildingID == _user.BuildingId &&
                                                 ub.IsActive == true);

                    if (existingUserBuilding != null &&
                        (existingUserBuilding.IsManager == "כן" || existingUserBuilding.IsVaad == "כן" || _user.IsManager != "כן"))
                    {
                        return BadRequest(new { message = "למשתמש כבר יש הרשאה בבניין זה" });
                    }

                    // He logs in with his e-mail. One without it gets the typed one only from whoever manages all his
                    // buildings; anyone else could take over the account with an e-mail of their own
                    var setsEmail = string.IsNullOrWhiteSpace(existingUser.Email);
                    var changesEmail = !setsEmail && matchedBy == "phone" && _user.UseNewEmail;
                    if (changesEmail && !await ManagesAllUserBuildingsAsync(existingUser.UserID, allowOrphan: false))
                    {
                        return StatusCode(403, new { message = "המשתמש שייך גם לבניין שאינו בניהולך, ולכן אי אפשר להחליף את הדוא\"ל שלו" });
                    }
                    if (setsEmail && !await ManagesAllUserBuildingsAsync(existingUser.UserID, allowOrphan: false))
                    {
                        return BadRequest(new { message = "למשתמש הקיים אין דוא\"ל במערכת, ולכן לא יוכל להיכנס. אפשר להוסיף אותו כאדם נפרד עם טלפון משותף" });
                    }

                    // A previously deleted user is restored instead of creating a duplicate
                    if (_context.IsSoftDeleted(existingUser)) _context.RestoreSoftDeleted(existingUser);
                    if (setsEmail || changesEmail) existingUser.Email = _user.Email;
                    if (existingUserBuilding == null) await _context.SaveChangesAsync(); // a resident: saved once, with his permission
                }

                string temporaryPassword = !string.IsNullOrEmpty(_user.PasswordHash) ? _user.PasswordHash : GenerateTemporaryPassword();
                var tempUser = existingUser;
                bool isNewUser = existingUser == null;

                // Create new user if doesn't exist
                if (existingUser == null)
                {
                    tempUser = new Users
                    {
                        Email = _user.Email,
                        PasswordHash = BCrypt.Net.BCrypt.HashPassword(temporaryPassword),
                        FullName = _user.FullName,
                        Phone = _user.Phone
                    };

                    await _context.Users.AddAsync(tempUser);
                    await _context.SaveChangesAsync(); // Save to get UserID
                }
                else
                {
                    // User exists - his login details change only if the caller manages every building he belongs to
                    // (otherwise a manager could take over a user of another building by adding him by phone)
                    if (!string.IsNullOrEmpty(_user.PasswordHash) && await ManagesAllUserBuildingsAsync(tempUser.UserID, allowOrphan: true))
                    {
                        tempUser.Email = _user.Email;
                        tempUser.FullName = _user.FullName;
                        tempUser.Phone = _user.Phone;
                        tempUser.PasswordHash = BCrypt.Net.BCrypt.HashPassword(_user.PasswordHash);
                        _context.Users.Update(tempUser);
                        await _context.SaveChangesAsync();
                    }
                }

                // The building relationship, with the role and permission
                var userBuilding = existingUserBuilding;
                if (userBuilding == null)
                {
                    var hasApartment = !isNewUser && await _context.UserApartments.AnyAsync(ua =>
                        ua.UserID == tempUser.UserID && ua.BuildingID == _user.BuildingId && ua.IsActive);
                    userBuilding = new UserBuilding
                    {
                        UserID = tempUser.UserID,
                        BuildingID = _user.BuildingId.Value,
                        CreatedDate = DateTime.UtcNow,
                        IsActive = true,
                        IsVaad = "לא",
                        IsTenant = hasApartment ? "כן" : "לא"
                    };
                    await _context.UserBuildings.AddAsync(userBuilding);
                }
                userBuilding.IsManager = _user.IsManager ?? "לא";
                userBuilding.ViewOnly = _user.ViewOnly;
                await _context.SaveChangesAsync();

                // Send welcome email only for new users
                if (isNewUser)
                {
                    try
                    {
                        var emailService = HttpContext.RequestServices.GetService<IEmailService>();
                        if (emailService != null)
                        {
                            string buildingAddress = building.Address ?? "לא צוין";
                            string buildingNumber = building.AddressNumber ?? "";

                            var emailSent = await emailService.SendWelcomeEmailAsync(
                                tempUser.Email,
                                tempUser.FullName,
                                "לא צוין", // No apartment
                                buildingNumber,
                                "חבר בניין", // Building member
                                _user.IsManager == "כן" || _user.IsVaad == "כן",
                                buildingAddress
                            );
                        }
                    }
                    catch (Exception emailEx)
                    {
                        // Log but don't fail the user creation
                    }
                }

                // An existing user keeps his own details; the form says which of the typed ones were not saved
                var keptDetails = new List<string>();
                if (!SameName(tempUser.FullName, _user.FullName)) keptDetails.Add($"שם ({tempUser.FullName})");
                if (!string.Equals(tempUser.Email, _user.Email, StringComparison.OrdinalIgnoreCase)) keptDetails.Add("דוא\"ל");
                if (tempUser.Phone != _user.Phone) keptDetails.Add("טלפון");

                // Prepare response
                var response = new
                {
                    UserID = tempUser.UserID,
                    FullName = tempUser.FullName,
                    Email = tempUser.Email,
                    Phone = tempUser.Phone,
                    IsVaad = userBuilding.IsVaad,
                    IsTenant = userBuilding.IsTenant,
                    IsManager = userBuilding.IsManager,
                    ViewOnly = userBuilding.ViewOnly,
                    BuildingId = _user.BuildingId,
                    BuildingName = building.Address + " " + building.AddressNumber,
                    City = building.City ?? "תל אביב",
                    EmailSent = isNewUser,
                    IsExistingUser = !isNewUser,
                    KeptDetails = keptDetails,
                    Message = isNewUser ?
                        "המשתמש נוצר בהצלחה ונוסף לבניין" :
                        existingUserBuilding != null ? "ההרשאה ניתנה לדייר הקיים" :
                        "המשתמש כבר קיים במערכת ונוסף לבניין",
                };

                return Ok(response);
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine(ex);
                return BadRequest(new { message = "שגיאה בהוספת המשתמש. אנא נסה שוב." });
            }
        }

        /// <summary>
        /// Edit of a building's user from the users screen: his details, his permission in this building, and the building's address.
        /// </summary>
        [Authorize]
        [HttpPut("UpdateUserManager")]
        public async Task<ActionResult<object>> UpdateUserManager([FromBody] UserManagerUpdateDTO dto)
        {
            try
            {
                var fullName = dto.FullName?.Trim() ?? "";
                var email = dto.Email?.Trim() ?? "";
                if (fullName.Length is 0 or > 100) return BadRequest(new { message = "יש להזין שם מלא (עד 100 תווים)" });
                if (!InputRules.IsEmail(email)) return BadRequest(new { message = "כתובת המייל אינה תקינה" });
                if (!InputRules.IsPhone(dto.Phone)) return BadRequest(new { message = "מספר הטלפון אינו תקין (9-10 ספרות)" });

                if (!await CanManageBuildingUsersAsync(dto.BuildingId))
                {
                    return StatusCode(403, new { message = "אין לך הרשאה לנהל משתמשים בבניין זה" });
                }

                var link = await _context.UserBuildings.Include(ub => ub.User).Include(ub => ub.Building)
                    .FirstOrDefaultAsync(ub => ub.UserID == dto.UserID && ub.BuildingID == dto.BuildingId && ub.IsActive &&
                                               (ub.IsManager == "כן" || ub.IsVaad == "כן"));
                if (link?.User == null || link.Building == null) return NotFound(new { message = "המשתמש לא נמצא בבניין זה" });
                var user = link.User;
                var isSelf = CurrentUserId == user.UserID;

                // So a building is never left without anyone who may edit it: whoever saves this stays an editor
                if (isSelf && !IsAdminCaller && dto.ViewOnly != link.ViewOnly)
                {
                    return BadRequest(new { message = "אי אפשר לשנות את ההרשאה של עצמך" });
                }

                var phone = dto.Phone!.Trim() == user.Phone ? user.Phone : SafeCleanPhoneNumber(dto.Phone);
                if (fullName != user.FullName || email != user.Email || phone != user.Phone)
                {
                    // The e-mail is his login to every building, so only whoever manages all of them (or he himself) changes it
                    if (!isSelf && !await ManagesAllUserBuildingsAsync(user.UserID, allowOrphan: false))
                    {
                        return StatusCode(403, new { message = "המשתמש שייך גם לבניין שאינו בניהולך, ולכן אי אפשר לשנות את פרטיו האישיים. אפשר לשנות את ההרשאה שלו בבניין זה" });
                    }
                    if (email != user.Email && await _context.Users.AnyAsync(u => u.Email == email && u.UserID != user.UserID))
                    {
                        return BadRequest(new { message = "כתובת דוא\"ל זו כבר קיימת במערכת" });
                    }
                    user.FullName = fullName;
                    user.Email = email;
                    user.Phone = phone;
                }
                link.ViewOnly = dto.ViewOnly;

                if (dto.City != null || dto.Address != null || dto.AddressNumber != null)
                {
                    var (city, address, number) = (dto.City, dto.Address, dto.AddressNumber);
                    if (InputRules.NewBuilding(ref city, ref address, ref number, 1, 0) is string invalid) // only the address is checked
                    {
                        return BadRequest(new { message = invalid });
                    }
                    if (await _context.Buildings.AnyAsync(b => b.BuildingID != dto.BuildingId && b.City == city && b.Address == address && b.AddressNumber == number))
                    {
                        return BadRequest(new { message = "בניין אחר כבר רשום בכתובת זו" });
                    }
                    link.Building.City = city!;
                    link.Building.Address = address!;
                    link.Building.AddressNumber = number!;
                }

                await _context.SaveChangesAsync(); // all of it or nothing

                return Ok(new { user.UserID, user.FullName, user.Email, user.Phone, link.ViewOnly });
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine(ex);
                return StatusCode(500, new { message = "שגיאה בעדכון המשתמש. אנא נסה שוב." });
            }
        }

        [Authorize(Policy = "AdminOnly")] // vaad-admin only: every user in the system
        [HttpGet("GetAllUsers")]
        public async Task<ActionResult<IEnumerable<object>>> GetAllUsers()
        {
            try
            {
                var allUsers = await _context.Users
                    .Include(u => u.UserApartments.Where(ua => ua.IsActive == true))
                        .ThenInclude(ua => ua.Apartment)
                            .ThenInclude(a => a.Building)
                    .Include(u => u.UserBuildings.Where(ub => ub.IsActive == true))
                        .ThenInclude(ub => ub.Building)
                    .Select(u => new
                    {
                        userID = u.UserID,
                        fullName = u.FullName,
                        email = u.Email,
                        phone = u.Phone,
                       hasNationalId = u.NationalIdHash != null, // only a flag, never the ID or its hash
                        isEmailVerified = u.IsEmailVerified,

                        // Get all buildings user is associated with
                        buildings = u.UserBuildings
                            .Where(ub => ub.IsActive == true)
                            .Select(ub => new
                            {
                                buildingId = ub.BuildingID,
                                buildingName = ub.Building.Address + " " + ub.Building.AddressNumber,
                                buildingAddress = ub.Building.Address + " " + ub.Building.AddressNumber + ", " + ub.Building.City,
                                city = ub.Building.City,
                                isManager = ub.IsManager ?? "לא",
                                isVaad = ub.IsVaad ?? "לא",
                                isTenant = ub.IsTenant ?? "לא",
                                createdDate = ub.CreatedDate,
                                endDate = ub.EndDate
                            }).ToList(),

                        // Get all apartments user is associated with
                        apartments = u.UserApartments
                            .Where(ua => ua.IsActive == true)
                            .Select(ua => new
                            {
                                apartmentId = ua.ApartmentID,
                                apartmentNumber = ua.Apartment.Number,
                                floor = ua.Apartment.Floor,
                                buildingId = ua.BuildingID,
                                buildingName = ua.Apartment.Building.Address + " " + ua.Apartment.Building.AddressNumber,
                                relationshipType = ua.RelationshipType,
                                vaadMonthly = ua.VaadMonthly,
                                ownerName = ua.OwnerName,
                                ownerPhone = ua.OwnerPhone,
                                tenantName = ua.TenantName,
                                tenantPhone = ua.TenantPhone,
                                startDate = ua.StartDate,
                                endDate = ua.EndDate
                            }).ToList(),

                        // Summary information
                        totalBuildings = u.UserBuildings.Count(ub => ub.IsActive == true),
                        totalApartments = u.UserApartments.Count(ua => ua.IsActive == true),

                        // Primary building info (first active building)
                        primaryBuilding = u.UserBuildings
                            .Where(ub => ub.IsActive == true)
                            .OrderBy(ub => ub.CreatedDate)
                            .Select(ub => new
                            {
                                buildingId = ub.BuildingID,
                                buildingName = ub.Building.Address + " " + ub.Building.AddressNumber,
                                isManager = ub.IsManager ?? "לא",
                                isVaad = ub.IsVaad ?? "לא",
                                isTenant = ub.IsTenant ?? "לא"
                            }).FirstOrDefault()
                    })
                    .OrderBy(u => u.fullName)
                    .ToListAsync();

                var response = new
                {
                    totalUsers = allUsers.Count,
                    users = allUsers,
                    summary = new
                    {
                        totalUsersWithBuildings = allUsers.Count(u => u.totalBuildings > 0),
                        totalUsersWithApartments = allUsers.Count(u => u.totalApartments > 0),
                        totalManagers = allUsers.Count(u => u.buildings.Any(b => b.isManager == "כן")),
                        totalVaadMembers = allUsers.Count(u => u.buildings.Any(b => b.isVaad == "כן")),
                        totalTenants = allUsers.Count(u => u.buildings.Any(b => b.isTenant == "כן"))
                    }
                };

                return Ok(response);
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine(ex);
                return BadRequest(new { message = "UsersController GetAllUsers" });
            }
        }

        private string SafeCleanPhoneNumber(string phone)
        {
            if (string.IsNullOrEmpty(phone) || phone == "000-0000000")
                return "000-0000000"; // Use your placeholder value

            try
            {
                // Try the existing service first
                var cleanedPhone = _phoneNumberService.CleanPhoneNumber(phone);

                // If the service returns null or empty, provide manual formatting
                if (string.IsNullOrEmpty(cleanedPhone))
                {
                    return FormatIsraeliPhoneNumber(phone);
                }

                return cleanedPhone;
            }
            catch (Exception)
            {
                // If service fails, use manual formatting
                return FormatIsraeliPhoneNumber(phone);
            }
        }

        private string FormatIsraeliPhoneNumber(string phone)
        {
            if (string.IsNullOrEmpty(phone))
                return "000-0000000";

            // Remove all non-digit characters
            string digitsOnly = new string(phone.Where(char.IsDigit).ToArray());

            if (string.IsNullOrEmpty(digitsOnly))
                return "000-0000000";

            // Handle different formats
            switch (digitsOnly.Length)
            {
                case 10 when digitsOnly.StartsWith("05"): // Mobile: 0501234567 -> 050-1234567
                    return $"{digitsOnly.Substring(0, 3)}-{digitsOnly.Substring(3)}";

                case 9 when (digitsOnly.StartsWith("02") || digitsOnly.StartsWith("03") ||
                            digitsOnly.StartsWith("04") || digitsOnly.StartsWith("08") ||
                            digitsOnly.StartsWith("09")): // Landline: 084196384 -> 08-4196384
                    return $"{digitsOnly.Substring(0, 2)}-{digitsOnly.Substring(2)}";

                case 10 when (digitsOnly.StartsWith("072") || digitsOnly.StartsWith("073") ||
                             digitsOnly.StartsWith("076") || digitsOnly.StartsWith("077")): // Special: 0721234567 -> 072-1234567
                    return $"{digitsOnly.Substring(0, 3)}-{digitsOnly.Substring(3)}";

                case 8: // Missing leading zero: 84196384 -> 08-4196384
                    {
                        string withZero = "0" + digitsOnly;
                        return $"{withZero.Substring(0, 2)}-{withZero.Substring(2)}";
                    }

                default:
                    // If we can't format it properly, return with basic formatting to avoid null
                    if (digitsOnly.Length >= 7)
                    {
                        return digitsOnly.Length == 9
                            ? $"{digitsOnly.Substring(0, 2)}-{digitsOnly.Substring(2)}"
                            : $"{digitsOnly.Substring(0, 3)}-{digitsOnly.Substring(3)}";
                    }
                    return "000-0000000"; // Fallback
            }
        }

        [Authorize(Policy = "ManagerOnly")]
        [HttpPost("AddUser")]
        public async Task<ActionResult<object>> AddUser([FromBody] UserAddUpdateDTO _user)
        {
            try
            {
                _user.FullName = _user.FullName?.Trim();
                if (string.IsNullOrEmpty(_user.FullName) || string.IsNullOrWhiteSpace(_user.Phone))
                {
                    return BadRequest(new { message = "חסרים נתונים חובה (שם מלא וטלפון)" });
                }
                if (InputRules.Resident(_user) is string invalid)
                {
                    return BadRequest(new { message = invalid });
                }

                // E-mail is optional for residents, but managers / vaad members log in with it
                _user.Email = NormalizeEmail(_user.Email);
                var makesStaff = _user.IsManager == "כן" || _user.IsVaad == "כן";

                // Residents without e-mail never log in with a password - store a random one (new users only)
                var passwordProvided = !string.IsNullOrEmpty(_user.PasswordHash);
                if (!passwordProvided)
                {
                    _user.PasswordHash = GenerateTemporaryPassword();
                }

                var isAdminCaller = User.FindFirst("isAdmin")?.Value == "true";
                if (_user.BuildingId.HasValue ? !await CanManageBuildingUsersAsync(_user.BuildingId.Value) : !isAdminCaller)
                {
                    return StatusCode(403, new { message = "אין לך הרשאה לנהל משתמשים בבניין זה" });
                }

                if (NationalIdError(_user) is string nationalIdError)
                {
                    return BadRequest(new { message = nationalIdError });
                }

                if (!string.IsNullOrEmpty(_user.Phone) && _user.Phone != "000-0000000")
                {
                    _user.Phone = SafeCleanPhoneNumber(_user.Phone);
                }
                else if (string.IsNullOrEmpty(_user.Phone))
                {
                    // Provide default phone if none provided to avoid null constraint violation
                    _user.Phone = "000-0000000";
                }

                var (existingUser, matchedBy) = await FindPersonAsync(_user.Email, _user.Phone, _user.FullName);
                if (existingUser != null && !SameName(existingUser.FullName, _user.FullName))
                {
                    // Someone else's e-mail / phone: the form asks who it is and sends again. An e-mail is a login, so it is never shared
                    if (_user.ExistingPerson == "new" && matchedBy == "phone")
                    {
                        existingUser = null;
                    }
                    else if (_user.ExistingPerson == "same")
                    {
                        // He keeps the name he already has
                        _user.FullName = existingUser.FullName;
                    }
                    else
                    {
                        var (message, existingName, existingApartment) = await DescribeExistingPersonAsync(existingUser, matchedBy, _user.BuildingId);
                        return Conflict(new { code = "person_exists", matchedBy, message, existingName, existingApartment });
                    }
                }

                // Adding someone who is already here may give them a role but never takes one away (the form sends "לא" by default)
                if (existingUser != null)
                {
                    if (_user.IsManager != "כן") _user.IsManager = null;
                    if (_user.IsVaad != "כן") _user.IsVaad = null;
                }

                if (makesStaff && _user.Email.Length == 0 && string.IsNullOrWhiteSpace(existingUser?.Email))
                {
                    return BadRequest(new { message = StaffEmailRequiredMessage });
                }

                // A previously deleted user with the same email / phone is restored instead of creating a duplicate
                if (existingUser != null && _context.IsSoftDeleted(existingUser))
                {
                    _context.RestoreSoftDeleted(existingUser);
                    await _context.SaveChangesAsync();
                }

                // Check if user already exists in this building with this apartment
                if (existingUser != null && _user.BuildingId.HasValue && _user.ApartmentID.HasValue)
                {
                    var existingUserApartment = await _context.UserApartments
                        .FirstOrDefaultAsync(ua => ua.UserID == existingUser.UserID &&
                                                 ua.BuildingID == _user.BuildingId &&
                                                 ua.ApartmentID == _user.ApartmentID &&
                                                 ua.IsActive == true);

                    if (existingUserApartment != null)
                    {
                        existingUserApartment.RelationshipType = _user.RelationshipType == "שוכר" ? "שוכר" : "בעלים";
                        existingUserApartment.VaadMonthly = _user.VaadMonthly ?? existingUserApartment.VaadMonthly;
                        existingUserApartment.IsActive = true;
                        // Update OwnerName and OwnerPhone
                        (existingUserApartment.OwnerName, existingUserApartment.OwnerPhone) = OwnerDetails(_user);
                        // Update TenantName and TenantPhone
                        existingUserApartment.TenantName = _user.FullName;
                        existingUserApartment.TenantPhone = _user.Phone;
                        _context.UserApartments.Update(existingUserApartment);
                    }
                }

                Building building = null;
                if (_user.BuildingId.HasValue)
                {
                    building = await _context.Buildings
                        .FirstOrDefaultAsync(x => x.BuildingID == _user.BuildingId);
                    if (building == null)
                    {
                        return BadRequest(new { message = "הבניין שצוין לא נמצא" });
                    }
                }

                // Checked before the user is created - otherwise a wrong apartment leaves a user without one
                if (building != null && (_user.ApartmentID.HasValue || !string.IsNullOrEmpty(_user.ApartmentNumber)) &&
                    !await _context.Apartments.AnyAsync(a => a.BuildingID == building.BuildingID &&
                        (_user.ApartmentID.HasValue ? a.ApartmentID == _user.ApartmentID : a.Number == _user.ApartmentNumber)))
                {
                    return BadRequest(new { message = "הדירה שנבחרה לא נמצאה בבניין" });
                }

                string temporaryPassword = _user.PasswordHash;
                var tempUser = existingUser;

                // Create new user only if doesn't exist
                if (existingUser == null)
                {
                    tempUser = new Users
                    {
                        Email = _user.Email,
                        PasswordHash = BCrypt.Net.BCrypt.HashPassword(_user.PasswordHash),
                        FullName = _user.FullName,
                        Phone = _user.Phone
                    };

                    await _context.Users.AddAsync(tempUser);
                    await _context.SaveChangesAsync();
                }
                else
                {
                    // User exists - his login details change only if the caller manages every building he belongs to
                    // (otherwise a manager could take over a user of another building by adding him by phone)
                    if (passwordProvided && await ManagesAllUserBuildingsAsync(tempUser.UserID, allowOrphan: true))
                    {
                        // Keep the existing e-mail when none was sent, or when another user already has the new one
                        if (_user.Email.Length > 0 && _user.Email != tempUser.Email &&
                            !await _context.Users.AnyAsync(u => u.Email == _user.Email && u.UserID != tempUser.UserID))
                        {
                            tempUser.Email = _user.Email;
                        }
                        // Only update password if it's different (you might want to add more validation here)
                        tempUser.PasswordHash = BCrypt.Net.BCrypt.HashPassword(_user.PasswordHash);
                        _context.Users.Update(tempUser);
                        await _context.SaveChangesAsync();
                    }
                }

                // An existing user's stored national ID (his tenant-portal login) is replaced only by whoever manages all his buildings
                if ((existingUser == null || tempUser.NationalIdHash == null || await ManagesAllUserBuildingsAsync(tempUser.UserID, allowOrphan: true))
                    && ApplyNationalId(tempUser, _user))
                {
                    await _context.SaveChangesAsync();
                }
                _user.NationalId = null;

                string apartmentNumber = null;
                int? apartmentId = null;
                string ownerName = null;
                string ownerPhone = null;
                string tenantName = null;
                string tenantPhone = null;

                // Handle apartment relationship
                if (building != null && (_user.ApartmentID.HasValue || !string.IsNullOrEmpty(_user.ApartmentNumber)))
                {
                    Apartment apartment = null;

                    if (_user.ApartmentID.HasValue)
                    {
                        apartment = await _context.Apartments
                            .FirstOrDefaultAsync(x => x.ApartmentID == _user.ApartmentID && x.BuildingID == building.BuildingID);
                    }
                    else if (!string.IsNullOrEmpty(_user.ApartmentNumber))
                    {
                        apartment = await _context.Apartments
                            .FirstOrDefaultAsync(x => x.Number == _user.ApartmentNumber && x.BuildingID == building.BuildingID);
                    }

                    if (apartment != null)
                    {
                        // Check if user already has this apartment relationship
                        var existingUserApartment = await _context.UserApartments
                            .FirstOrDefaultAsync(x => x.UserID == tempUser.UserID &&
                                                    x.ApartmentID == apartment.ApartmentID &&
                                                    x.BuildingID == _user.BuildingId);

                        if (existingUserApartment == null)
                        {
                            var userApartment = new UserApartment
                            {
                                UserID = tempUser.UserID,
                                ApartmentID = apartment.ApartmentID,
                                RelationshipType = _user.RelationshipType == "שוכר" ? "שוכר" : "בעלים",
                                BuildingID = _user.BuildingId,
                                VaadMonthly = _user.VaadMonthly,
                                StartDate = DateTime.Now,
                                IsActive = true,
                                // Add OwnerName and OwnerPhone
                                OwnerName = OwnerDetails(_user).Name,
                                OwnerPhone = OwnerDetails(_user).Phone,
                                // Add TenantName and TenantPhone
                                TenantName = _user.FullName,
                                TenantPhone = _user.Phone
                            };
                            await _context.UserApartments.AddAsync(userApartment);

                            ownerName = userApartment.OwnerName;
                            ownerPhone = userApartment.OwnerPhone;
                            tenantName = userApartment.TenantName;
                            tenantPhone = userApartment.TenantPhone;
                        }
                        else
                        {
                            // Update existing apartment relationship
                            existingUserApartment.RelationshipType = _user.RelationshipType == "שוכר" ? "שוכר" : "בעלים";
                            existingUserApartment.VaadMonthly = _user.VaadMonthly ?? existingUserApartment.VaadMonthly;
                            existingUserApartment.IsActive = true;
                            // Update OwnerName and OwnerPhone
                            (existingUserApartment.OwnerName, existingUserApartment.OwnerPhone) = OwnerDetails(_user);
                            // Update TenantName and TenantPhone
                            existingUserApartment.TenantName = _user.FullName;
                            existingUserApartment.TenantPhone = _user.Phone;
                            _context.UserApartments.Update(existingUserApartment);

                            ownerName = existingUserApartment.OwnerName;
                            ownerPhone = existingUserApartment.OwnerPhone;
                            tenantName = existingUserApartment.TenantName;
                            tenantPhone = existingUserApartment.TenantPhone;
                        }

                        if (_user.FloorNumber.HasValue)
                        {
                            apartment.Floor = _user.FloorNumber.Value;
                        }
                        await SetApartmentFeeAsync(apartment, _user.VaadMonthly);

                        // Parking and charging station: not sent = unchanged, "" clears the parking
                        apartment.ParkingNumber = _user.ParkingNumber ?? apartment.ParkingNumber;
                        apartment.ChargingStation = _user.ChargingStation ?? apartment.ChargingStation;
                        _context.Update(apartment);

                        apartmentNumber = apartment.Number;
                        apartmentId = apartment.ApartmentID;
                    }
                    else
                    {
                        string errorMessage = _user.ApartmentID.HasValue
                            ? $"הדירה עם מזהה {_user.ApartmentID} לא נמצאה בבניין"
                            : $"הדירה מספר {_user.ApartmentNumber} לא נמצאה בבניין";
                        return BadRequest(new { message = errorMessage });
                    }
                }

                // Handle building relationship WITH building-specific roles
                if (_user.BuildingId.HasValue && building != null)
                {
                    var existingUserBuilding = await _context.UserBuildings
                        .FirstOrDefaultAsync(x => x.BuildingID == _user.BuildingId.Value &&
                                                x.UserID == tempUser.UserID &&
                                                x.IsActive == true);

                    if (existingUserBuilding == null)
                    {
                        var userBuilding = new UserBuilding
                        {
                            UserID = tempUser.UserID,
                            BuildingID = _user.BuildingId.Value,
                            CreatedDate = DateTime.UtcNow,
                            IsActive = true,
                            // Store building-specific roles - using proper values
                            IsManager = string.IsNullOrEmpty(_user.IsManager) ? "לא" : _user.IsManager,
                            IsVaad = string.IsNullOrEmpty(_user.IsVaad) ? "לא" : _user.IsVaad,
                            IsTenant = string.IsNullOrEmpty(_user.IsTenant) ? "כן" : _user.IsTenant // Default to tenant
                        };
                        ApplyViewOnly(userBuilding, false, _user.ViewOnly);
                        await _context.UserBuildings.AddAsync(userBuilding);
                    }
                    else
                    {
                        // Update existing building relationship with new roles
                        var wasStaff = existingUserBuilding.IsManager == "כן" || existingUserBuilding.IsVaad == "כן";
                        existingUserBuilding.IsManager = string.IsNullOrEmpty(_user.IsManager) ? existingUserBuilding.IsManager : _user.IsManager;
                        existingUserBuilding.IsVaad = string.IsNullOrEmpty(_user.IsVaad) ? existingUserBuilding.IsVaad : _user.IsVaad;
                        existingUserBuilding.IsTenant = string.IsNullOrEmpty(_user.IsTenant) ? existingUserBuilding.IsTenant : _user.IsTenant;
                        // nobody makes himself view-only (see UpdateUser)
                        ApplyViewOnly(existingUserBuilding, wasStaff, CurrentUserId == tempUser.UserID ? null : _user.ViewOnly);
                        _context.UserBuildings.Update(existingUserBuilding);
                    }
                }

                await _context.SaveChangesAsync();

                // Send welcome email only for new users
                if (existingUser == null)
                {
                    try
                    {
                        var emailService = HttpContext.RequestServices.GetService<IEmailService>();

                        if (emailService != null)
                        {
                            string buildingAddress = building?.Address ?? "לא צוין";
                            string buildingNumber = building?.AddressNumber ?? "";

                            var emailSent = await emailService.SendWelcomeEmailAsync(
                                tempUser.Email,
                                tempUser.FullName,
                                apartmentNumber ?? "לא צוין",
                                buildingNumber,
                                _user.RelationshipType,
                                _user.IsManager == "כן" || _user.IsVaad == "כן",
                                buildingAddress
                            );
                        }
                    }
                    catch (Exception emailEx)
                    {
                        // Log but don't fail the user creation
                    }
                }

                // Get the actual roles from database for response
                var buildingRoles = await _context.UserBuildings
                    .Where(ub => ub.UserID == tempUser.UserID && ub.BuildingID == _user.BuildingId && ub.IsActive)
                    .FirstOrDefaultAsync();

                var response = new
                {
                    UserID = tempUser.UserID,
                    FullName = tempUser.FullName,
                    Email = tempUser.Email,
                    Phone = tempUser.Phone,
                    // Return actual building-specific roles from database
                    IsVaad = buildingRoles?.IsVaad ?? "לא",
                    IsTenant = buildingRoles?.IsTenant ?? "כן",
                    IsManager = buildingRoles?.IsManager ?? "לא",
                    RelationshipType = _user.RelationshipType,
                    ApartmentNumber = apartmentNumber ?? "לא צוין",
                    ApartmentID = apartmentId,
                    BuildingId = _user.BuildingId,
                    FloorNumber = _user.FloorNumber,
                    EmailSent = existingUser == null, // Only true for new users
                    IsExistingUser = existingUser != null, // Flag to indicate if user already existed
                    Message = existingUser == null ?
                        "המשתמש נוצר בהצלחה ונשלח מייל ברוך הבא" :
                        "המשתמש הקיים נוסף לדירה בהצלחה",
                    // Add OwnerName and OwnerPhone to response
                    OwnerName = ownerName,
                    OwnerPhone = ownerPhone,
                    // Add TenantName and TenantPhone to response
                    TenantName = tenantName,
                    TenantPhone = tenantPhone,
                    ParkingNumber = _user.ParkingNumber,
                    ChargingStation = _user.ChargingStation
                };

                return Ok(response);
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine(ex);
                return BadRequest(new { message = "שגיאה בהוספת המשתמש. אנא נסה שוב." });
            }
        }

        [Authorize]
        [HttpPost("AddUsersFromExcel")]
        public async Task<ActionResult<object>> AddUsersFromExcel([FromBody] List<UserAddUpdateDTO> _users)
        {
            var successResults = new List<object>();
            var errorResults = new List<object>();
            var processedCount = 0;

            try
            {
                if (_users == null || !_users.Any())
                {
                    return BadRequest(new { message = "לא נמצאו נתוני משתמשים להעלאה" });
                }

                // Every row goes into a building the caller manages (manager / vaad of it, or admin)
                if (_users.Any(u => !u.BuildingId.HasValue))
                {
                    return BadRequest(new { message = "לכל שורה בקובץ חייב להיות בניין" });
                }
                foreach (var buildingId in _users.Select(u => u.BuildingId!.Value).Distinct())
                {
                    if (!await CanManageBuildingUsersAsync(buildingId))
                    {
                        return StatusCode(403, new { message = "אין לך הרשאה לנהל משתמשים בבניין זה" });
                    }
                }

                // Process each user individually
                foreach (var _user in _users)
                {
                    processedCount++;
                    _context.ChangeTracker.Clear(); // a row that failed must not be saved again with the next one

                    try
                    {
                        _user.FullName = _user.FullName?.Trim();
                        _user.Email = _user.Email?.Trim();

                        // Excel import adds residents only - management roles are given in the user form
                        _user.IsManager = "לא";
                        _user.IsVaad = "לא";

                        // Validate required fields
                        if (string.IsNullOrEmpty(_user.FullName))
                        {
                            errorResults.Add(new
                            {
                                userIndex = processedCount,
                                fullName = _user.FullName ?? "חסר",
                                email = _user.Email ?? "לא צוין",
                                phone = _user.Phone ?? "לא צוין",
                                error = "שם מלא חסר"
                            });
                            continue;
                        }

                        if (InputRules.Resident(_user) is string invalid)
                        {
                            errorResults.Add(new
                            {
                                userIndex = processedCount,
                                fullName = _user.FullName,
                                email = _user.Email ?? "לא צוין",
                                phone = _user.Phone ?? "לא צוין",
                                error = invalid
                            });
                            continue;
                        }

                        if (NationalIdError(_user) is string nationalIdError)
                        {
                            errorResults.Add(new
                            {
                                userIndex = processedCount,
                                fullName = _user.FullName,
                                email = _user.Email ?? "לא צוין",
                                phone = _user.Phone ?? "לא צוין",
                                error = nationalIdError
                            });
                            _user.NationalId = null;
                            continue;
                        }

                        // Clean phone number if provided and not placeholder - use safe method
                        if (!string.IsNullOrEmpty(_user.Phone) && _user.Phone != "000-0000000")
                        {
                            _user.Phone = SafeCleanPhoneNumber(_user.Phone);
                        }
                        else if (string.IsNullOrEmpty(_user.Phone))
                        {
                            // Provide default phone if none provided to avoid null constraint violation
                            _user.Phone = "000-0000000";
                        }

                        var (existingUser, matchedBy) = await FindPersonAsync(_user.Email, _user.Phone, _user.FullName);
                        if (existingUser != null && !SameName(existingUser.FullName, _user.FullName))
                        {
                            // Someone else's e-mail / phone: a file cannot be asked who it is, so nothing is saved for this row
                            var (who, _, _) = await DescribeExistingPersonAsync(existingUser, matchedBy, _user.BuildingId);
                            errorResults.Add(new
                            {
                                userIndex = processedCount,
                                fullName = _user.FullName,
                                email = _user.Email ?? "לא צוין",
                                phone = _user.Phone ?? "לא צוין",
                                error = matchedBy == "phone" ? $"{who}. אם זה דייר נוסף עם טלפון משותף, יש להוסיף אותו במסך הדיירים" : who
                            });
                            continue;
                        }
                        // A previously deleted user with the same email / phone is restored instead of creating a duplicate
                        if (existingUser != null && _context.IsSoftDeleted(existingUser))
                        {
                            _context.RestoreSoftDeleted(existingUser);
                            await _context.SaveChangesAsync();
                        }

                        // FIXED: Check if user exists and is already associated with THIS SPECIFIC APARTMENT
                        if (existingUser != null && _user.BuildingId.HasValue && _user.ApartmentID.HasValue)
                        {
                            var existingUserApartment = await _context.UserApartments
                                .FirstOrDefaultAsync(ua => ua.UserID == existingUser.UserID &&
                                                         ua.BuildingID == _user.BuildingId &&
                                                         ua.ApartmentID == _user.ApartmentID &&
                                                         ua.IsActive == true);

                            if (existingUserApartment != null)
                            {
                                errorResults.Add(new
                                {
                                    userIndex = processedCount,
                                    fullName = _user.FullName,
                                    email = _user.Email ?? "לא צוין",
                                    phone = _user.Phone ?? "לא צוין",
                                    error = "המשתמש כבר קיים בדירה זו"
                                });
                                continue;
                            }
                        }
                        // FIXED: Also check by apartment number if apartment ID is not provided
                        else if (existingUser != null && _user.BuildingId.HasValue && !string.IsNullOrEmpty(_user.ApartmentNumber))
                        {
                            // Get apartment by number first
                            var apartment = await _context.Apartments
                                .FirstOrDefaultAsync(x => x.Number == _user.ApartmentNumber && x.BuildingID == _user.BuildingId);

                            if (apartment != null)
                            {
                                var existingUserApartment = await _context.UserApartments
                                    .FirstOrDefaultAsync(ua => ua.UserID == existingUser.UserID &&
                                                             ua.BuildingID == _user.BuildingId &&
                                                             ua.ApartmentID == apartment.ApartmentID &&
                                                             ua.IsActive == true);

                                if (existingUserApartment != null)
                                {
                                    errorResults.Add(new
                                    {
                                        userIndex = processedCount,
                                        fullName = _user.FullName,
                                        email = _user.Email ?? "לא צוין",
                                        phone = _user.Phone ?? "לא צוין",
                                        error = "המשתמש כבר קיים בדירה זו"
                                    });
                                    continue;
                                }
                            }
                        }

                        // Validate building exists
                        Building building = null;
                        if (_user.BuildingId.HasValue)
                        {
                            building = await _context.Buildings
                                .FirstOrDefaultAsync(x => x.BuildingID == _user.BuildingId);
                            if (building == null)
                            {
                                errorResults.Add(new
                                {
                                    userIndex = processedCount,
                                    fullName = _user.FullName,
                                    email = _user.Email ?? "לא צוין",
                                    phone = _user.Phone ?? "לא צוין",
                                    error = "הבניין שצוין לא נמצא"
                                });
                                continue;
                            }
                        }

                        // Generate temporary password if not provided
                        string temporaryPassword = !string.IsNullOrEmpty(_user.PasswordHash) ? _user.PasswordHash : GenerateTemporaryPassword();

                        // Create or update user
                        var tempUser = existingUser;
                        bool isNewUser = existingUser == null;

                        if (existingUser == null)
                        {
                            tempUser = new Users
                            {
                                Email = _user.Email ?? "",
                                PasswordHash = BCrypt.Net.BCrypt.HashPassword(temporaryPassword),
                                FullName = _user.FullName,
                                Phone = _user.Phone
                            };

                            await _context.Users.AddAsync(tempUser);
                            await _context.SaveChangesAsync(); // Save to get UserID
                        }

                        // An existing user's stored national ID (his tenant-portal login) is replaced only by whoever manages all his buildings
                        if ((isNewUser || tempUser.NationalIdHash == null || await ManagesAllUserBuildingsAsync(tempUser.UserID, allowOrphan: true))
                            && ApplyNationalId(tempUser, _user))
                        {
                            await _context.SaveChangesAsync();
                        }
                        _user.NationalId = null;

                        string apartmentNumber = null;
                        int? apartmentId = null;
                        string ownerName = null;
                        string ownerPhone = null;
                        string tenantName = null;
                        string tenantPhone = null;

                        // Handle apartment relationship - FIXED: This will now work for existing users too
                        if (building != null && (_user.ApartmentID.HasValue || !string.IsNullOrEmpty(_user.ApartmentNumber)))
                        {
                            Apartment apartment = null;

                            if (_user.ApartmentID.HasValue)
                            {
                                apartment = await _context.Apartments
                                    .FirstOrDefaultAsync(x => x.ApartmentID == _user.ApartmentID && x.BuildingID == building.BuildingID);
                            }
                            else if (!string.IsNullOrEmpty(_user.ApartmentNumber))
                            {
                                apartment = await _context.Apartments
                                    .FirstOrDefaultAsync(x => x.Number == _user.ApartmentNumber && x.BuildingID == building.BuildingID);
                            }

                            if (apartment != null)
                            {
                                // A fee or floor that is not in the file keeps what the apartment already has
                                // (the residents' fee first, as in PaymentController.GetVaadMonthlySimple)
                                var monthlyFee = _user.VaadMonthly
                                    ?? await _context.UserApartments
                                        .Where(x => x.ApartmentID == apartment.ApartmentID && x.IsActive && x.VaadMonthly > 0)
                                        .OrderBy(x => x.UserApartmentID)
                                        .Select(x => x.VaadMonthly)
                                        .FirstOrDefaultAsync()
                                    ?? (apartment.VaadMonthly > 0 ? apartment.VaadMonthly : building.DefaultVaadMonthly) ?? 0;

                                // Check if user already has this apartment relationship (double-check)
                                var existingUserApartment = await _context.UserApartments
                                    .FirstOrDefaultAsync(x => x.UserID == tempUser.UserID &&
                                                            x.ApartmentID == apartment.ApartmentID &&
                                                            x.BuildingID == _user.BuildingId);

                                if (existingUserApartment == null)
                                {
                                    // Create new apartment relationship
                                    var userApartment = new UserApartment
                                    {
                                        UserID = tempUser.UserID,
                                        ApartmentID = apartment.ApartmentID,
                                        RelationshipType = _user.RelationshipType == "שוכר" ? "שוכר" : "בעלים",
                                        BuildingID = _user.BuildingId,
                                        VaadMonthly = monthlyFee,
                                        StartDate = DateTime.Now,
                                        IsActive = true,
                                        OwnerName = _user.OwnerName,
                                        OwnerPhone = _user.OwnerPhone,
                                        TenantName = _user.FullName,
                                        TenantPhone = _user.Phone
                                    };
                                    await _context.UserApartments.AddAsync(userApartment);

                                    ownerName = userApartment.OwnerName;
                                    ownerPhone = userApartment.OwnerPhone;
                                    tenantName = userApartment.TenantName;
                                    tenantPhone = userApartment.TenantPhone;
                                }
                                else if (!existingUserApartment.IsActive)
                                {
                                    // Reactivate existing apartment relationship
                                    existingUserApartment.IsActive = true;
                                    existingUserApartment.RelationshipType = _user.RelationshipType == "שוכר" ? "שוכר" : "בעלים";
                                    existingUserApartment.VaadMonthly = monthlyFee;
                                    existingUserApartment.OwnerName = _user.OwnerName;
                                    existingUserApartment.OwnerPhone = _user.OwnerPhone;
                                    existingUserApartment.TenantName = _user.FullName;
                                    existingUserApartment.TenantPhone = _user.Phone;
                                    existingUserApartment.StartDate = DateTime.Now;
                                    existingUserApartment.EndDate = null;
                                    _context.UserApartments.Update(existingUserApartment);

                                    ownerName = existingUserApartment.OwnerName;
                                    ownerPhone = existingUserApartment.OwnerPhone;
                                    tenantName = existingUserApartment.TenantName;
                                    tenantPhone = existingUserApartment.TenantPhone;
                                }

                                // Update apartment details if provided
                                await SetApartmentFeeAsync(apartment, _user.VaadMonthly);
                                if (_user.FloorNumber.HasValue) apartment.Floor = _user.FloorNumber.Value;

                                apartmentNumber = apartment.Number;
                                apartmentId = apartment.ApartmentID;
                            }
                            else if (!string.IsNullOrEmpty(_user.ApartmentNumber))
                            {
                                // Apartment not found but number provided - this is a warning, not an error
                                // We'll create the user without apartment association
                            }
                        }

                        // Handle building relationship with building-specific roles - FIXED: This will now work for existing users too
                        if (_user.BuildingId.HasValue && building != null)
                        {
                            var existingUserBuilding = await _context.UserBuildings
                                .FirstOrDefaultAsync(x => x.BuildingID == _user.BuildingId.Value && x.UserID == tempUser.UserID);

                            if (existingUserBuilding == null)
                            {
                                // Create new building relationship
                                var userBuilding = new UserBuilding
                                {
                                    UserID = tempUser.UserID,
                                    BuildingID = _user.BuildingId.Value,
                                    CreatedDate = DateTime.UtcNow,
                                    IsActive = true,
                                    IsManager = _user.IsManager ?? "לא",
                                    IsVaad = _user.IsVaad ?? "לא",
                                    IsTenant = _user.IsTenant ?? "כן" // Default to tenant for Excel imports
                                };
                                await _context.UserBuildings.AddAsync(userBuilding);
                            }
                            else if (!existingUserBuilding.IsActive)
                            {
                                // Reactivate existing building relationship
                                existingUserBuilding.IsActive = true;
                                // Re-activated from an import: resident only (a former manager does not get his role back)
                                existingUserBuilding.IsManager = "לא";
                                existingUserBuilding.IsVaad = "לא";
                                existingUserBuilding.IsTenant = _user.IsTenant ?? "כן";
                                existingUserBuilding.CreatedDate = DateTime.UtcNow;
                                existingUserBuilding.EndDate = null;
                                _context.UserBuildings.Update(existingUserBuilding);
                            }
                            else
                            {
                                // Update existing active building relationship with new roles if provided
                                if (!string.IsNullOrEmpty(existingUserBuilding.IsManager))
                                    existingUserBuilding.IsManager = existingUserBuilding.IsManager;
                                if (!string.IsNullOrEmpty(existingUserBuilding.IsVaad))
                                    existingUserBuilding.IsVaad = existingUserBuilding.IsVaad;
                                if (!string.IsNullOrEmpty(_user.IsTenant))
                                    existingUserBuilding.IsTenant = _user.IsTenant;

                                _context.UserBuildings.Update(existingUserBuilding);
                            }
                        }

                        await _context.SaveChangesAsync();

                        // Add to success results
                        successResults.Add(new
                        {
                            userIndex = processedCount,
                            UserID = tempUser.UserID,
                            FullName = tempUser.FullName,
                            Email = tempUser.Email,
                            Phone = tempUser.Phone,
                            IsVaad = _user.IsVaad ?? "לא",
                            IsTenant = _user.IsTenant ?? "כן",
                            IsManager = _user.IsManager ?? "לא",
                            RelationshipType = _user.RelationshipType ?? "בעלים",
                            ApartmentNumber = apartmentNumber ?? "לא צוין",
                            ApartmentID = apartmentId,
                            BuildingId = _user.BuildingId,
                            FloorNumber = _user.FloorNumber,
                            PasswordGenerated = isNewUser, // True if new user was created
                            IsExistingUser = !isNewUser, // Flag to indicate if user already existed
                            OwnerName = ownerName,
                            OwnerPhone = ownerPhone,
                            TenantName = tenantName,
                            TenantPhone = tenantPhone,
                            ParkingNumber = _user.ParkingNumber,
                            ChargingStation = _user.ChargingStation,
                            Message = isNewUser ? "משתמש חדש נוצר" : "משתמש קיים נוסף לדירה"
                        });

                    }
                    catch (Exception userEx)
                    {
                        Console.Error.WriteLine(userEx);
                        errorResults.Add(new
                        {
                            userIndex = processedCount,
                            fullName = _user?.FullName ?? "לא ידוע",
                            email = _user?.Email ?? "לא צוין",
                            phone = _user?.Phone ?? "לא צוין",
                            error = SaveGuard.RowMessage(userEx)
                        });
                    }
                }

                // Return comprehensive results
                var response = new
                {
                    totalProcessed = processedCount,
                    successCount = successResults.Count,
                    errorCount = errorResults.Count,
                    successes = successResults,
                    errors = errorResults,
                    message = $"הושלמה העלאה: {successResults.Count} משתמשים נוצרו/עודכנו בהצלחה, {errorResults.Count} שגיאות"
                };

                return Ok(response);
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine(ex);
                return BadRequest(new
                {
                    message = "שגיאה בהעלאת הקובץ. אנא נסה שוב.",
                    totalProcessed = processedCount,
                    successCount = successResults.Count,
                    errorCount = errorResults.Count,
                    successes = successResults,
                    errors = errorResults
                });
            }
        }

        // Helper method to generate temporary passwords
        private string GenerateTemporaryPassword()
        {
            const string chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
            var random = new Random();
            return new string(Enumerable.Repeat(chars, 8)
                .Select(s => s[random.Next(s.Length)]).ToArray());
        }

        [Authorize(Policy = "ManagerOnly")]
        [HttpDelete("DeleteUser")]
        public async Task<ActionResult> DeleteUser([FromBody] UserAddUpdateDTO deleteUserRequest)
        {
            try
            {
                var userToDelete = await _context.Users
                    .Include(u => u.UserApartments)
                    .Include(u => u.UserBuildings)
                    .FirstOrDefaultAsync(x => x.UserID == deleteUserRequest.UserID);

                if (userToDelete == null)
                {
                    return NotFound(new { message = "המשתמש לא נמצא במערכת" });
                }

                if (!await CanDeleteUserAsync(userToDelete))
                {
                    return StatusCode(403, new { message = DeleteUserForbiddenMessage });
                }

                // Check for payment history and other critical data
                var canDelete = await CanUserBeDeleted(deleteUserRequest.UserID.Value);
                if (!canDelete.CanDelete)
                {
                    return BadRequest(new
                    {
                        message = canDelete.Reason,
                        canSoftDelete = true,
                        dependencies = canDelete.Dependencies
                    });
                }

                // If user can be safely deleted, proceed with deletion
                if (userToDelete.UserApartments != null && userToDelete.UserApartments.Any())
                {
                    _context.UserApartments.RemoveRange(userToDelete.UserApartments);
                }

                if (userToDelete.UserBuildings != null && userToDelete.UserBuildings.Any())
                {
                    _context.UserBuildings.RemoveRange(userToDelete.UserBuildings);
                }

                _context.Users.Remove(userToDelete);
                await _context.SaveChangesAsync();

                return Ok(new { message = "המשתמש נמחק בהצלחה", deletedUserId = deleteUserRequest.UserID });
            }
            catch (DbUpdateException ex)
            {
                // Records CanUserBeDeleted doesn't check (messages, events, meetings...) still point to the user
                Console.Error.WriteLine(ex);
                return Conflict(new { message = "לא ניתן למחוק את המשתמש לחלוטין כי קיים במערכת מידע שמקושר אליו. אפשר להסיר אותו מהבניין במקום." });
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine(ex);
                return BadRequest(new { message = "שגיאה במחיקת המשתמש. אנא נסה שוב." });
            }
        }

        [Authorize]
        [HttpDelete("RemoveUserFromApartment")]
        public async Task<ActionResult> RemoveUserFromApartment([FromBody] UserApartmentRemovalDTO request)
        {
            try
            {
                if (!request.UserID.HasValue || !request.BuildingID.HasValue)
                {
                    return BadRequest(new { message = "נדרש מזהה משתמש ומזהה בניין" });
                }

                if (!await CanManageBuildingUsersAsync(request.BuildingID.Value))
                {
                    return StatusCode(StatusCodes.Status403Forbidden, new { message = "אין לך הרשאה לנהל דיירים בבניין זה" });
                }

                var user = await _context.Users
                    .Include(u => u.UserApartments)
                    .Include(u => u.UserBuildings)
                    .FirstOrDefaultAsync(x => x.UserID == request.UserID);

                if (user == null)
                {
                    return NotFound(new { message = "המשתמש לא נמצא במערכת" });
                }

                // Get user's role in this building
                var userBuildingRole = await _context.UserBuildings
                    .FirstOrDefaultAsync(ub => ub.UserID == request.UserID &&
                                             ub.BuildingID == request.BuildingID &&
                                             ub.IsActive == true);

                if (userBuildingRole == null)
                {
                    return NotFound(new { message = "המשתמש לא קשור לבניין זה" });
                }

                // Check if user is manager or vaad member
                bool isManager = userBuildingRole.IsManager == "כן";
                bool isVaad = userBuildingRole.IsVaad == "כן";

                // If specific apartment is provided, remove only from that apartment
                if (request.ApartmentID.HasValue)
                {
                    var userApartment = await _context.UserApartments
                        .FirstOrDefaultAsync(ua => ua.UserID == request.UserID &&
                                                 ua.ApartmentID == request.ApartmentID &&
                                                 ua.BuildingID == request.BuildingID &&
                                                 ua.IsActive == true);

                    if (userApartment != null)
                    {
                        // Soft delete the apartment relationship
                        userApartment.IsActive = false;
                        userApartment.EndDate = DateTime.UtcNow;
                        _context.UserApartments.Update(userApartment);
                    }

                    // Check if user has any other active apartments in this building
                    var otherActiveApartments = await _context.UserApartments
                        .AnyAsync(ua => ua.UserID == request.UserID &&
                                      ua.BuildingID == request.BuildingID &&
                                      ua.ApartmentID != request.ApartmentID &&
                                      ua.IsActive == true);

                    // Update tenant status based on apartment relationships
                    if (!otherActiveApartments)
                    {
                        // No more apartments - user is no longer a tenant
                        userBuildingRole.IsTenant = "לא";
                        _context.UserBuildings.Update(userBuildingRole);

                        // If user has no role (not manager, not vaad, not tenant), remove from building
                        if (!isManager && !isVaad)
                        {
                            userBuildingRole.IsActive = false;
                            userBuildingRole.EndDate = DateTime.UtcNow;
                        }
                    }

                    await _context.SaveChangesAsync();

                    return Ok(new
                    {
                        message = "המשתמש הוסר מהדירה בהצלחה",
                        removedFromBuilding = !otherActiveApartments && !isManager && !isVaad,
                        stillInBuilding = isManager || isVaad,
                        isTenant = otherActiveApartments ? "כן" : "לא",
                        userID = request.UserID,
                        apartmentID = request.ApartmentID
                    });
                }
                else
                {
                    // Remove from all apartments in the building
                    var userApartments = await _context.UserApartments
                        .Where(ua => ua.UserID == request.UserID &&
                                   ua.BuildingID == request.BuildingID &&
                                   ua.IsActive == true)
                        .ToListAsync();

                    foreach (var userApartment in userApartments)
                    {
                        userApartment.IsActive = false;
                        userApartment.EndDate = DateTime.UtcNow;
                    }
                    _context.UserApartments.UpdateRange(userApartments);

                    // Update tenant status - no longer a tenant since removed from all apartments
                    userBuildingRole.IsTenant = "לא";
                    _context.UserBuildings.Update(userBuildingRole);

                    // If user is manager or vaad member, keep them in building but they're no longer a tenant
                    if (isManager || isVaad)
                    {
                        await _context.SaveChangesAsync();

                        string roleDescription = isManager && isVaad ? "מנהל וחבר ועד" :
                                               isManager ? "מנהל" : "חבר ועד";

                        return Ok(new
                        {
                            message = $"המשתמש הוסר מכל הדירות אך נשאר בבניין כ{roleDescription}",
                            removedFromBuilding = false,
                            stillInBuilding = true,
                            isManager = isManager,
                            isVaad = isVaad,
                            isTenant = "לא",
                            userID = request.UserID
                        });
                    }
                    else
                    {
                        // Regular user with no other roles - remove from building completely
                        userBuildingRole.IsActive = false;
                        userBuildingRole.EndDate = DateTime.UtcNow;
                        _context.UserBuildings.Update(userBuildingRole);

                        await _context.SaveChangesAsync();
                        return Ok(new
                        {
                            message = "המשתמש הוסר מהבניין ומכל הדירות בהצלחה",
                            removedFromBuilding = true,
                            stillInBuilding = false,
                            isTenant = "לא",
                            userID = request.UserID
                        });
                    }
                }
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine(ex);
                return BadRequest(new { message = "RemoveUserFromApartment Error" });
            }
        }

        [Authorize]
        [HttpPost("RemoveManagerRole")]
        public async Task<ActionResult> RemoveManagerRole([FromBody] UserRoleUpdateDTO request)
        {
            try
            {
                if (!request.UserID.HasValue || !request.BuildingID.HasValue)
                {
                    return BadRequest(new { message = "נדרש מזהה משתמש ומזהה בניין" });
                }

                if (!await CanManageBuildingUsersAsync(request.BuildingID.Value))
                {
                    return StatusCode(403, new { message = "אין לך הרשאה לשנות תפקידים בבניין זה" });
                }

                var userBuildingRole = await _context.UserBuildings
                    .FirstOrDefaultAsync(ub => ub.UserID == request.UserID &&
                                             ub.BuildingID == request.BuildingID &&
                                             ub.IsActive == true);

                if (userBuildingRole == null)
                {
                    return NotFound(new { message = "לא נמצא קשר בין המשתמש לבניין" });
                }

                // Remove manager role but keep other roles
                userBuildingRole.IsManager = "לא";

                // If user has no other roles, make them a regular tenant
                if (userBuildingRole.IsVaad != "כן")
                {
                    userBuildingRole.IsTenant = "כן";
                }

                _context.UserBuildings.Update(userBuildingRole);
                await _context.SaveChangesAsync();

                return Ok(new
                {
                    message = "הרשאות הניהול הוסרו בהצלחה",
                    userID = request.UserID,
                    buildingID = request.BuildingID,
                    newRoles = new
                    {
                        isManager = userBuildingRole.IsManager,
                        isVaad = userBuildingRole.IsVaad,
                        isTenant = userBuildingRole.IsTenant
                    }
                });
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine(ex);
                return BadRequest(new { message = "RemoveManagerRole Error" });
            }
        }

        [Authorize(Policy = "ManagerOnly")]
        [HttpPost("SoftDeleteUser")]
        public async Task<ActionResult> SoftDeleteUser([FromBody] UserAddUpdateDTO deleteUserRequest)
        {
            try
            {
                var userToDelete = await _context.Users
                    .Include(u => u.UserApartments)
                    .Include(u => u.UserBuildings)
                    .FirstOrDefaultAsync(x => x.UserID == deleteUserRequest.UserID);

                if (userToDelete == null)
                {
                    return NotFound(new { message = "המשתמש לא נמצא במערכת" });
                }

                if (!await CanDeleteUserAsync(userToDelete))
                {
                    return StatusCode(403, new { message = DeleteUserForbiddenMessage });
                }

                // Soft delete: Deactivate user relationships but keep the user record
                var activeUserBuildings = userToDelete.UserBuildings.Where(ub => ub.IsActive).ToList();
                foreach (var userBuilding in activeUserBuildings)
                {
                    userBuilding.IsActive = false;
                    userBuilding.EndDate = DateTime.UtcNow;
                }

                var activeUserApartments = userToDelete.UserApartments.Where(ua => ua.IsActive).ToList();
                foreach (var userApartment in activeUserApartments)
                {
                    userApartment.IsActive = false;
                    userApartment.EndDate = DateTime.UtcNow;
                }

                // Mark user as inactive (assuming you have an IsActive field in Users table)
                // If not, you can add this field to the Users model
                // userToDelete.IsActive = false;
                // userToDelete.DeactivatedDate = DateTime.UtcNow;

                await _context.SaveChangesAsync();

                return Ok(new
                {
                    message = "המשתמש הוסר מהבניין בהצלחה. נתוני ההיסטוריה נשמרו במערכת",
                    deletedUserId = deleteUserRequest.UserID,
                    softDeleted = true
                });
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine(ex);
                return BadRequest(new { message = "UsersController SoftDeleteUser: Error" });
            }
        }

        // Method to check if user can be safely deleted
        private async Task<(bool CanDelete, string Reason, List<string> Dependencies)> CanUserBeDeleted(int userId)
        {
            var dependencies = new List<string>();
            var reasons = new List<string>();

            try
            {
                var paymentsCount = await _context.Set<Payment>()
           .Join(_context.UserApartments,
               p => p.ApartmentID,
               ua => ua.ApartmentID,
               (p, ua) => new { Payment = p, UserApartment = ua })
           .Where(joined => joined.UserApartment.UserID == userId)
           .CountAsync();

                if (paymentsCount > 0)
                {
                    dependencies.Add($"תשלומים ({paymentsCount})");
                    reasons.Add("למשתמש יש היסטוריית תשלומים");
                }

                // Service calls (opened by the user or answered by them) keep their history
                var serviceCallsCount = await _context.ServiceCalls.CountAsync(c => c.UserID == userId)
                    + await _context.ServiceCallReplies.CountAsync(r => r.AuthorUserID == userId);
                if (serviceCallsCount > 0)
                {
                    dependencies.Add($"קריאות שירות ({serviceCallsCount})");
                    reasons.Add("למשתמש יש היסטוריית קריאות שירות");
                }

                // Add more checks based on your database structure
                // For example: Events, Documents, Communications, etc.

                bool canDelete = dependencies.Count == 0;
                string combinedReason = canDelete ?
                    string.Empty :
                    $"לא ניתן למחוק את המשתמש: {string.Join(", ", reasons)}. " +
                    $"קיימים קשרים למידע חשוב: {string.Join(", ", dependencies)}. " +
                    $"האם ברצונך להסיר את המשתמש מהבניין במקום למחוק אותו לחלוטין?";

                return (canDelete, combinedReason, dependencies);
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine(ex);
                return (false, "שגיאה בבדיקת תלויות", new List<string>());
            }
        }

        // Method to check user dependencies (for frontend info)
        [Authorize]
        [HttpGet("CheckUserDependencies/{userId}")]
        public async Task<ActionResult<object>> CheckUserDependencies(int userId)
        {
            try
            {
                if (!await ManagesAnyUserBuildingAsync(userId))
                {
                    return StatusCode(403, new { message = UserForbiddenMessage });
                }

                var result = await CanUserBeDeleted(userId);

                return Ok(new
                {
                    canDelete = result.CanDelete,
                    reason = result.Reason,
                    dependencies = result.Dependencies,
                    userId = userId
                });
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine(ex);
                return BadRequest(new { message = "שגיאה בבדיקת תלויות" });
            }
        }

        // New endpoint to completely remove user from building
        [Authorize]
        [HttpDelete("RemoveUserFromBuilding")]
        public async Task<ActionResult> RemoveUserFromBuilding([FromBody] UserBuildingRemovalDTO request)
        {
            try
            {
                if (!request.UserID.HasValue || !request.BuildingID.HasValue)
                {
                    return BadRequest(new { message = "נדרש מזהה משתמש ומזהה בניין" });
                }

                if (!await CanManageBuildingUsersAsync(request.BuildingID.Value))
                {
                    return StatusCode(403, new { message = "אין לך הרשאה לנהל משתמשים בבניין זה" });
                }

                // Find the UserBuilding relationship
                var userBuilding = await _context.UserBuildings
                    .FirstOrDefaultAsync(ub => ub.UserID == request.UserID && 
                                              ub.BuildingID == request.BuildingID);

                if (userBuilding == null)
                {
                    return NotFound(new { message = "המשתמש לא משויך לבניין זה" });
                }

                // Also remove all UserApartment relationships for this building
                var userApartments = await _context.UserApartments
                    .Where(ua => ua.UserID == request.UserID && ua.BuildingID == request.BuildingID)
                    .ToListAsync();

                if (userApartments.Any())
                {
                    _context.UserApartments.RemoveRange(userApartments);
                }

                // Remove the UserBuilding relationship
                _context.UserBuildings.Remove(userBuilding);

                await _context.SaveChangesAsync();

                return Ok(new 
                { 
                    message = "המשתמש הוסר מהבניין בהצלחה",
                    userID = request.UserID,
                    buildingID = request.BuildingID,
                    removedFromApartments = userApartments.Count,
                    success = true
                });
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine(ex);
                return BadRequest(new { message = "RemoveUserFromBuilding Error" });
            }
        }

        // New endpoint to get user's role in a specific building
        [Authorize]
        [HttpGet("GetUserBuildingRole")]
        public async Task<ActionResult<object>> GetUserBuildingRole(int userId, int buildingId)
        {
            try
            {
                // The user himself, or a manager / vaad member of that building (or an admin)
                if (CurrentUserId != userId && !await CanManageBuildingUsersAsync(buildingId))
                {
                    return StatusCode(403, new { message = UserForbiddenMessage });
                }

                var userBuildingRole = await _context.UserBuildings
                    .Where(ub => ub.UserID == userId && ub.BuildingID == buildingId && ub.IsActive)
                    .Select(ub => new
                    {
                        userId = ub.UserID,
                        buildingId = ub.BuildingID,
                        isManager = ub.IsManager ?? "לא",
                        isVaad = ub.IsVaad ?? "לא",
                        isTenant = ub.IsTenant ?? "לא"
                    })
                    .FirstOrDefaultAsync();

                if (userBuildingRole == null)
                {
                    return NotFound(new { message = "לא נמצא קשר בין המשתמש לבניין" });
                }

                return Ok(userBuildingRole);
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine(ex);
                return BadRequest(new { message = "GetUserBuildingRole Error" });
            }
        }

        // New endpoint to get all buildings for a user with their roles
        [Authorize]
        [HttpGet("GetUserBuildings/{userId}")]
        public async Task<ActionResult<IEnumerable<object>>> GetUserBuildings(int userId)
        {
            try
            {
                // The user himself and system admins see every building of the user. A manager / vaad member sees only
                // the user's links to buildings he manages (the users screen reads the role in the current building).
                var seeAll = CurrentUserId == userId || User.FindFirst("isAdmin")?.Value == "true";
                List<int>? managed = null;
                if (!seeAll)
                {
                    if (CurrentUserId is not int callerId) return Unauthorized();
                    managed = await _context.UserBuildings
                        .Where(ub => ub.UserID == callerId && ub.IsActive && (ub.IsManager == "כן" || ub.IsVaad == "כן"))
                        .Select(ub => ub.BuildingID)
                        .ToListAsync();
                    if (managed.Count == 0) return StatusCode(403, new { message = "אין לך הרשאה לצפות בבניינים של משתמש זה" });
                }

                var userBuildings = await _context.UserBuildings
                    .Where(ub => ub.UserID == userId && ub.IsActive)
                    .Where(ub => managed == null || managed.Contains(ub.BuildingID))
                    .Include(ub => ub.Building)
                    .Select(ub => new
                    {
                        buildingId = ub.BuildingID,
                        buildingName = ub.Building.Address + " " + ub.Building.AddressNumber,
                        address = ub.Building.Address + " " + ub.Building.AddressNumber + ", " + ub.Building.City,
                        isManager = ub.IsManager ?? "לא",
                        isVaad = ub.IsVaad ?? "לא",
                        isTenant = ub.IsTenant ?? "לא",
                        viewOnly = ub.ViewOnly,
                        createdDate = ub.CreatedDate
                    })
                    .ToListAsync();

                return Ok(userBuildings);
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine(ex);
                return BadRequest(new { message = "GetUserBuildings Error" });
            }
        }

        // Public external dashboard: a signed dashboard token for the building, or a staff JWT of the building.
        // The token alone gets apartment numbers only; name, e-mail and phone (used to send reminders) are
        // returned only to the building's staff. Owner / tenant contact details and the national ID never go out here.
        [AllowAnonymous]
        [HttpGet("GetUsersExternalDashboard/{buildingId}")]
        public async Task<ActionResult<IEnumerable<object>>> GetUsersExternalDashboard(int buildingId)
        {
            try
            {
                if (!await _access.CanReadBuildingAsync(HttpContext, buildingId)) return _access.Forbidden();
                var includeContacts = await _access.CanManageAsync(User, buildingId);

                var buildingExists = await _context.Buildings
                    .AnyAsync(b => b.BuildingID == buildingId);

                if (!buildingExists)
                {
                    return NotFound(new { message = $"Building with ID {buildingId} not found." });
                }

                var usersWithApartments = await _context.Users
                    .Include(u => u.UserApartments.Where(ua => ua.IsActive == true && ua.BuildingID == buildingId))
                        .ThenInclude(ua => ua.Apartment)
                    .Include(u => u.UserBuildings.Where(ub => ub.IsActive == true && ub.BuildingID == buildingId))
                    .Where(u => u.UserBuildings.Any(ub => ub.BuildingID == buildingId && ub.IsActive == true))
                    .Select(u => new
                    {
                        userID = u.UserID,
                        fullName = includeContacts ? u.FullName : null,
                        email = includeContacts ? u.Email : null,
                        phone = includeContacts ? u.Phone : null,
                        apartmentNumber = u.UserApartments
                            .Where(ua => ua.IsActive == true && ua.BuildingID == buildingId)
                            .Select(ua => ua.Apartment.Number)
                            .FirstOrDefault(),
                        buildingID = buildingId
                    })
                    .ToListAsync();

                return Ok(usersWithApartments);
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { message = "Internal server error occurred." });
            }
        }

        /// <summary>
        /// Update VaadMonthly amount for all users in a building
        /// </summary>
        [Authorize]
        [HttpPost("UpdateVaadMonthlyForBuilding")]
        public async Task<IActionResult> UpdateVaadMonthlyForBuilding([FromBody] VaadMonthlyUpdateDTO request)
        {
            try
            {
                await _loggerService.LogInfoAsync("UsersController", "UpdateVaadMonthlyForBuilding",
                    $"Updating VaadMonthly for building {request.BuildingId}, amount: {request.Amount}, operation: {request.Operation}");

                if (request.BuildingId <= 0)
                {
                    return BadRequest(new { success = false, message = "מזהה בניין לא תקין" });
                }

                if (!await CanManageBuildingUsersAsync(request.BuildingId)) return _access.Forbidden();

                if (request.Amount is <= 0 or > InputRules.MaxVaadMonthly)
                {
                    return BadRequest(new { success = false, message = "יש להזין סכום בין 1 ל-100,000 ₪" });
                }

                if (request.Operation != "add" && request.Operation != "subtract")
                {
                    return BadRequest(new { success = false, message = "פעולה לא תקינה" });
                }

                // Get all UserApartments for this building
                var userApartments = await _context.UserApartments
                    .Where(ua => ua.BuildingID == request.BuildingId && ua.IsActive == true)
                    .ToListAsync();

                if (userApartments.Count == 0)
                {
                    return NotFound(new { success = false, message = "לא נמצאו משתמשים בבניין" });
                }

                int updatedCount = 0;
                foreach (var ua in userApartments)
                {
                    int currentAmount = ua.VaadMonthly ?? 0;
                    int newAmount;

                    if (request.Operation == "add")
                    {
                        newAmount = Math.Min(InputRules.MaxVaadMonthly, currentAmount + request.Amount);
                    }
                    else // subtract
                    {
                        newAmount = Math.Max(0, currentAmount - request.Amount); // Don't go below 0
                    }

                    ua.VaadMonthly = newAmount;
                    updatedCount++;
                }

                await _context.SaveChangesAsync();

                await _loggerService.LogInfoAsync("UsersController", "UpdateVaadMonthlyForBuilding",
                    $"Updated VaadMonthly for {updatedCount} users in building {request.BuildingId}");

                return Ok(new
                {
                    success = true,
                    message = $"עודכן בהצלחה עבור {updatedCount} משתמשים",
                    updatedCount = updatedCount
                });
            }
            catch (Exception ex)
            {
                await _loggerService.LogErrorAsync("UsersController", "UpdateVaadMonthlyForBuilding", ex,
                    $"BuildingId: {request.BuildingId}, Amount: {request.Amount}, Operation: {request.Operation}");
                return StatusCode(500, new { success = false, message = "שגיאה בעדכון סכום ועד בית" });
            }
        }
    }
}

// DTO for VaadMonthly bulk update
public class VaadMonthlyUpdateDTO
{
    public int BuildingId { get; set; }
    public int Amount { get; set; }
    public string Operation { get; set; } // "add" or "subtract"
}

// DTO for removing user from specific apartment
public class UserApartmentRemovalDTO
{
    public int? UserID { get; set; }
    public int? BuildingID { get; set; }
    public int? ApartmentID { get; set; } // Optional - if not provided, removes from all apartments in building
}

// DTO for removing user from building completely
public class UserBuildingRemovalDTO
{
    public int? UserID { get; set; }
    public int? BuildingID { get; set; }
}

// DTO for updating user roles
public class UserRoleUpdateDTO
{
    public int? UserID { get; set; }
    public int? BuildingID { get; set; }
    public string? IsManager { get; set; }
    public string? IsVaad { get; set; }
    public string? IsTenant { get; set; }
}