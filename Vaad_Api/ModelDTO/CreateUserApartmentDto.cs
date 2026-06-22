namespace Vaad_Api.ModelDTO
{
    public class CreateUserApartmentDto
    {
        public int UserID { get; set; }
        public int ApartmentID { get; set; }
        public string RelationshipType { get; set; } // "Owner", "Tenant", "Manager", "VaadMember"
    }
}
