using System.ComponentModel.DataAnnotations.Schema;
using System.ComponentModel.DataAnnotations;

namespace VaadReact.Server.Models
{
    // תחזוקה
    public class MaintenanceRequest
    {
        [Key]
        public int RequestID { get; set; }

        [ForeignKey("Apartment")]
        public int ApartmentID { get; set; }

        public DateTime DateSubmitted { get; set; }
        public string Description { get; set; }
        public string Status { get; set; } // Pending, InProgress, Completed
        public string AssignedTo { get; set; }
        public DateTime? ResolvedDate { get; set; }

        public Apartment Apartment { get; set; }
    }
}
