using System.ComponentModel.DataAnnotations;

namespace VaadReact.Server.Models
{
    /// <summary>
    /// Service call (קריאת שירות) opened by a tenant toward the building's vaad.
    /// </summary>
    public class ServiceCall
    {
        [Key]
        public int ServiceCallID { get; set; }

        public int BuildingID { get; set; }
        public int ApartmentID { get; set; }

        // The tenant who opened the call
        public int UserID { get; set; }

        [Required, MaxLength(50)]
        public string Category { get; set; } = ServiceCallCategories.General;

        [Required, MaxLength(150)]
        public string Subject { get; set; } = "";

        [Required, MaxLength(2000)]
        public string Description { get; set; } = "";

        [Required, MaxLength(20)]
        public string Urgency { get; set; } = ServiceCallUrgency.Normal;

        [Required, MaxLength(20)]
        public string Status { get; set; } = ServiceCallStatus.Open;

        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
        public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
        public DateTime? ClosedAt { get; set; }

        public Building Building { get; set; }
        public Apartment Apartment { get; set; }
        public Users User { get; set; }
        public ICollection<ServiceCallReply> Replies { get; set; } = new List<ServiceCallReply>();
    }

    /// <summary>A message in a service call thread (vaad reply or tenant follow-up).</summary>
    public class ServiceCallReply
    {
        [Key]
        public int ServiceCallReplyID { get; set; }

        public int ServiceCallID { get; set; }
        public int AuthorUserID { get; set; }
        public bool IsFromVaad { get; set; }

        [Required, MaxLength(2000)]
        public string Text { get; set; } = "";

        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

        public ServiceCall ServiceCall { get; set; }
        public Users Author { get; set; }
    }

    public static class ServiceCallStatus
    {
        public const string Open = "Open";             // נפתחה
        public const string InProgress = "InProgress"; // בטיפול
        public const string Resolved = "Resolved";     // טופלה
        public const string Closed = "Closed";         // נסגרה
        public static readonly string[] All = { Open, InProgress, Resolved, Closed };
        public static readonly string[] IsFinalStatuses = { Resolved, Closed };
        public static bool IsFinal(string s) => s == Resolved || s == Closed;
    }

    public static class ServiceCallUrgency
    {
        public const string Normal = "Normal";
        public const string High = "High";
        public static readonly string[] All = { Normal, High };
    }

    public static class ServiceCallCategories
    {
        public const string General = "כללי";
        public static readonly string[] All = { "מעלית", "חשמל ותאורה", "ניקיון ואחזקה", "אינסטלציה", "שער חניה", "כללי" };
    }
}
