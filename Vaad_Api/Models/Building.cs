// Updated Building.cs - Remove default DateTime.Now to prevent override

using Google.Apis.Gmail.v1.Data;
using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
using Vaad_Api.Models;

namespace VaadReact.Server.Models
{
    public class Building
    {
        [Key]
        public int BuildingID { get; set; }

        // IMPORTANT: Remove default value to prevent overriding explicitly set values
        public DateTime CreateDate { get; set; } // Removed = DateTime.Now

        public int NumFloors { get; set; }

        [Required]
        [StringLength(200)]
        public string Address { get; set; }

        [Required]
        [StringLength(10)]
        public string AddressNumber { get; set; }

        [Required]
        [StringLength(100)]
        public string City { get; set; }

        [StringLength(10)]
        public string ZipCode { get; set; }

        public int NumApartments { get; set; }

        // Bank Account Properties
        [StringLength(20)]
        public string? AccountNumber { get; set; } // מספר חשבון

        [StringLength(3)]
        public string? BankNumber { get; set; } // מספר סניף (3 digits)

        [StringLength(100)]
        public string? BankName { get; set; } // שם הבנק

        [StringLength(100)]
        public string? BankAccountName { get; set; } // שם בעל החשבון

        // Navigation properties
        public ICollection<Apartment> Apartments { get; set; }
        public ICollection<UserBuilding> UserBuildings { get; set; }
        public ICollection<Expense> Expenses { get; set; }
        public ICollection<Announcement> Announcements { get; set; }
        public ICollection<MonthlyFee> MonthlyFees { get; set; }
        public ICollection<UserApartment> UserApartments { get; set; }
        public ICollection<VaadMessage> Messages { get; set; }

        [ForeignKey("ManagementCompany")]
        public int? ManagementCompanyID { get; set; }
        public ManagementCompanys? ManagementCompany { get; set; }

        public Building()
        {
            Apartments = new List<Apartment>();
            UserBuildings = new List<UserBuilding>();
            Expenses = new List<Expense>();
            Announcements = new List<Announcement>();
            MonthlyFees = new List<MonthlyFee>();
            UserApartments = new List<UserApartment>();
            Messages = new List<VaadMessage>();
        }
    }
}