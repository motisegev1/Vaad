namespace Vaad_Api.Services
{
    public interface IPhoneNumberService
    {
        string CleanPhoneNumber(string phoneNumber);
    }

    public class PhoneNumberService : IPhoneNumberService
    {
        private readonly ILogger<PhoneNumberService> _logger;

        public PhoneNumberService(ILogger<PhoneNumberService> logger)
        {
            _logger = logger;
        }



        public string CleanPhoneNumber(string phone)
        {
            if (string.IsNullOrEmpty(phone))
                return null;

            // Remove all non-digit characters first
            string digitsOnly = new string(phone.Where(char.IsDigit).ToArray());

            // If no digits, return null
            if (string.IsNullOrEmpty(digitsOnly))
                return null;

            // Handle different Israeli phone number formats

            // Mobile numbers (10 digits starting with 05)
            if (digitsOnly.Length == 10 && digitsOnly.StartsWith("05"))
            {
                // Format: 050-1234567
                return $"{digitsOnly.Substring(0, 3)}-{digitsOnly.Substring(3)}";
            }

            // Landline numbers (9 digits, various area codes)
            if (digitsOnly.Length == 9)
            {
                // Common area codes: 02, 03, 04, 08, 09
                string areaCode = digitsOnly.Substring(0, 2);
                if (areaCode == "02" || areaCode == "03" || areaCode == "04" ||
                    areaCode == "08" || areaCode == "09")
                {
                    // Format: 08-4196384
                    return $"{areaCode}-{digitsOnly.Substring(2)}";
                }
            }

            // Landline numbers with 10 digits (including leading zero)
            if (digitsOnly.Length == 10 && !digitsOnly.StartsWith("05"))
            {
                string areaCode = digitsOnly.Substring(0, 3);
                // Check for 3-digit area codes like 072, 073, 076, 077
                if (areaCode == "072" || areaCode == "073" || areaCode == "076" || areaCode == "077")
                {
                    // Format: 072-1234567
                    return $"{areaCode}-{digitsOnly.Substring(3)}";
                }
            }

            // Handle 8-digit numbers (add leading zero and format)
            if (digitsOnly.Length == 8)
            {
                // Assume it's missing leading zero for landline
                string withZero = "0" + digitsOnly;
                string areaCode = withZero.Substring(0, 2);
                if (areaCode == "02" || areaCode == "03" || areaCode == "04" ||
                    areaCode == "08" || areaCode == "09")
                {
                    return $"{areaCode}-{withZero.Substring(2)}";
                }
            }

            // International numbers (remove +972 and format as local)
            if (digitsOnly.StartsWith("972"))
            {
                string localNumber = "0" + digitsOnly.Substring(3);
                return CleanPhoneNumber(localNumber); // Recursive call with local format
            }

            // If we can't format it properly, return the original with basic formatting
            // This prevents null returns that cause database errors
            if (digitsOnly.Length >= 8)
            {
                // Basic formatting for unknown formats - at least ensure it's not null
                if (digitsOnly.Length == 9)
                {
                    return $"{digitsOnly.Substring(0, 2)}-{digitsOnly.Substring(2)}";
                }
                else if (digitsOnly.Length == 10)
                {
                    return $"{digitsOnly.Substring(0, 3)}-{digitsOnly.Substring(3)}";
                }
            }

            // Last resort: return original phone if it has some digits
            // This prevents null database errors
            return digitsOnly.Length > 0 ? digitsOnly : "000-0000000"; // Fallback for completely invalid numbers
        }
    }
}