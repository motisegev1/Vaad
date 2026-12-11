using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace VaadReact.Server.Models
{
    public class Bank
    {
        [Key]
        public int Id { get; set; }

        [Required]
        [MaxLength(100)]
        public string BankName { get; set; } = string.Empty;

        [Required]
        public int Year { get; set; }

        [Required]
        public int Month { get; set; }

        [Required]
        [Column(TypeName = "decimal(18,2)")]
        public decimal MoneyLeft { get; set; }

        [ForeignKey("Building")]
        public int BuildingID { get; set; }

        public Building? Building { get; set; }

        public DateTime CreatedAt { get; set; } = DateTime.Now;
    }
}
