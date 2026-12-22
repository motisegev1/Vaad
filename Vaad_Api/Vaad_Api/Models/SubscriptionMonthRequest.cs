using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace Vaad_Api.Models
{
    // One month of the Bildi subscription that the vaad reported as paid by bank transfer (#/subscription-payment),
    // waiting for the system admin to confirm the transfer arrived. Approval turns it into a manual month payment
    // (BuildingPayments), which is what the billing calculator counts as paid.
    public class SubscriptionMonthRequest
    {
        public const string Pending = "Pending";
        public const string Approved = "Approved";

        // How the vaad says it paid (payment page tabs)
        public const string BankTransfer = "bank_transfer";
        public const string Bit = "bit";
        public const string PayBox = "paybox";
        public static readonly IReadOnlySet<string> PaymentMethods = new HashSet<string> { BankTransfer, Bit, PayBox };

        public static string PaymentMethodName(string? method) => method switch
        {
            Bit => "Bit",
            PayBox => "PayBox",
            _ => "העברה בנקאית",
        };

        [Key]
        public int Id { get; set; }

        public int BuildingId { get; set; }

        public int Year { get; set; }

        [Range(1, 12)]
        public int Month { get; set; }

        // Plan price of the month when it was reported
        [Column(TypeName = "decimal(18,2)")]
        public decimal Amount { get; set; }

        [Required, StringLength(20)]
        public string Status { get; set; } = Pending;

        // Months sent in one "שלח אישור העברה" share it
        public Guid ReportId { get; set; }

        public DateTime CreatedAt { get; set; }

        [StringLength(100)]
        public string? ReporterName { get; set; }

        [StringLength(200)]
        public string? ReporterEmail { get; set; }

        [StringLength(50)]
        public string? Reference { get; set; }

        // bank_transfer | bit | paybox
        [Required, StringLength(20)]
        public string PaymentMethod { get; set; } = BankTransfer;

        public DateTime? ResolvedAt { get; set; }

        public int? ResolvedByUserId { get; set; }
    }
}
