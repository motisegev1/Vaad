using System.ComponentModel.DataAnnotations;

namespace Vaad_Api.ModelDTO
{
    public class Issue
    {
        [Key]
        public int Id { get; set; }

        [Required]
        [StringLength(100)]
        public string FullName { get; set; }

        [Required]
        [EmailAddress]
        [StringLength(255)]
        public string Email { get; set; }

        [StringLength(200)]
        public string? Phone { get; set; }

        [Required]
        [StringLength(200)]
        public string Subject { get; set; }

        [StringLength(2000)]
        public string? Text { get; set; }

        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

        public DateTime? UpdatedAt { get; set; }

        // Optional: Status tracking
        public IssueStatus Status { get; set; } = IssueStatus.Open;

        // Help request from inside the app (null for the public contact form)
        [StringLength(30)]
        public string? Category { get; set; } // technical | billing | operational | suggestion

        [StringLength(10)]
        public string? Urgency { get; set; } // normal | urgent

        public int? UserId { get; set; }

        public int? BuildingId { get; set; }

        // Optional screenshot / file, stored under c:\images\issues (not served publicly)
        [StringLength(300)]
        public string? AttachmentPath { get; set; }

        [StringLength(200)]
        public string? AttachmentName { get; set; }
    }

    public static class IssueOptions
    {
        public static readonly Dictionary<string, string> Categories = new()
        {
            ["technical"] = "תקלה טכנית",
            ["billing"] = "חיוב ומנוי",
            ["operational"] = "שאלה תפעולית",
            ["suggestion"] = "הצעה לשיפור",
        };

        public static readonly Dictionary<string, string> Urgencies = new()
        {
            ["normal"] = "רגילה",
            ["urgent"] = "דחופה",
        };
    }

    public enum IssueStatus
    {
        Open = 1,
        InProgress = 2,
        Resolved = 3,
        Closed = 4
    }
}
