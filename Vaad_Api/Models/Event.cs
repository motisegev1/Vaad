using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
using VaadReact.Server.Models;

namespace Vaad_Api.Models
{
    public class Event
    {
        [Key]
        public int Id { get; set; }

        [ForeignKey("Building")]
        public int BuildingID { get; set; }
        public string Name { get; set; } = string.Empty;
        public string Status { get; set; } = "pending";
        public int ConfirmUsersNumber { get; set; } = 0;
        public string Value { get; set; } = string.Empty;
        public string Date { get; set; } = string.Empty;
        public string Time { get; set; } = string.Empty;
        public string Location { get; set; } = string.Empty;
        public string CreatedBy { get; set; } = string.Empty;
        public string? TopicsDiscussed { get; set; } = string.Empty;
        public string? Decisions { get; set; } = string.Empty;
        public DateTime CreatedAt { get; set; }
        public DateTime UpdatedAt { get; set; }

        public Building Building { get; set; }
    }
}
