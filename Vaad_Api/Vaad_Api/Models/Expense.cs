using System.ComponentModel.DataAnnotations.Schema;
using System.ComponentModel.DataAnnotations;

namespace VaadReact.Server.Models
{
    // הוצאות
    public class Expense
    {
        [Key]
        public int ExpenseID { get; set; }


        public DateTime Date { get; set; }
        public string Category { get; set; }
        public string Description { get; set; }
        public decimal Amount { get; set; }
        public string PaidTo { get; set; }

        public string ExpenseType { get; set; }
        public string PaymentMethod { get; set; }
        public string? ReceiptImageURL { get; set; }
        public string? InvoiceNumber { get; set; }

        // שם ספק
        public string? Vendor { get; set; }

        public bool StopPermanentPayment { get; set; } = false;

        // Check payment fields
        public string? CheckNumber { get; set; }

        // Check clearing status (only meaningful when PaymentMethod is צ'ק): "pending" (לא נפרע) | "cleared" (נפרע)
        [StringLength(10)]
        public string CheckStatus { get; set; } = "pending";

        // When the check was marked as cleared
        public DateTime? CheckClearedDate { get; set; }

        [ForeignKey("Building")]
        public int BuildingID { get; set; }

        public Building Building { get; set; }

        [ForeignKey("Supplier")]
        public int? SupplierID { get; set; }  // Nullable – לא כל הוצאה חייבת להיות מקושרת לספק

        public Supplier Supplier { get; set; }
    }
}
