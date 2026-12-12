namespace Vaad_Api.ModelDTO
{
    public class CreateServiceCallDto
    {
        public string? Category { get; set; }
        public string? Subject { get; set; }
        public string? Description { get; set; }
        public string? Urgency { get; set; }
    }

    public class ServiceCallReplyDto
    {
        public string? Text { get; set; }
        // Optional status change together with the reply
        public string? Status { get; set; }
    }

    public class ServiceCallStatusDto
    {
        public string? Status { get; set; }
    }
}
