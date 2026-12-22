using System.Security.Cryptography;
using System.Text;
using Microsoft.IdentityModel.Tokens;

namespace Vaad_Api.Models
{
    /// <summary>
    /// Signed links for the public "external task" page (a supplier opens one task without logging in).
    ///
    /// Token = base64url( version[1] | taskId[4] | buildingId[4] | expiresUnixSeconds[8] | HMAC-SHA256[16] ).
    /// The HMAC covers everything before it, so a link reaches only the one task (and building) it was issued for,
    /// cannot be forged or altered without the server secret, and stops working after its expiry.
    /// The secret is ExternalTask:TokenKey when it is set to a real value (32+ chars), otherwise Jwt:Key;
    /// with neither, links are refused (exception).
    /// </summary>
    public static class EncryptionHelper
    {
        private const byte TokenVersion = 1;
        private const int PayloadLength = 1 + 4 + 4 + 8;
        private const int MacLength = 16;

        private static byte[] TaskLinkKey(IConfiguration configuration)
        {
            static bool IsReal(string? v) => !string.IsNullOrWhiteSpace(v) && v.Length >= 32 &&
                !v.StartsWith("YOUR_", StringComparison.OrdinalIgnoreCase) && !v.StartsWith("your-", StringComparison.OrdinalIgnoreCase);

            var secret = configuration["ExternalTask:TokenKey"];
            if (!IsReal(secret)) secret = configuration["Jwt:Key"];
            if (!IsReal(secret)) throw new InvalidOperationException("No external-task link secret is configured (ExternalTask:TokenKey or Jwt:Key)");
            // Derive a purpose-specific key so the raw JWT key is never used directly for these links
            return HMACSHA256.HashData(Encoding.UTF8.GetBytes(secret!), Encoding.UTF8.GetBytes("bildi-external-task-link"));
        }

        public static string CreateTaskLinkToken(IConfiguration configuration, int taskId, int buildingId, DateTime expiresUtc)
        {
            var payload = new byte[PayloadLength];
            payload[0] = TokenVersion;
            BitConverter.GetBytes(taskId).CopyTo(payload, 1);
            BitConverter.GetBytes(buildingId).CopyTo(payload, 5);
            BitConverter.GetBytes(new DateTimeOffset(DateTime.SpecifyKind(expiresUtc, DateTimeKind.Utc)).ToUnixTimeSeconds()).CopyTo(payload, 9);

            var mac = HMACSHA256.HashData(TaskLinkKey(configuration), payload).AsSpan(0, MacLength).ToArray();
            return Base64UrlEncoder.Encode(payload.Concat(mac).ToArray());
        }

        /// <summary>
        /// Validates the signature and expiry. Returns false for anything forged, altered, malformed or expired.
        /// </summary>
        public static bool TryReadTaskLinkToken(IConfiguration configuration, string? token, out int taskId, out int buildingId)
        {
            taskId = 0;
            buildingId = 0;
            if (string.IsNullOrWhiteSpace(token) || token.Length > 128) return false;

            byte[] bytes;
            try
            {
                bytes = Base64UrlEncoder.DecodeBytes(token);
            }
            catch
            {
                return false;
            }

            if (bytes.Length != PayloadLength + MacLength || bytes[0] != TokenVersion) return false;

            var payload = bytes.AsSpan(0, PayloadLength).ToArray();
            var expected = HMACSHA256.HashData(TaskLinkKey(configuration), payload).AsSpan(0, MacLength).ToArray();
            if (!CryptographicOperations.FixedTimeEquals(expected, bytes.AsSpan(PayloadLength, MacLength))) return false;

            var expiresUnix = BitConverter.ToInt64(payload, 9);
            if (DateTimeOffset.UtcNow.ToUnixTimeSeconds() > expiresUnix) return false;

            taskId = BitConverter.ToInt32(payload, 1);
            buildingId = BitConverter.ToInt32(payload, 5);
            return taskId > 0 && buildingId > 0;
        }
    }
}
