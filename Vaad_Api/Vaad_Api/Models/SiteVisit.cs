using System.ComponentModel.DataAnnotations;
using Microsoft.EntityFrameworkCore;

namespace Vaad_Api.Models
{
    /// <summary>
    /// One browser that visited the public site (anonymous): a random id kept in the browser's localStorage.
    /// No IP address is stored - only the country / city Cloudflare derives from it, and general device details.
    /// Linked to a user once that browser completes a registration or logs in (see SiteAnalytics.LinkAsync).
    /// </summary>
    [Index(nameof(LastSeenAt))]
    [Index(nameof(UserId))]
    public class SiteVisitor
    {
        [Key, StringLength(36)]
        public string VisitorId { get; set; } = "";

        public DateTime FirstSeenAt { get; set; }
        public DateTime LastSeenAt { get; set; }

        /// <summary>Number of sessions (a new session after 30 minutes without activity).</summary>
        public int VisitCount { get; set; }
        public int PageViews { get; set; }
        /// <summary>Deepest scroll reached on the landing page, in percent (0 / 25 / 50 / 75 / 100).</summary>
        public int MaxScroll { get; set; }

        public DateTime? RegisterOpenedAt { get; set; }
        public DateTime? RegisteredAt { get; set; }
        public DateTime? LastLoginAt { get; set; }
        public int? UserId { get; set; }

        [StringLength(36)] public string? LastSessionId { get; set; }
        [StringLength(10)] public string? DeviceType { get; set; }   // desktop | mobile | tablet
        [StringLength(30)] public string? Browser { get; set; }
        [StringLength(30)] public string? Os { get; set; }
        [StringLength(2)] public string? Country { get; set; }
        [StringLength(100)] public string? City { get; set; }
        [StringLength(20)] public string? Language { get; set; }
        [StringLength(300)] public string? FirstReferrer { get; set; }
        [StringLength(100)] public string? UtmSource { get; set; }
        [StringLength(100)] public string? UtmMedium { get; set; }
        [StringLength(100)] public string? UtmCampaign { get; set; }
    }

    /// <summary>One thing a visitor did: pageview, scroll (Value = percent), register_open, login_open, contact_open,
    /// registered, login. Server time only. Kept for 13 months.</summary>
    [Index(nameof(VisitorId), nameof(CreatedAt))]
    [Index(nameof(CreatedAt))]
    public class SiteVisitEvent
    {
        [Key]
        public long Id { get; set; }

        [Required, StringLength(36)] public string VisitorId { get; set; } = "";
        [StringLength(36)] public string? SessionId { get; set; }
        [Required, StringLength(30)] public string Type { get; set; } = "";
        [StringLength(200)] public string? Path { get; set; }
        public int? Value { get; set; }
        public DateTime CreatedAt { get; set; }
    }
}
