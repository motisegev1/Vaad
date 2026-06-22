// TempUserRegistration.cs - Model for temporary user registration data

using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace VaadReact.Server.Models
{
    [Table("TempUserRegistrations")]
    public class TempUserRegistration
    {
        [Key]
        public int Id { get; set; }

        [Required]
        [StringLength(255)]
        public string Email { get; set; }

        [Required]
        [StringLength(100)]
        public string FullName { get; set; }

        [Required]
        [StringLength(20)]
        public string Phone { get; set; }

        [StringLength(10)]
        public string? IsManager { get; set; }

        [StringLength(10)]
        public string? IsVaad { get; set; }

        [StringLength(10)]
        public string? IsTenant { get; set; }

        [Required]
        [StringLength(100)]
        public string City { get; set; }

        [Required]
        [StringLength(200)]
        public string Address { get; set; }

        [Required]
        [StringLength(10)]
        public string AddressNumber { get; set; }

        [StringLength(10)]
        public string? ApartmentNumber { get; set; }

        public int? NumApartments { get; set; }
        public int? NumFloors { get; set; }

        // IMPORTANT: Include CreateDate for building creation
        public DateTime? CreateDate { get; set; }

        [Required]
        public string PasswordHash { get; set; }

        [Required]
        public DateTime CreatedAt { get; set; }

        [Required]
        public DateTime ExpiresAt { get; set; }
    }
}