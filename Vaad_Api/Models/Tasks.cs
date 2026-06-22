using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
using VaadReact.Server.Models;

namespace Vaad_Api.Models
{
    public class Tasks
    {
        [Key]
        [DatabaseGenerated(DatabaseGeneratedOption.Identity)]
        public int TasksID { get; set; }

        [Required]
        public int? BuildingID { get; set; }

        public Building? Building { get; set; }

        [Required]
        public DateTime Date { get; set; }
        public DateTime? CreatedDate { get; set; }
        public DateTime? UpdatedDate { get; set; }

        [MaxLength(50)]
        public string Priority { get; set; } 

        [MaxLength(50)]
        public string Status { get; set; } 

        [Required]
        [MaxLength(1000)]
        public string Description { get; set; }

        [MaxLength(500)]
        public string? TaskImageURL { get; set; }

        [MaxLength(100)]
        public string? TaskUser { get; set; }
    }
}
