using Vaad_Api.Middleware;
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
    /// with IsManager or IsVaad = "כן". The isManager / isVaad claims are NOT enough - they describe one building only.
    ///
    /// Public external dashboard: a signed, unforgeable token for one building (see CreateDashboardToken), sent by the
    /// page as the "X-Dashboard-Token" header (or ?bid= query). Endpoints the dashboard reads are [AllowAnonymous] and
    /// call CanReadBuildingAsync, which accepts either a staff user of the building or a valid token for it.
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

        /// <summary>Same as CanManageAsync, or the request carries a valid dashboard token for this building.</summary>
        Task<bool> CanReadBuildingAsync(HttpContext httpContext, int buildingId);

        /// <summary>The building a valid dashboard token (header X-Dashboard-Token or ?bid=) grants, else null.</summary>
        int? DashboardBuildingId(HttpRequest request);

        string CreateDashboardToken(int buildingId);
        int? ReadDashboardToken(string? token);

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
            var write = _http.HttpContext is { } http && ViewOnlyMiddleware.IsWrite(http);
            return await _context.UserBuildings.AnyAsync(ub => ub.UserID == userId && ub.BuildingID == buildingId && ub.IsActive &&
                                                              (ub.IsManager == "כן" || ub.IsVaad == "כן") &&
                                                              (!write || !ub.ViewOnly));
        }

        public async Task<bool> CanReadBuildingAsync(HttpContext httpContext, int buildingId)
        {
            if (DashboardBuildingId(httpContext.Request) == buildingId) return true;
            return await CanManageAsync(httpContext.User, buildingId);
        }

        public int? DashboardBuildingId(HttpRequest request)
        {
            var token = request.Headers[DashboardTokenHeader].FirstOrDefault();
            if (string.IsNullOrWhiteSpace(token)) token = request.Query["bid"].FirstOrDefault();
            return ReadDashboardToken(token);
        }

        public Microsoft.AspNetCore.Mvc.ObjectResult Forbidden(string? message = null) =>
            new(new { success = false, message = message ?? DefaultForbiddenMessage }) { StatusCode = StatusCodes.Status403Forbidden };

        /* ---------- dashboard token: "d1." + base64url(buildingId[4] | HMAC-SHA256[16]) ---------- */

        private byte[] DashboardKey()
        {
            static bool IsReal(string? v) => !string.IsNullOrWhiteSpace(v) && v.Length >= 32 &&
                !v.StartsWith("YOUR_", StringComparison.OrdinalIgnoreCase) && !v.StartsWith("your-", StringComparison.OrdinalIgnoreCase);

            var secret = _configuration["ExternalDashboard:TokenKey"];
            if (!IsReal(secret)) secret = _configuration["Jwt:Key"];
            if (!IsReal(secret)) throw new InvalidOperationException("No dashboard-token secret is configured (ExternalDashboard:TokenKey or Jwt:Key)");
            return HMACSHA256.HashData(Encoding.UTF8.GetBytes(secret!), Encoding.UTF8.GetBytes("bildi-external-dashboard"));
        }

        public string CreateDashboardToken(int buildingId)
        {
            var id = BitConverter.GetBytes(buildingId);
            var mac = HMACSHA256.HashData(DashboardKey(), id).AsSpan(0, 16).ToArray();
            return "d1." + Base64UrlEncoder.Encode(id.Concat(mac).ToArray());
        }

        public int? ReadDashboardToken(string? token)
        {
            if (string.IsNullOrWhiteSpace(token) || !token.StartsWith("d1.", StringComparison.Ordinal)) return null;
            try
            {
                var bytes = Base64UrlEncoder.DecodeBytes(token[3..]);
                if (bytes.Length != 20) return null;
                var id = bytes.AsSpan(0, 4).ToArray();
                var expected = HMACSHA256.HashData(DashboardKey(), id).AsSpan(0, 16).ToArray();
                if (!CryptographicOperations.FixedTimeEquals(expected, bytes.AsSpan(4, 16))) return null;
                var buildingId = BitConverter.ToInt32(id);
                return buildingId > 0 ? buildingId : null;
            }
            catch
            {
                return null;
            }
        }
    }
}
