namespace Vaad_Api.ModelDTO
{
    /// <summary>Edit of a building's user (no apartment) - PUT api/Users/UpdateUserManager.</summary>
    public class UserManagerUpdateDTO
    {
        public int UserID { get; set; }
        public int BuildingId { get; set; }
        public string? FullName { get; set; }
        public string? Email { get; set; }
        public string? Phone { get; set; }
        public bool ViewOnly { get; set; } // true = צפייה בלבד, false = עריכה ומחיקה

        // The building's address, shared by everyone in it. All three, or none = unchanged
        public string? City { get; set; }
        public string? Address { get; set; }
        public string? AddressNumber { get; set; }
    }
}
