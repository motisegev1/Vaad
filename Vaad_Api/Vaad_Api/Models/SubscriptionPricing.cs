namespace VaadReact.Server.Models
{
    // Single source of truth for the Bildi subscription price: the monthly plan follows the building's apartment count.
    // Every server flow (subscription endpoint, admin billing overview, bank-transfer report e-mails) prices through here,
    // and the clients show the plan the server returns. The client fallbacks (vaad-app config/subscriptionPlans.js,
    // vaad-admin lib/validation.js getSubscriptionPrice) mirror these same tiers.
    public static class SubscriptionPricing
    {
        // Largest building the service accepts. Buildings registered above it before the cap keep their size but cannot grow.
        public const int MaxApartments = 100;

        public record Plan(string Id, string Name, decimal Price, int MinApartments, int? MaxApartments);

        public static readonly Plan Small = new("small", "בניין קטן", 59m, 1, 16);
        public static readonly Plan Medium = new("medium", "בניין בינוני", 89m, 17, 40);
        public static readonly Plan Large = new("large", "בניין גדול", 149m, 41, MaxApartments);

        public static readonly IReadOnlyList<Plan> All = new[] { Small, Medium, Large };

        public static Plan ForApartments(int numApartments) =>
            numApartments <= Small.MaxApartments ? Small
            : numApartments <= Medium.MaxApartments ? Medium
            : Large;
    }
}
