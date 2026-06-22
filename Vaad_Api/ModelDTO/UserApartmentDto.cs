namespace Vaad_Api.ModelDTO
{
    public class UserApartmentDto
    {
        public int UserApartmentID { get; set; }
        public int UserID { get; set; }
        public string? TenantName { get; set; }
        public string? TenantPhone { get; set; }

        public int ApartmentID { get; set; }
        public string RelationshipType { get; set; }
        public string? OwnerName { get; set; }
        public string? OwnerPhone { get; set; }
        public DateTime StartDate { get; set; }
        public DateTime? EndDate { get; set; }
        public bool IsActive { get; set; }

        // Apartment info
        public string ApartmentNumber { get; set; }
        public int Floor { get; set; }

        // Building info
        public int BuildingID { get; set; }
        public string BuildingName { get; set; }
        public string BuildingAddress { get; set; }
        public string City { get; set; }
    }
}
