using System.Text.RegularExpressions;
using Vaad_Api.ModelDTO;
using VaadReact.Server.Models;

namespace Vaad_Api.Validation
{
    /// <summary>Checks shared by the controllers. Each returns null when valid, else a Hebrew message for the user.</summary>
    public static class InputRules
    {
        public const decimal MaxAmount = 10_000_000m;
        public const int MaxVaadMonthly = 100_000;

        public static bool IsEmail(string? email) =>
            email != null && email.Length <= 255 && Regex.IsMatch(email, @"^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$");

        /// <summary>9-10 digits with a leading 0, or the same with a 972 prefix; no letters.</summary>
        public static bool IsPhone(string? phone)
        {
            if (string.IsNullOrWhiteSpace(phone) || !Regex.IsMatch(phone.Trim(), @"^[\d\s()+.\-]+$")) return false;
            var digits = new string(phone.Where(char.IsAsciiDigit).ToArray());
            if (digits.StartsWith("972")) digits = "0" + digits[3..].TrimStart('0');
            return Regex.IsMatch(digits, @"^0\d{8,9}$");
        }

        public static bool IsYear(int year) => year is >= 2000 and <= 2100;

        public static bool IsDate(DateTime date) => date.Year is >= 1900 and <= 2100;

        /// <summary>A date written as text (Excel import): ISO or day-first. Null when it is not a real date.</summary>
        public static DateTime? ParseDate(string? text)
        {
            text = text?.Trim();
            if (string.IsNullOrEmpty(text)) return null;
            string[] formats = { "yyyy-MM-dd", "dd/MM/yyyy", "d/M/yyyy", "dd.MM.yyyy", "d.M.yyyy", "dd-MM-yyyy", "d-M-yyyy", "dd/MM/yy", "d/M/yy" };
            var invariant = System.Globalization.CultureInfo.InvariantCulture;
            var ok = DateTime.TryParseExact(text, formats, invariant, System.Globalization.DateTimeStyles.None, out var date) ||
                     (Regex.IsMatch(text, @"^\d{4}-\d{2}-\d{2}[T ]") && DateTime.TryParse(text, invariant, System.Globalization.DateTimeStyles.None, out date));
            return ok && IsDate(date) ? date : null;
        }

        public static string? Amount(decimal amount) =>
            amount <= 0 ? "יש להזין סכום גדול מ-0" : amount > MaxAmount ? "הסכום שהוזן גדול מדי" : null;

        /// <summary>
        /// A building with more apartments cannot be created (sign-up, "add building", admin create). Existing larger
        /// buildings keep working, but no building can grow past the limit (ApartmentsChange). Mirrored in vaad-app config/subscriptionPlans.js (MAX_NEW_BUILDING_APARTMENTS).
        /// </summary>
        public const int MaxNewBuildingApartments = SubscriptionPricing.MaxApartments;

        // Trimmed, without invisible direction marks, and with every run of spaces as one
        private static string? OneSpace(string? text) =>
            text == null ? null : Regex.Replace(Regex.Replace(text, @"\p{Cf}", ""), @"\s+", " ").Trim();

        /// <summary>Address and size of a new building. Cleans the values in place: "דרך  הים" and "דרך הים" are the same building.</summary>
        public static string? NewBuilding(ref string? city, ref string? address, ref string? addressNumber, int? numApartments, int? numFloors)
        {
            city = OneSpace(city);
            address = OneSpace(address);
            addressNumber = OneSpace(addressNumber);
            if (string.IsNullOrEmpty(city)) return "עיר הוא שדה חובה";
            if (city.Length > 100) return "שם העיר ארוך מדי (עד 100 תווים)";
            if (string.IsNullOrEmpty(address)) return "רחוב הוא שדה חובה";
            if (address.Length > 200) return "שם הרחוב ארוך מדי (עד 200 תווים)";
            if (string.IsNullOrEmpty(addressNumber)) return "מספר בית הוא שדה חובה";
            if (addressNumber.Length > 10) return "מספר הבית ארוך מדי (עד 10 תווים)";
            if (numApartments is null or < 1) return $"מספר הדירות חייב להיות מספר שלם בין 1 ל-{MaxNewBuildingApartments}";
            if (numApartments > MaxNewBuildingApartments) return $"וועד AI תומכת בבניינים של עד {MaxNewBuildingApartments} דירות. לא ניתן לרשום בניין גדול יותר.";
            if (numFloors is < 0 or > 200) return "מספר הקומות חייב להיות בין 0 ל-200";
            return null;
        }

        /// <summary>
        /// Apartment count of an existing building: cannot be raised above the limit. A building that is already larger
        /// can keep its count (its other details stay editable). Lowering is for an admin only (BuildingController).
        /// </summary>
        public static string? ApartmentsChange(int current, int next) =>
            next > MaxNewBuildingApartments && next > current
                ? $"לא ניתן להגדיל את מספר הדירות מעל {Math.Max(current, MaxNewBuildingApartments)}. וועד AI תומכת בבניינים של עד {MaxNewBuildingApartments} דירות."
                : null;

        /// <summary>Sign-up form. Trims the values in place.</summary>
        public static string? Registration(UserAddUpdateDTO r)
        {
            r.FullName = r.FullName?.Trim();
            r.Email = r.Email?.Trim();
            r.Phone = r.Phone?.Trim();
            if (string.IsNullOrEmpty(r.FullName)) return "שם מלא הוא שדה חובה";
            if (r.FullName.Length is < 2 or > 100) return "שם מלא חייב להכיל בין 2 ל-100 תווים";
            if (string.IsNullOrEmpty(r.Email)) return "דואר אלקטרוני הוא שדה חובה";
            if (!IsEmail(r.Email)) return "כתובת המייל אינה תקינה";
            if (string.IsNullOrEmpty(r.Phone)) return "טלפון הוא שדה חובה";
            if (!IsPhone(r.Phone)) return "מספר הטלפון אינו תקין (9-10 ספרות)";
            if (string.IsNullOrWhiteSpace(r.Password)) return "סיסמה היא שדה חובה";
            // Same rules as the form (Pages/Account/Registry.jsx)
            if (r.Password.Length is < 8 or > 100 || !Regex.IsMatch(r.Password, "[a-z]") || !Regex.IsMatch(r.Password, "[0-9]"))
                return "הסיסמה חייבת להכיל לפחות 8 תווים, אות קטנה באנגלית וספרה";
            if (r.IsVaad is not ("כן" or "לא")) return "יש לבחור תפקיד";

            var (city, address, number) = (r.City, r.Address, r.AddressNumber);
            var error = NewBuilding(ref city, ref address, ref number, r.NumApartments, r.NumFloors);
            (r.City, r.Address, r.AddressNumber) = (city, address, number);
            return error;
        }

        /// <summary>Details of a resident. An e-mail that is already stored (currentEmail) is not checked again.</summary>
        public static string? Resident(UserAddUpdateDTO u, string? currentEmail = null)
        {
            if (u.VaadMonthly is < 0 or > MaxVaadMonthly) return "דמי הוועד חייבים להיות בין 0 ל-100,000 ₪";
            if (u.FloorNumber is < -20 or > 300) return "מספר הקומה אינו תקין";
            if (!string.IsNullOrWhiteSpace(u.Email) && u.Email.Trim() != currentEmail && !IsEmail(u.Email.Trim())) return "כתובת המייל אינה תקינה";
            return null;
        }
    }
}
