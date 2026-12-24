using System.ComponentModel.DataAnnotations.Schema;
using System.ComponentModel.DataAnnotations;
using Vaad_Api.Models;

namespace VaadReact.Server.Models
{
    public class Apartment
    {
        [Key]
        public int ApartmentID { get; set; }

        [ForeignKey("Building")]
        public int BuildingID { get; set; }

        public string Number { get; set; }
        public int Floor { get; set; }

        public int? VaadMonthly { get; set; }

        public string ParkingNumber { get; set; } = ""; // חניות מופרדות בפסיקים
        public bool? ChargingStation { get; set; } // עמדת טעינה - כן/לא

        // Navigation properties
        public Building Building { get; set; }
        public ICollection<UserApartment> UserApartments { get; set; } // Many-to-many with users
        public ICollection<Payment> Payments { get; set; }
        public ICollection<MaintenanceRequest> MaintenanceRequests { get; set; }

        public Apartment()
        {
            UserApartments = new List<UserApartment>();
            Payments = new List<Payment>();
            MaintenanceRequests = new List<MaintenanceRequest>();
        }
    }
}
