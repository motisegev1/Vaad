using System.ComponentModel.DataAnnotations;
using VaadReact.Server.Models;

namespace Vaad_Api.Models
{
    public class VaadsMessages
    {
        [Key]
        public int Id { get; set; }

        public DateTime CreateDate { get; set; }

        public DateTime? UpdatedDate { get; set; }

        public string HeaderMessage { get; set; }

        [Required]
        [MaxLength(1000)]
        public string Description { get; set; }

        [MaxLength(50)]
        public string Status { get; set; }

        [Required]
        public int? UserID { get; set; }

        public Users? User { get; set; }

        [Required]
        public int? BuildingID { get; set; }

        public Building? Building { get; set; }

        // One-to-many relationship with answers
        public virtual ICollection<VaadsMessageAnswers> Answers { get; set; } = new List<VaadsMessageAnswers>();

    }
}
