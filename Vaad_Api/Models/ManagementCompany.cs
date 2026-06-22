using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace VaadReact.Server.Models
{
    public class ManagementCompanys
    {
        [Key]
        public int ManagementCompanyID { get; set; }

        public string Name { get; set; }
        public string? ContactPerson { get; set; }
        public string? Phone { get; set; }
        public string? Email { get; set; }
        public string? Address { get; set; }

        public bool IsActive { get; set; } = true;

        [Required]
        [ForeignKey("Building")]
        public int BuildingID { get; set; }

        public Building Building { get; set; }

    }
}
