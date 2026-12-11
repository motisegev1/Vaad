using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
using VaadReact.Server.Models;

namespace Vaad_Api.Models
{
    public class VaadMessage
    {
        [Key]
        public int Id { get; set; }
        [Required]
        public string Title { get; set; }
        [Required]  
        public string Body { get; set; }

        public DateTime Cretae { get; set; }

        [ForeignKey("Building")]
        public int? BuildingId { get; set; }
        public Building Building { get; set; }
    }
}
