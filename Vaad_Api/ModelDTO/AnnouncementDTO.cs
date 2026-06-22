using System.ComponentModel.DataAnnotations.Schema;
using VaadReact.Server.Models;

namespace Vaad_Api.ModelDTO
{
    public class AnnouncementDTO
    {
        public int AnnouncementID { get; set; }
        public int BuildingID { get; set; }
        public int PostedByUserID { get; set; }
        public string Title { get; set; }
        public string Content { get; set; }
        public DateTime DatePosted { get; set; }

        // User information (avoid circular reference)
        public string PostedByUserName { get; set; }
        public string PostedByUserEmail { get; set; }

        // Building information (avoid circular reference)
        public string BuildingName { get; set; }
        public string BuildingAddress { get; set; }

    }
}
