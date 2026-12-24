using System.ComponentModel.DataAnnotations;

namespace Vaad_Api.Models
{
    public class EmailVerificationCode
    {
        [Key]
        public int Id { get; set; }

        [Required]
        [EmailAddress]
        [StringLength(255)]
        public string Email { get; set; } = string.Empty;

        [Required]
        [StringLength(6, MinimumLength = 6)]
        public string Code { get; set; } = string.Empty;

        [Required]
        public DateTime CreatedAt { get; set; }

        [Required]
        public DateTime ExpiresAt { get; set; }

        [Required]
        [StringLength(50)]
        public string Purpose { get; set; } = "registration";

        public bool IsUsed { get; set; } = false;

        public DateTime? UsedAt { get; set; }

        // Wrong guesses against this code; it is burned after LoginCodeService.MaxCodeAttempts
        public int FailedAttempts { get; set; } = 0;

        // Constructor to set default values
        public EmailVerificationCode()
        {
            CreatedAt = DateTime.Now;
            ExpiresAt = DateTime.Now.AddMinutes(15); // Default 15 minutes expiration
        }
    }
}
