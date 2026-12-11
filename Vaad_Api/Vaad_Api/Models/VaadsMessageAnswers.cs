using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
using VaadReact.Server.Models;

namespace Vaad_Api.Models
{
    public class VaadsMessageAnswers
    {
        [Key]
        public int AnswerID { get; set; }

        [Required]
        public int MessageID { get; set; }

        [Required]
        public int UserID { get; set; }

        [Required]
        [MaxLength(1000)]
        public string AnswerText { get; set; }

        [Required]
        public DateTime CreateDate { get; set; } = DateTime.Now;

        public DateTime? UpdatedDate { get; set; }

        // Navigation properties
        [ForeignKey("MessageID")]
        public virtual VaadsMessages Message { get; set; }

        [ForeignKey("UserID")]
        public virtual Users User { get; set; }
    }
}
