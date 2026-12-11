using System.ComponentModel.DataAnnotations;

namespace VaadReact.Server.Models
{
    public class PaymentApp
    {
        [Key]
        public int PaymentAppID { get; set; }

        [Required]
        public int BuildingID { get; set; }

        [Required]
        public int SubscriptionID { get; set; }

        [Required]
        public decimal Amount { get; set; }

        [Required]
        public DateTime PaymentDate { get; set; }

        [Required]
        [StringLength(50)]
        public string PaymentStatus { get; set; } = "Pending"; // Pending, Completed, Failed, Refunded

        [Required]
        [StringLength(100)]
        public string PaymentMethod { get; set; } // CreditCard, BankTransfer, etc.

        public string? TransactionID { get; set; }

        public string? PaymentGatewayResponse { get; set; }

        public DateTime CreatedDate { get; set; } = DateTime.Now;

        // Navigation properties
        public virtual Building Building { get; set; }
        public virtual Subscription Subscription { get; set; }
    }
}