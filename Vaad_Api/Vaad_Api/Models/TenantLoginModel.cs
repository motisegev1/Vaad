namespace Vaad_Api.Models
{
    public class TenantLoginModel
    {
        public string? Phone { get; set; }

        // Plain national ID as typed by the tenant. Only compared against the stored hash.
        public string? NationalId { get; set; }

        // Never print the ID, even if someone logs the object by mistake.
        public override string ToString() => "TenantLoginModel(<redacted>)";
    }
}
