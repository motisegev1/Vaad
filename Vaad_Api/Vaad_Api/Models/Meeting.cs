using System.ComponentModel.DataAnnotations;
using Vaad_Api.Models;

namespace VaadReact.Server.Models
{
    /// <summary>
    /// A residents' assembly / vaad meeting. Rights and counting are per apartment, never per person:
    /// one RSVP, one attendance mark, one proxy and one vote for each apartment. Rules: Services/MeetingService.cs.
    /// </summary>
    public class Meeting
    {
        [Key]
        public int MeetingID { get; set; }
        public int BuildingID { get; set; }

        [Required, MaxLength(200)]
        public string Title { get; set; } = "";

        // Israel wall-clock time, as typed by the vaad
        public DateTime StartsAt { get; set; }

        [Required, MaxLength(20)]
        public string LocationMode { get; set; } = MeetingLocation.Lobby;

        [MaxLength(500)]
        public string? ZoomUrl { get; set; }

        [Required, MaxLength(20)]
        public string Status { get; set; } = MeetingStatus.Scheduled;

        // E-mail reminder 24 hours before
        public bool ReminderEnabled { get; set; }
        public DateTime? ReminderSentAt { get; set; }
        public DateTime? InvitedAt { get; set; }

        [MaxLength(8000)]
        public string? Summary { get; set; }

        // One line for the history table
        [MaxLength(300)]
        public string? MainDecision { get; set; }

        // Residents see the summary only once it was distributed
        public DateTime? SummarySentAt { get; set; }

        public int? CreatedByUserID { get; set; }
        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
        public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
        public DateTime? EndedAt { get; set; }

        public Building Building { get; set; } = null!;
        public ICollection<MeetingAgendaItem> Agenda { get; set; } = new List<MeetingAgendaItem>();
        public ICollection<MeetingApartment> Apartments { get; set; } = new List<MeetingApartment>();
        public ICollection<MeetingProxy> Proxies { get; set; } = new List<MeetingProxy>();
        public ICollection<MeetingDecision> Decisions { get; set; } = new List<MeetingDecision>();
    }

    public class MeetingAgendaItem
    {
        [Key]
        public int MeetingAgendaItemID { get; set; }
        public int MeetingID { get; set; }
        public int SortOrder { get; set; }

        [Required, MaxLength(200)]
        public string Title { get; set; } = "";

        [MaxLength(500)]
        public string? Details { get; set; }

        [Required, MaxLength(20)]
        public string Kind { get; set; } = AgendaKind.Discussion;

        public int? Minutes { get; set; }

        // Only for Kind = Vote. Ending the meeting closes every vote.
        public bool VotingOpen { get; set; }

        public Meeting Meeting { get; set; } = null!;
        public ICollection<MeetingVote> Votes { get; set; } = new List<MeetingVote>();
    }

    /// <summary>An apartment's RSVP (by the resident) and actual attendance (by the vaad).</summary>
    public class MeetingApartment
    {
        [Key]
        public int MeetingApartmentID { get; set; }
        public int MeetingID { get; set; }
        public int ApartmentID { get; set; }

        // Null = waiting for an answer
        [MaxLength(20)]
        public string? Rsvp { get; set; }
        public DateTime? RsvpAt { get; set; }
        public int? RsvpByUserID { get; set; }

        // Null = not marked as attending
        [MaxLength(20)]
        public string? Attendance { get; set; }
        public DateTime? AttendanceAt { get; set; }

        public Meeting Meeting { get; set; } = null!;
        public Apartment Apartment { get; set; } = null!;
    }

    /// <summary>Digital proxy of an apartment for one meeting. At most one that is not revoked.</summary>
    public class MeetingProxy
    {
        [Key]
        public int MeetingProxyID { get; set; }
        public int MeetingID { get; set; }
        public int ApartmentID { get; set; }
        public int SignedByUserID { get; set; }
        public int HolderUserID { get; set; }

        // As it was when signed
        [Required, MaxLength(200)]
        public string SignerName { get; set; } = "";
        [Required, MaxLength(200)]
        public string HolderName { get; set; } = "";

        public bool Consent { get; set; }
        public DateTime SignedAt { get; set; } = DateTime.UtcNow;
        public DateTime? RevokedAt { get; set; }

        public Meeting Meeting { get; set; } = null!;
        public Apartment Apartment { get; set; } = null!;
        public Users SignedBy { get; set; } = null!;
        public Users Holder { get; set; } = null!;
    }

    /// <summary>The apartment's single vote on an item (unique index); voting again replaces it.</summary>
    public class MeetingVote
    {
        [Key]
        public int MeetingVoteID { get; set; }
        public int MeetingAgendaItemID { get; set; }
        public int ApartmentID { get; set; }
        public int VotedByUserID { get; set; }

        [Required, MaxLength(20)]
        public string Choice { get; set; } = "";
        public bool ViaProxy { get; set; }
        public DateTime VotedAt { get; set; } = DateTime.UtcNow;

        public MeetingAgendaItem AgendaItem { get; set; } = null!;
        public Apartment Apartment { get; set; } = null!;
    }

    /// <summary>A decision followed up on the building's task board.</summary>
    public class MeetingDecision
    {
        [Key]
        public int MeetingDecisionID { get; set; }
        public int MeetingID { get; set; }

        [Required, MaxLength(1000)]
        public string Description { get; set; } = "";
        public int? TaskID { get; set; }
        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

        public Meeting Meeting { get; set; } = null!;
        public Tasks? Task { get; set; }
    }

    public static class MeetingStatus
    {
        public const string Scheduled = "Scheduled"; // מתוכננת
        public const string Active = "Active";       // פעילה
        public const string Ended = "Ended";         // הסתיימה
        public const string Cancelled = "Cancelled"; // בוטלה
        public static readonly string[] Open = { Scheduled, Active };
    }

    public static class MeetingLocation
    {
        public const string Lobby = "Lobby";     // לובי הבניין
        public const string Hybrid = "Hybrid";   // חדר דיירים + זום
        public const string Zoom = "Zoom";       // זום בלבד
        public static readonly string[] All = { Lobby, Hybrid, Zoom };
    }

    public static class AgendaKind
    {
        public const string Vote = "Vote";
        public const string Discussion = "Discussion";
        public const string Info = "Info";
        public static readonly string[] All = { Vote, Discussion, Info };
    }

    public static class MeetingPresence
    {
        public const string InPerson = "InPerson";
        public const string Zoom = "Zoom";
        public const string Declined = "Declined"; // RSVP only
        public static readonly string[] Rsvp = { InPerson, Zoom, Declined };
        public static readonly string[] Attendance = { InPerson, Zoom };
    }

    public static class VoteChoice
    {
        public const string For = "For";
        public const string Against = "Against";
        public const string Abstain = "Abstain";
        public static readonly string[] All = { For, Against, Abstain };
    }
}
