namespace Vaad_Api.Services
{
    /// <summary>
    /// Tenant (דייר) sessions use their own JWT audience and authentication scheme.
    /// The default scheme only accepts the vaad audience, so a tenant token is rejected by
    /// every existing vaad/manager endpoint (most of them only check [Authorize]).
    /// Tenant endpoints opt in with [Authorize(AuthenticationSchemes = TenantAuth.Scheme, Policy = TenantAuth.Policy)].
    /// </summary>
    public static class TenantAuth
    {
        public const string Scheme = "TenantBearer";
        public const string Policy = "TenantOnly";
        public const string LoginRateLimitPolicy = "tenant-login";
        public const string PortalClaim = "portal";
        public const string PortalValue = "tenant";

        public static string Audience(IConfiguration config) =>
            config["Jwt:TenantAudience"] ?? $"{config["Jwt:Audience"]}-tenant";
    }
}
