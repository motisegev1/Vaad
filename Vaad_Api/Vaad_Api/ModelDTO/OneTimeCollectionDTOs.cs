namespace Vaad_Api.ModelDTO
{
    public class OneTimeCollectionRequest
    {
        /// <summary>Only when creating.</summary>
        public int BuildingId { get; set; }
        public string? Title { get; set; }
        public string? Description { get; set; }
        public DateTime? DueDate { get; set; }

        /// <summary>What each apartment owes. When updating: the new amount of every apartment; 0 (not sent) = unchanged.</summary>
        public decimal Amount { get; set; }

        /// <summary>The apartments that owe it; null = every apartment of the building. Only when creating.</summary>
        public List<int>? ApartmentIds { get; set; }

        /// <summary>Only when updating: apartments that join the collection, for the same amount as the others.</summary>
        public List<int>? AddApartmentIds { get; set; }

        /// <summary>Only when updating: apartments that leave it. An apartment that already paid can't leave.</summary>
        public List<int>? RemoveApartmentIds { get; set; }
    }
}
