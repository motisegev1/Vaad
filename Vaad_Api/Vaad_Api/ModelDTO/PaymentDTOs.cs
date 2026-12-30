// Models/PaymentDTOs.cs
using System.ComponentModel.DataAnnotations;

namespace Vaad_Api.Models
{
    public class PaymentReminderRequest
    {
        public string Email { get; set; }
        public string TenantName { get; set; }
        public string ApartmentNumber { get; set; }
        public string? BuildingNumber { get; set; }
        public string[] UnpaidMonths { get; set; } = Array.Empty<string>();
        public int MonthsUnpaidCount { get; set; }
        public decimal EstimatedAmount { get; set; }
    }

    public class BankTransferNotificationRequest
    {
        public string TenantName { get; set; }
        public string TenantEmail { get; set; }
        public string ApartmentNumber { get; set; }
        public string? BuildingNumber { get; set; }
        public decimal Amount { get; set; }
        public string? SubscriptionDetails { get; set; }
    }

    public class AddPaymentRequest
    {
        public int BuildingId { get; set; }
        public string ApartmentNumber { get; set; }
        public string? BuildingNumber { get; set; }
        public DateTime Date { get; set; }
        public decimal Amount { get; set; }
        public string? PaymentMethod { get; set; }
        public string? PaymentType { get; set; }
        public string? AdditionalDetails { get; set; }
        public string? TenantEmail { get; set; }

        public int? TenantId { get; set; }
        public string? Details { get; set; }
        public string? CheckNumber { get; set; }
        public string? CheckStatus { get; set; } // "pending" | "cleared" (checks only; default pending)
        public string? CardLastFour { get; set; }
        public string[] SelectedMonths { get; set; } = new string[0];
        public int PaymentYear { get; set; }

        /// <summary>Optional per-month method ("01" -> "מזומן" / "צ'ק" / ...); a month not listed uses PaymentMethod.</summary>
        public Dictionary<string, string>? MonthMethods { get; set; }

        /// <summary>The checks given for the batch's צ'ק months (required when any month is paid by check).
        /// When null, the legacy single CheckNumber / CheckStatus make one check per check month.</summary>
        public List<PaymentCheckInput>? Checks { get; set; }

        /// <summary>Pays (all or part of) a charge of a one-time collection: one month, up to the open balance.</summary>
        public int? OneTimeChargeId { get; set; }
    }

    public class PaymentCheckInput
    {
        /// <summary>Existing check id when editing (keeps its cleared date); null for a new check.</summary>
        public int? PaymentCheckId { get; set; }
        public string? CheckNumber { get; set; }
        public decimal Amount { get; set; }
        public DateTime? DueDate { get; set; }
        public string? Status { get; set; } // "pending" | "cleared"
    }

    public class UpdateVaadPaymentRequest
    {
        public int PaymentId { get; set; }
        public int BuildingId { get; set; }
        public string ApartmentNumber { get; set; }
        public string? BuildingNumber { get; set; }
        public DateTime Date { get; set; }
        public decimal Amount { get; set; }
        public string? PaymentMethod { get; set; }
        public string? PaymentType { get; set; }
        public string? AdditionalDetails { get; set; }
        public string? TenantEmail { get; set; }
        public string? CardLastFour { get; set; }
        public int PaymentMonth { get; set; }
        public int PaymentYear { get; set; }
        public string? CheckNumber { get; set; }
        public string? CheckStatus { get; set; } // null keeps the stored status

        /// <summary>When set and the payment is by check: replaces the checks of the payment's batch.</summary>
        public List<PaymentCheckInput>? Checks { get; set; }
    }

    public class AddPaymentResponse
    {
        public bool Success { get; set; }
        public string Message { get; set; }
        public string? ReferenceNumber { get; set; }
        public int? PaymentId { get; set; }
    }

    public class PaymentResult
    {
        public bool Success { get; set; }
        public string? ErrorMessage { get; set; }
        public int PaymentId { get; set; }
    }

    // WhatsApp DTOs
    public class WhatsAppPaymentReminderRequest : PaymentReminderRequest
    {
        public string Phone { get; set; }
    }

    public class UnifiedPaymentReminderRequest : PaymentReminderRequest
    {
        public string Phone { get; set; }
        public bool SendEmail { get; set; } = true;
        public bool SendWhatsApp { get; set; } = true;
    }

    public class NotificationResult
    {
        public string Type { get; set; }
        public bool Success { get; set; }
        public string Message { get; set; }
        public string Recipient { get; set; }
    }
}