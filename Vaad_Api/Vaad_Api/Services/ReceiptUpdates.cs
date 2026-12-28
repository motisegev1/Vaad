using Microsoft.EntityFrameworkCore;
using Vaad_Api.Models;
using VaadReact.Server.Data;
using VaadReact.Server.Models;

namespace Vaad_Api.Services
{
    /// <summary>
    /// When the details shown on a payment's receipt were last changed after the payment was recorded, read from the
    /// change history (so edits made before this existed count too). Clearing a check or sending an e-mail is not a change.
    /// </summary>
    public static class ReceiptUpdates
    {
        private static readonly string[] FieldMarkers = new[]
        {
            nameof(Payment.Amount), nameof(Payment.PaymentMethod), nameof(Payment.PaymentType), nameof(Payment.AdditionalDetails),
            nameof(Payment.TenantName), nameof(Payment.ApartmentID), nameof(Payment.PaymentYear), nameof(Payment.PaymentMonth),
            nameof(Payment.CheckNumber)
        }.Select(field => $"\"field\":\"{field}\"").ToArray(); // quotes inside values are escaped in the JSON, so only a field name matches

        /// <summary>Payment id -> time of the last change (UTC). Payments that were never changed are not in it.</summary>
        public static Task<Dictionary<int, DateTime>> ForBuildingAsync(ApplicationDbContext context, int buildingId) =>
            ReadAsync(context.AuditLogs.Where(a => a.BuildingID == buildingId));

        public static async Task<DateTime?> ForPaymentAsync(ApplicationDbContext context, int paymentId)
        {
            var id = paymentId.ToString();
            var updates = await ReadAsync(context.AuditLogs.Where(a => a.EntityId == id));
            return updates.TryGetValue(paymentId, out var at) ? at : null;
        }

        private static async Task<Dictionary<int, DateTime>> ReadAsync(IQueryable<AuditLog> logs)
        {
            var changes = await logs.AsNoTracking()
                .Where(a => a.EntityType == nameof(Payment) && a.Action == AuditActions.Updated && a.Changes != null)
                .Select(a => new { a.EntityId, a.CreatedAt, a.Changes })
                .ToListAsync();
            return changes
                .Where(c => FieldMarkers.Any(marker => c.Changes!.Contains(marker, StringComparison.Ordinal)) && int.TryParse(c.EntityId, out _))
                .GroupBy(c => int.Parse(c.EntityId))
                .ToDictionary(g => g.Key, g => g.Max(c => c.CreatedAt));
        }
    }
}
