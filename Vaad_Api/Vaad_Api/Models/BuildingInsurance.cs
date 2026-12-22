using System.ComponentModel.DataAnnotations;

namespace VaadReact.Server.Models
{
    /// <summary>
    /// Building + third-party insurance policy (ביטוח מבנה וצד ג׳) of a building. Table: building_insurances.
    /// One active policy per building (upsert); soft delete like the other business tables (ApplicationDbContext.Audit.cs).
    /// </summary>
    public class BuildingInsurance
    {
        public const string DefaultInsuranceType = "ביטוח מבנה וצד ג׳";
        public const int DefaultReminderDays = 30;

        [Key]
        public int Id { get; set; }

        public int BuildingId { get; set; }

        [Required, MaxLength(100)]
        public string InsuranceType { get; set; } = DefaultInsuranceType;

        [MaxLength(150)]
        public string? InsurerName { get; set; }

        [MaxLength(100)]
        public string? PolicyNumber { get; set; }

        public DateTime? StartDate { get; set; }

        public DateTime ExpiryDate { get; set; }

        public int ReminderDaysBefore { get; set; } = DefaultReminderDays;

        [MaxLength(1000)]
        public string? Notes { get; set; }

        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
        public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;

        public Building? Building { get; set; }
    }

    /// <summary>Policy status, computed from ExpiryDate and ReminderDaysBefore against today's date in Israel.</summary>
    public static class InsuranceStatus
    {
        public const string Valid = "valid";       // תקין
        public const string Expiring = "expiring"; // עומד להסתיים
        public const string Expired = "expired";   // פג תוקף

        public static string Label(string status) => status switch
        {
            Expired => "פג תוקף",
            Expiring => "עומד להסתיים",
            _ => "תקין"
        };

        /// <summary>
        /// days_left = whole days from today to the expiry date (0 = ends today, negative = already expired).
        ///   expired  : the expiry date has passed (days_left &lt; 0)
        ///   expiring : 0..reminderDays days left (a policy ending today is still in force, so it is "expiring")
        ///   valid    : more than reminderDays days left
        /// </summary>
        public static (string status, int daysLeft) Compute(DateTime expiryDate, int reminderDays, DateTime today)
        {
            var daysLeft = (expiryDate.Date - today.Date).Days;
            if (daysLeft < 0) return (Expired, daysLeft);
            if (daysLeft <= Math.Max(0, reminderDays)) return (Expiring, daysLeft);
            return (Valid, daysLeft);
        }

        public static bool NeedsAlert(string status) => status == Expiring || status == Expired;
    }
}
