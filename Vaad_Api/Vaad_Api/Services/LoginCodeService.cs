using System.Security.Cryptography;
using System.Text;
using Microsoft.EntityFrameworkCore;
using Vaad_Api.Models;
using VaadReact.Server.Data;

namespace Vaad_Api.Services
{
    /// <summary>
    /// One-time login codes sent by e-mail, for the vaad login (AuthController) and the tenant login
    /// (TenantAuthController). The callers decide who may log in; the purposes keep the two kinds of code apart.
    /// </summary>
    public class LoginCodeService
    {
        public const string VaadPurpose = "login";
        public const string TenantPurpose = "tenant-login";
        public const int ValidMinutes = 10;
        public const int ResendSeconds = 60;
        public const int MaxCodeAttempts = 5;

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

        /// <summary>Sends a new code. False when the e-mail could not be sent.</summary>
        public async Task<bool> SendAsync(string email, string fullName, string purpose)
        {
            var oldCodes = await _context.EmailVerificationCodes
                .Where(c => c.Email == email && c.Purpose == purpose)
                .ToListAsync();

            // A code went out a moment ago: it is still good, do not flood the mailbox
            var now = DateTime.Now;
            if (oldCodes.Any(c => !c.IsUsed && c.CreatedAt > now.AddSeconds(-ResendSeconds))) return true;

            _context.EmailVerificationCodes.RemoveRange(oldCodes);
            var record = new EmailVerificationCode
            {
                Email = email,
                Code = GenerateCode(),
                CreatedAt = now,
                ExpiresAt = now.AddMinutes(ValidMinutes),
                Purpose = purpose
            };
            _context.EmailVerificationCodes.Add(record);
            await _context.SaveChangesAsync();

            if (await _emailService.SendLoginCodeEmailAsync(email, record.Code, fullName, Link(email, record.Code, purpose), ValidMinutes))
                return true;

            // Not delivered: remove it, so trying again right away sends a new one
            _context.EmailVerificationCodes.Remove(record);
            await _context.SaveChangesAsync();
            return false;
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

        // The link opens the login screen with the e-mail and code filled in. Everything is after the '#', so browsers do
        // not send the code to the web server. Production always uses the fixed site address; the config one is for local work.
        private string Link(string email, string code, string purpose)
        {
            var site = (_environment.IsDevelopment() ? _config["AppSettings:FrontendUrl"] : null) ?? EmailLayout.SiteUrl;
            return $"{site.TrimEnd('/')}/#/login?email={Uri.EscapeDataString(email)}&code={code}" +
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
