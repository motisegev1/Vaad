using System.Security.Cryptography;
using System.Text;
using Microsoft.EntityFrameworkCore;
using VaadReact.Server.Data;

namespace Vaad_Api.Services
{
    /// <summary>
    /// Encrypts the passwords kept in the building vault (PersonalInformation.Password) at rest, with AES-256-GCM.
    /// Stored form: "v1:" + base64(nonce[12] | tag[16] | ciphertext). A value without the prefix is a legacy
    /// plain-text value; it is returned as-is and encrypted at startup (EncryptLegacyAsync).
    ///
    /// Key: Vault:EncryptionKey when set to a real value (32+ chars), otherwise derived from Jwt:Key.
    /// The key must never change once data is encrypted with it, or the stored passwords can no longer be read.
    /// </summary>
    public interface IVaultCrypto
    {
        string? Encrypt(string? plain);
        string? Decrypt(string? stored);
    }

    public class VaultCrypto : IVaultCrypto
    {
        private const string Prefix = "v1:";
        private readonly byte[] _key;

        public VaultCrypto(IConfiguration configuration)
        {
            static bool IsReal(string? v) => !string.IsNullOrWhiteSpace(v) && v.Length >= 32 &&
                !v.StartsWith("YOUR_", StringComparison.OrdinalIgnoreCase) && !v.StartsWith("your-", StringComparison.OrdinalIgnoreCase);

            var secret = configuration["Vault:EncryptionKey"];
            if (!IsReal(secret)) secret = configuration["Jwt:Key"];
            if (!IsReal(secret)) throw new InvalidOperationException("No vault encryption secret is configured (Vault:EncryptionKey or Jwt:Key)");
            _key = HMACSHA256.HashData(Encoding.UTF8.GetBytes(secret!), Encoding.UTF8.GetBytes("bildi-vault-v1"));
        }

        public static bool IsEncrypted(string? value) => value != null && value.StartsWith(Prefix, StringComparison.Ordinal);

        public string? Encrypt(string? plain)
        {
            if (string.IsNullOrEmpty(plain) || IsEncrypted(plain)) return plain;
            var data = Encoding.UTF8.GetBytes(plain);
            var nonce = RandomNumberGenerator.GetBytes(12);
            var tag = new byte[16];
            var cipher = new byte[data.Length];
            using (var aes = new AesGcm(_key, 16)) aes.Encrypt(nonce, data, cipher, tag);
            return Prefix + Convert.ToBase64String(nonce.Concat(tag).Concat(cipher).ToArray());
        }

        public string? Decrypt(string? stored)
        {
            if (!IsEncrypted(stored)) return stored;
            try
            {
                var bytes = Convert.FromBase64String(stored![Prefix.Length..]);
                if (bytes.Length < 28) return null;
                var plain = new byte[bytes.Length - 28];
                using (var aes = new AesGcm(_key, 16)) aes.Decrypt(bytes.AsSpan(0, 12), bytes.AsSpan(28), bytes.AsSpan(12, 16), plain);
                return Encoding.UTF8.GetString(plain);
            }
            catch (Exception ex) when (ex is CryptographicException or FormatException)
            {
                return null; // wrong key or damaged value: never return the ciphertext as if it were the password
            }
        }

        /// <summary>Encrypts vault passwords still stored as plain text. Run once at startup; idempotent.</summary>
        public static async Task<int> EncryptLegacyAsync(ApplicationDbContext context, IVaultCrypto crypto)
        {
            var rows = await context.PersonalInformation.IgnoreQueryFilters()
                .Where(p => p.Password != null && p.Password != "" && !p.Password.StartsWith(Prefix))
                .ToListAsync();
            foreach (var row in rows) row.Password = crypto.Encrypt(row.Password);
            if (rows.Count > 0) await context.SaveChangesAsync();
            return rows.Count;
        }
    }
}
