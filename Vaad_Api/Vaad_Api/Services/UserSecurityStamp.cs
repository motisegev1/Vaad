using System.Collections.Concurrent;
using System.Security.Cryptography;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.EntityFrameworkCore;
using VaadReact.Server.Data;

namespace Vaad_Api.Services
{
    /// <summary>
    /// Staff JWTs carry the user's security stamp ("sstamp"). The stamp changes with the password
    /// (ApplicationDbContext.RotateSecurityStamps), so a password reset revokes every token issued before it.
    /// A deleted (soft-deleted) user has no stamp to match, so their tokens stop working too.
    /// Stamps are cached for a short time to avoid a DB read per request.
    /// </summary>
    public static class UserSecurityStamp
    {
        public const string ClaimType = "sstamp";
        private static readonly TimeSpan CacheFor = TimeSpan.FromSeconds(60);
        private static readonly ConcurrentDictionary<int, (string? Stamp, DateTime Until)> Cache = new();

        public static string NewStamp() => Convert.ToHexString(RandomNumberGenerator.GetBytes(16));

        public static void Forget(int userId) => Cache.TryRemove(userId, out _);

        /// <summary>The user's stamp, creating one for a user that has none yet (accounts made before the column existed).</summary>
        public static async Task<string> EnsureAsync(ApplicationDbContext context, VaadReact.Server.Models.Users user)
        {
            if (string.IsNullOrEmpty(user.SecurityStamp))
            {
                user.SecurityStamp = NewStamp();
                await context.SaveChangesAsync();
                Forget(user.UserID);
            }
            return user.SecurityStamp!;
        }

        /// <summary>JwtBearer OnTokenValidated: reject a staff token whose stamp no longer matches the user's.</summary>
        public static async Task ValidateAsync(TokenValidatedContext context)
        {
            var principal = context.Principal;
            var stamp = principal?.FindFirst(ClaimType)?.Value;
            if (!int.TryParse(principal?.FindFirst("userId")?.Value, out var userId)) return;

            // Tokens issued before this check existed carry no stamp; they expire within 24 hours.
            if (string.IsNullOrEmpty(stamp)) return;

            string? current;
            if (Cache.TryGetValue(userId, out var cached) && cached.Until > DateTime.UtcNow)
            {
                current = cached.Stamp;
            }
            else
            {
                var db = context.HttpContext.RequestServices.GetRequiredService<ApplicationDbContext>();
                current = await db.Users.AsNoTracking().Where(u => u.UserID == userId).Select(u => u.SecurityStamp).FirstOrDefaultAsync();
                Cache[userId] = (current, DateTime.UtcNow.Add(CacheFor));
            }

            if (current == null || !CryptographicOperations.FixedTimeEquals(
                    System.Text.Encoding.UTF8.GetBytes(current), System.Text.Encoding.UTF8.GetBytes(stamp)))
            {
                context.Fail("The session was revoked");
            }
        }
    }
}
