using System.ComponentModel.DataAnnotations.Schema;
using System.ComponentModel.DataAnnotations;

namespace VaadReact.Server.Models
{
    // תשלום ועד בית
    public class Payment
    {
        [Key]
        public int PaymentID { get; set; }

        [ForeignKey("Apartment")]
        public int ApartmentID { get; set; }

        // מייצג את החודש והשנה שעליהם התשלום חל (לא מועד התשלום)
        public int PaymentYear { get; set; }
        public int PaymentMonth { get; set; }

        // תאריך התשלום בפועל
        public DateTime Date { get; set; }

        // סכום הוצאה
        public decimal Amount { get; set; }
        public string PaymentMethod { get; set; }
        public string? CheckNumber { get; set; }

        // Check clearing status, only for PaymentMethod צ'ק: "pending" (לא נפרע) | "cleared" (נפרע); null for other methods.
        // Date (the 1st of the paid month) is the check's maturity date: the bell alerts once it has arrived.
        [System.ComponentModel.DataAnnotations.StringLength(10)]
        public string? CheckStatus { get; set; }

        // When the check was marked as cleared
        public DateTime? CheckClearedDate { get; set; }

        // אם מישהו משלם באפליקציה דרך כרטיס אשראי או העברה בנקאית
        // המספר הזה יכול לשמש כדי לאמת את התשלום
        public string ReferenceNumber { get; set; }
        public string PaymentType { get; set; }
        public string AdditionalDetails { get; set; }
        public bool IsPaid { get; set; }

        // Receipt file management properties
        public string? ReceiptFilePath { get; set; }
        public string? ReceiptFileName { get; set; }
        public DateTime? ReceiptGeneratedAt { get; set; }

        // Email content file management properties
        public string? EmailFilePath { get; set; }
        public string? EmailFileName { get; set; }
        public DateTime? EmailGeneratedAt { get; set; }
        /// <summary>When the mail service last accepted the confirmation e-mail. Null: never sent, or a payment from before this was recorded.</summary>
        public DateTime? EmailSentAt { get; set; }

        public string? TenantName { get; set; }
        public string? TenantEmail { get; set; }

        // תאריך יצירת התשלום במערכת
        public DateTime? CreatedAt { get; set; }

        /// <summary>The one-time collection charge this payment pays (OneTimeCharge). Null: monthly payments, and one-time payments recorded without a collection.</summary>
        public int? OneTimeChargeID { get; set; }

        // Navigation property
        public Apartment Apartment { get; set; }
    }
}