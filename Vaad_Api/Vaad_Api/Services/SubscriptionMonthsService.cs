using Microsoft.EntityFrameworkCore;
using Vaad_Api.Models;
using VaadReact.Server.Data;
using VaadReact.Server.Models;

namespace Vaad_Api.Services
{
    // Month-by-month view of a building's Bildi subscription, shared by the vaad's payment page and the admin building card.
    // Statuses come from BillingStatusCalculator (paid | trial | unpaid | upcoming | none) with one overlay:
    //   pending = the vaad reported a bank transfer for the month (SubscriptionMonthRequest) and the admin has not confirmed it.
    // Approving a month writes a manual month payment (BuildingPayments) and brings the subscription up to date
    // (SubscriptionRules.ApplyManualMonthPayment), which also lifts the block once the building is current.
    public interface ISubscriptionMonthsService
    {
        // Years the vaad may pay for: this year and next year (Israel time)
        int[] PayableYears();

        Task<MonthsView?> GetAsync(int buildingId, int year);

        Task<(List<SubscriptionMonthRequest> Created, string? Error)> CreateReportAsync(
            int buildingId, IReadOnlyCollection<BillingMonth> months, string name, string email, string? reference, string paymentMethod);

        Task<ApproveResult> ApproveAsync(int buildingId, IReadOnlyCollection<BillingMonth>? months, int? adminUserId);

        // Checks every month is still open for payment (unpaid / upcoming): null when they are, else the error to show
        Task<string?> CheckOpenAsync(int buildingId, IReadOnlyCollection<BillingMonth> months);

        // First month from the current month on that is not paid yet (unpaid / upcoming / pending), null when none is left
        // in the payable years. A standing-order charge pays this month.
        Task<BillingMonth?> NextOpenMonthAsync(int buildingId);

        // An online payment the provider confirmed: the months that are still open become paid (same as an admin approval);
        // months already paid are skipped and returned, so the money can be refunded or applied by hand.
        Task<OnlinePaymentApplyResult> ApplyOnlinePaymentAsync(int buildingId, IReadOnlyCollection<BillingMonth> months, decimal pricePerMonth, string note);

        // buildingId -> (year, month) of pending months, for the admin overview
        Task<Dictionary<int, HashSet<(int Year, int Month)>>> PendingByBuildingAsync(int? buildingId);
    }

    public readonly record struct BillingMonth(int Year, int Month)
    {
        public string Key => $"{Year}-{Month}";

        // "2026-12" / "2026-1"
        public static bool TryParse(string? value, out BillingMonth result)
        {
            result = default;
            var parts = value?.Split('-');
            if (parts?.Length != 2 || !int.TryParse(parts[0], out var y) || !int.TryParse(parts[1], out var m)) return false;
            if (y < 2000 || y > 2100 || m < 1 || m > 12) return false;
            result = new BillingMonth(y, m);
            return true;
        }
    }

    public sealed record PendingDetail(int Month, decimal Amount, DateTime CreatedAt, string? ReporterName, string? ReporterEmail, string? Reference, string PaymentMethod);

    public sealed class MonthsView
    {
        public int BuildingId { get; init; }
        public int Year { get; init; }
        public SubscriptionPricing.Plan Plan { get; init; } = SubscriptionPricing.Small;
        public int NumApartments { get; init; }
        // 12 cells: paid | pending | unpaid | upcoming | trial | none
        public string[] Months { get; init; } = new string[12];
        public List<PendingDetail> Pending { get; init; } = new();
        public int PendingTotal { get; init; } // pending months across all years
        public bool IsLocked { get; init; }
        public string CurrentStatus { get; init; } = "unpaid";
    }

    public sealed record ApproveResult(int Approved, bool IsLocked, string SubscriptionStatus, DateTime? NextPaymentDue, string? Error);

    public sealed record OnlinePaymentApplyResult(List<BillingMonth> Applied, List<BillingMonth> Skipped, bool IsLocked, string? Error);

    public class SubscriptionMonthsService : ISubscriptionMonthsService
    {
        // Months the vaad may select (and the admin may confirm)
        public static readonly HashSet<string> SelectableStatuses = new() { "unpaid", "upcoming" };
        private static readonly HashSet<string> ApprovableStatuses = new() { "pending", "unpaid", "upcoming" };

        private readonly ApplicationDbContext _context;

        public SubscriptionMonthsService(ApplicationDbContext context) => _context = context;

        private static DateTime Now() => PaymentReminderService.IsraelNow();

        public int[] PayableYears()
        {
            var y = Now().Year;
            return new[] { y, y + 1 };
        }

        public async Task<MonthsView?> GetAsync(int buildingId, int year)
        {
            var building = await _context.Buildings.AsNoTracking().FirstOrDefaultAsync(b => b.BuildingID == buildingId);
            if (building == null) return null;

            var now = Now();
            var state = await ComputeAsync(building, year, now);
            var pending = await _context.SubscriptionMonthRequests.AsNoTracking()
                .Where(r => r.BuildingId == buildingId && r.Status == SubscriptionMonthRequest.Pending)
                .ToListAsync();

            var months = (string[])state.Months.Clone();
            foreach (var r in pending.Where(r => r.Year == year))
            {
                if (months[r.Month - 1] != "paid") months[r.Month - 1] = "pending";
            }

            return new MonthsView
            {
                BuildingId = buildingId,
                Year = year,
                Plan = SubscriptionPricing.ForApartments(building.NumApartments),
                NumApartments = building.NumApartments,
                Months = months,
                Pending = pending.Where(r => r.Year == year && months[r.Month - 1] == "pending")
                    .GroupBy(r => r.Month)
                    .Select(g => g.OrderByDescending(r => r.CreatedAt).First())
                    .OrderBy(r => r.Month)
                    .Select(r => new PendingDetail(r.Month, r.Amount, r.CreatedAt, r.ReporterName, r.ReporterEmail, r.Reference, r.PaymentMethod))
                    .ToList(),
                PendingTotal = pending.Select(r => (r.Year, r.Month)).Distinct().Count(),
                IsLocked = state.IsLocked,
                CurrentStatus = state.CurrentStatus,
            };
        }

        private async Task<BuildingBillingState> ComputeAsync(Building building, int year, DateTime now)
        {
            var sub = await _context.Subscriptions.AsNoTracking()
                .Where(s => s.BuildingID == building.BuildingID)
                .OrderByDescending(s => s.SubscriptionID)
                .FirstOrDefaultAsync();
            var apps = await _context.PaymentApps.AsNoTracking().Where(p => p.BuildingID == building.BuildingID).ToListAsync();
            var manual = await _context.BuildingPayments.AsNoTracking().Where(p => p.BuildingId == building.BuildingID).ToListAsync();

            return BillingStatusCalculator.Compute(
                sub,
                building.CreateDate,
                apps.Select(p => new BillingPaymentFact(p.PaymentDate, p.Amount, p.PaymentStatus, SubscriptionRules.ReadPaidThrough(p.PaymentGatewayResponse))),
                manual.Select(p => new BillingManualFact(p.Year, p.Month, p.Money)),
                year,
                now);
        }

        public async Task<(List<SubscriptionMonthRequest> Created, string? Error)> CreateReportAsync(
            int buildingId, IReadOnlyCollection<BillingMonth> months, string name, string email, string? reference, string paymentMethod)
        {
            var years = PayableYears();
            if (months.Count == 0) return (new(), "יש לבחור לפחות חודש אחד");
            if (months.Any(m => !years.Contains(m.Year))) return (new(), $"אפשר לשלם רק על השנים {years[0]}-{years[1]}");

            var building = await _context.Buildings.AsNoTracking().FirstOrDefaultAsync(b => b.BuildingID == buildingId);
            if (building == null) return (new(), "הבניין לא נמצא");
            var plan = SubscriptionPricing.ForApartments(building.NumApartments);

            // Every month must still be open (not paid, not already waiting for approval)
            foreach (var group in months.GroupBy(m => m.Year))
            {
                var view = await GetAsync(buildingId, group.Key);
                var closed = group.Where(m => !SelectableStatuses.Contains(view!.Months[m.Month - 1])).ToList();
                if (closed.Count > 0)
                {
                    return (new(), $"החודשים {string.Join(", ", closed.Select(m => $"{m.Month}/{m.Year}"))} כבר שולמו או ממתינים לאישור. רעננו את הדף ובחרו שוב.");
                }
            }

            var now = Now();
            var reportId = Guid.NewGuid();
            var created = months.Distinct().OrderBy(m => m.Year).ThenBy(m => m.Month).Select(m => new SubscriptionMonthRequest
            {
                BuildingId = buildingId,
                Year = m.Year,
                Month = m.Month,
                Amount = plan.Price,
                Status = SubscriptionMonthRequest.Pending,
                ReportId = reportId,
                CreatedAt = now,
                ReporterName = name,
                ReporterEmail = email,
                Reference = string.IsNullOrWhiteSpace(reference) ? null : reference,
                PaymentMethod = SubscriptionMonthRequest.PaymentMethods.Contains(paymentMethod) ? paymentMethod : SubscriptionMonthRequest.BankTransfer,
            }).ToList();

            _context.SubscriptionMonthRequests.AddRange(created);
            await _context.SaveChangesAsync();
            return (created, null);
        }

        public async Task<ApproveResult> ApproveAsync(int buildingId, IReadOnlyCollection<BillingMonth>? months, int? adminUserId)
        {
            var building = await _context.Buildings.AsNoTracking().FirstOrDefaultAsync(b => b.BuildingID == buildingId);
            if (building == null) return new ApproveResult(0, false, "", null, "הבניין לא נמצא");
            var plan = SubscriptionPricing.ForApartments(building.NumApartments);

            var pendingRows = await _context.SubscriptionMonthRequests
                .Where(r => r.BuildingId == buildingId && r.Status == SubscriptionMonthRequest.Pending)
                .ToListAsync();

            // null = every pending month of the building
            var targets = (months ?? pendingRows.Select(r => new BillingMonth(r.Year, r.Month)).ToList())
                .Distinct().OrderBy(m => m.Year).ThenBy(m => m.Month).ToList();
            if (targets.Count == 0) return new ApproveResult(0, false, "", null, "אין חודשים לאישור");

            foreach (var group in targets.GroupBy(m => m.Year))
            {
                var view = await GetAsync(buildingId, group.Key);
                var bad = group.Where(m => !ApprovableStatuses.Contains(view!.Months[m.Month - 1])).ToList();
                if (bad.Count > 0)
                    return new ApproveResult(0, false, "", null, $"לא ניתן לאשר את {string.Join(", ", bad.Select(m => $"{m.Month}/{m.Year}"))} (כבר שולם או מחוץ לתקופת המנוי)");
            }

            var subscription = await MarkMonthsPaidAsync(buildingId, plan, targets, pendingRows, adminUserId, null,
                $"נוצר באישור חודשי מנוי על ידי אדמין ({Now():dd/MM/yyyy})");
            var now = Now();

            return new ApproveResult(targets.Count, SubscriptionRules.IsLocked(subscription, now),
                subscription.SubscriptionStatus, subscription.NextPaymentDue, null);
        }

        public async Task<string?> CheckOpenAsync(int buildingId, IReadOnlyCollection<BillingMonth> months)
        {
            var years = PayableYears();
            if (months.Count == 0) return "יש לבחור לפחות חודש אחד";
            if (months.Any(m => !years.Contains(m.Year))) return $"אפשר לשלם רק על השנים {years[0]}-{years[1]}";
            foreach (var group in months.GroupBy(m => m.Year))
            {
                var view = await GetAsync(buildingId, group.Key);
                if (view == null) return "הבניין לא נמצא";
                var closed = group.Where(m => !SelectableStatuses.Contains(view.Months[m.Month - 1])).ToList();
                if (closed.Count > 0)
                    return $"החודשים {string.Join(", ", closed.Select(m => $"{m.Month}/{m.Year}"))} כבר שולמו או ממתינים לאישור. רעננו את הדף ובחרו שוב.";
            }
            return null;
        }

        public async Task<BillingMonth?> NextOpenMonthAsync(int buildingId)
        {
            var now = Now();
            foreach (var year in PayableYears())
            {
                var view = await GetAsync(buildingId, year);
                if (view == null) return null;
                for (var month = 1; month <= 12; month++)
                {
                    if (year == now.Year && month < now.Month) continue;
                    if (ApprovableStatuses.Contains(view.Months[month - 1])) return new BillingMonth(year, month);
                }
            }
            return null;
        }

        public async Task<OnlinePaymentApplyResult> ApplyOnlinePaymentAsync(int buildingId, IReadOnlyCollection<BillingMonth> months, decimal pricePerMonth, string note)
        {
            var building = await _context.Buildings.AsNoTracking().FirstOrDefaultAsync(b => b.BuildingID == buildingId);
            if (building == null) return new OnlinePaymentApplyResult(new(), months.ToList(), false, "הבניין לא נמצא");
            var plan = SubscriptionPricing.ForApartments(building.NumApartments);

            // The money is already taken: pay every month that is still open (a pending bank-transfer report included)
            var applied = new List<BillingMonth>();
            var skipped = new List<BillingMonth>();
            foreach (var group in months.Distinct().GroupBy(m => m.Year))
            {
                var view = await GetAsync(buildingId, group.Key);
                foreach (var m in group)
                {
                    if (view != null && ApprovableStatuses.Contains(view.Months[m.Month - 1])) applied.Add(m);
                    else skipped.Add(m);
                }
            }
            applied = applied.OrderBy(m => m.Year).ThenBy(m => m.Month).ToList();
            if (applied.Count == 0) return new OnlinePaymentApplyResult(applied, skipped, false, null);

            var pendingRows = await _context.SubscriptionMonthRequests
                .Where(r => r.BuildingId == buildingId && r.Status == SubscriptionMonthRequest.Pending)
                .ToListAsync();
            var subscription = await MarkMonthsPaidAsync(buildingId, plan, applied, pendingRows, null, pricePerMonth, note);
            return new OnlinePaymentApplyResult(applied, skipped, SubscriptionRules.IsLocked(subscription, Now()), null);
        }

        /*
         * Shared by the admin approval and online payments: every target month gets a manual month payment
         * (BuildingPayments, what the billing calculator counts as paid), pending bank-transfer reports of those months are
         * resolved, and the subscription follows the paid months (SubscriptionRules.ApplyManualMonthPayment), which lifts
         * the block once the building is current. Saves.
         */
        private async Task<Subscription> MarkMonthsPaidAsync(int buildingId, SubscriptionPricing.Plan plan, List<BillingMonth> targets,
            List<SubscriptionMonthRequest> pendingRows, int? resolvedByUserId, decimal? money, string newSubscriptionNote)
        {
            var now = Now();
            var existingManual = await _context.BuildingPayments
                .Where(p => p.BuildingId == buildingId)
                .Select(p => new { p.Year, p.Month })
                .ToListAsync();

            foreach (var m in targets)
            {
                var requests = pendingRows.Where(r => r.Year == m.Year && r.Month == m.Month).ToList();
                foreach (var r in requests)
                {
                    r.Status = SubscriptionMonthRequest.Approved;
                    r.ResolvedAt = now;
                    r.ResolvedByUserId = resolvedByUserId;
                }
                if (!existingManual.Any(p => p.Year == m.Year && p.Month == m.Month))
                {
                    _context.BuildingPayments.Add(new BuildingPayment
                    {
                        BuildingId = buildingId,
                        Year = m.Year,
                        Month = m.Month,
                        Money = money ?? requests.FirstOrDefault()?.Amount ?? plan.Price,
                        CreatedDate = now,
                    });
                }
            }

            // Subscription follows the paid months (same rule as a manual month payment), which lifts the block when current
            var subscription = await _context.Subscriptions
                .Where(s => s.BuildingID == buildingId)
                .OrderByDescending(s => s.SubscriptionID)
                .FirstOrDefaultAsync();
            if (subscription == null)
            {
                var last = targets[^1];
                subscription = new Subscription
                {
                    BuildingID = buildingId,
                    TrialStartDate = now,
                    TrialEndDate = now,
                    SubscriptionStatus = "Active",
                    MonthlyPrice = plan.Price,
                    NextPaymentDue = new DateTime(last.Year, last.Month, 1).AddMonths(1),
                    LastPaymentDate = now,
                    CreatedDate = now,
                    LastUpdated = now,
                    Notes = newSubscriptionNote,
                };
                _context.Subscriptions.Add(subscription);
            }
            else
            {
                var latestPayment = await _context.PaymentApps
                    .Where(p => p.SubscriptionID == subscription.SubscriptionID && p.PaymentStatus == "Completed")
                    .OrderByDescending(p => p.PaymentDate)
                    .FirstOrDefaultAsync();
                foreach (var m in targets) SubscriptionRules.ApplyManualMonthPayment(subscription, latestPayment, m.Year, m.Month, now);
                subscription.LastPaymentDate = now;
                subscription.MonthlyPrice = plan.Price;
                subscription.LastUpdated = now;
            }

            await _context.SaveChangesAsync();
            return subscription;
        }

        public async Task<Dictionary<int, HashSet<(int Year, int Month)>>> PendingByBuildingAsync(int? buildingId)
        {
            var query = _context.SubscriptionMonthRequests.AsNoTracking().Where(r => r.Status == SubscriptionMonthRequest.Pending);
            if (buildingId.HasValue) query = query.Where(r => r.BuildingId == buildingId.Value);
            var rows = await query.Select(r => new { r.BuildingId, r.Year, r.Month }).ToListAsync();
            return rows.GroupBy(r => r.BuildingId).ToDictionary(g => g.Key, g => g.Select(r => (r.Year, r.Month)).ToHashSet());
        }
    }
}
