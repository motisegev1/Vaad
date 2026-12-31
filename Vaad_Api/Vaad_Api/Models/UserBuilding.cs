using System.ComponentModel.DataAnnotations.Schema;
using System.ComponentModel.DataAnnotations;
using VaadReact.Server.Models;

namespace Vaad_Api.Models
{
    public class UserBuilding
    {
        [Key]
        public int UserBuildingID { get; set; }

        [ForeignKey("User")]
        public int UserID { get; set; }
        public Users User { get; set; }

        [ForeignKey("Building")]
        public int BuildingID { get; set; }
        public Building Building { get; set; }

        // Optional: Add date tracking
        public DateTime CreatedDate { get; set; } = DateTime.UtcNow;
        public DateTime? EndDate { get; set; } // For inactive relationships
        public bool IsActive { get; set; } = true;

        // וועד
        public string? IsVaad { get; set; }

        //מנהל
        public string? IsManager { get; set; }

        // שוכר
        public string? IsTenant { get; set; }

        // צפייה בלבד: a manager / vaad member who may see the building but not add, edit or delete (ViewOnlyMiddleware)
        public bool ViewOnly { get; set; }
    }
}
