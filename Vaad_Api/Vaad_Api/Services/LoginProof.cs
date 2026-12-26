using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using Microsoft.IdentityModel.Tokens;

namespace Vaad_Api.Services
{
    /// <summary>
    /// Signed note the browser holds between the two login steps: "the password (or phone + ID) was right". The e-mailed
    /// code works only together with it. Its own audience, so it is never accepted as a session token, and one per kind
    /// of login. It carries the user's security stamp: a password change voids it.
    /// email: an address a tenant without one typed in at login, saved to the account only after its code was entered.
    /// </summary>
    public static class LoginProof
    {
        public const string Vaad = "login-step";
        public const string Tenant = "tenant-login-step";

        private const string EmailClaim = "newEmail";
        private static readonly TimeSpan Lifetime = TimeSpan.FromMinutes(30);

        private static SymmetricSecurityKey Key(IConfiguration config) => new(Encoding.UTF8.GetBytes(config["Jwt:Key"]!));
        private static string Audience(IConfiguration config, string kind) => $"{config["Jwt:Audience"]}-{kind}";

        public static string Create(IConfiguration config, string kind, int userId, string stamp, string? email = null)
        {
            var claims = new List<Claim> { new("userId", userId.ToString()), new(UserSecurityStamp.ClaimType, stamp) };
            if (email != null) claims.Add(new Claim(EmailClaim, email));
            var token = new JwtSecurityToken(
                issuer: config["Jwt:Issuer"],
                audience: Audience(config, kind),
                claims: claims,
                expires: DateTime.UtcNow.Add(Lifetime),
                signingCredentials: new SigningCredentials(Key(config), SecurityAlgorithms.HmacSha256));
            return new JwtSecurityTokenHandler().WriteToken(token);
        }

        /// <summary>The user, stamp and new e-mail (if any) in a valid note of this kind, otherwise null.</summary>
        public static (int UserId, string Stamp, string? NewEmail)? Read(IConfiguration config, string kind, string? token)
        {
            if (string.IsNullOrWhiteSpace(token)) return null;
            try
            {
                var principal = new JwtSecurityTokenHandler { MapInboundClaims = false }.ValidateToken(token, new TokenValidationParameters
                {
                    ValidIssuer = config["Jwt:Issuer"],
                    ValidAudience = Audience(config, kind),
                    IssuerSigningKey = Key(config),
                    ValidAlgorithms = new[] { SecurityAlgorithms.HmacSha256 },
                    ClockSkew = TimeSpan.Zero
                }, out _);
                var stamp = principal.FindFirst(UserSecurityStamp.ClaimType)?.Value;
                return int.TryParse(principal.FindFirst("userId")?.Value, out var userId) && !string.IsNullOrEmpty(stamp)
                    ? (userId, stamp, principal.FindFirst(EmailClaim)?.Value) : null;
            }
            catch (Exception ex) when (ex is SecurityTokenException or ArgumentException)
            {
                return null;
            }
        }
    }
}
