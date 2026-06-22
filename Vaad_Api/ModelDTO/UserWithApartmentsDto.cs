namespace Vaad_Api.ModelDTO
{
    public class UserWithApartmentsDto
    {
        public int UserID { get; set; }
        public string FullName { get; set; }
        public string Email { get; set; }
        public string Phone { get; set; }
        public string Role { get; set; }
        public List<UserApartmentDto> Apartments { get; set; } = new List<UserApartmentDto>();
    }
}
