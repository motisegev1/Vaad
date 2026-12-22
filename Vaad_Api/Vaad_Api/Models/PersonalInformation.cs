using System.ComponentModel.DataAnnotations;
using VaadReact.Server.Models;

namespace Vaad_Api.Models
{
    public class PersonalInformation
    {
        [Key]
        public int Id { get; set; }

        [Required]
        [StringLength(50)]
        public string Subject { get; set; }

        [Required]
        public DateTime CreateDate { get; set; }

   
        public string LongDetail { get; set; }

        // Building vault category: access | security | network | procedures (null = older items without a category)
        [StringLength(30)]
        public string? Category { get; set; }

        public DateTime? UpdatedDate { get; set; }

        public string? UserName { get; set; }
        public string? Password { get; set; }

        [Required]
        public int? BuildingID { get; set; }

        public Building? Building { get; set; }

        [Required]
        public int? UserID { get; set; }

        public Users? User { get; set; }
    }
}
