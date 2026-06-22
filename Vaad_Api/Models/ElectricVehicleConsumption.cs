using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
using Vaad_Api.Models;

namespace VaadReact.Server.Models
{
    // ניהול צריכת חשמל לרכבים חשמליים
    public class ElectricVehicleConsumption
    {
        [Key]
        public int Id { get; set; }

        [Required]
        public DateTime Date { get; set; }

        [Required]
        public float Counter { get; set; }

        [Required]
        public float PowerConsumption { get; set; }

        [Required]
        public int ParkingNumber { get; set; }

        [Required]
        [StringLength(20)]
        public string PhoneNumber { get; set; }

        public float TotalPowerConsumptionPerMonth { get; set; }

        public float TotalMoneyNeedPay { get; set; }

        public DateTime? DateCharged { get; set; }

        public float TotalMoneyPaid { get; set; }

        [Required]
        [ForeignKey("Building")]
        public int BuildingID { get; set; }

        [Required]
        [ForeignKey("UserApartment")]
        public int ApartmentNumber { get; set; }

        [Required]
        [ForeignKey("User")]
        public int UserID { get; set; }

        [StringLength(100)]
        public string UserName { get; set; }

        // Navigation properties
        public Building Building { get; set; }
        public UserApartment UserApartment { get; set; }
        public Users User { get; set; }
    }
}
