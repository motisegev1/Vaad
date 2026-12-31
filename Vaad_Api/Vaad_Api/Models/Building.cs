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

        // Billing settings (הגדרות בניין ומערכת → גבייה ותשלומים)
        // Default monthly vaad fee, pre-filled for new tenants and used when a tenant has no amount of their own.
        public int? DefaultVaadMonthly { get; set; }

        // Day of month the vaad fee is due (1-28). Null = not set (automatic reminders are not sent).
        public int? BillingDay { get; set; }

        // Automatic e-mail reminder to apartments that have not paid the current month.
        public bool PaymentRemindersEnabled { get; set; }

        // Days after the billing day the reminder is sent (0 = on the billing day itself).
        public int ReminderDaysAfter { get; set; }

        // Last day (Israel time) automatic reminders ran for this building, so they are sent once a month.
        public DateTime? LastReminderRunDate { get; set; }

        // "Payment coming up" e-mail N days before the billing day (0 = off). Requires a billing day.
        public int PreReminderDaysBefore { get; set; }

        // Last day the "payment coming up" e-mail ran for this building.
        public DateTime? LastPreReminderRunDate { get; set; }

        // Version of the external dashboard links. Every link is signed with it, so raising it by one revokes
        // all the links sent for this building so far (see BuildingAccessService).
        public int DashboardLinkVersion { get; set; }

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