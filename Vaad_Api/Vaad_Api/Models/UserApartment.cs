using System.ComponentModel.DataAnnotations.Schema;
using System.ComponentModel.DataAnnotations;
using VaadReact.Server.Models;

namespace Vaad_Api.Models
{
    public class UserApartment
    {
        [Key]
        public int UserApartmentID { get; set; }

        [ForeignKey("User")]

        public string? TenantName { get; set; }
        public string? TenantPhone { get; set; }
        public int UserID { get; set; }

        [ForeignKey("Apartment")]
        public int? ApartmentID { get; set; }

        [ForeignKey("Building")]
        public int? BuildingID { get; set; }

        public int? VaadMonthly { get; set; }

        // Relationship type: Owner, Tenant, Manager, etc.
        public string RelationshipType { get; set; } // "Owner", "Tenant"

        public string? OwnerName { get; set; }
        public string? OwnerPhone { get; set; }

        // When this relationship started
        public DateTime StartDate { get; set; }

        // When this relationship ended (null if active)
        public DateTime? EndDate { get; set; }

        // Is this relationship currently active?
        public bool IsActive { get; set; } = true;

        // Navigation properties
        public Users User { get; set; }
        public Apartment Apartment { get; set; }
        public Building Building { get; set; }
    }
}
