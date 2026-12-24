using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.IdentityModel.Tokens;
using Vaad_Api.Filters;
using Vaad_Api.Models;
using Vaad_Api.Services;
using VaadReact.Server.Data;

namespace Vaad_Api.Controllers
{
    /// <summary>
    /// Tenant login: mobile phone + national ID (compared against the stored hash only).
    /// Or a one-time code sent to the tenant's e-mail (LoginCodeService).
    /// </summary>
    [ApiController]
    [Route("api/auth")]
    public class TenantAuthController : ControllerBase
    {
        private const string GenericError = "מספר הטלפון או תעודת הזהות שגויים.";
        private const int MaxFailuresPerPhone = 5;
        private static readonly TimeSpan FailureWindow = TimeSpan.FromMinutes(15);

        private readonly ApplicationDbContext _context;
        private readonly IConfiguration _config;
        private readonly IPhoneNumberService _phoneNumberService;
        private readonly INationalIdService _nationalIdService;
        private readonly IMemoryCache _cache;
        private readonly ILogger<TenantAuthController> _logger;
        private readonly LoginCodeService _loginCodes;

        public TenantAuthController(ApplicationDbContext context, IConfiguration config,
            IPhoneNumberService phoneNumberService, INationalIdService nationalIdService,
            IMemoryCache cache, ILogger<TenantAuthController> logger, LoginCodeService loginCodes)
        {
            _context = context;
            _config = config;
            _phoneNumberService = phoneNumberService;
            _nationalIdService = nationalIdService;
            _cache = cache;
            _logger = logger;
            _loginCodes = loginCodes;
        }

        [HttpPost("tenant-login")]
        [NoArgumentLogging]
        [EnableRateLimiting(TenantAuth.LoginRateLimitPolicy)]
        public async Task<IActionResult> TenantLogin([FromBody] TenantLoginModel model)
        {
            if (model == null || string.IsNullOrWhiteSpace(model.Phone) || string.IsNullOrWhiteSpace(model.NationalId))
            {
                return BadRequest(new { message = "יש להזין מספר טלפון ותעודת זהות." });
            }

            var digits = new string(model.Phone.Where(char.IsDigit).ToArray());
            if (digits.Length < 9 || digits.Length > 12)
            {
                return Unauthorized(new { message = GenericError });
            }
            var phone = _phoneNumberService.CleanPhoneNumber(model.Phone);

            // Per-phone lockout (in addition to the per-IP rate limit) against distributed guessing
            var failureKey = "tenant-login-fail:" + phone;
            if (_cache.TryGetValue(failureKey, out int failures) && failures >= MaxFailuresPerPhone)
            {
                return StatusCode(StatusCodes.Status429TooManyRequests,
                    new { message = "יותר מדי ניסיונות התחברות. נסו שוב בעוד מספר דקות." });
            }

            // Candidates: users with a stored ID hash whose phone, or tenant phone on an active apartment, matches
            var candidates = await _context.Users
                .Where(u => u.NationalIdHash != null &&
                            (u.Phone == phone ||
                             u.UserApartments.Any(ua => ua.IsActive && ua.TenantPhone == phone)))
                .Select(u => new { u.UserID, u.FullName, u.NationalIdHash })
                .Take(5)
                .ToListAsync();

            var matched = candidates.FirstOrDefault(c => _nationalIdService.Verify(model.NationalId, c.NationalIdHash));
            if (candidates.Count == 0)
            {
                _nationalIdService.DummyVerify(); // same response time whether or not the phone exists
            }
            model.NationalId = null;

            if (matched == null)
            {
                _cache.Set(failureKey, failures + 1, FailureWindow);
                return Unauthorized(new { message = GenericError });
            }

            var login = await IssueTenantLoginAsync(matched.UserID, matched.FullName);
            if (login == null)
            {
                // Valid credentials but not linked to an apartment: same generic answer
                _cache.Set(failureKey, failures + 1, FailureWindow);
                return Unauthorized(new { message = GenericError });
            }

            _cache.Remove(failureKey);
            return login;
        }

        // Always the same answer, so it does not tell which addresses are registered
        private const string CodeSentMessage = "אם הכתובת רשומה אצל ועד הבית, נשלח אליה קוד כניסה.";
        private const string TooManyAttempts = "יותר מדי ניסיונות התחברות. נסו שוב בעוד מספר דקות.";

        // The resident registered with this e-mail and living in (linked to) an apartment. An address shared by
        // several residents opens the latest link, always the same one.
        private async Task<(int UserId, string FullName, string Email)?> FindTenantByEmailAsync(string email)
        {
            var found = await _context.UserApartments
                .Where(ua => ua.IsActive && ua.BuildingID.HasValue && ua.ApartmentID.HasValue && ua.User.Email.ToLower() == email.ToLower())
                .OrderByDescending(ua => ua.StartDate).ThenBy(ua => ua.UserID)
                .Select(ua => new { ua.User.UserID, ua.User.FullName, ua.User.Email })
                .FirstOrDefaultAsync();
            return found == null ? null : (found.UserID, found.FullName, found.Email);
        }

        private static string CodeFailureKey(string email) => "tenant-code-fail:" + email.ToLowerInvariant();

        [HttpPost("tenant-request-login-code")]
        [NoArgumentLogging]
        [EnableRateLimiting(AuthRateLimit.Policy)]
        public async Task<IActionResult> RequestLoginCode([FromBody] LoginCodeRequest request)
        {
            if (string.IsNullOrWhiteSpace(request.Email)) return BadRequest(new { message = "יש להזין כתובת מייל." });

            if (_cache.TryGetValue(CodeFailureKey(request.Email), out int failures) && failures >= MaxFailuresPerPhone)
                return StatusCode(StatusCodes.Status429TooManyRequests, new { message = TooManyAttempts });

            if (await FindTenantByEmailAsync(request.Email) is { } tenant &&
                !await _loginCodes.SendAsync(tenant.Email, tenant.FullName, LoginCodeService.TenantPurpose))
            {
                return StatusCode(500, new { message = "שגיאה בשליחת קוד הכניסה. אנא נסו שוב." });
            }

            return Ok(new { message = CodeSentMessage, resendSeconds = LoginCodeService.ResendSeconds });
        }

        [HttpPost("tenant-login-with-code")]
        [NoArgumentLogging]
        [EnableRateLimiting(AuthRateLimit.Policy)]
        public async Task<IActionResult> LoginWithCode([FromBody] LoginWithCodeRequest request)
        {
            if (string.IsNullOrWhiteSpace(request.Email) || string.IsNullOrWhiteSpace(request.Code))
                return BadRequest(new { message = "יש להזין כתובת מייל וקוד." });

            var failureKey = CodeFailureKey(request.Email);
            if (_cache.TryGetValue(failureKey, out int failures) && failures >= MaxFailuresPerPhone)
                return StatusCode(StatusCodes.Status429TooManyRequests, new { message = TooManyAttempts });

            if (await FindTenantByEmailAsync(request.Email) is not { } tenant)
                return Unauthorized(new { message = "הקוד שגוי." });

            var result = await _loginCodes.UseAsync(tenant.Email, request.Code, LoginCodeService.TenantPurpose);
            if (!result.Ok)
            {
                if (result.WrongGuess) _cache.Set(failureKey, failures + 1, FailureWindow);
                return Unauthorized(new { message = result.Error, codeExpired = !result.WrongGuess });
            }

            _cache.Remove(failureKey);
            return await IssueTenantLoginAsync(tenant.UserId, tenant.FullName) ?? Unauthorized(new { message = "הקוד שגוי." });
        }

        // The tenant is already identified: apartments and the tenant JWT. Null when not linked to an apartment.
        private async Task<IActionResult?> IssueTenantLoginAsync(int userId, string? fullName)
        {
            var apartments = await _context.UserApartments
                .Where(ua => ua.UserID == userId && ua.IsActive && ua.BuildingID.HasValue && ua.ApartmentID.HasValue)
                .OrderByDescending(ua => ua.StartDate)
                .Select(ua => new
                {
                    apartmentId = ua.ApartmentID!.Value,
                    buildingId = ua.BuildingID!.Value,
                    apartmentNumber = ua.Apartment.Number,
                    buildingName = ua.Building.Address + " " + ua.Building.AddressNumber,
                    city = ua.Building.City,
                    relationshipType = ua.RelationshipType
                })
                .ToListAsync();

            if (apartments.Count == 0) return null;

            var primary = apartments[0];

            var claims = new[]
            {
                new Claim(ClaimTypes.Name, fullName ?? ""),
                new Claim("userId", userId.ToString()),
                new Claim("buildingId", primary.buildingId.ToString()),
                new Claim("apartmentId", primary.apartmentId.ToString()),
                new Claim("isTenant", "כן"),
                new Claim("isManager", "לא"),
                new Claim("isVaad", "לא"),
                new Claim(TenantAuth.PortalClaim, TenantAuth.PortalValue)
            };

            var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(_config["Jwt:Key"]!));
            var token = new JwtSecurityToken(
                issuer: _config["Jwt:Issuer"],
                audience: TenantAuth.Audience(_config),
                claims: claims,
                expires: DateTime.UtcNow.AddHours(12),
                signingCredentials: new SigningCredentials(key, SecurityAlgorithms.HmacSha256));

            _logger.LogInformation("Tenant login succeeded for user {UserId}", userId);

            return Ok(new
            {
                token = new JwtSecurityTokenHandler().WriteToken(token),
                user = new
                {
                    userId = userId,
                    fullName = fullName,
                    role = "tenant",
                    buildingId = primary.buildingId,
                    apartmentId = primary.apartmentId,
                    apartments
                }
            });
        }
    }
}
