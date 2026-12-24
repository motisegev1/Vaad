using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
using VaadReact.Server.Models;

namespace Vaad_Api.ModelDTO
{
    public class BuildingDTO
    {
        public int? BuildingID { get; set; }
        public string? Name { get; set; }
        public DateTime? CreateDate { get; set; }

        public int? UserID { get; set; }
        public int NumFloors { get; set; }
        public string Address { get; set; }
        public string AddressNumber { get; set; }
        public string City { get; set; }
        public string? ZipCode { get; set; }

        // Bank Account Properties
        [StringLength(20)]
        public string? AccountNumber { get; set; } // מספר חשבון

        [StringLength(3)]
        public string? BankNumber { get; set; } // מספר סניף (3 digits)

        [StringLength(100)]
        public string? BankName { get; set; } // שם הבנק

        [StringLength(100)]
        public string? BankAccountName { get; set; } // שם בעל החשבון


        // מספר דירות
        public int NumApartments { get; set; }
        public int? ManagementCompanyID { get; set; }  // אם הבניין לא מנוהל, זה יכול להיות null

        public object? UserRoles { get; set; }
    }
}
