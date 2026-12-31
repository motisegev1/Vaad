namespace Vaad_Api.ModelDTO
{
    public class UserBuildingOnlyDTO
    {
        public string FullName { get; set; }
        public string Email { get; set; }
        public string Phone { get; set; }
        public string? PasswordHash { get; set; }
        public int? BuildingId { get; set; }
        public string? IsManager { get; set; } = "לא";
        public string? IsVaad { get; set; } = "לא";
        public string? IsTenant { get; set; } = "כן";
        public string? ExistingPerson { get; set; } // answer to "person_exists": "same" / "new" (see UserAddUpdateDTO)
        public bool UseNewEmail { get; set; } // with "same": the typed e-mail replaces the person's own one (his login)
        public bool ViewOnly { get; set; } // true = צפייה בלבד, false = עריכה ומחיקה
    }
}
