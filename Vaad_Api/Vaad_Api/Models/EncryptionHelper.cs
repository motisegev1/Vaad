using System.Security.Cryptography;
using System.Text;

namespace Vaad_Api.Models
{
    public static class EncryptionHelper
    {
        private static readonly string Key = "VaadHouseBuildingManagement2024!"; // 32 characters
        private static readonly string IV = "VaadSecureVector"; // 16 characters

        public static string Encrypt(string text)
        {
            try
            {
                using (Aes aes = Aes.Create())
                {
                    aes.Key = Encoding.UTF8.GetBytes(Key);
                    aes.IV = Encoding.UTF8.GetBytes(IV);
                    aes.Mode = CipherMode.CBC;
                    aes.Padding = PaddingMode.PKCS7;

                    using (var encryptor = aes.CreateEncryptor())
                    {
                        byte[] inputBytes = Encoding.UTF8.GetBytes(text);
                        byte[] encryptedBytes = encryptor.TransformFinalBlock(inputBytes, 0, inputBytes.Length);

                        // Convert to URL-safe base64
                        return Convert.ToBase64String(encryptedBytes)
                            .Replace("+", "-")
                            .Replace("/", "_")
                            .Replace("=", "");
                    }
                }
            }
            catch (Exception ex)
            {
                throw new Exception($"Encryption failed: {ex.Message}");
            }
        }

        public static string Decrypt(string encryptedText)
        {
            try
            {
                // Convert from URL-safe base64
                string base64 = encryptedText
                    .Replace("-", "+")
                    .Replace("_", "/");

                // Add padding if needed
                int padding = 4 - (base64.Length % 4);
                if (padding != 4)
                {
                    base64 += new string('=', padding);
                }

                using (Aes aes = Aes.Create())
                {
                    aes.Key = Encoding.UTF8.GetBytes(Key);
                    aes.IV = Encoding.UTF8.GetBytes(IV);
                    aes.Mode = CipherMode.CBC;
                    aes.Padding = PaddingMode.PKCS7;

                    using (var decryptor = aes.CreateDecryptor())
                    {
                        byte[] encryptedBytes = Convert.FromBase64String(base64);
                        byte[] decryptedBytes = decryptor.TransformFinalBlock(encryptedBytes, 0, encryptedBytes.Length);
                        return Encoding.UTF8.GetString(decryptedBytes);
                    }
                }
            }
            catch (Exception ex)
            {
                throw new Exception($"Decryption failed: {ex.Message}");
            }
        }

        public static string EncryptBuildingId(int buildingId)
        {
            string data = $"{buildingId}|{DateTime.UtcNow.Ticks}";
            return Encrypt(data);
        }

        public static int DecryptBuildingId(string encryptedData)
        {
            string decryptedData = Decrypt(encryptedData);
            string[] parts = decryptedData.Split('|');

            if (parts.Length != 2)
            {
                throw new Exception("Invalid encrypted data format");
            }

            if (!int.TryParse(parts[0], out int buildingId))
            {
                throw new Exception("Invalid building ID format in encrypted data");
            }

            // Optional: Check timestamp for link expiration (uncomment if needed)
            // long timestamp = long.Parse(parts[1]);
            // DateTime linkCreated = new DateTime(timestamp);
            // if (DateTime.UtcNow - linkCreated > TimeSpan.FromDays(30)) // 30 days expiration
            // {
            //     throw new Exception("Link has expired");
            // }

            return buildingId;
        }
    }
}
