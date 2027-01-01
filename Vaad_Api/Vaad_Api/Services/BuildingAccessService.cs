using Vaad_Api.Middleware;
using System.Buffers.Binary;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using VaadReact.Server.Data;

namespace Vaad_Api.Services
{
    /// <summary>
    /// One place for "may the caller touch this building?" decisions.
    ///
    /// Staff (JWT) rule: a system admin (isAdmin claim), or an ACTIVE UserBuildings row for (userId claim, buildingId)
    /// with IsManager or IsVaad = "כן", while the building's subscription is not locked. The isManager / isVaad claims are NOT enough - they describe one building only.
    ///
    /// Public external dashboard: a signed, unforgeable token for one building (see CreateDashboardTokenAsync) with an
    /// expiry date, revocable per building (Building.DashboardLinkVersion). Sent by the page as the "X-Dashboard-Token" header (or ?bid= query). Endpoints the dashboard reads are [AllowAnonymous] and
    /// call CanReadBuildingAsync, which accepts either a staff user of the building or a valid token for it.
    /// A link holder is not staff: when CanManageAsync is false, return only the fields the dashboard shows.
    ///
    /// Usage in a controller (inject IBuildingAccess):
    ///   if (!await _access.CanManageAsync(User, buildingId)) return _access.Forbidden();
    ///   // entity by id: load it first, then check its BuildingID
    /// </summary>
    public interface IBuildingAccess
    {
        bool IsAdmin(ClaimsPrincipal user);
        int? UserId(ClaimsPrincipal user);

        /// <summary>Admin, or active manager / vaad member of the building. In a request that writes
        /// (ViewOnlyMiddleware.IsWrite) a view-only member is refused.</summary>
        Task<bool> CanManageAsync(ClaimsPrincipal user, int buildingId);

        /// <summary>Same as CanManageAsync, or the request carries a valid dashboard token for this building
        /// (refused, like staff, while the building's subscription is locked).</summary>
        Task<bool> CanReadBuildingAsync(HttpContext httpContext, int buildingId);

        /// <summary>The building a valid dashboard token (header X-Dashboard-Token or ?bid=) grants, else null.</summary>
        Task<int?> DashboardBuildingIdAsync(HttpRequest request);

        /// <summary>Null when the building does not exist.</summary>
        Task<string?> CreateDashboardTokenAsync(int buildingId, DateTime expiresUtc);
        /// <summary>The token's building, or null when it is forged, expired or revoked.</summary>
        Task<int?> ReadDashboardTokenAsync(string? token);

        /// <summary>403 with a Hebrew message, in the { success, message } shape the clients read.</summary>
        Microsoft.AspNetCore.Mvc.ObjectResult Forbidden(string? message = null);
    }

    public class BuildingAccessService : IBuildingAccess
    {
        public const string DashboardTokenHeader = "X-Dashboard-Token";
        private const string DefaultForbiddenMessage = "אין לך הרשאה לבניין זה";

        private readonly ApplicationDbContext _context;
        private readonly IConfiguration _configuration;
        private readonly IHttpContextAccessor _http;

        public BuildingAccessService(ApplicationDbContext context, IConfiguration configuration, IHttpContextAccessor http)
        {
            _context = context;
            _configuration = configuration;
            _http = http;
        }

        public bool IsAdmin(ClaimsPrincipal user) => user?.FindFirst("isAdmin")?.Value == "true";

        public int? UserId(ClaimsPrincipal user) =>
            int.TryParse(user?.FindFirst("userId")?.Value, out var id) ? id : null;

        public async Task<bool> CanManageAsync(ClaimsPrincipal user, int buildingId)
        {
            if (user?.Identity?.IsAuthenticated != true) return false;
            if (IsAdmin(user)) return true;
            if (UserId(user) is not int userId) return false;
            if (_http.HttpContext is { } request && await SubscriptionLock.IsLockedForRequestAsync(request, buildingId)) return false;
            var write = _http.HttpContext is { } http && ViewOnlyMiddleware.IsWrite(http);
            return await _context.UserBuildings.AnyAsync(ub => ub.UserID == userId && ub.BuildingID == buildingId && ub.IsActive &&
                                                              (ub.IsManager == "כן" || ub.IsVaad == "כן") &&
                                                              (!write || !ub.ViewOnly));
        }

        public async Task<bool> CanReadBuildingAsync(HttpContext httpContext, int buildingId)
        {
            if (await DashboardBuildingIdAsync(httpContext.Request) == buildingId)
                return await SubscriptionLock.RefusePublicLinkAsync(httpContext, buildingId) == null;
            return await CanManageAsync(httpContext.User, buildingId);
        }

        public Task<int?> DashboardBuildingIdAsync(HttpRequest request)
        {
            var token = request.Headers[DashboardTokenHeader].FirstOrDefault();
            if (string.IsNullOrWhiteSpace(token)) token = request.Query["bid"].FirstOrDefault();
            return ReadDashboardTokenAsync(token);
        }

        public Microsoft.AspNetCore.Mvc.ObjectResult Forbidden(string? message = null) =>
            new(new
            {
                success = false,
                message = _http.HttpContext is { } http && SubscriptionLock.WasRefused(http)
                    ? SubscriptionLock.Message
                    : message ?? DefaultForbiddenMessage
            }) { StatusCode = StatusCodes.Status403Forbidden };

        /* ---------- dashboard token: "d2." + base64url(buildingId[4] | linkVersion[4] | expiry unix seconds[8] | HMAC-SHA256[16]) ----------
           Links sent before 2026-12-31 are "d1." + base64url(buildingId[4] | HMAC[16]), with no expiry. They keep working until
           LegacyTokensEndUtc, so installed screens can be moved to a new link, unless the building's links were revoked. */

        private const string TokenPrefix = "d2.";
        private const string LegacyTokenPrefix = "d1.";
        private const int PayloadLength = 16;
        private const int LegacyPayloadLength = 4;
        private const int MacLength = 16;
        private static readonly DateTime LegacyTokensEndUtc = new(2027, 2, 1, 0, 0, 0, DateTimeKind.Utc);

        private byte[] DashboardKey()
        {
            static bool IsReal(string? v) => !string.IsNullOrWhiteSpace(v) && v.Length >= 32 &&
                !v.StartsWith("YOUR_", StringComparison.OrdinalIgnoreCase) && !v.StartsWith("your-", StringComparison.OrdinalIgnoreCase);

            var secret = _configuration["ExternalDashboard:TokenKey"];
            if (!IsReal(secret)) secret = _configuration["Jwt:Key"];
            if (!IsReal(secret)) throw new InvalidOperationException("No dashboard-token secret is configured (ExternalDashboard:TokenKey or Jwt:Key)");
            return HMACSHA256.HashData(Encoding.UTF8.GetBytes(secret!), Encoding.UTF8.GetBytes("bildi-external-dashboard"));
        }

        private byte[] Sign(byte[] payload) => HMACSHA256.HashData(DashboardKey(), payload).AsSpan(0, MacLength).ToArray();

        public async Task<string?> CreateDashboardTokenAsync(int buildingId, DateTime expiresUtc)
        {
            if (await LinkVersionAsync(buildingId) is not int version) return null;

            var payload = new byte[PayloadLength];
            BinaryPrimitives.WriteInt32LittleEndian(payload.AsSpan(0, 4), buildingId);
            BinaryPrimitives.WriteInt32LittleEndian(payload.AsSpan(4, 4), version);
            BinaryPrimitives.WriteInt64LittleEndian(payload.AsSpan(8, 8), new DateTimeOffset(expiresUtc, TimeSpan.Zero).ToUnixTimeSeconds());
            return TokenPrefix + Base64UrlEncoder.Encode(payload.Concat(Sign(payload)).ToArray());
        }

        public async Task<int?> ReadDashboardTokenAsync(string? token)
        {
            if (Verify(token) is not var (buildingId, version)) return null;
            return await LinkVersionAsync(buildingId) == version ? buildingId : null;
        }

        /// <summary>Null when the building does not exist (or was deleted).</summary>
        private Task<int?> LinkVersionAsync(int buildingId) =>
            _context.Buildings.Where(b => b.BuildingID == buildingId).Select(b => (int?)b.DashboardLinkVersion).FirstOrDefaultAsync();

        /// <summary>Checks signature and expiry only; the caller compares the version with the building's current one.</summary>
        private (int BuildingId, int Version)? Verify(string? token)
        {
            if (string.IsNullOrWhiteSpace(token)) return null;
            var legacy = token.StartsWith(LegacyTokenPrefix, StringComparison.Ordinal);
            if (!legacy && !token.StartsWith(TokenPrefix, StringComparison.Ordinal)) return null;
            if (legacy && DateTime.UtcNow >= LegacyTokensEndUtc) return null;

            byte[] bytes;
            try { bytes = Base64UrlEncoder.DecodeBytes(token[TokenPrefix.Length..]); }
            catch { return null; }

            var payloadLength = legacy ? LegacyPayloadLength : PayloadLength;
            if (bytes.Length != payloadLength + MacLength) return null;
            var payload = bytes.AsSpan(0, payloadLength).ToArray();
            if (!CryptographicOperations.FixedTimeEquals(Sign(payload), bytes.AsSpan(payloadLength))) return null;

            var buildingId = BinaryPrimitives.ReadInt32LittleEndian(payload);
            if (buildingId <= 0) return null;
            if (legacy) return (buildingId, 0);

            var expires = BinaryPrimitives.ReadInt64LittleEndian(payload.AsSpan(8, 8));
            if (DateTimeOffset.UtcNow.ToUnixTimeSeconds() >= expires) return null;
            return (buildingId, BinaryPrimitives.ReadInt32LittleEndian(payload.AsSpan(4, 4)));
        }
    }
}
