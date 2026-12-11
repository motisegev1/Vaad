using System.ComponentModel.DataAnnotations;

namespace Vaad_Api.Models
{
    public class Citys
    {
        [Key]
        public int Id { get; set; }

        public string CityName { get; set; }
    }
}
