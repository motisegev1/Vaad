using System.ComponentModel.DataAnnotations;

namespace VaadReact.Server.Models
{
    public class Supplier
    {
        [Key]
        public int SupplierID { get; set; }

        public string Name { get; set; }
        public string? ContactPerson { get; set; }
        public string? Phone { get; set; }
        public string? Email { get; set; }
        public string? ServiceType { get; set; } // אינסטלציה, חשמל, ניקיון, וכו'

        [Range(1, 99)]
        public int Priority { get; set; } = 10; // Default priority is 10, lower numbers = higher priority
        public ICollection<Expense> Expenses { get; set; }
    }
}
