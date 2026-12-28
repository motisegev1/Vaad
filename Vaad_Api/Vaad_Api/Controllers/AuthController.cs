// Controllers/AuthController.cs
using Amazon.Runtime.Internal;
using Azure.Core;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using Newtonsoft.Json;
using System.ComponentModel.DataAnnotations;
using System.Drawing;
using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using Vaad_Api.Filters;
using Vaad_Api.ModelDTO;
using Vaad_Api.Models;
using Vaad_Api.Services;
using Vaad_Api.Validation;
using VaadReact.Server.Data;
using VaadReact.Server.Models;
using Microsoft.Extensions.Logging;
using static System.Runtime.InteropServices.JavaScript.JSType;

[ApiController]

[Route("api/[controller]")]
public class AuthController : ControllerBase
{
    private readonly IConfiguration _config;
    public ApplicationDbContext _context;
    private readonly IEmailService _emailService;
    private readonly IPhoneNumberService _phoneNumberService;
    private readonly ILogger<AuthController> _logger;
    private readonly ILoggerService _loggerService;
    private readonly LoginCodeService _loginCodes;


    public AuthController(IConfiguration config, ApplicationDbContext context, IEmailService emailService , 
        IPhoneNumberService phoneNumberService, ILogger<AuthController> logger, ILoggerService loggerService,
        LoginCodeService loginCodes)
    {
        _config = config;
        _context = context;
        _emailService = emailService;
        _phoneNumberService = phoneNumberService;
        _logger = logger;
        _loggerService = loggerService;
        _loginCodes = loginCodes;
    }

    // Login lockout: this many wrong passwords in a row lock the account for LockoutMinutes.
    private const int MaxFailedLogins = 5;
    private const int LockoutMinutes = 15;
    private const string LockedOutMessage = "החשבון ננעל זמנית עקב ניסיונות כניסה כושלים. נסה שוב בעוד 15 דקות או אפס סיסמה.";

    [HttpGet("test")]
    public IActionResult Test()
    {
        return Ok("Auth controller is working!");
    }

    // AuthController.cs - Improved Login method with better error handling

    [EnableRateLimiting(AuthRateLimit.Policy)]
    [HttpPost("login")]
    public async Task<IActionResult> Login([FromBody] LoginModel user)
    {
        try
        {
            // Validate input
            if (user == null || string.IsNullOrWhiteSpace(user.Email) || string.IsNullOrWhiteSpace(user.Password))
            {
                return BadRequest(new { message = "דואר אלקטרוני וסיסמה נדרשים." });
            }

            // Test database connection first
            try
            {
                await _context.Database.CanConnectAsync();
            }
            catch (Exception dbEx)
            {
                Console.WriteLine($"Database connection failed: {dbEx.Message}");
                return StatusCode(500, new { message = "שגיאה בחיבור למערכת. אנא נסה שוב מאוחר יותר." });
            }

            // Find user with retry logic
            Users existingUser = null;
            var retryCount = 0;
            const int maxRetries = 3;

            while (retryCount < maxRetries)
            {
                try
                {
                    existingUser = await _context.Users
                        .FirstOrDefaultAsync(u => u.Email.ToLower() == user.Email.ToLower());
                    break;
                }
                catch (Exception ex) when (IsTransientError(ex))
                {
                    retryCount++;
                    Console.WriteLine($"Transient error on attempt {retryCount}: {ex.Message}");

                    if (retryCount >= maxRetries)
                    {
                        throw;
                    }

                    await Task.Delay(TimeSpan.FromSeconds(Math.Pow(2, retryCount)));
                }
            }

            if (existingUser == null)
                return Unauthorized(new { message = "דואר אלקטרוני או סיסמה שגויים." });

            if (existingUser.LockoutEndUtc is DateTime lockEnd && lockEnd > DateTime.UtcNow)
                return Unauthorized(new { message = LockedOutMessage, lockedOut = true });

            // Verify password
            bool isValid;
            try
            {
                isValid = BCrypt.Net.BCrypt.Verify(user.Password, existingUser.PasswordHash);
            }
            catch (Exception ex)
            {
                Console.WriteLine($"Password verification error: {ex.Message}");
                return StatusCode(500, new { message = "שגיאה באימות הסיסמה." });
            }

            if (!isValid)
            {
                return await CountFailedLoginAsync(existingUser)
                    ? Unauthorized(new { message = LockedOutMessage, lockedOut = true })
                    : Unauthorized(new { message = "דואר אלקטרוני או סיסמה שגויים." });
            }

            if (!existingUser.IsEmailVerified)
            {
                return Unauthorized(new
                {
                    message = "אנא אמת את כתובת המייל שלך לפני ההתחברות.",
                    requiresVerification = true,
                    email = existingUser.Email
                });
            }

            // The rest of the login needs a manager / vaad role (or a system admin)
            var isAdmin = IsAdminEmail(existingUser.Email);
            if (!isAdmin && !await _context.UserBuildings.AnyAsync(ub =>
                    ub.UserID == existingUser.UserID && ub.IsActive && (ub.IsManager == "כן" || ub.IsVaad == "כן")))
            {
                return Unauthorized(new { message = "אין לך הרשאות להתחבר למערכת." });
            }

            // Second step, on every login: a code sent by e-mail (LoginWithCode)
            var stamp = await UserSecurityStamp.EnsureAsync(_context, existingUser);
            var sent = await _loginCodes.SendAsync(existingUser.Email, existingUser.FullName, LoginCodeService.VaadPurpose, user.AdminApp);
            if (!sent.Ok)
                return StatusCode(500, new { message = SendCodeFailedMessage });

            return Ok(new
            {
                requiresCode = true,
                message = sent.Message(CodeSentMessage),
                challenge = LoginProof.Create(_config, LoginProof.Vaad, existingUser.UserID, stamp),
                resendSeconds = sent.WaitSeconds
            });
        }
        catch (Exception ex)
        {
            Console.WriteLine($"Login error: {ex}");

            if (ex.Message.Contains("timeout") || ex.Message.Contains("connection") ||
                ex.Message.Contains("transient") || ex.Message.Contains("network"))
            {
                return StatusCode(500, new
                {
                    message = "שגיאה זמנית בחיבור למערכת. אנא נסה שוב.",
                    details = "Database connection issue"
                });
            }

            return StatusCode(500, new
            {
                message = "שגיאה פנימית במערכת. אנא נסה שוב מאוחר יותר."
            });
        }
    }


    // Counts a wrong password / login code; true when this one locked the account
    private async Task<bool> CountFailedLoginAsync(Users user)
    {
        user.FailedLoginCount++;
        var lockedNow = user.FailedLoginCount >= MaxFailedLogins;
        if (lockedNow)
        {
            user.LockoutEndUtc = DateTime.UtcNow.AddMinutes(LockoutMinutes);
            user.FailedLoginCount = 0;
            _logger.LogWarning("Login locked for user {UserId} after {Count} failed attempts", user.UserID, MaxFailedLogins);
        }
        await _context.SaveChangesAsync();
        return lockedNow;
    }

    private async Task ClearFailedLoginsAsync(Users user)
    {
        if (user.FailedLoginCount == 0 && user.LockoutEndUtc == null) return;
        user.FailedLoginCount = 0;
        user.LockoutEndUtc = null;
        await _context.SaveChangesAsync();
    }

    // ---------- second login step: the code sent by e-mail ----------

    private const string CodeSentMessage = "שלחנו קוד אימות למייל שלך.";
    private const string SendCodeFailedMessage = "שגיאה בשליחת קוד האימות. אנא נסה שוב.";

    // The user who passed the password step, or the answer that ends the attempt
    private async Task<(Users? User, IActionResult? Failure)> ReadChallengeAsync(string? challenge)
    {
        var proof = LoginProof.Read(_config, LoginProof.Vaad, challenge);
        var user = proof == null ? null : await _context.Users.FirstOrDefaultAsync(u => u.UserID == proof.Value.UserId);
        if (user == null || user.SecurityStamp != proof!.Value.Stamp)
            return (null, Unauthorized(new { message = "תוקף הכניסה פג. יש להזין שוב מייל וסיסמה.", restart = true }));

        if (user.LockoutEndUtc is DateTime lockEnd && lockEnd > DateTime.UtcNow)
            return (null, Unauthorized(new { message = LockedOutMessage, lockedOut = true, restart = true }));

        return (user, null);
    }

    [NoArgumentLogging]
    [EnableRateLimiting(AuthRateLimit.Policy)]
    [HttpPost("resend-login-code")]
    public async Task<IActionResult> ResendLoginCode([FromBody] LoginStepRequest request)
    {
        try
        {
            var (user, failure) = await ReadChallengeAsync(request.Challenge);
            if (user == null) return failure!;

            var sent = await _loginCodes.SendAsync(user.Email, user.FullName, LoginCodeService.VaadPurpose, request.AdminApp);
            return sent.Ok
                ? Ok(new { message = sent.Message(CodeSentMessage), resendSeconds = sent.WaitSeconds })
                : StatusCode(500, new { message = SendCodeFailedMessage });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "resend-login-code failed");
            return StatusCode(500, new { message = SendCodeFailedMessage });
        }
    }

    [NoArgumentLogging]
    [EnableRateLimiting(AuthRateLimit.Policy)]
    [HttpPost("login-with-code")]
    public async Task<IActionResult> LoginWithCode([FromBody] LoginStepRequest request)
    {
        try
        {
            var (user, failure) = await ReadChallengeAsync(request.Challenge);
            if (user == null) return failure!;

            if (string.IsNullOrWhiteSpace(request.Code)) return BadRequest(new { message = "יש להזין את הקוד מהמייל." });

            var result = await _loginCodes.UseAsync(user.Email, request.Code, LoginCodeService.VaadPurpose);
            if (!result.Ok)
            {
                // Only a guess against a live code counts towards the lockout (an old link must not lock anyone out)
                return result.WrongGuess && await CountFailedLoginAsync(user)
                    ? Unauthorized(new { message = LockedOutMessage, lockedOut = true, restart = true })
                    : Unauthorized(new { message = result.Error, codeExpired = !result.WrongGuess });
            }

            await ClearFailedLoginsAsync(user);
            return await IssueLoginAsync(user);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "login-with-code failed");
            return StatusCode(500, new { message = "שגיאה בכניסה עם קוד. אנא נסה שוב." });
        }
    }

    // The user is already identified (password or e-mailed code): roles, buildings and the JWT
    private async Task<IActionResult> IssueLoginAsync(Users existingUser)
    {
        // Get user's building associations with their specific roles
        List<object> userBuildings = new List<object>();

        try
        {
            // Get buildings from UserBuildings table with building-specific roles
            var buildingsFromUserBuildings = await _context.UserBuildings
                .Where(ub => ub.UserID == existingUser.UserID && ub.IsActive)
                .Include(ub => ub.Building)
                .Select(ub => new
                {
                    buildingId = ub.BuildingID,
                    buildingName = ub.Building.Address + " " + ub.Building.AddressNumber,
                    address = ub.Building.Address + " " + ub.Building.AddressNumber + ", " + ub.Building.City,
                    isManager = ub.IsManager ?? "לא",
                    isVaad = ub.IsVaad ?? "לא",
                    isTenant = ub.IsTenant ?? "לא",
                    relationshipType = (string)null
                })
                .ToListAsync();

            // Get buildings from UserApartments table (legacy support)
            var buildingsFromUserApartments = await _context.UserApartments
                .Where(ua => ua.UserID == existingUser.UserID && ua.IsActive && ua.BuildingID.HasValue)
                .Include(ua => ua.Building)
                .Include(ua => ua.Apartment)
                .Select(ua => new
                {
                    buildingId = ua.BuildingID.Value,
                    buildingName = ua.Building.Address + " " + ua.Building.AddressNumber,
                    address = ua.Building.Address + " " + ua.Building.AddressNumber + ", " + ua.Building.City,
                    isManager = "לא", // Default values since no building-specific roles in UserApartments
                    isVaad = "לא",
                    isTenant = "לא",
                    relationshipType = ua.RelationshipType
                })
                .ToListAsync();

            // Combine and deduplicate buildings
            var allBuildings = buildingsFromUserBuildings.Cast<object>().ToList();

            // Add apartment buildings that aren't already in UserBuildings
            foreach (var aptBuilding in buildingsFromUserApartments)
            {
                if (!buildingsFromUserBuildings.Any(ub => ub.buildingId == aptBuilding.buildingId))
                {
                    allBuildings.Add(aptBuilding);
                }
            }

            userBuildings = allBuildings;
        }
        catch (Exception ex)
        {
            Console.WriteLine($"Error fetching user buildings: {ex.Message}");
            // Continue without building data if this fails
        }

        var primaryBuilding = userBuildings.FirstOrDefault();
        var primaryBuildingId = primaryBuilding != null ?
            (int)primaryBuilding.GetType().GetProperty("buildingId").GetValue(primaryBuilding) : 0;

        // Create JWT claims using primary building roles
        var claimsList = new List<Claim>
    {
        new Claim(ClaimTypes.Email, existingUser.Email),
        new Claim(ClaimTypes.Name, existingUser.FullName),
        new Claim("userId", existingUser.UserID.ToString())
    };

        // Revoked when the password changes (see UserSecurityStamp)
        claimsList.Add(new Claim(UserSecurityStamp.ClaimType, await UserSecurityStamp.EnsureAsync(_context, existingUser)));

        // Add primary building roles to claims
        if (primaryBuilding != null)
        {
            claimsList.Add(new Claim("buildingId", primaryBuildingId.ToString()));
            claimsList.Add(new Claim("isManager", primaryBuilding.GetType().GetProperty("isManager").GetValue(primaryBuilding).ToString()));
            claimsList.Add(new Claim("isVaad", primaryBuilding.GetType().GetProperty("isVaad").GetValue(primaryBuilding).ToString()));
            claimsList.Add(new Claim("isTenant", primaryBuilding.GetType().GetProperty("isTenant").GetValue(primaryBuilding).ToString()));
        }
        else
        {
            // Default values if no buildings found
            claimsList.Add(new Claim("isManager", "לא"));
            claimsList.Add(new Claim("isVaad", "לא"));
            claimsList.Add(new Claim("isTenant", "לא"));
        }

        // System admin (Admin:Emails in config) - used by the vaad-admin app and the "Admin" policy
        var isAdmin = IsAdminEmail(existingUser.Email);
        if (isAdmin)
        {
            claimsList.Add(new Claim("isAdmin", "true"));
        }

        // **Prevent login for users without Manager or Vaad role** (admins may log in without one)
        if (!isAdmin &&
            !claimsList.Any(c => c.Type == "isManager" && c.Value == "כן") &&
            !claimsList.Any(c => c.Type == "isVaad" && c.Value == "כן"))
        {
            return Unauthorized(new { message = "אין לך הרשאות להתחבר למערכת." });
        }

        // Generate JWT token
        try
        {
            var claims = claimsList.ToArray();
            var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(_config["Jwt:Key"]));
            var creds = new SigningCredentials(key, SecurityAlgorithms.HmacSha256);

            var token = new JwtSecurityToken(
                issuer: _config["Jwt:Issuer"],
                audience: _config["Jwt:Audience"],
                claims: claims,
                expires: DateTime.Now.AddHours(24),
                signingCredentials: creds);

            var jwt = new JwtSecurityTokenHandler().WriteToken(token);

            Console.WriteLine($"Login successful for user: {existingUser.Email}");
            await SiteAnalytics.LinkAsync(_context, Request, existingUser.UserID, "login");

            return Ok(new
            {
                token = jwt,
                user = new
                {
                    userId = existingUser.UserID,
                    fullName = existingUser.FullName,
                    email = existingUser.Email,
                    buildingId = primaryBuildingId > 0 ? primaryBuildingId : (int?)null,
                    buildingIds = userBuildings.Select(b => (int)b.GetType().GetProperty("buildingId").GetValue(b)).ToList(),
                    // Primary building roles
                    ismanager = primaryBuilding?.GetType().GetProperty("isManager").GetValue(primaryBuilding).ToString() ?? "לא",
                    isvaad = primaryBuilding?.GetType().GetProperty("isVaad").GetValue(primaryBuilding).ToString() ?? "לא",
                    istenant = primaryBuilding?.GetType().GetProperty("isTenant").GetValue(primaryBuilding).ToString() ?? "לא",
                    isAdmin,
                    // All buildings with their specific roles
                    buildings = userBuildings
                }
            });
        }
        catch (Exception ex)
        {
            Console.WriteLine($"JWT token generation error: {ex.Message}");
            return StatusCode(500, new { message = "שגיאה ביצירת אסימון אימות." });
        }
    }

    // Helper method to identify transient errors
    private static bool IsTransientError(Exception ex)
    {
        // Common transient error patterns
        var transientErrorMessages = new[]
        {
        "timeout",
        "connection",
        "network",
        "transient",
        "deadlock",
        "throttled",
        "temporarily unavailable"
    };

        var message = ex.Message.ToLower();
        return transientErrorMessages.Any(pattern => message.Contains(pattern));
    }

    [EnableRateLimiting(AuthRateLimit.Policy)]
    [HttpPost("forgot-password")]
    public async Task<IActionResult> ForgotPassword([FromBody] ForgotPasswordRequest request)
    {
        try
        {
            _logger.LogInformation($"[FORGOT-PASSWORD] Starting forgot password process for email: {request.Email}");
            
            // Validate model
            if (string.IsNullOrWhiteSpace(request.Email))
            {
                _logger.LogWarning("[FORGOT-PASSWORD] Email is empty or whitespace");
                return BadRequest(new { message = "כתובת מייל נדרשת." });
            }

            // Find user by email
            _logger.LogInformation($"[FORGOT-PASSWORD] Looking for user with email: {request.Email}");
            var user = await _context.Users.FirstOrDefaultAsync(u => u.Email == request.Email);

            // Always return success to prevent email enumeration attacks
            var successMessage = "אם כתובת המייל שלך קיימת במערכת, תקבל קישור לאיפוס סיסמה.";

            if (user == null)
            {
                _logger.LogWarning($"[FORGOT-PASSWORD] User not found for email: {request.Email}");
                return Ok(new { message = successMessage });
            }

            _logger.LogInformation($"[FORGOT-PASSWORD] User found: {user.FullName}, IsEmailVerified: {user.IsEmailVerified}");

            // Check if user's email is verified
            if (!user.IsEmailVerified)
            {
                _logger.LogWarning($"[FORGOT-PASSWORD] User email not verified for: {request.Email}");
                return BadRequest(new { message = "אנא אמת את כתובת המייל שלך לפני איפוס הסיסמה." });
            }

            // Clean up old password reset codes for this email
            _logger.LogInformation($"[FORGOT-PASSWORD] Cleaning up old reset codes for: {request.Email}");
            var existingCodes = await _context.EmailVerificationCodes
                .Where(c => c.Email == request.Email && c.Purpose == "password-reset")
                .ToListAsync();
            if (existingCodes.Any())
            {
                _logger.LogInformation($"[FORGOT-PASSWORD] Removing {existingCodes.Count} old reset codes");
                _context.EmailVerificationCodes.RemoveRange(existingCodes);
            }

            // Generate 6-digit verification code
            var resetCode = GenerateVerificationCode();
            _logger.LogInformation("[FORGOT-PASSWORD] Generated reset code");

            // Store verification code in database
            var emailVerification = new EmailVerificationCode
            {
                Email = request.Email,
                Code = resetCode,
                CreatedAt = DateTime.Now,
                ExpiresAt = DateTime.Now.AddMinutes(30), // Code expires in 30 minutes
                Purpose = "password-reset"
            };

            await _context.EmailVerificationCodes.AddAsync(emailVerification);
            await _context.SaveChangesAsync();
            _logger.LogInformation($"[FORGOT-PASSWORD] Reset code saved to database");

            // Send password reset email
            _logger.LogInformation($"[FORGOT-PASSWORD] Attempting to send reset email to: {request.Email}");
            var emailSent = await _emailService.SendPasswordResetEmailAsync(
                request.Email,
                resetCode,
                user.FullName
            );

            if (!emailSent)
            {
                _logger.LogError($"[FORGOT-PASSWORD] Failed to send reset email to: {request.Email}");
                return StatusCode(500, new { message = "שגיאה בשליחת מייל איפוס הסיסמה. אנא נסה שוב." });
            }

            _logger.LogInformation($"[FORGOT-PASSWORD] Reset email sent successfully to: {request.Email}");
            return Ok(new { message = successMessage });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, $"[FORGOT-PASSWORD] Exception occurred for email: {request?.Email}");
            _logger.LogError(ex, "שגיאה בתהליך איפוס הסיסמה");
            return StatusCode(500, new { message = "שגיאה בתהליך איפוס הסיסמה. אנא נסה שוב." });
        }
    }

    [EnableRateLimiting(AuthRateLimit.Policy)]
    [HttpPost("verify-reset-code")]
    public async Task<IActionResult> VerifyResetCode([FromBody] VerifyResetCodeRequest request)
    {
        try
        {
            // Find the verification code
            var (verificationRecord, codeError) = await CheckVerificationCodeAsync(request.Email, request.Code, "password-reset");
            if (verificationRecord == null)
            {
                return BadRequest(new { message = codeError });
            }

            if (verificationRecord.ExpiresAt < DateTime.Now)
            {
                return BadRequest(new { message = "קוד האיפוס פג תוקף. אנא בקש קוד חדש." });
            }

            // Don't mark as used yet - will be marked when password is actually reset
            return Ok(new
            {
                message = "קוד האיפוס תקין.",
                verified = true,
                email = request.Email
            });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "שגיאה בבדיקת קוד האיפוס");
            return StatusCode(500, new { message = "שגיאה בבדיקת קוד האיפוס. אנא נסה שוב." });
        }
    }

    [EnableRateLimiting(AuthRateLimit.Policy)]
    [HttpPost("reset-password")]
    public async Task<IActionResult> ResetPassword([FromBody] ResetPasswordRequest request)
    {
        try
        {
            // Find and verify the reset code
            var (verificationRecord, codeError) = await CheckVerificationCodeAsync(request.Email, request.Code, "password-reset");
            if (verificationRecord == null)
            {
                return BadRequest(new { message = codeError });
            }

            if (verificationRecord.ExpiresAt < DateTime.Now)
            {
                return BadRequest(new { message = "קוד האיפוס פג תוקף. אנא בקש קוד חדש." });
            }

            // Find the user
            var user = await _context.Users.FirstOrDefaultAsync(u => u.Email == request.Email);
            if (user == null)
            {
                return BadRequest(new { message = "משתמש לא נמצא." });
            }

            // Validate password strength (optional - add your validation rules)
            if (string.IsNullOrWhiteSpace(request.NewPassword) || request.NewPassword.Length < 6)
            {
                return BadRequest(new { message = "הסיסמה חייבת להכיל לפחות 6 תווים." });
            }

            // Update password
            user.PasswordHash = BCrypt.Net.BCrypt.HashPassword(request.NewPassword);

            // Mark verification code as used
            verificationRecord.IsUsed = true;
            verificationRecord.UsedAt = DateTime.Now;

            await _context.SaveChangesAsync();

            return Ok(new { message = "הסיסמה שונתה בהצלחה!" });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "reset-password failed");
            return StatusCode(500, new { message = "שגיאה בשינוי הסיסמה. אנא נסה שוב." });
        }
    }

    private const string BuildingAlreadyRegisteredMessage =
        "הבניין כבר רשום במערכת. כדי להצטרף אליו, בקש ממנהל הבניין או מחבר הוועד להוסיף אותך.";

    private Task<bool> BuildingExistsAsync(string? city, string? address, string? addressNumber) =>
        _context.Buildings.AnyAsync(b => b.City == city && b.Address == address && b.AddressNumber == addressNumber);

    [EnableRateLimiting(AuthRateLimit.Policy)]
    [HttpPost("register")]
    public async Task<IActionResult> Register([FromBody] UserAddUpdateDTO register)
    {
        try
        {
            if (InputRules.Registration(register) is string invalid)
            {
                return BadRequest(new { message = invalid });
            }

            // Check if user already exists
            var existingUser = await _context.Users.FirstOrDefaultAsync(u => u.Email == register.Email);
            register.Phone = string.IsNullOrWhiteSpace(existingUser?.Phone)
                ? _phoneNumberService.CleanPhoneNumber(register.Phone)
                : existingUser.Phone;

            // Registration creates a NEW building with the registrant as its manager. Joining an existing
            // building must go through its manager (an invitation) - otherwise anyone who knows the address
            // would become its manager.
            if (await BuildingExistsAsync(register.City, register.Address, register.AddressNumber))
            {
                return Conflict(new { message = BuildingAlreadyRegisteredMessage, buildingExists = true });
            }

            // Clean up old temp registrations for this email
            var oldTempRegistrations = await _context.TempUserRegistrations
                .Where(t => t.Email == register.Email)
                .ToListAsync();
            if (oldTempRegistrations.Any())
            {
                _context.TempUserRegistrations.RemoveRange(oldTempRegistrations);
            }

            // Clean up old verification codes for this email
            var existingCodes = await _context.EmailVerificationCodes
                .Where(c => c.Email == register.Email && c.Purpose == "registration")
                .ToListAsync();
            if (existingCodes.Any())
            {
                _context.EmailVerificationCodes.RemoveRange(existingCodes);
            }

            // Generate 6-digit verification code
            var verificationCode = GenerateVerificationCode();

            // Parse CreateDate - use provided date or default to current date
            DateTime createDate = DateTime.Now;
            if (register.CreateDate.HasValue)
            {
                createDate = register.CreateDate.Value;
            }
            else if (!string.IsNullOrEmpty(register.CreateDateString))
            {
                if (DateTime.TryParse(register.CreateDateString, out DateTime parsedDate))
                {
                    createDate = parsedDate;
                }
            }
            if (!InputRules.IsDate(createDate) || createDate > DateTime.Now) createDate = DateTime.Now;

            // Store temporary user data in DATABASE (NOT session) - REMOVED ApartmentNumber
            var tempUser = new TempUserRegistration
            {
                Email = register.Email,
                FullName = register.FullName,
                Phone = register.Phone,
                IsManager = "כן",
                IsVaad = register.IsVaad,
                IsTenant = "לא",
                City = register.City,
                Address = register.Address,
                AddressNumber = register.AddressNumber,
                // REMOVED: ApartmentNumber = register.ApartmentNumber,
                NumApartments = register.NumApartments,
                NumFloors = register.NumFloors,
                CreateDate = createDate, // Add CreateDate to temp user
                PasswordHash = BCrypt.Net.BCrypt.HashPassword(register.Password),
                CreatedAt = DateTime.Now,
                ExpiresAt = DateTime.Now.AddHours(1) // Temp data expires in 1 hour
            };

            await _context.TempUserRegistrations.AddAsync(tempUser);

            // Store verification code in database
            var emailVerification = new EmailVerificationCode
            {
                Email = register.Email,
                Code = verificationCode,
                CreatedAt = DateTime.Now,
                ExpiresAt = DateTime.Now.AddMinutes(15), // Code expires in 15 minutes
                Purpose = "registration"
            };

            await _context.EmailVerificationCodes.AddAsync(emailVerification);
            await _context.SaveChangesAsync();

            // Send verification email
            var emailSent = await _emailService.SendVerificationEmailAsync(
                register.Email,
                verificationCode,
                register.FullName
            );

            if (!emailSent)
            {
                return StatusCode(500, new { message = "שגיאה בשליחת מייל האימות. אנא נסה שוב." });
            }

            return Ok(new
            {
                message = "קוד אימות נשלח לכתובת המייל שלך. אנא בדוק את תיבת הדואר שלך.",
                email = register.Email,
                requiresVerification = true
            });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "שגיאה בתהליך ההרשמה");
            return StatusCode(500, new { message = "שגיאה בתהליך ההרשמה. אנא נסה שוב." });
        }
    }

    [EnableRateLimiting(AuthRateLimit.Policy)]
    [HttpPost("verify-email")]
    public async Task<IActionResult> VerifyEmail([FromBody] VerifyEmailRequest request)
    {
        try
        {
            // Find the verification code
            var (verificationRecord, codeError) = await CheckVerificationCodeAsync(request.Email, request.Code, "registration");
            if (verificationRecord == null)
            {
                return BadRequest(new { message = codeError });
            }

            if (verificationRecord.ExpiresAt < DateTime.Now)
            {
                return BadRequest(new { message = "קוד האימות פג תוקף. אנא בקש קוד חדש." });
            }

            // Find the user and mark email as verified
            var user = await _context.Users.FirstOrDefaultAsync(u => u.Email == request.Email);
            if (user != null)
            {
                user.IsEmailVerified = true;
                Console.WriteLine($"✅ Updated IsEmailVerified = true for user: {request.Email}");
            }
            else
            {
                Console.WriteLine($"⚠️ User not found for email: {request.Email}");
            }

            // Mark code as used
            verificationRecord.IsUsed = true;
            verificationRecord.UsedAt = DateTime.Now;

            await _context.SaveChangesAsync();

            return Ok(new
            {
                message = "האימות הושלם בהצלחה!",
                verified = true,
                email = request.Email,
                userFound = user != null,
                // true: the client must call complete-registration (nothing is created before that)
                pendingRegistration = await _context.TempUserRegistrations
                    .AnyAsync(t => t.Email == request.Email && t.ExpiresAt >= DateTime.Now),
                emailVerifiedSet = user?.IsEmailVerified ?? false
            });
        }
        catch (Exception ex)
        {
            Console.WriteLine($"❌ Error in VerifyEmail: {ex.Message}");
            _logger.LogError(ex, "שגיאה בתהליך האימות");
            return StatusCode(500, new { message = "שגיאה בתהליך האימות. אנא נסה שוב." });
        }
    }

    [EnableRateLimiting(AuthRateLimit.Policy)]
    [HttpPost("complete-registration")]
    public async Task<IActionResult> CompleteRegistration([FromBody] CompleteRegistrationRequest request)
    {
        try
        {
            Console.WriteLine("=== COMPLETE REGISTRATION WITH SUBSCRIPTION DEBUG START ===");
            Console.WriteLine($"Email: {request.Email}");

            Users user = null!;
            TempUserRegistration tempUser = null!;

            // All or nothing: a failure half way must not leave a building without its apartments / manager,
            // which would also block the next attempt ("הבניין כבר רשום").
            var failure = await _context.Database.CreateExecutionStrategy().ExecuteAsync<IActionResult?>(async () =>
            {
            _context.ChangeTracker.Clear();
            await using var transaction = await _context.Database.BeginTransactionAsync();
            await _context.LockBuildingCreationAsync();

            var verificationRecord = await _context.EmailVerificationCodes
                .FirstOrDefaultAsync(c =>
                    c.Email == request.Email &&
                    c.Purpose == "registration" &&
                    c.IsUsed);

            if (verificationRecord == null)
            {
                // The first call succeeded but its answer never arrived (connection lost, double click)
                if (!await _context.TempUserRegistrations.AnyAsync(t => t.Email == request.Email) &&
                    await _context.Users.AnyAsync(u => u.Email == request.Email && u.IsEmailVerified))
                {
                    return Conflict(new { message = "ההרשמה כבר הושלמה. אפשר להתחבר למערכת." });
                }
                return BadRequest(new { message = "קוד אימות לא תקין או לא אומת." });
            }

            tempUser = (await _context.TempUserRegistrations
                .FirstOrDefaultAsync(t => t.Email == request.Email))!;

            if (tempUser == null)
            {
                return BadRequest(new { message = "נתוני הרישום הזמניים לא נמצאו או פגו תוקף." });
            }

            if (tempUser.ExpiresAt < DateTime.Now)
            {
                return BadRequest(new { message = "תוקף הרישום פג. אנא התחל את תהליך ההרשמה מחדש." });
            }

            // Re-checked here: the building may have been registered since the verification code was sent
            if (await BuildingExistsAsync(tempUser.City, tempUser.Address, tempUser.AddressNumber))
            {
                return Conflict(new { message = BuildingAlreadyRegisteredMessage, buildingExists = true });
            }

            // Create user WITHOUT role properties (those go to UserBuildings table)
            user = new Users
            {
                Email = tempUser.Email,
                FullName = tempUser.FullName,
                Phone = tempUser.Phone,
                PasswordHash = tempUser.PasswordHash,
                IsEmailVerified = true
            };

            var existingUser = await _context.Users.FirstOrDefaultAsync(x => x.Email == request.Email);
            if (existingUser == null)
            {
                // A deleted user registering again gets its account back, with the details it just registered with
                var revived = await _context.ReviveDeletedUserAsync(request.Email, null);
                if (revived != null)
                {
                    revived.FullName = tempUser.FullName;
                    revived.Phone = tempUser.Phone;
                    revived.PasswordHash = tempUser.PasswordHash;
                    revived.IsEmailVerified = true;
                    await _context.SaveChangesAsync();
                    existingUser = revived;
                }
            }
            if (existingUser == null)
            {
                await _context.Users.AddAsync(user);
                await _context.SaveChangesAsync();
            }
            else
            {
                existingUser.IsEmailVerified = true;
                user = existingUser;
            }

            // Handle building WITHOUT apartment number
            var buildingId = await HandleUserBuildingAndApartment(user.UserID, tempUser.City, tempUser.Address,
                tempUser.AddressNumber, tempUser.NumApartments, tempUser.NumFloors,
                "בעלים", tempUser.CreateDate,
                tempUser.IsManager, tempUser.IsVaad, tempUser.IsTenant);

            // **NEW: Create subscription for the building**
            if (buildingId > 0)
            {
                await CreateBuildingSubscription(buildingId);
            }

            // Clean up temporary data
            _context.EmailVerificationCodes.Remove(verificationRecord);
            _context.TempUserRegistrations.Remove(tempUser);

            await _context.SaveChangesAsync();
            await transaction.CommitAsync();
            return null;
            });

            if (failure != null) return failure;

            try
            {
                var buildingAddress = $"{tempUser.Address} {tempUser.AddressNumber}, {tempUser.City}";
                var adminNotificationSent = await _emailService.SendAdminRegistrationNotificationAsync(
                    "motisegev1@gmail.com", // Admin email
                    user.FullName,
                    user.Email,
                    buildingAddress,
                    user.Phone
                );
                if (!adminNotificationSent) _logger.LogError("Admin notice of a new registration was not sent. UserID {UserId}", user.UserID);
            }
            catch (Exception notificationEx)
            {
                // The registration itself succeeded: only logged
                _logger.LogError(notificationEx, "Admin notice of a new registration was not sent. UserID {UserId}", user.UserID);
            }

            Console.WriteLine("=== COMPLETE REGISTRATION WITH SUBSCRIPTION DEBUG END ===");
            await SiteAnalytics.LinkAsync(_context, Request, user.UserID, "registered");

            return Ok(new
            {
                message = "ההרשמה הושלמה בהצלחה! התקבל מנוי ניסיון ל-14 יום.",
                user = new
                {
                    userId = user.UserID,
                    fullName = user.FullName,
                    email = user.Email
                }
            });
        }
        catch (Exception ex)
        {
            Console.WriteLine($"Complete registration error: {ex}");
            _logger.LogError(ex, "שגיאה בהשלמת ההרשמה");
            return StatusCode(500, new { message = "שגיאה בהשלמת ההרשמה. אנא נסה שוב." });
        }
    }

    private async Task CreateBuildingSubscription(int buildingId)
    {
        Subscription? subscription = null;
        try
        {
            // Check if subscription already exists
            var existingSubscription = await _context.Subscriptions
                .FirstOrDefaultAsync(s => s.BuildingID == buildingId);

            if (existingSubscription != null)
            {
                Console.WriteLine($"Subscription already exists for building {buildingId}");
                return;
            }

            subscription = new Subscription
            {
                BuildingID = buildingId,
                TrialStartDate = DateTime.Now,
                TrialEndDate = DateTime.Now.AddDays(Subscription.TrialDays),
                SubscriptionStatus = "Trial",
                MonthlyPrice = Subscription.DefaultMonthlyPrice,
                CreatedDate = DateTime.Now
            };

            await _context.Subscriptions.AddAsync(subscription);
            await _context.SaveChangesAsync();

            Console.WriteLine($"Created subscription for building {buildingId} with {Subscription.TrialDays}-day trial");
        }
        catch (Exception ex)
        {
            Console.WriteLine($"Error creating subscription for building {buildingId}: {ex.Message}");
            // Don't throw - we don't want registration to fail because of subscription issues.
            // Detached, otherwise the next SaveChanges would try to insert it again and fail.
            if (subscription != null) _context.Entry(subscription).State = EntityState.Detached;
        }
    }

    // Updated resend-verification endpoint in AuthController.cs
    // Replace your existing ResendVerificationCode method with this:

    [EnableRateLimiting(AuthRateLimit.Policy)]
    [HttpPost("resend-verification")]
    public async Task<IActionResult> ResendVerificationCode([FromBody] ResendCodeRequest request)
    {
        try
        {
            // First check if user exists in Users table (registered but not verified)
            var existingUser = await _context.Users
                .FirstOrDefaultAsync(u => u.Email == request.Email);

            // An existing user registering another building waits in TempUserRegistrations, like a new one
            var hasPendingRegistration = await _context.TempUserRegistrations
                .AnyAsync(t => t.Email == request.Email && t.ExpiresAt >= DateTime.Now);

            if (existingUser != null && !hasPendingRegistration)
            {
                // User exists in Users table
                if (existingUser.IsEmailVerified)
                {
                    return BadRequest(new { message = "כתובת המייל כבר מאומתת." });
                }

                // User exists but not verified - send verification email
                var verificationCode = GenerateVerificationCode();

                // Remove old verification codes for this email
                var existingCodes = await _context.EmailVerificationCodes
                    .Where(c => c.Email == request.Email && c.Purpose == "registration")
                    .ToListAsync();

                if (existingCodes.Any())
                {
                    _context.EmailVerificationCodes.RemoveRange(existingCodes);
                }

                // Create new verification record
                var emailVerification = new EmailVerificationCode
                {
                    Email = request.Email,
                    Code = verificationCode,
                    CreatedAt = DateTime.Now,
                    ExpiresAt = DateTime.Now.AddMinutes(15),
                    Purpose = "registration"
                };

                await _context.EmailVerificationCodes.AddAsync(emailVerification);
                await _context.SaveChangesAsync();

                // Send verification email
                var emailSent = await _emailService.SendVerificationEmailAsync(
                    request.Email,
                    verificationCode,
                    existingUser.FullName
                );

                if (!emailSent)
                {
                    return StatusCode(500, new { message = "שגיאה בשליחת מייל האימות. אנא נסה שוב." });
                }

                return Ok(new { message = "קוד אימות חדש נשלח לכתובת המייל שלך." });
            }

            // If not in Users table, check TempUserRegistrations (original logic)
            var tempUser = await _context.TempUserRegistrations
                .FirstOrDefaultAsync(t => t.Email == request.Email);

            if (tempUser == null)
            {
                // User doesn't exist in either table
                return BadRequest(new { message = "לא נמצא משתמש עם כתובת מייל זו. אנא בצע הרשמה מחדש." });
            }

            // Check if temp data has expired
            if (tempUser.ExpiresAt < DateTime.Now)
            {
                return BadRequest(new { message = "תוקף הרישום פג. אנא התחל את תהליך ההרשמה מחדש." });
            }

            // Generate new verification code for temp user
            var tempVerificationCode = GenerateVerificationCode();

            // Remove old codes for this email
            var existingTempCodes = await _context.EmailVerificationCodes
                .Where(c => c.Email == request.Email && c.Purpose == "registration")
                .ToListAsync();

            if (existingTempCodes.Any())
            {
                _context.EmailVerificationCodes.RemoveRange(existingTempCodes);
            }

            // Create new verification record
            var tempEmailVerification = new EmailVerificationCode
            {
                Email = request.Email,
                Code = tempVerificationCode,
                CreatedAt = DateTime.Now,
                ExpiresAt = DateTime.Now.AddMinutes(15),
                Purpose = "registration"
            };

            await _context.EmailVerificationCodes.AddAsync(tempEmailVerification);
            await _context.SaveChangesAsync();

            // Send verification email
            var tempEmailSent = await _emailService.SendVerificationEmailAsync(
                request.Email,
                tempVerificationCode,
                tempUser.FullName
            );

            if (!tempEmailSent)
            {
                return StatusCode(500, new { message = "שגיאה בשליחת מייל האימות. אנא נסה שוב." });
            }

            return Ok(new { message = "קוד אימות חדש נשלח לכתובת המייל שלך." });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "שגיאה בשליחת קוד האימות");
            return StatusCode(500, new { message = "שגיאה בשליחת קוד האימות. אנא נסה שוב." });
        }
    }

    [EnableRateLimiting(AuthRateLimit.Policy)]
    [HttpPost("resend-email-verification-for-reset")]
    public async Task<IActionResult> ResendEmailVerificationForReset([FromBody] ResendCodeRequest request)
    {
        try
        {
            // Check if user exists and is not verified
            var user = await _context.Users.FirstOrDefaultAsync(u => u.Email == request.Email);

            if (user == null)
            {
                return BadRequest(new { message = "משתמש לא נמצא." });
            }

            if (user.IsEmailVerified)
            {
                return BadRequest(new { message = "כתובת המייל כבר מאומתת." });
            }

            // Generate new verification code
            var verificationCode = GenerateVerificationCode();

            // Remove old verification codes for this email with this specific purpose
            var existingCodes = await _context.EmailVerificationCodes
                .Where(c => c.Email == request.Email && c.Purpose == "email-verification-for-reset")
                .ToListAsync();

            if (existingCodes.Any())
            {
                _context.EmailVerificationCodes.RemoveRange(existingCodes);
            }

            // Create new verification record with specific purpose
            var emailVerification = new EmailVerificationCode
            {
                Email = request.Email,
                Code = verificationCode,
                CreatedAt = DateTime.Now,
                ExpiresAt = DateTime.Now.AddMinutes(15),
                Purpose = "email-verification-for-reset" // Different purpose for reset flow
            };

            await _context.EmailVerificationCodes.AddAsync(emailVerification);
            await _context.SaveChangesAsync();

            // Send verification email (you can create a specific template for this)
            var emailSent = await _emailService.SendVerificationEmailAsync(
                request.Email,
                verificationCode,
                user.FullName
            );

            if (!emailSent)
            {
                return StatusCode(500, new { message = "שגיאה בשליחת מייל האימות. אנא נסה שוב." });
            }

            return Ok(new { message = "קוד אימות חדש נשלח לכתובת המייל שלך." });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "שגיאה בשליחת קוד האימות");
            return StatusCode(500, new { message = "שגיאה בשליחת קוד האימות. אנא נסה שוב." });
        }
    }

    [EnableRateLimiting(AuthRateLimit.Policy)]
    [HttpPost("verify-email-for-reset")]
    public async Task<IActionResult> VerifyEmailForReset([FromBody] VerifyEmailRequest request)
    {
        try
        {
            // Find the verification code with the specific purpose
            var (verificationRecord, codeError) = await CheckVerificationCodeAsync(request.Email, request.Code, "email-verification-for-reset");
            if (verificationRecord == null)
            {
                return BadRequest(new { message = codeError });
            }

            if (verificationRecord.ExpiresAt < DateTime.Now)
            {
                return BadRequest(new { message = "קוד האימות פג תוקף. אנא בקש קוד חדש." });
            }

            // Find the user and mark email as verified
            var user = await _context.Users.FirstOrDefaultAsync(u => u.Email == request.Email);
            if (user == null)
            {
                return BadRequest(new { message = "משתמש לא נמצא." });
            }

            // Mark email as verified
            user.IsEmailVerified = true;

            // Mark code as used
            verificationRecord.IsUsed = true;
            verificationRecord.UsedAt = DateTime.Now;

            await _context.SaveChangesAsync();

            return Ok(new
            {
                message = "האימות הושלם בהצלחה!",
                verified = true,
                email = request.Email
            });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "שגיאה בתהליך האימות");
            return StatusCode(500, new { message = "שגיאה בתהליך האימות. אנא נסה שוב." });
        }
    }

    // Helper method to handle building and user relationships - REMOVED apartmentNumber parameter
    private async Task<int> HandleUserBuildingAndApartment(int userID, string city, string address,
     string addressNumber, int? NumApartments, int? NumFloors,
     string relationshipType, DateTime? createDate = null,
     string isManager = "לא", string isVaad = "לא", string isTenant = "לא")
    {
        // Find or create building
        var building = await FindOrCreateBuilding(city, address, addressNumber, NumApartments, NumFloors, createDate);

        // Create UserBuilding relationship WITH building-specific roles
        await CreateUserBuildingRelationship(userID, building.BuildingID, isManager, isVaad, isTenant);

        // Create a general UserApartment relationship without specific apartment
        //var userApartment = new UserApartment
        //{
        //    UserID = userID,
        //    ApartmentID = null, // No specific apartment
        //    BuildingID = building.BuildingID,
        //    RelationshipType = relationshipType,
        //    StartDate = DateTime.UtcNow,
        //    IsActive = true
        //};

        //await _context.UserApartments.AddAsync(userApartment);

        return building.BuildingID; // Return the building ID
    }

    // UPDATED: Helper method to find or create building with CreateDate
    private async Task<Building> FindOrCreateBuilding(string city, string address, string addressNumber,
    int? NumApartments, int? NumFloors, DateTime? createDate = null)
    {
        Console.WriteLine("=== FIND OR CREATE BUILDING DEBUG START ===");
        Console.WriteLine($"Parameters received:");
        Console.WriteLine($"City: {city}");
        Console.WriteLine($"Address: {address}");
        Console.WriteLine($"AddressNumber: {addressNumber}");
        Console.WriteLine($"NumApartments: {NumApartments}");
        Console.WriteLine($"NumFloors: {NumFloors}");
        Console.WriteLine($"CreateDate: {createDate}");

        // Look for existing building
        var existingBuilding = await _context.Buildings.FirstOrDefaultAsync(b =>
            b.City == city &&
            b.Address == address &&
            b.AddressNumber == addressNumber);

        if (existingBuilding != null)
        {
            Console.WriteLine($"Found existing building: ID {existingBuilding.BuildingID}, CreateDate: {existingBuilding.CreateDate}");
            return existingBuilding;
        }

        // Determine the CreateDate to use
        DateTime finalCreateDate = createDate ?? DateTime.Now;
        Console.WriteLine($"Creating new building with CreateDate: {finalCreateDate}");

        // Create new building
        var building = new Building
        {
            City = city,
            Address = address,
            AddressNumber = addressNumber,
            NumApartments = NumApartments ?? 0,
            NumFloors = NumFloors ?? 0,
            ZipCode = "",
            CreateDate = finalCreateDate // Explicitly set the CreateDate
        };

        Console.WriteLine($"Building object created with CreateDate: {building.CreateDate}");

        await _context.Buildings.AddAsync(building);

        // Save and verify
        var savedCount = await _context.SaveChangesAsync();
        Console.WriteLine($"SaveChanges returned: {savedCount} records affected");

        // Create apartments for the new building
        if (NumApartments.HasValue && NumApartments.Value > 0)
        {
            await FindOrCreateApartment(building.BuildingID);
            Console.WriteLine($"Created {NumApartments.Value} apartments for building {building.BuildingID}");
        }

        // Reload the building to verify it was saved correctly
        var savedBuilding = await _context.Buildings
            .OrderByDescending(b => b.BuildingID)
            .FirstOrDefaultAsync(b =>
                b.City == city &&
                b.Address == address &&
                b.AddressNumber == addressNumber);

        if (savedBuilding != null)
        {
            Console.WriteLine($"Building saved successfully: ID {savedBuilding.BuildingID}, CreateDate: {savedBuilding.CreateDate}");
        }
        else
        {
            Console.WriteLine("ERROR: Building was not found after saving!");
        }

        Console.WriteLine("=== FIND OR CREATE BUILDING DEBUG END ===");

        return savedBuilding ?? building;
    }

    // Helper method to create apartments for a building
    private async Task FindOrCreateApartment(int buildingID)
    {
        try
        {
            // Check if apartments already exist for this building
            var existingApartmentsCount = await _context.Apartments.CountAsync(a => a.BuildingID == buildingID);

            if (existingApartmentsCount > 0)
            {
                // Apartments already exist, don't create duplicates
                return;
            }

            // Get building info
            var existingBuilding = await _context.Buildings.FirstOrDefaultAsync(x => x.BuildingID == buildingID);
            if (existingBuilding == null)
            {
                throw new Exception($"Building with ID {buildingID} not found");
            }

            // Create all apartments for this building
            var apartments = new List<Apartment>();
            for (int i = 1; i <= existingBuilding.NumApartments; i++)
            {
                var apartment = new Apartment
                {
                    BuildingID = buildingID,
                    Number = i.ToString(),
                    Floor = 0,
                    VaadMonthly = 0,
                    ParkingNumber = "",
                };
                apartments.Add(apartment);
            }
            await _context.Apartments.AddRangeAsync(apartments);
            await _context.SaveChangesAsync();
        }
        catch (Exception)
        {
            throw;
        }
    }

    // Helper method to create UserBuilding relationship
    private async Task CreateUserBuildingRelationship(int userID, int buildingID,
            string isManager = "לא", string isVaad = "לא", string isTenant = "לא")
    {
        var existingRelationship = await _context.UserBuildings.FirstOrDefaultAsync(ub =>
            ub.UserID == userID &&
            ub.BuildingID == buildingID &&
            ub.IsActive);

        if (existingRelationship != null)
        {
            // Update existing relationship with new roles
            existingRelationship.IsManager = isManager;
            existingRelationship.IsVaad = isVaad;
            existingRelationship.IsTenant = isTenant;
            _context.UserBuildings.Update(existingRelationship);
            return;
        }

        var userBuilding = new UserBuilding
        {
            UserID = userID,
            BuildingID = buildingID,
            CreatedDate = DateTime.UtcNow,
            IsActive = true,
            IsManager = isManager,
            IsVaad = isVaad,
            IsTenant = isTenant
        };

        await _context.UserBuildings.AddAsync(userBuilding);
    }

    // Helper method to create UserApartment relationship
    private async Task CreateUserApartmentRelationship(int userID, int apartmentID, int buildingID, string relationshipType)
    {
        // Check if relationship already exists
        var existingRelationship = await _context.UserApartments.FirstOrDefaultAsync(ua =>
            ua.UserID == userID &&
            ua.ApartmentID == apartmentID &&
            ua.BuildingID == buildingID &&
            ua.RelationshipType == relationshipType &&
            ua.IsActive);

        if (existingRelationship != null)
        {
            return; // Relationship already exists
        }

        var userApartment = new UserApartment
        {
            UserID = userID,
            ApartmentID = apartmentID,
            BuildingID = buildingID,  // Add BuildingID here
            RelationshipType = relationshipType,
            StartDate = DateTime.UtcNow,
            IsActive = true
        };

        await _context.UserApartments.AddAsync(userApartment);
    }

    // Add this method to your AuthController.cs class

    [HttpPost("refresh-token")]
    [Authorize] // Requires valid token
    public async Task<IActionResult> RefreshToken()
    {
        try
        {
            // Get user ID from current token
            var userIdClaim = User.FindFirst("userId")?.Value;
            if (string.IsNullOrEmpty(userIdClaim) || !int.TryParse(userIdClaim, out int userId))
            {
                return Unauthorized(new { message = "Invalid token." });
            }

            // Get user from database
            var existingUser = await _context.Users.FirstOrDefaultAsync(u => u.UserID == userId);
            if (existingUser == null || !existingUser.IsEmailVerified)
            {
                return Unauthorized(new { message = "User not found or not verified." });
            }

            // The token's stamp was already checked (OnTokenValidated); the new token carries the current one.
            var stamp = await UserSecurityStamp.EnsureAsync(_context, existingUser);

            // Roles are re-read from the DB: someone who is no longer a manager / vaad member anywhere (and not an
            // admin) gets no new token, exactly as at login.
            var isAdmin = IsAdminEmail(existingUser.Email);
            if (!isAdmin && !await _context.UserBuildings.AnyAsync(ub => ub.UserID == existingUser.UserID && ub.IsActive &&
                                                                         (ub.IsManager == "כן" || ub.IsVaad == "כן")))
            {
                return Unauthorized(new { message = "אין לך הרשאות להתחבר למערכת." });
            }

            // Get user's building associations
            var userBuildings = await _context.UserBuildings
                .Where(ub => ub.UserID == existingUser.UserID && ub.IsActive)
                .Select(ub => ub.BuildingID)
                .ToListAsync();

            var userApartmentBuildings = await _context.UserApartments
                .Where(ua => ua.UserID == existingUser.UserID && ua.IsActive && ua.BuildingID.HasValue)
                .Select(ua => ua.BuildingID.Value)
                .ToListAsync();

            var allBuildingIds = userBuildings.Concat(userApartmentBuildings).Distinct().ToList();
            var primaryBuildingId = allBuildingIds.FirstOrDefault();

            // Get building-specific roles for primary building
            string refreshPrimaryIsManager = "לא";
            string refreshPrimaryIsVaad = "לא";
            string refreshPrimaryIsTenant = "לא";

            if (primaryBuildingId > 0)
            {
                var primaryBuildingRoles = await _context.UserBuildings
                    .Where(ub => ub.UserID == existingUser.UserID && ub.BuildingID == primaryBuildingId && ub.IsActive)
                    .FirstOrDefaultAsync();

                if (primaryBuildingRoles != null)
                {
                    refreshPrimaryIsManager = primaryBuildingRoles.IsManager ?? "לא";
                    refreshPrimaryIsVaad = primaryBuildingRoles.IsVaad ?? "לא";
                    refreshPrimaryIsTenant = primaryBuildingRoles.IsTenant ?? "לא";
                }
            }

            // Create new JWT claims
            var claimsList = new List<Claim>
            {
                new Claim(ClaimTypes.Email, existingUser.Email),
                new Claim(ClaimTypes.Name, existingUser.FullName),
                new Claim("userId", existingUser.UserID.ToString()),
                new Claim(UserSecurityStamp.ClaimType, stamp),
                new Claim("isManager", refreshPrimaryIsManager),
                new Claim("isVaad", refreshPrimaryIsVaad),
                new Claim("isTenant", refreshPrimaryIsTenant)
            };

            // Add building ID to claims if available
            if (primaryBuildingId > 0)
            {
                claimsList.Add(new Claim("buildingId", primaryBuildingId.ToString()));
            }

            // Keep the admin claim on refresh (re-checked against config, so removing an email revokes it)
            if (isAdmin)
            {
                claimsList.Add(new Claim("isAdmin", "true"));
            }

            var claims = claimsList.ToArray();
            var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(_config["Jwt:Key"]));
            var creds = new SigningCredentials(key, SecurityAlgorithms.HmacSha256);

            var token = new JwtSecurityToken(
                issuer: _config["Jwt:Issuer"],
                audience: _config["Jwt:Audience"],
                claims: claims,
                expires: DateTime.Now.AddHours(24), // New 24-hour token
                signingCredentials: creds);

            var jwt = new JwtSecurityTokenHandler().WriteToken(token);

            return Ok(new
            {
                token = jwt,
                message = "Token refreshed successfully.",
                expiresAt = DateTime.Now.AddHours(24)
            });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "refresh-token failed");
            return StatusCode(500, new { message = "Error refreshing token." });
        }
    }

    // Admin emails come from configuration (Admin:Emails), never from the client.
    private bool IsAdminEmail(string email)
    {
        if (string.IsNullOrWhiteSpace(email)) return false;
        var adminEmails = _config.GetSection("Admin:Emails").Get<string[]>() ?? Array.Empty<string>();
        return adminEmails.Any(e => string.Equals(e?.Trim(), email.Trim(), StringComparison.OrdinalIgnoreCase));
    }

    private static string GenerateVerificationCode() => LoginCodeService.GenerateCode();

    private Task<(EmailVerificationCode? Record, string Error)> CheckVerificationCodeAsync(string? email, string? code, string purpose) =>
        LoginCodeService.CheckCodeAsync(_context, email, code, purpose);
}

// Model classes
public class LoginModel
{
    private string? _email;
    public string? Email { get => _email; set => _email = value?.Trim(); }
    public string? Password { get; set; }

    // Login from vaad-admin: the link in the code e-mail opens it instead of vaad-app
    public bool AdminApp { get; set; }
}

public class LoginStepRequest
{
    public string? Challenge { get; set; }
    public string? Code { get; set; }
    public bool AdminApp { get; set; }
}

public class VerifyEmailRequest
{
    private string _email = "";
    [Required] public string Email { get => _email; set => _email = value?.Trim()!; }
    [Required] public string Code { get; set; }
}

public class ResendCodeRequest
{
    private string _email = "";
    [Required] public string Email { get => _email; set => _email = value?.Trim()!; }
}

public class CompleteRegistrationRequest
{
    private string _email = "";
    [Required] public string Email { get => _email; set => _email = value?.Trim()!; }
}

public class ForgotPasswordRequest
{
    private string _email = "";
    [Required] public string Email { get => _email; set => _email = value?.Trim()!; }
}

public class VerifyResetCodeRequest
{
    private string _email = "";
    [Required] public string Email { get => _email; set => _email = value?.Trim()!; }
    [Required] public string Code { get; set; }
}

public class ResetPasswordRequest
{
    private string _email = "";
    [Required] public string Email { get => _email; set => _email = value?.Trim()!; }
    [Required] public string Code { get; set; }
    [Required] public string NewPassword { get; set; }
}

public class UpdateUserApartmentBuildingRequest
{
    public int UserID { get; set; }
    public string City { get; set; }
    public string Address { get; set; }
    public string AddressNumber { get; set; }
    // REMOVED: public string ApartmentNumber { get; set; }
    public string? RelationshipType { get; set; } = "Resident";
    public bool RemoveExistingRelationships { get; set; } = false;
}

public class TempUserData
{
    public string Email { get; set; }
    public string FullName { get; set; }
    public string Phone { get; set; }
    public string Role { get; set; }
    public string City { get; set; }
    public string Address { get; set; }
    public string AddressNumber { get; set; }
    // REMOVED: public string ApartmentNumber { get; set; }
    public string PasswordHash { get; set; }
}