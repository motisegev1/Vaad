using System.Security.Cryptography;
using System.Text;
using Microsoft.EntityFrameworkCore;
using Vaad_Api.Models;
using VaadReact.Server.Data;

namespace Vaad_Api.Services
{
    /// <summary>
    /// One-time codes sent by e-mail: the second step of every login, after the password (AuthController) or the
    /// tenant's phone + national ID (TenantAuthController). The purposes keep the two kinds of code apart.
    /// </summary>
    public class LoginCodeService
    {
        public const string VaadPurpose = "login";
        public const string TenantPurpose = "tenant-login";
        public const int ValidMinutes = 5;
        public const int ResendSeconds = 60;
        public const int MaxCodeAttempts = 5;

        // Local work: the login code is always this one, shown on the login screen, and no e-mail is sent.
        // Compiled only into Debug builds, so a published (Release) server never accepts it.
#if DEBUG
        private const string? LocalCode = "123456";
#else
        private const string? LocalCode = null;
#endif

        private readonly ApplicationDbContext _context;
        private readonly IEmailService _emailService;
        private readonly IConfiguration _config;
        private readonly IWebHostEnvironment _environment;

        public LoginCodeService(ApplicationDbContext context, IEmailService emailService, IConfiguration config, IWebHostEnvironment environment)
        {
            _context = context;
            _emailService = emailService;
            _config = config;
            _environment = environment;
        }

        /// <summary>Ok: a code is on its way. Sent: a new one went out now. WaitSeconds: until the next one may be sent.</summary>
        public record SendResult(bool Ok, bool Sent, int WaitSeconds)
        {
            /// <summary>What to tell the user: sentMessage only when an e-mail really went out.</summary>
            public string Message(string sentMessage) => LocalCode != null ? $"סביבת פיתוח: קוד האימות הוא {LocalCode} (לא נשלח מייל)."
                : Sent ? sentMessage
                : $"הקוד האחרון נשלח לפני פחות מדקה. אפשר לבקש קוד חדש בעוד {WaitSeconds} שניות.";
        }

        /// <summary>Sends a new code, at most once in ResendSeconds. adminApp: the link opens vaad-admin.</summary>
        public async Task<SendResult> SendAsync(string email, string fullName, string purpose, bool adminApp = false)
        {
            var (record, waitSeconds) = await IssueAsync(email, purpose, ValidMinutes, LocalCode);
            if (record == null) return new SendResult(true, false, waitSeconds); // the last code is still good

            if (LocalCode != null || await _emailService.SendLoginCodeEmailAsync(email, record.Code, fullName, Link(record.Code, purpose, adminApp), ValidMinutes,
                    hasPassword: purpose == VaadPurpose))
                return new SendResult(true, true, ResendSeconds);

            // Not delivered: remove it, so trying again right away sends a new one
            await DiscardAsync(record);
            return new SendResult(false, false, 0);
        }

        // One at a time, so two requests that arrive together (double click, two tabs) cannot both pass the cooldown check.
        // Held only for the database work, never while an e-mail is being sent.
        private static readonly SemaphoreSlim IssueLock = new(1, 1);

        /// <summary>
        /// Saves a new code in place of the old ones, at most once in ResendSeconds for each address and purpose.
        /// Record is null when the last code went out less than that ago; WaitSeconds says how long is left.
        /// Saves the context, together with any other change that is waiting in it.
        /// </summary>
        /// <param name="fixedCode">Local work only: this code, with no cooldown.</param>
        public async Task<(EmailVerificationCode? Record, int WaitSeconds)> IssueAsync(
            string email, string purpose, int validMinutes, string? fixedCode = null)
        {
            await IssueLock.WaitAsync();
            try
            {
                var oldCodes = await _context.EmailVerificationCodes
                    .Where(c => c.Email == email && c.Purpose == purpose)
                    .ToListAsync();

                var now = DateTime.Now;
                var recent = oldCodes.Where(c => !c.IsUsed && c.CreatedAt > now.AddSeconds(-ResendSeconds)).MaxBy(c => c.CreatedAt);
                if (recent != null && fixedCode == null)
                    return (null, Math.Clamp((int)Math.Ceiling((recent.CreatedAt.AddSeconds(ResendSeconds) - now).TotalSeconds), 1, ResendSeconds));

                _context.EmailVerificationCodes.RemoveRange(oldCodes);
                var record = new EmailVerificationCode
                {
                    Email = email,
                    Code = fixedCode ?? GenerateCode(),
                    CreatedAt = now,
                    ExpiresAt = now.AddMinutes(validMinutes),
                    Purpose = purpose
                };
                _context.EmailVerificationCodes.Add(record);
                await _context.SaveChangesAsync();
                return (record, ResendSeconds);
            }
            finally
            {
                IssueLock.Release();
            }
        }

        /// <summary>The e-mail was not delivered: without its code, trying again does not have to wait.</summary>
        public async Task DiscardAsync(EmailVerificationCode record)
        {
            _context.EmailVerificationCodes.Remove(record);
            await _context.SaveChangesAsync();
        }

        /// <summary>Uses up the code. WrongGuess: there was a live code and this was not it.</summary>
        public async Task<(bool Ok, bool WrongGuess, string Error)> UseAsync(string email, string? code, string purpose)
        {
            var hasLiveCode = await _context.EmailVerificationCodes.AnyAsync(c => c.Email == email && c.Purpose == purpose &&
                !c.IsUsed && c.ExpiresAt >= DateTime.Now && c.FailedAttempts < MaxCodeAttempts);
            if (!hasLiveCode) return (false, false, "הקוד כבר נוצל או פג תוקפו. אנא בקש קוד חדש.");

            var (record, error) = await CheckCodeAsync(_context, email, code, purpose);
            if (record == null) return (false, true, error);

            record.IsUsed = true;
            record.UsedAt = DateTime.Now;
            await _context.SaveChangesAsync();
            return (true, false, "");
        }

        // The link opens the login screen with the code filled in; it works in the browser where the login started (that one
        // holds the first step's proof). Everything is after the '#', so browsers do not send the code to the web server.
        // Production always uses the fixed site address; the config one is for local work.
        private string Link(string code, string purpose, bool adminApp)
        {
            var site = (_environment.IsDevelopment() ? _config["AppSettings:FrontendUrl"] : null) ?? EmailLayout.SiteUrl;
            var app = !adminApp ? $"{site.TrimEnd('/')}/#"
                : _environment.IsDevelopment() ? "http://localhost:3001/admin/#" // vaad-admin's dev server
                : EmailLayout.AdminUrl;
            return $"{app}/login?code={code}" +
                   (purpose == TenantPurpose ? "&as=tenant" : "");
        }

        // Cryptographically random 6-digit code
        public static string GenerateCode() => RandomNumberGenerator.GetInt32(100000, 1000000).ToString();

        // Checks a code against the latest unused one for (email, purpose). Every wrong guess is counted and the
        // code is burned after MaxCodeAttempts, so a 6-digit code cannot be brute-forced.
        public static async Task<(EmailVerificationCode? Record, string Error)> CheckCodeAsync(
            ApplicationDbContext context, string? email, string? code, string purpose)
        {
            const string wrong = "הקוד שגוי.";
            if (string.IsNullOrWhiteSpace(email) || string.IsNullOrWhiteSpace(code)) return (null, wrong);

            var record = await context.EmailVerificationCodes
                .Where(c => c.Email == email && c.Purpose == purpose && !c.IsUsed)
                .OrderByDescending(c => c.CreatedAt)
                .FirstOrDefaultAsync();
            if (record == null) return (null, wrong);

            if (record.ExpiresAt < DateTime.Now) return (null, "הקוד פג תוקף. אנא בקש קוד חדש.");

            if (record.FailedAttempts >= MaxCodeAttempts)
            {
                return (null, "יותר מדי ניסיונות שגויים. אנא בקש קוד חדש.");
            }

            var matches = CryptographicOperations.FixedTimeEquals(
                Encoding.UTF8.GetBytes(record.Code), Encoding.UTF8.GetBytes(code.Trim()));
            if (!matches)
            {
                record.FailedAttempts++;
                await context.SaveChangesAsync();
                return (null, record.FailedAttempts >= MaxCodeAttempts
                    ? "יותר מדי ניסיונות שגויים. אנא בקש קוד חדש."
                    : wrong);
            }

            return (record, "");
        }
    }
}
