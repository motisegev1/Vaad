
using System.ComponentModel.DataAnnotations;

namespace Vaad_Api.ModelDTO
{
    public class UserAddUpdateDTO
    {
        public int? UserID { get; set; }
        public string? TenantName { get; set; }
        public string? TenantPhone { get; set; }
        public string? FullName { get; set; }
        public string? Email { get; set; }
        public string? Phone { get; set; }
        public string? IsVaad { get; set; }
        public string? IsManager { get; set; }
        public string? IsTenant { get; set; }
        public bool? ViewOnly { get; set; } // of a manager / vaad member: true = צפייה בלבד. Not sent = unchanged
        public string? RelationshipType { get; set; }
        public string? OwnerName { get; set; }
        public string? OwnerPhone { get; set; }
        public string? Password { get; set; }
        public string? PasswordHash { get; set; }
        public int? ApartmentID { get; set; } // Just the foreign key
        public int? BuildingId { get; set; }

        public int? VaadMonthly { get; set; }

        // Additional apartment fields for when creating/updating apartment info
        public string? City { get; set; }
        public string? Address { get; set; }
        public string? AddressNumber { get; set; }
        public string? ApartmentNumber { get; set; }
        public int? FloorNumber { get; set; }
        public int? NumFloors { get; set; }
        public int? NumApartments { get; set; }

        // Add CreateDate support - can be either DateTime or string
        public DateTime? CreateDate { get; set; }

        [StringLength(50)]
        public string? CreateDateString { get; set; }

        // Parking and Charging Station
        public string? ParkingNumber { get; set; }
        public bool? ChargingStation { get; set; }

        // National ID (תעודת זהות) – write-only input. Hashed server-side and never stored,
        // logged or returned as plain text. Null/empty = leave unchanged.
        public string? NationalId { get; set; }

        // true = remove the stored national ID hash
        public bool? ClearNationalId { get; set; }

        // AddUser, after it answered "person_exists": "same" = link the existing person, "new" = a separate resident who shares the phone
        public string? ExistingPerson { get; set; }

        public override string ToString() => $"UserAddUpdateDTO(UserID={UserID}, BuildingId={BuildingId})";

    }
}