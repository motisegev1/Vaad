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
    }
}
