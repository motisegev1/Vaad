using System.ComponentModel.DataAnnotations;

namespace Vaad_Api.ModelDTO
{
    public class CreateEventDto
    {
        [Required(ErrorMessage = "Event name is required")]
        [StringLength(200, ErrorMessage = "Event name cannot exceed 200 characters")]
        public string Name { get; set; } = string.Empty;

        [Required(ErrorMessage = "Status is required")]
        [RegularExpression("^(pending|confirmed|cancelled|completed)$",
            ErrorMessage = "Status must be: pending, confirmed, cancelled, or completed")]
        public string Status { get; set; } = "pending";

        [Range(0, int.MaxValue, ErrorMessage = "Confirm users number must be non-negative")]
        public int ConfirmUsersNumber { get; set; } = 0;

        [StringLength(100, ErrorMessage = "Value cannot exceed 100 characters")]
        public string Value { get; set; } = string.Empty;

        [Required(ErrorMessage = "Date is required")]
        [RegularExpression(@"^\d{4}-\d{2}-\d{2}$", ErrorMessage = "Date must be in YYYY-MM-DD format")]
        public string Date { get; set; } = string.Empty;

        [Required(ErrorMessage = "Time is required")]
        [RegularExpression(@"^\d{2}:\d{2}$", ErrorMessage = "Time must be in HH:MM format")]
        public string Time { get; set; } = string.Empty;

        [Required(ErrorMessage = "Location is required")]
        [StringLength(300, ErrorMessage = "Location cannot exceed 300 characters")]
        public string Location { get; set; } = string.Empty;
        public string? TopicsDiscussed { get; set; } = string.Empty;
        public string? Decisions { get; set; } = string.Empty;

        [Required(ErrorMessage = "Created by is required")]
        [StringLength(100, ErrorMessage = "Created by cannot exceed 100 characters")]
        public string CreatedBy { get; set; } = string.Empty;
        public int BuildingId { get; set; } = 0;


    }
}
