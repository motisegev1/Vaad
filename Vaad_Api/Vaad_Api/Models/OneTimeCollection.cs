using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
using Microsoft.EntityFrameworkCore;

namespace VaadReact.Server.Models
{
    /// <summary>
    /// A one-time (special) collection of a building, e.g. "זיפות גג": what it is for, until when, and how much each
    /// apartment owes (Charges). What was paid is never stored here: it is the sum of the charge's Payment rows
    /// (Payment.OneTimeChargeID), so deleting a payment reopens the balance by itself.
    /// </summary>
    [Index(nameof(BuildingID), nameof(DueDate))]
    public class OneTimeCollection
    {
        [Key]
        public int OneTimeCollectionID { get; set; }

        public int BuildingID { get; set; }

        [Required, StringLength(100)]
        public string Title { get; set; } = "";

        [StringLength(500)]
        public string? Description { get; set; }

        public DateTime DueDate { get; set; }

        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
        public int? CreatedByUserID { get; set; }

        public Building Building { get; set; } = null!;
        public ICollection<OneTimeCharge> Charges { get; set; } = new List<OneTimeCharge>();
    }

    /// <summary>What one apartment owes in a one-time collection.</summary>
    [Index(nameof(OneTimeCollectionID), nameof(ApartmentID), IsUnique = true)]
    public class OneTimeCharge
    {
        [Key]
        public int OneTimeChargeID { get; set; }

        public int OneTimeCollectionID { get; set; }
        public int ApartmentID { get; set; }

        [Column(TypeName = "decimal(18,2)")]
        public decimal Amount { get; set; }

        public OneTimeCollection Collection { get; set; } = null!;
        public Apartment Apartment { get; set; } = null!;
    }
}
