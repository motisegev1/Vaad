using System.ComponentModel.DataAnnotations;

namespace Vaad_Api.Models
{
    public class Streets
    {
        [Key]
        public int Id { get; set; }

        public string StreetsName { get; set; }
    }
}
