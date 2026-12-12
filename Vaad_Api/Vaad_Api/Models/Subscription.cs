using System.ComponentModel.DataAnnotations;

namespace VaadReact.Server.Models
{
    public class Subscription
    {
        // Length of the free trial for a new building (matches the landing page)
        public const int TrialDays = 14;

        // Price of the smallest plan (up to 16 apartments); the stored default before a plan is chosen
        public const decimal DefaultMonthlyPrice = 59.00m;

        [Key]
        public int SubscriptionID { get; set; }

        [Required]
        public int BuildingID { get; set; }

        [Required]
        public DateTime TrialStartDate { get; set; }

        [Required]
        public DateTime TrialEndDate { get; set; }

        public DateTime? LastPaymentDate { get; set; }

        public DateTime? NextPaymentDue { get; set; }

        [Required]
        [StringLength(50)]
        public string SubscriptionStatus { get; set; } = "Trial"; // Trial, Active, Overdue, Suspended

        [Required]
        public decimal MonthlyPrice { get; set; } = DefaultMonthlyPrice;

        public DateTime CreatedDate { get; set; } = DateTime.Now;

        public DateTime? LastUpdated { get; set; }

        public string? Notes { get; set; }

        // Navigation property
        public virtual Building Building { get; set; }
    }
}