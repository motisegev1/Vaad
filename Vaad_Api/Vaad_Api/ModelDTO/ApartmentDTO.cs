using System.ComponentModel.DataAnnotations.Schema;
using System.ComponentModel.DataAnnotations;

namespace Vaad_Api.ModelDTO
{
    public class ApartmentDTO
    {
        public int? ApartmentID { get; set; }
        public int? BuildingID { get; set; }

        public string? Number { get; set; }
        public int? Floor { get; set; }
        public string? OwnerName { get; set; }
        public string? OwnerPhone { get; set; }
        public string? OwnerEmail { get; set; }
        public bool? IsRented { get; set; }

        // שם שוכר
        public string? TenantName { get; set; }

        //טלפון שוכר
        public string? TenantPhone { get; set; }

        // מספרי חניה
        public string? ParkingNumber { get; set; }

        // עמדת טעינה
        public bool? ChargingStation { get; set; }

        // The one monthly fee of the apartment; 0 = no fee was set
        public int? VaadMonthly { get; set; }

        // Everyone who is linked to the apartment now
        public List<ApartmentResidentDTO> Residents { get; set; } = new();
    }

    public class ApartmentResidentDTO
    {
        public int UserID { get; set; }
        public string? FullName { get; set; }
        public string? RelationshipType { get; set; }
    }
}
