namespace Vaad_Api.Services
{
    // Rate limit for the staff auth endpoints that take a password or a 6-digit code
    // (login, register, forgot / reset password, e-mail verification, resend code): per client IP.
    public static class AuthRateLimit
    {
        public const string Policy = "auth-sensitive";
        public const int PermitLimit = 20;
        public static readonly TimeSpan Window = TimeSpan.FromMinutes(5);

        // Behind Cloudflare the connection comes from an edge server; the visitor's IP is in CF-Connecting-IP
        public static string ClientKey(HttpContext httpContext) =>
            httpContext.Request.Headers["CF-Connecting-IP"].FirstOrDefault()
            ?? httpContext.Connection.RemoteIpAddress?.ToString()
            ?? "unknown";
    }
}
