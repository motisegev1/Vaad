using System.Security.Cryptography;
using System.Text;

namespace Vaad_Api.Services
{
    /// <summary>
    /// Protects Israeli national ID numbers (תעודת זהות).
    ///
    /// The plain ID is never stored, logged or returned. What is stored is
    ///   "v1$" + BCrypt( Base64( HMAC-SHA256(pepper, normalizedId) ) )
    ///
    /// - The HMAC pepper is a server secret read from configuration ("NationalId:Pepper"),
    ///   never from code or the database, so a database leak alone does not let anyone
    ///   brute-force the small (~10^9) ID space.
    /// - BCrypt adds a per-user salt and a work factor on top, so even if the pepper also
    ///   leaks, every row has to be attacked separately and slowly.
    /// Verification is done server-side only.
    /// </summary>
    public interface INationalIdService
    {
        /// <summary>False when the server secret is missing or too short: IDs can then be neither saved nor verified.</summary>
        bool IsConfigured { get; }

        /// <summary>Normalizes to 9 digits (left-padded). Returns null when the input is not a valid ID.</summary>
        string? Normalize(string? rawId);

        /// <summary>Hashes a raw ID. Throws ArgumentException when the ID is invalid.</summary>
        string Hash(string rawId);

        /// <summary>Verifies a raw ID against a stored hash. Never throws on bad input.</summary>
        bool Verify(string? rawId, string? storedHash);

        /// <summary>Burns roughly the same time as a real Verify (used when no user matched).</summary>
        void DummyVerify();
    }

    public class NationalIdService : INationalIdService
    {
        private const string Prefix = "v1$";
        private const int WorkFactor = 10;
        private readonly byte[]? _pepper;
        private readonly Lazy<string> _dummyHash;

        public NationalIdService(IConfiguration config)
        {
            var configured = config["NationalId:Pepper"];
            if (!string.IsNullOrWhiteSpace(configured))
            {
                try { _pepper = Convert.FromBase64String(configured); }
                catch (FormatException) { _pepper = Encoding.UTF8.GetBytes(configured); }

                if (_pepper.Length < 32)
                {
                    _pepper = null; // too weak – treat as not configured
                }
            }

            _dummyHash = new Lazy<string>(() =>
                Prefix + BCrypt.Net.BCrypt.HashPassword("dummy-value-for-timing", BCrypt.Net.BCrypt.GenerateSalt(WorkFactor)));
        }

        public bool IsConfigured => _pepper != null;

        private byte[] Pepper => _pepper ?? throw new InvalidOperationException(
            "NationalId:Pepper is not configured (base64, at least 32 bytes). Set it via environment variable NationalId__Pepper or user-secrets.");

        public string? Normalize(string? rawId)
        {
            if (string.IsNullOrWhiteSpace(rawId)) return null;

            var digits = new string(rawId.Where(char.IsDigit).ToArray());
            // Reject inputs that contained anything except digits, spaces and dashes
            if (rawId.Any(c => !char.IsDigit(c) && c != '-' && c != ' ')) return null;
            if (digits.Length < 5 || digits.Length > 9) return null;

            var id = digits.PadLeft(9, '0');
            if (id == "000000000") return null;
            return IsValidChecksum(id) ? id : null;
        }

        /// <summary>Israeli ID check digit (Luhn-like).</summary>
        private static bool IsValidChecksum(string id)
        {
            int sum = 0;
            for (int i = 0; i < 9; i++)
            {
                int d = (id[i] - '0') * ((i % 2) + 1);
                sum += d > 9 ? d - 9 : d;
            }
            return sum % 10 == 0;
        }

        private string Hmac(string normalizedId)
        {
            using var hmac = new HMACSHA256(Pepper);
            return Convert.ToBase64String(hmac.ComputeHash(Encoding.UTF8.GetBytes(normalizedId)));
        }

        public string Hash(string rawId)
        {
            var id = Normalize(rawId) ?? throw new ArgumentException("Invalid national ID");
            return Prefix + BCrypt.Net.BCrypt.HashPassword(Hmac(id), BCrypt.Net.BCrypt.GenerateSalt(WorkFactor));
        }

        public bool Verify(string? rawId, string? storedHash)
        {
            try
            {
                var id = Normalize(rawId);
                if (id == null || string.IsNullOrEmpty(storedHash) || !storedHash.StartsWith(Prefix))
                {
                    DummyVerify();
                    return false;
                }
                return BCrypt.Net.BCrypt.Verify(Hmac(id), storedHash.Substring(Prefix.Length));
            }
            catch (InvalidOperationException)
            {
                throw; // missing pepper is a server configuration error, surface it
            }
            catch
            {
                return false;
            }
        }

        public void DummyVerify()
        {
            try { BCrypt.Net.BCrypt.Verify("x", _dummyHash.Value.Substring(Prefix.Length)); } catch { }
        }
    }
}
