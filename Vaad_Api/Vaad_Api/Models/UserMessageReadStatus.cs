using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
using VaadReact.Server.Models;

namespace Vaad_Api.Models
{
    [Table("UserMessageReadStatus")]
    public class UserMessageReadStatus
    {
        [Key]
        public int Id { get; set; }

        [Required]
        public int UserID { get; set; }

        [Required]
        public int MessageId { get; set; }

        public DateTime ReadAt { get; set; } = DateTime.Now;

        // Navigation properties
        [ForeignKey("UserID")]
        public virtual Users User { get; set; }

        [ForeignKey("MessageId")]
        public virtual VaadsMessages Message { get; set; }

    }
}
