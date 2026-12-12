using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
using Vaad_Api.Models;

namespace VaadReact.Server.Models
{
    public class Users
    {
        [Key]
        public int UserID { get; set; }

        public string FullName { get; set; }
        public string Phone { get; set; }
        public string Email { get; set; }
        public string PasswordHash { get; set; }

        // Email verification
        public string? EmailVerificationCode { get; set; }
        public DateTime? EmailVerificationCodeExpiry { get; set; }
        public bool IsEmailVerified { get; set; } = false;

        public string? ProfilePicture { get; set; }
        public string? ProfileImagePath { get; set; }

        // Keyed hash of the Israeli national ID (see NationalIdService). Never the plain ID.
        // Hidden from every JSON response, even when an endpoint returns the entity itself.
        [MaxLength(100)]
        [System.Text.Json.Serialization.JsonIgnore]
        [Newtonsoft.Json.JsonIgnore]
        public string? NationalIdHash { get; set; }

        // Navigation properties
        public ICollection<UserApartment> UserApartments { get; set; } // Many-to-many with apartments
        public ICollection<UserBuilding> UserBuildings { get; set; } // Many-to-many with buildings
        public ICollection<Notification> Notifications { get; set; }

        public Users()
        {
            UserApartments = new List<UserApartment>();
            UserBuildings = new List<UserBuilding>();
            Notifications = new List<Notification>();
        }
    }
}