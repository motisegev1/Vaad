namespace Vaad_Api.ModelDTO
{
    public class SaveMeetingDto
    {
        public string? Title { get; set; }
        public DateTime? StartsAt { get; set; }
        public string? LocationMode { get; set; }
        public string? ZoomUrl { get; set; }
        public bool ReminderEnabled { get; set; }
        // E-mail the residents now: an invitation for a new meeting, an update for an existing one
        public bool NotifyNow { get; set; }
        public List<SaveAgendaItemDto>? Agenda { get; set; }
    }

    public class SaveAgendaItemDto
    {
        public int? Id { get; set; }
        public string? Title { get; set; }
        public string? Details { get; set; }
        public string? Kind { get; set; }
        public int? Minutes { get; set; }
    }

    public class MeetingAttendanceDto
    {
        public int ApartmentId { get; set; }
        public string? Attendance { get; set; } // null = not attending
    }

    public class MeetingVotingDto
    {
        public bool Open { get; set; }
    }

    public class MeetingSummaryDto
    {
        public string? Summary { get; set; }
        public string? MainDecision { get; set; }
    }

    public class MeetingTaskDto
    {
        public string? Description { get; set; }
        public DateTime? Date { get; set; }
        public string? Priority { get; set; }
        public string? TaskUser { get; set; }
    }

    public class MeetingRsvpDto
    {
        public string? Rsvp { get; set; }
    }

    public class MeetingVoteDto
    {
        public int AgendaItemId { get; set; }
        public int ApartmentId { get; set; }
        public string? Choice { get; set; }
    }

    public class MeetingProxyDto
    {
        public int HolderUserId { get; set; }
        public bool Consent { get; set; }
    }
}
