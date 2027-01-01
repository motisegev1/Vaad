using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.IdentityModel.Tokens;
using Vaad_Api.Filters;
using Vaad_Api.Middleware;
using Vaad_Api.Models;
using Vaad_Api.Services;
using Vaad_Api.Validation;
using VaadReact.Server.Data;
using VaadReact.Server.Models;

namespace Vaad_Api.Controllers
{
    /// <summary>
    /// Tenant login: mobile phone + national ID (compared against the stored hash only).
    /// Then a one-time code sent to the tenant's e-mail (LoginCodeService); a tenant with no e-mail on file adds one on the way.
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

            if (!await HasApartmentAsync(matched.UserID))
            {
                // Valid credentials but not linked to an apartment: same generic answer
                _cache.Set(failureKey, failures + 1, FailureWindow);
                return Unauthorized(new { message = GenericError });
            }

            _cache.Remove(failureKey);

            // Second step, on every login. Without an e-mail there is nowhere to send a code: the tenant is asked for one.
            // Said only here, after the phone and ID were verified, so it reveals nothing to a guesser.
            var user = await _context.Users.FirstAsync(u => u.UserID == matched.UserID);
            var needsEmail = !CanReceiveCode(user.Email);
            if (needsEmail && !await MayAddEmailAsync(user.UserID)) return NoEmail();

            if (TooManyWrongCodes(user.UserID)) return TooManyAttempts();

            var stamp = await UserSecurityStamp.EnsureAsync(_context, user);
            if (needsEmail)
            {
                return Ok(new
                {
                    requiresEmail = true,
                    message = "לא מוגדרת כתובת אימייל לחשבון שלך, ולכן אי אפשר לשלוח לך קוד אימות.",
                    challenge = LoginProof.Create(_config, LoginProof.Tenant, user.UserID, stamp)
                });
            }

            var sent = await _loginCodes.SendAsync(user.Email, user.FullName, LoginCodeService.TenantPurpose);
            if (!sent.Ok)
                return StatusCode(500, new { message = SendCodeFailedMessage });

            return Ok(new
            {
                requiresCode = true,
                message = sent.Message(CodeSentMessage),
                emailHint = MaskEmail(user.Email),
                challenge = LoginProof.Create(_config, LoginProof.Tenant, user.UserID, stamp),
                resendSeconds = sent.WaitSeconds
            });
        }

        // ---------- second login step: the code sent by e-mail ----------

        private const string CodeSentMessage = "שלחנו קוד אימות למייל הרשום אצל ועד הבית.";
        private const string SendCodeFailedMessage = "שגיאה בשליחת קוד האימות. אנא נסו שוב.";

        // An e-mail is optional for a tenant. Old records may hold a generated placeholder address, which nobody reads.
        private static bool CanReceiveCode(string? email) => !string.IsNullOrWhiteSpace(email) && email.Contains('@') &&
            !email.Trim().EndsWith("@temp-vaad.com", StringComparison.OrdinalIgnoreCase);
        private IActionResult NoEmail() => StatusCode(StatusCodes.Status403Forbidden, new
        {
            message = "לא מוגדרת עבורך כתובת מייל במערכת, ולכן אי אפשר לשלוח לך קוד כניסה. יש לפנות לוועד הבית כדי להוסיף כתובת מייל, ואז לנסות שוב.",
            restart = true
        });

        // Vaad members and managers do not add an e-mail here: password reset goes by e-mail, so phone + ID would be
        // enough to take over an account that manages the building.
        private async Task<bool> MayAddEmailAsync(int userId) => !await _context.UserBuildings
            .AnyAsync(ub => ub.UserID == userId && (ub.IsManager == "כן" || ub.IsVaad == "כן"));

        private static string CodeFailureKey(int userId) => "tenant-code-fail:" + userId;
        private bool TooManyWrongCodes(int userId) =>
            _cache.TryGetValue(CodeFailureKey(userId), out int failures) && failures >= MaxFailuresPerPhone;
        private IActionResult TooManyAttempts() => StatusCode(StatusCodes.Status429TooManyRequests,
            new { message = "יותר מדי ניסיונות התחברות. נסו שוב בעוד מספר דקות.", restart = true });

        // dan.cohen@gmail.com -> d***@gmail.com: enough to know which mailbox to open
        private static string MaskEmail(string email) => $"{email.Trim()[0]}***{email.Trim()[email.Trim().LastIndexOf('@')..]}";

        private Task<bool> HasApartmentAsync(int userId) => _context.UserApartments
            .AnyAsync(ua => ua.UserID == userId && ua.IsActive && ua.BuildingID.HasValue && ua.ApartmentID.HasValue);

        // The tenant who passed the first step and the address the code goes to (null: none yet), or the answer that ends the attempt
        private async Task<(Users? User, string? Email, IActionResult? Failure)> ReadChallengeAsync(string? challenge)
        {
            var proof = LoginProof.Read(_config, LoginProof.Tenant, challenge);
            var user = proof == null ? null : await _context.Users.FirstOrDefaultAsync(u => u.UserID == proof.Value.UserId);
            if (user == null || user.SecurityStamp != proof!.Value.Stamp)
                return (null, null, StepExpired());
            if (TooManyWrongCodes(user.UserID)) return (null, null, TooManyAttempts());

            var typed = proof.Value.NewEmail;
            if (!CanReceiveCode(user.Email)) return (user, typed, null);
            // An e-mail was added to the account since: only that one counts
            return typed != null && !string.Equals(typed, user.Email.Trim(), StringComparison.OrdinalIgnoreCase)
                ? (null, null, StepExpired())
                : (user, user.Email, null);
        }

        private IActionResult StepExpired() =>
            Unauthorized(new { message = "תוקף הכניסה פג. יש להזין שוב טלפון ותעודת זהות.", restart = true });

        // ---------- a tenant with no e-mail on file types one in ----------

        // Each address gets a code, so this must not become a way to mail strangers
        private const int MaxNewEmails = 3;

        private Task<bool> EmailTakenAsync(string email, int userId) =>
            _context.Users.AnyAsync(u => u.Email == email && u.UserID != userId);
        private IActionResult EmailTaken() => Conflict(new
        {
            message = "אי אפשר להשתמש בכתובת הזו. נסו כתובת אחרת או פנו לוועד הבית."
        });

        /// <summary>Sends a code to the new address. It is saved to the account only once that code is entered.</summary>
        [HttpPost("tenant-add-email")]
        [NoArgumentLogging]
        [EnableRateLimiting(AuthRateLimit.Policy)]
        public async Task<IActionResult> AddEmail([FromBody] TenantEmailRequest request)
        {
            var (user, _, failure) = await ReadChallengeAsync(request.Challenge);
            if (user == null) return failure!;
            if (CanReceiveCode(user.Email)) return StepExpired();
            if (!await MayAddEmailAsync(user.UserID)) return NoEmail();

            var email = request.Email?.Trim() ?? "";
            if (!InputRules.IsEmail(email) || !CanReceiveCode(email))
                return BadRequest(new { message = "יש להזין כתובת אימייל תקינה." });

            var countKey = "tenant-new-email:" + user.UserID;
            _cache.TryGetValue(countKey, out int count);
            if (count >= MaxNewEmails)
                return StatusCode(StatusCodes.Status429TooManyRequests,
                    new { message = "יותר מדי ניסיונות. נסו שוב בעוד כמה דקות או פנו לוועד הבית." });
            _cache.Set(countKey, count + 1, FailureWindow);

            if (await EmailTakenAsync(email, user.UserID)) return EmailTaken();

            var sent = await _loginCodes.SendAsync(email, user.FullName, LoginCodeService.TenantPurpose);
            if (!sent.Ok)
                return StatusCode(500, new { message = SendCodeFailedMessage });

            return Ok(new
            {
                requiresCode = true,
                message = sent.Message("שלחנו קוד אימות. הכתובת תישמר בחשבון אחרי הזנת הקוד."),
                emailHint = email,
                challenge = LoginProof.Create(_config, LoginProof.Tenant, user.UserID, user.SecurityStamp!, email),
                resendSeconds = sent.WaitSeconds
            });
        }

        [HttpPost("tenant-resend-login-code")]
        [NoArgumentLogging]
        [EnableRateLimiting(AuthRateLimit.Policy)]
        public async Task<IActionResult> ResendLoginCode([FromBody] LoginStepRequest request)
        {
            var (user, email, failure) = await ReadChallengeAsync(request.Challenge);
            if (user == null) return failure!;
            if (email == null) return StepExpired(); // no e-mail yet, so no code was sent

            var sent = await _loginCodes.SendAsync(email, user.FullName, LoginCodeService.TenantPurpose);
            return sent.Ok
                ? Ok(new { message = sent.Message("שלחנו קוד אימות למייל שלך."), resendSeconds = sent.WaitSeconds })
                : StatusCode(500, new { message = SendCodeFailedMessage });
        }

        [HttpPost("tenant-login-with-code")]
        [NoArgumentLogging]
        [EnableRateLimiting(AuthRateLimit.Policy)]
        public async Task<IActionResult> LoginWithCode([FromBody] LoginStepRequest request)
        {
            var (user, email, failure) = await ReadChallengeAsync(request.Challenge);
            if (user == null) return failure!;
            if (email == null) return StepExpired(); // no e-mail yet, so no code was sent

            if (string.IsNullOrWhiteSpace(request.Code)) return BadRequest(new { message = "יש להזין את הקוד מהמייל." });

            var result = await _loginCodes.UseAsync(email, request.Code, LoginCodeService.TenantPurpose);
            if (!result.Ok)
            {
                if (result.WrongGuess)
                {
                    _cache.TryGetValue(CodeFailureKey(user.UserID), out int failures);
                    _cache.Set(CodeFailureKey(user.UserID), failures + 1, FailureWindow);
                }
                return Unauthorized(new { message = result.Error, codeExpired = !result.WrongGuess });
            }

            if (!CanReceiveCode(user.Email))
            {
                // The code proved the typed address is theirs. Checked again: things may have changed since it was sent
                if (!await MayAddEmailAsync(user.UserID)) return NoEmail();
                if (await EmailTakenAsync(email, user.UserID)) return EmailTaken();
                user.Email = email;
                user.IsEmailVerified = true;
                await _context.SaveChangesAsync();
                _logger.LogInformation("Tenant {UserId} added an e-mail address at login", user.UserID);
            }

            _cache.Remove(CodeFailureKey(user.UserID));
            return await IssueTenantLoginAsync(user.UserID, user.FullName) ?? Unauthorized(new { message = GenericError });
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

            // The building's subscription is over: no entry. With several apartments, start in one that is open
            var primary = apartments[0];
            var open = false;
            foreach (var apartment in apartments)
            {
                if (await SubscriptionLock.IsBuildingLockedAsync(_context, _cache, apartment.buildingId)) continue;
                primary = apartment;
                open = true;
                break;
            }
            if (!open)
            {
                return StatusCode(StatusCodes.Status402PaymentRequired,
                    new { code = BuildingAccessMiddleware.LockedCode, message = SubscriptionLock.TenantMessage });
            }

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

    public class TenantEmailRequest
    {
        public string? Challenge { get; set; }
        public string? Email { get; set; }
    }
}
