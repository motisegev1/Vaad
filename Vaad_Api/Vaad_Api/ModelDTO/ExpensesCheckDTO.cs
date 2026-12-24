using System.ComponentModel.DataAnnotations.Schema;
using System.Text.Json.Serialization;
using VaadReact.Server.Models;

namespace Vaad_Api.ModelDTO
{
    public class ExpensesCheckDTO
    {
        public int? BuildingID { get; set; }

        public string? Category { get; set; }
        public string? Description { get; set; }
        public string? PaidTo { get; set; }
        public string? ExpenseType { get; set; }
        public string? PaymentMethod { get; set; }
        public string? ReceiptImageURL { get; set; }
        public int? SupplierID { get; set; }
        public string? Vendor { get; set; }
        public string? InvoiceNumber { get; set; }

        public bool StopPermanentPayment { get; set; } = false;

        // Check payment specific fields
        public string? CheckNumber { get; set; }
        public DateTime? CheckMaturityDate { get; set; }
        public decimal CheckAmount { get; set; }
        // "pending" (לא נפרע, default) | "cleared" (נפרע)
        public string? CheckStatus { get; set; }
    }
}