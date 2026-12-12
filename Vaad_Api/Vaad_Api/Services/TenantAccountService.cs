using Microsoft.EntityFrameworkCore;
using VaadReact.Server.Data;
using VaadReact.Server.Models;

namespace Vaad_Api.Services
{
    /// <summary>
    /// Vaad-fee status of one apartment, computed the same way as the vaad dashboard:
    /// months from the building's creation date up to the current month, counting only
    /// "ועד בית" payments (one-time payments are ignored), times the monthly fee.
    /// </summary>
    public interface ITenantAccountService
    {
        Task<TenantAccountSummary?> GetSummaryAsync(int userId, int apartmentId, int? year);
    }

    public record TenantMonthStatus(int Month, string Status, decimal Amount, DateTime? PaidDate);
    public record YearMonth(int Year, int Month);

    public class TenantAccountSummary
    {
        public string FullName { get; init; } = "";
        public int ApartmentId { get; init; }
        public string ApartmentNumber { get; init; } = "";
        public int BuildingId { get; init; }
        public string BuildingName { get; init; } = "";
        public string City { get; init; } = "";
        public decimal VaadMonthly { get; init; }

        public decimal BalanceDue { get; init; }
        public List<YearMonth> MissingMonths { get; init; } = new();

        public int CurrentYear { get; init; }
        public decimal PaidThisYear { get; init; }
        public int MonthsPaidThisYear { get; init; }
        public int MonthsDueThisYear { get; init; }
        public DateTime? LastPaymentDate { get; init; }

        public int Year { get; init; }
        public List<TenantMonthStatus> Months { get; init; } = new();
        public List<int> AvailableYears { get; init; } = new();
    }

    public class TenantAccountService : ITenantAccountService
    {
        public const string Paid = "paid";
        public const string Missing = "missing";
        public const string Future = "future";
        public const string NotApplicable = "na"; // before the building started collecting

        private readonly ApplicationDbContext _context;

        public TenantAccountService(ApplicationDbContext context)
        {
            _context = context;
        }

        public async Task<TenantAccountSummary?> GetSummaryAsync(int userId, int apartmentId, int? year)
        {
            var link = await _context.UserApartments
                .Where(ua => ua.UserID == userId && ua.ApartmentID == apartmentId && ua.IsActive)
                .Select(ua => new
                {
                    ua.VaadMonthly,
                    AptVaadMonthly = ua.Apartment.VaadMonthly,
                    ua.Apartment.Number,
                    ua.Apartment.BuildingID,
                    ua.Building.Address,
                    ua.Building.AddressNumber,
                    ua.Building.City,
                    ua.Building.CreateDate,
                    ua.User.FullName
                })
                .FirstOrDefaultAsync();

            if (link == null) return null;

            var now = DateTime.Now;
            var currentMonth = new DateTime(now.Year, now.Month, 1);

            // Collection start: building creation month; fallback as in the dashboard
            DateTime start;
            if (link.CreateDate.Year > 2000 && link.CreateDate <= now)
            {
                start = new DateTime(link.CreateDate.Year, link.CreateDate.Month, 1);
            }
            else
            {
                var startOfYear = new DateTime(now.Year, 1, 1);
                var twelveMonthsAgo = currentMonth.AddMonths(-11);
                start = startOfYear > twelveMonthsAgo ? startOfYear : twelveMonthsAgo;
            }

            var monthly = (decimal)(link.VaadMonthly ?? link.AptVaadMonthly ?? 0);

            var payments = await _context.Payments
                .Where(p => p.ApartmentID == apartmentId)
                .Select(p => new { p.PaymentYear, p.PaymentMonth, p.Amount, p.Date, p.PaymentType })
                .ToListAsync();

            var vaadPayments = payments
                .Where(p => p.PaymentType == null || !p.PaymentType.Contains("חד פעמי"))
                .ToList();

            var paidByMonth = vaadPayments
                .GroupBy(p => (p.PaymentYear, p.PaymentMonth))
                .ToDictionary(g => g.Key, g => (Amount: g.Sum(x => x.Amount), Date: g.Max(x => x.Date)));

            // Balance: every due month without a payment
            var missing = new List<YearMonth>();
            for (var m = start; m <= currentMonth; m = m.AddMonths(1))
            {
                if (!paidByMonth.ContainsKey((m.Year, m.Month))) missing.Add(new YearMonth(m.Year, m.Month));
            }

            // Year matrix
            var firstYear = Math.Min(start.Year, now.Year);
            var selectedYear = year.HasValue && year.Value >= firstYear && year.Value <= now.Year ? year.Value : now.Year;
            var months = new List<TenantMonthStatus>();
            for (int mo = 1; mo <= 12; mo++)
            {
                var d = new DateTime(selectedYear, mo, 1);
                if (paidByMonth.TryGetValue((selectedYear, mo), out var paid))
                    months.Add(new TenantMonthStatus(mo, Paid, paid.Amount, paid.Date));
                else if (d > currentMonth)
                    months.Add(new TenantMonthStatus(mo, Future, monthly, null));
                else if (d < start)
                    months.Add(new TenantMonthStatus(mo, NotApplicable, 0, null));
                else
                    months.Add(new TenantMonthStatus(mo, Missing, monthly, null));
            }

            var thisYear = vaadPayments.Where(p => p.PaymentYear == now.Year).ToList();
            var dueThisYearStart = start.Year == now.Year ? start.Month : 1;

            return new TenantAccountSummary
            {
                FullName = link.FullName ?? "",
                ApartmentId = apartmentId,
                ApartmentNumber = link.Number ?? "",
                BuildingId = link.BuildingID,
                BuildingName = $"{link.Address} {link.AddressNumber}".Trim(),
                City = link.City ?? "",
                VaadMonthly = monthly,
                BalanceDue = missing.Count * monthly,
                MissingMonths = missing,
                CurrentYear = now.Year,
                PaidThisYear = thisYear.Sum(p => p.Amount),
                MonthsPaidThisYear = thisYear.Select(p => p.PaymentMonth).Distinct().Count(),
                MonthsDueThisYear = Math.Max(0, now.Month - dueThisYearStart + 1),
                LastPaymentDate = vaadPayments.Count > 0 ? vaadPayments.Max(p => p.Date) : null,
                Year = selectedYear,
                Months = months,
                AvailableYears = Enumerable.Range(firstYear, now.Year - firstYear + 1).Reverse().ToList()
            };
        }
    }
}
