using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
using VaadReact.Server.Models;

namespace Vaad_Api.Models
{
    [Table("EventApprovals")]
    public class EventApproval
    {
        [Key]
        public int Id { get; set; }

        [Required]
        public int UserId { get; set; }

        [Required]
        public int BuildingId { get; set; }

        public string? PhoneNumber { get; set; }
        

        [Required]
        [StringLength(255)]
        public string EventName { get; set; }

        [Required]
        [StringLength(100)]
        public string DateTime { get; set; }

        [Required]
        public DateTime ApprovedAt { get; set; }

        [StringLength(255)]
        public string UserName { get; set; }

        // Navigation properties (optional)
        [ForeignKey("UserId")]
        public virtual Users User { get; set; }

        [ForeignKey("BuildingId")]
        public virtual Building Building { get; set; }
    }
}
