using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
using VaadReact.Server.Models;

namespace Vaad_Api.Models
{
    public class BuildingPayment
    {
        [Key]
        public int Id { get; set; }

        [Required]
        public int BuildingId { get; set; }

        [Required]
        public int Year { get; set; }

        [Required]
        [Range(1, 12)]
        public int Month { get; set; }

        [Required]
        [Column(TypeName = "decimal(18,2)")]
        public decimal Money { get; set; }

        [Required]
        public DateTime CreatedDate { get; set; } = DateTime.Now;

        public DateTime? UpdatedDate { get; set; }

        // Navigation property
        [ForeignKey("BuildingId")]
        public virtual Building Building { get; set; }
    }
}
