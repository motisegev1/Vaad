using System.ComponentModel.DataAnnotations;

namespace Vaad_Api.ModelDTO
{
    public class CreateEventDto
    {
        [Required(ErrorMessage = "שם האירוע הוא שדה חובה")]
        [StringLength(200, ErrorMessage = "שם האירוע: עד 200 תווים")]
        public string Name { get; set; } = string.Empty;

        [Required(ErrorMessage = "סטטוס הוא שדה חובה")]
        [RegularExpression("^(pending|confirmed|cancelled|completed)$",
            ErrorMessage = "סטטוס האירוע אינו תקין")]
        public string Status { get; set; } = "pending";

        [Range(0, int.MaxValue, ErrorMessage = "מספר מאשרי ההגעה חייב להיות 0 ומעלה")]
        public int ConfirmUsersNumber { get; set; } = 0;

        [StringLength(100, ErrorMessage = "ערך: עד 100 תווים")]
        public string? Value { get; set; } = string.Empty;

        [Required(ErrorMessage = "תאריך הוא שדה חובה")]
        [RegularExpression(@"^\d{4}-\d{2}-\d{2}$", ErrorMessage = "התאריך אינו תקין")]
        public string Date { get; set; } = string.Empty;

        [Required(ErrorMessage = "שעה היא שדה חובה")]
        [RegularExpression(@"^([01]\d|2[0-3]):[0-5]\d$", ErrorMessage = "השעה אינה תקינה")]
        public string Time { get; set; } = string.Empty;

        [Required(ErrorMessage = "מיקום הוא שדה חובה")]
        [StringLength(300, ErrorMessage = "מיקום: עד 300 תווים")]
        public string Location { get; set; } = string.Empty;
        public string? TopicsDiscussed { get; set; } = string.Empty;
        public string? Decisions { get; set; } = string.Empty;

        [Required(ErrorMessage = "יוצר האירוע הוא שדה חובה")]
        [StringLength(100, ErrorMessage = "יוצר האירוע: עד 100 תווים")]
        public string CreatedBy { get; set; } = string.Empty;
        public int BuildingId { get; set; } = 0;


    }
}
