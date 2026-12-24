using System.ComponentModel.DataAnnotations.Schema;
using System.Text.Json.Serialization;
using VaadReact.Server.Models;

namespace Vaad_Api.ModelDTO
{
    public class ExpensesDTO
    {
        public int ExpenseID { get; set; }
        public int? BuildingID { get; set; }

        // Main Date property
        public DateTime? Date { get; set; }

        // Alternative property name for compatibility
        [JsonPropertyName("ExpenseDate")]
        public DateTime? ExpenseDate
        {
            get => Date;
            set => Date = value ?? Date;
        }

        public string? Category { get; set; }
        public string? Description { get; set; }
        public decimal Amount { get; set; }
        public string? PaidTo { get; set; }
        public string? ExpenseType { get; set; }
        public string? PaymentMethod { get; set; }
        public string? ReceiptImageURL { get; set; }
        public int? SupplierID { get; set; }
        public string? Vendor { get; set; }
        public string? InvoiceNumber { get; set; }

        public bool StopPermanentPayment { get; set; } = false;

        // Check payment fields - only for database retrieval, not for input
        public string? CheckNumber { get; set; }

        // "pending" (לא נפרע) | "cleared" (נפרע); null on update = keep the stored value
        public string? CheckStatus { get; set; }
        public DateTime? CheckClearedDate { get; set; }
    }
}
