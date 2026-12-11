using System.ComponentModel.DataAnnotations.Schema;
using System.ComponentModel.DataAnnotations;

namespace VaadReact.Server.Models
{
    // הודעות 
    public class Announcement
    {
        [Key]
        public int AnnouncementID { get; set; }

        [ForeignKey("Building")]
        public int BuildingID { get; set; }

        [ForeignKey("PostedByUser")]
        public int PostedByUserID { get; set; }

        public string Title { get; set; }
        public string Content { get; set; }
        public DateTime DatePosted { get; set; }

        public Building Building { get; set; }
        public Users PostedByUser { get; set; }
    }
}
