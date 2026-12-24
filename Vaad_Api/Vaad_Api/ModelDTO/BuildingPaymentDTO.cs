using System.ComponentModel.DataAnnotations;

namespace Vaad_Api.ModelDTO
{
    public class BuildingPaymentDTO
    {
        public int Id { get; set; }
        public int BuildingId { get; set; }
        public int Year { get; set; }
        public int Month { get; set; }
        public decimal Money { get; set; }
        public DateTime CreatedDate { get; set; }
        public DateTime? UpdatedDate { get; set; }

        // Additional properties for responses
        public string? BuildingAddress { get; set; }
        public string? BuildingCity { get; set; }
        public string? MonthName { get; set; }
    }

    public class BuildingPaymentCreateDTO
    {
        [Required]
        public int BuildingId { get; set; }

        [Range(2000, 2100)]
        public int Year { get; set; }

        [Required]
        [Range(1, 12)]
        public int Month { get; set; }

        [Range(0, 10000000)]
        public decimal Money { get; set; }
    }

    public class AdminDashboardDTO
    {
        public int TotalBuildings { get; set; }
        public int TotalUsers { get; set; }
        public decimal TotalPaymentsThisMonth { get; set; }
        public int BuildingsPaidThisMonth { get; set; }
        public int BuildingsNotPaidThisMonth { get; set; }
        public List<BuildingPaymentStatusDTO> BuildingPaymentStatuses { get; set; } = new List<BuildingPaymentStatusDTO>();
    }

    public class BuildingPaymentStatusDTO
    {
        public int BuildingId { get; set; }
        public string Address { get; set; }
        public string City { get; set; }
        public int AddressNumber { get; set; }
        public bool HasPaidThisMonth { get; set; }
        public decimal? AmountPaid { get; set; }
        public DateTime? PaymentDate { get; set; }
        public DateTime? NextPaymentDue { get; set; }
        public DateTime? TrialEndDate { get; set; }
        public string? SubscriptionStatus { get; set; }
    }
}
