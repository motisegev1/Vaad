using System.ComponentModel.DataAnnotations.Schema;
using System.ComponentModel.DataAnnotations;

namespace VaadReact.Server.Models
{
    // דמי ועד חודשיים
    public class MonthlyFee
    {
        [Key]
        public int FeeID { get; set; }

        [ForeignKey("Building")]
        public int BuildingID { get; set; }

        public int Month { get; set; }
        public int Year { get; set; }

        // סכום תשלום
        public decimal AmountPerApartment { get; set; }

        public Building Building { get; set; }
    }
}
