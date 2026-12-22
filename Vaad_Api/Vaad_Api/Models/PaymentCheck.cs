using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
using Microsoft.EntityFrameworkCore;

namespace VaadReact.Server.Models
{
    /// <summary>
    /// One check (צ׳ק) given for a vaad payment. A payment submission ("batch") creates one Payment row per month, all
    /// with the same ReferenceNumber; its checks belong to the batch: (ApartmentID, PaymentReference) = the rows'
    /// (ApartmentID, ReferenceNumber). A batch can mix methods per month; the checks cover its צ׳ק months.
    /// The Payment rows paid by check keep a summary (CheckNumber = the numbers, CheckStatus = "pending" while any
    /// check is not cleared) - PaymentController.SyncBatchCheckSummaryAsync.
    /// A check counts only while its batch still has a (not deleted) check payment row - see PaymentController.ActiveChecks.
    /// </summary>
    [Index(nameof(ApartmentID), nameof(PaymentReference))]
    [Index(nameof(Status), nameof(DueDate))]
    public class PaymentCheck
    {
        [Key]
        public int PaymentCheckID { get; set; }

        public int ApartmentID { get; set; }

        [Required, StringLength(450)]
        public string PaymentReference { get; set; } = "";

        [StringLength(30)]
        public string? CheckNumber { get; set; }

        [Column(TypeName = "decimal(18,2)")]
        public decimal Amount { get; set; }

        /// <summary>Maturity (פירעון) date: the bell alerts once it has arrived and the check is still "pending".</summary>
        public DateTime DueDate { get; set; }

        /// <summary>"pending" (לא נפרע) | "cleared" (נפרע)</summary>
        [Required, StringLength(10)]
        public string Status { get; set; } = "pending";

        public DateTime? ClearedDate { get; set; }

        public DateTime CreatedAt { get; set; }
    }
}
