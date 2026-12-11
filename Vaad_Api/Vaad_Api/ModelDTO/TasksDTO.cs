using System.ComponentModel.DataAnnotations.Schema;
using VaadReact.Server.Models;

namespace Vaad_Api.ModelDTO
{
    public class TasksDTO
    {
        public int? TasksID { get; set; }
        public int? BuildingID { get; set; }
        public DateTime Date { get; set; }
        public DateTime CreatedDate { get; set; }
        public string? Priority { get; set; }
        public string? Status { get; set; }
        public string? Description { get; set; }
        public string? TaskImageURL { get; set; }
        public string? TaskUser { get; set; }
    }
}
