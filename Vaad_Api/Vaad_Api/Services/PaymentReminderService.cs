using System.Net;
using Microsoft.EntityFrameworkCore;
using VaadReact.Server.Data;
using VaadReact.Server.Models;

namespace Vaad_Api.Services
{
    public record ReminderRunResult(int ApartmentsWithDebt, int EmailsSent, int EmailsFailed, int ApartmentsWithoutEmail);

    public interface IPaymentReminderService
    {
        // Sends reminders now to every apartment of the building that has unpaid months this year.
        Task<ReminderRunResult> SendRemindersForBuildingAsync(int buildingId, CancellationToken ct = default);

        // "Payment coming up": e-mails every apartment that has not yet paid the month due on dueDate.
        Task<ReminderRunResult> SendUpcomingRemindersForBuildingAsync(int buildingId, DateTime dueDate, CancellationToken ct = default);

        // Called by the background job: runs both reminder kinds for every building whose day is today.
        Task RunDueRemindersAsync(CancellationToken ct = default);
    }

    public class PaymentReminderService : IPaymentReminderService
    {
        private const string OneTimePaymentType = "חד פעמי";
        private const string TempEmailDomain = "@temp-vaad.com";
        private const int SendFromHour = 9; // local time; no reminders at night

        private static readonly string[] HebrewMonths =
            { "ינואר", "פברואר", "מרץ", "אפריל", "מאי", "יוני", "יולי", "אוגוסט", "ספטמבר", "אוקטובר", "נובמבר", "דצמבר" };

        private readonly ApplicationDbContext _context;
        private readonly IEmailService _emailService;
        private readonly ILogger<PaymentReminderService> _logger;

        public PaymentReminderService(ApplicationDbContext context, IEmailService emailService, ILogger<PaymentReminderService> logger)
        {
            _context = context;
            _emailService = emailService;
            _logger = logger;
        }

        public static DateTime IsraelNow()
        {
            foreach (var id in new[] { "Asia/Jerusalem", "Israel Standard Time" })
            {
                try { return TimeZoneInfo.ConvertTimeFromUtc(DateTime.UtcNow, TimeZoneInfo.FindSystemTimeZoneById(id)); }
                catch (TimeZoneNotFoundException) { }
                catch (InvalidTimeZoneException) { }
            }
            return DateTime.UtcNow.AddHours(2);
        }

        // Day of the given month the overdue reminder goes out: billing day + offset, clamped to the month's last day.
        public static int ReminderDayOfMonth(int billingDay, int daysAfter, int year, int month) =>
            Math.Min(billingDay + Math.Max(0, daysAfter), DateTime.DaysInMonth(year, month));

        // The next billing date on or after `today` (billing day is 1-28, so it exists in every month).
        public static DateTime NextDueDate(int billingDay, DateTime today)
        {
            var thisMonth = new DateTime(today.Year, today.Month, billingDay);
            return today.Date <= thisMonth ? thisMonth : thisMonth.AddMonths(1);
        }

        // When the "payment coming up" e-mail for the next billing date goes out, and that billing date.
        public static (DateTime SendDate, DateTime DueDate) NextPreReminder(int billingDay, int daysBefore, DateTime today, DateTime? lastRun)
        {
            var due = NextDueDate(billingDay, today);
            var send = due.AddDays(-daysBefore);
            // Already sent for this due date (or its window has passed today) → the next month's one
            if ((lastRun is DateTime last && last >= send) || today.Date >= due)
            {
                due = due.AddMonths(1);
                send = due.AddDays(-daysBefore);
            }
            return (send, due);
        }

        public async Task RunDueRemindersAsync(CancellationToken ct = default)
        {
            var now = IsraelNow();
            if (now.Hour < SendFromHour) return;
            var today = now.Date;

            var candidates = await _context.Buildings
                .AsNoTracking()
                .Where(b => b.BillingDay != null && (
                    (b.PaymentRemindersEnabled && (b.LastReminderRunDate == null || b.LastReminderRunDate < today)) ||
                    (b.PreReminderDaysBefore > 0 && (b.LastPreReminderRunDate == null || b.LastPreReminderRunDate < today))))
                .Select(b => new
                {
                    b.BuildingID, b.BillingDay, b.PaymentRemindersEnabled, b.ReminderDaysAfter, b.LastReminderRunDate,
                    b.PreReminderDaysBefore, b.LastPreReminderRunDate
                })
                .ToListAsync(ct);

            foreach (var b in candidates)
            {
                if (ct.IsCancellationRequested) break;
                var billingDay = b.BillingDay!.Value;

                // 1) "Payment coming up" — N days before the billing day, until the billing day itself
                if (b.PreReminderDaysBefore > 0)
                {
                    var due = NextDueDate(billingDay, today);
                    var sendDate = due.AddDays(-b.PreReminderDaysBefore);
                    var alreadySent = b.LastPreReminderRunDate is DateTime lastPre && lastPre >= sendDate;
                    if (today >= sendDate && today < due && !alreadySent)
                    {
                        await RunOnceAsync(b.BuildingID, "upcoming",
                            s => s.SetProperty(x => x.LastPreReminderRunDate, today),
                            () => SendUpcomingRemindersForBuildingAsync(b.BuildingID, due, ct), ct);
                    }
                }

                // 2) Overdue — on the billing day (+ offset), once a month
                if (b.PaymentRemindersEnabled)
                {
                    var dueDay = ReminderDayOfMonth(billingDay, b.ReminderDaysAfter, today.Year, today.Month);
                    var ranThisMonth = b.LastReminderRunDate is DateTime last && last.Year == today.Year && last.Month == today.Month && last.Day >= dueDay;
                    if (today.Day >= dueDay && !ranThisMonth)
                    {
                        await RunOnceAsync(b.BuildingID, "overdue",
                            s => s.SetProperty(x => x.LastReminderRunDate, today),
                            () => SendRemindersForBuildingAsync(b.BuildingID, ct), ct);
                    }
                }
            }
        }

        // Marks the run first (so a crash mid-way never mails the same tenants twice), then sends.
        // ExecuteUpdate bypasses the change tracker, so this bookkeeping is not written to the audit log.
        private async Task RunOnceAsync(
            int buildingId, string kind,
            System.Linq.Expressions.Expression<Func<Microsoft.EntityFrameworkCore.Query.SetPropertyCalls<Building>, Microsoft.EntityFrameworkCore.Query.SetPropertyCalls<Building>>> mark,
            Func<Task<ReminderRunResult>> send, CancellationToken ct)
        {
            try
            {
                await _context.Buildings.Where(x => x.BuildingID == buildingId).ExecuteUpdateAsync(mark, ct);
                var r = await send();
                _logger.LogInformation("Payment reminders ({Kind}) for building {BuildingId}: {Sent} sent, {Failed} failed, {Apartments} apartments, {NoEmail} without e-mail",
                    kind, buildingId, r.EmailsSent, r.EmailsFailed, r.ApartmentsWithDebt, r.ApartmentsWithoutEmail);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Payment reminders ({Kind}) failed for building {BuildingId}", kind, buildingId);
            }
        }

        private record Resident(int UserID, string Email, string FullName);
        private record ApartmentDues(int ApartmentID, string Number, int Monthly, DateTime JoinedAt, List<Resident> Recipients, HashSet<int> PaidMonths);

        // Apartments with active residents, their monthly fee (tenant → apartment → building default), e-mail recipients
        // and the months of `year` already paid (monthly payments only).
        private async Task<List<ApartmentDues>> LoadApartmentsAsync(Building building, int year, CancellationToken ct)
        {
            var apartments = await _context.Apartments
                .AsNoTracking()
                .Where(a => a.BuildingID == building.BuildingID)
                .Select(a => new
                {
                    a.ApartmentID,
                    a.Number,
                    a.VaadMonthly,
                    Links = a.UserApartments
                        .Where(ua => ua.IsActive)
                        .Select(ua => new { ua.UserID, ua.VaadMonthly, ua.StartDate, ua.User.FullName, ua.User.Email })
                        .ToList()
                })
                .ToListAsync(ct);

            var apartmentIds = apartments.Select(a => a.ApartmentID).ToList();
            var paid = await _context.Payments
                .AsNoTracking()
                .Where(p => apartmentIds.Contains(p.ApartmentID) && p.PaymentYear == year && p.IsPaid && p.PaymentType != OneTimePaymentType)
                .Select(p => new { p.ApartmentID, p.PaymentMonth })
                .ToListAsync(ct);
            var paidLookup = paid.GroupBy(p => p.ApartmentID).ToDictionary(g => g.Key, g => g.Select(p => p.PaymentMonth).ToHashSet());

            var result = new List<ApartmentDues>();
            foreach (var apt in apartments)
            {
                if (apt.Links.Count == 0) continue;
                var monthly = apt.Links.Select(l => l.VaadMonthly).FirstOrDefault(v => v > 0)
                              ?? (apt.VaadMonthly > 0 ? apt.VaadMonthly : null)
                              ?? building.DefaultVaadMonthly
                              ?? 0;
                if (monthly <= 0) continue; // nothing to collect from this apartment

                var recipients = apt.Links
                    .Where(l => !string.IsNullOrWhiteSpace(l.Email) && l.Email.Contains('@') &&
                                !l.Email.EndsWith(TempEmailDomain, StringComparison.OrdinalIgnoreCase))
                    .GroupBy(l => l.Email.Trim().ToLowerInvariant())
                    .Select(g => new Resident(g.First().UserID, g.First().Email.Trim(), g.First().FullName ?? ""))
                    .ToList();

                result.Add(new ApartmentDues(apt.ApartmentID, apt.Number ?? "", monthly, apt.Links.Min(l => l.StartDate), recipients,
                    paidLookup.TryGetValue(apt.ApartmentID, out var set) ? set : new HashSet<int>()));
            }
            return result;
        }

        public async Task<ReminderRunResult> SendRemindersForBuildingAsync(int buildingId, CancellationToken ct = default)
        {
            var building = await _context.Buildings.AsNoTracking().FirstOrDefaultAsync(b => b.BuildingID == buildingId, ct)
                ?? throw new KeyNotFoundException("Building not found");

            var now = IsraelNow();
            var year = now.Year;
            // The current month counts as unpaid only once its billing day has arrived.
            var lastMonth = building.BillingDay is int day && now.Day < Math.Min(day, DateTime.DaysInMonth(year, now.Month))
                ? now.Month - 1
                : now.Month;
            if (lastMonth < 1) return new ReminderRunResult(0, 0, 0, 0);

            var buildingLabel = building.AddressNumber ?? "";
            int withDebt = 0, sent = 0, failed = 0, noEmail = 0;

            foreach (var apt in await LoadApartmentsAsync(building, year, ct))
            {
                // Months are owed from the start of the year, or from when the earliest current resident joined.
                var firstMonth = apt.JoinedAt.Year == year ? apt.JoinedAt.Month : (apt.JoinedAt.Year > year ? 13 : 1);
                var unpaid = Enumerable.Range(1, lastMonth).Where(m => m >= firstMonth && !apt.PaidMonths.Contains(m)).ToArray();
                if (unpaid.Length == 0) continue;
                withDebt++;
                if (apt.Recipients.Count == 0) { noEmail++; continue; }

                var monthNames = unpaid.Select(m => HebrewMonths[m - 1]).ToArray();
                foreach (var r in apt.Recipients)
                {
                    try
                    {
                        var ok = await _emailService.SendPaymentReminderEmailAsync(
                            r.Email, r.FullName, apt.Number, buildingLabel,
                            monthNames, unpaid.Length, (decimal)apt.Monthly * unpaid.Length);
                        if (ok) sent++; else failed++;
                    }
                    catch (Exception ex)
                    {
                        failed++;
                        _logger.LogWarning(ex, "Payment reminder to user {UserId} (apartment {ApartmentId}) failed", r.UserID, apt.ApartmentID);
                    }
                }
            }

            return new ReminderRunResult(withDebt, sent, failed, noEmail);
        }

        public async Task<ReminderRunResult> SendUpcomingRemindersForBuildingAsync(int buildingId, DateTime dueDate, CancellationToken ct = default)
        {
            var building = await _context.Buildings.AsNoTracking().FirstOrDefaultAsync(b => b.BuildingID == buildingId, ct)
                ?? throw new KeyNotFoundException("Building not found");

            var address = string.Join(" ", new[] { building.Address, building.AddressNumber }.Where(s => !string.IsNullOrWhiteSpace(s)));
            if (!string.IsNullOrWhiteSpace(building.City)) address += $", {building.City}";
            var monthName = HebrewMonths[dueDate.Month - 1];
            int count = 0, sent = 0, failed = 0, noEmail = 0;

            foreach (var apt in await LoadApartmentsAsync(building, dueDate.Year, ct))
            {
                if (apt.PaidMonths.Contains(dueDate.Month)) continue; // paid in advance
                if (apt.JoinedAt.Date > dueDate.Date) continue;
                count++;
                if (apt.Recipients.Count == 0) { noEmail++; continue; }

                foreach (var r in apt.Recipients)
                {
                    try
                    {
                        var (html, text) = BuildUpcomingEmail(r.FullName, apt.Number, address, monthName, dueDate, apt.Monthly, building);
                        var ok = await _emailService.SendEmailAsync(r.Email, $"תזכורת: תשלום ועד הבית לחודש {monthName} מתקרב", html, text);
                        if (ok) sent++; else failed++;
                    }
                    catch (Exception ex)
                    {
                        failed++;
                        _logger.LogWarning(ex, "Upcoming payment reminder to user {UserId} (apartment {ApartmentId}) failed", r.UserID, apt.ApartmentID);
                    }
                }
            }

            return new ReminderRunResult(count, sent, failed, noEmail);
        }

        private static (string Html, string Text) BuildUpcomingEmail(string tenantName, string apartmentNumber, string address,
            string monthName, DateTime dueDate, int amount, Building b)
        {
            string E(string? s) => WebUtility.HtmlEncode(s ?? "");
            var due = dueDate.ToString("dd/MM/yyyy");
            var amountText = $"₪{amount:N0}";
            var hasBank = !string.IsNullOrWhiteSpace(b.AccountNumber);
            var bankRows = hasBank
                ? $@"<tr><td style=""padding:6px 0;color:#3f4947"">בנק</td><td style=""padding:6px 0;font-weight:bold"">{E(b.BankName)}</td></tr>
<tr><td style=""padding:6px 0;color:#3f4947"">סניף</td><td style=""padding:6px 0;font-weight:bold"">{E(b.BankNumber)}</td></tr>
<tr><td style=""padding:6px 0;color:#3f4947"">מספר חשבון</td><td style=""padding:6px 0;font-weight:bold"">{E(b.AccountNumber)}</td></tr>
<tr><td style=""padding:6px 0;color:#3f4947"">על שם</td><td style=""padding:6px 0;font-weight:bold"">{E(b.BankAccountName)}</td></tr>"
                : "";

            var html = $@"<!DOCTYPE html>
<html dir=""rtl"" lang=""he""><head><meta charset=""UTF-8""><meta name=""viewport"" content=""width=device-width, initial-scale=1.0""><title>תשלום ועד הבית מתקרב</title></head>
<body style=""margin:0;padding:0;background:#f4f6f5;font-family:Arial,sans-serif;direction:rtl"">
<table role=""presentation"" width=""100%"" style=""background:#f4f6f5;padding:20px 0""><tr><td align=""center"">
<table role=""presentation"" width=""100%"" style=""max-width:600px;background:#ffffff;border-radius:12px;overflow:hidden"">
<tr><td style=""background:#005C55;color:#ffffff;padding:28px 24px;text-align:center"">
<div style=""font-size:22px;font-weight:bold"">תשלום ועד הבית מתקרב</div>
<div style=""font-size:15px;margin-top:8px"">{E(address)}</div></td></tr>
<tr><td style=""padding:28px 24px;color:#191c1b;font-size:15px;line-height:1.6"">
<p style=""margin:0 0 12px"">שלום {E(tenantName)},</p>
<p style=""margin:0 0 20px"">זוהי תזכורת ידידותית: תשלום ועד הבית לחודש <strong>{E(monthName)}</strong> עבור דירה <strong>{E(apartmentNumber)}</strong> יחול ב-<strong>{due}</strong>.</p>
<table role=""presentation"" width=""100%"" style=""background:#eef5f3;border-radius:8px;padding:16px""><tr><td style=""padding:16px"">
<div style=""color:#3f4947;font-size:13px"">סכום לתשלום</div>
<div style=""color:#005C55;font-size:28px;font-weight:bold"">{amountText}</div>
<div style=""color:#3f4947;font-size:13px;margin-top:4px"">מועד תשלום: {due}</div></td></tr></table>
{(hasBank ? $@"<p style=""margin:20px 0 8px;font-weight:bold"">לתשלום בהעברה בנקאית:</p><table role=""presentation"" style=""font-size:14px"">{bankRows}</table>" : "")}
<p style=""margin:20px 0 0;color:#3f4947;font-size:13px"">אם כבר שילמת – תודה! אפשר להתעלם מהודעה זו.</p>
</td></tr>
<tr><td style=""padding:16px 24px;background:#f4f6f5;color:#6f7977;font-size:12px;text-align:center"">הודעה אוטומטית ממערכת וועד AI לניהול ועד הבית</td></tr>
</table></td></tr></table></body></html>";

            var text = $"שלום {tenantName},\n\nתזכורת: תשלום ועד הבית לחודש {monthName} עבור דירה {apartmentNumber} ({address}) יחול ב-{due}.\nסכום לתשלום: {amountText}\n"
                       + (hasBank ? $"\nלתשלום בהעברה בנקאית: {b.BankName}, סניף {b.BankNumber}, חשבון {b.AccountNumber}, על שם {b.BankAccountName}\n" : "")
                       + "\nאם כבר שילמת – תודה! אפשר להתעלם מהודעה זו.\nוועד AI – ניהול ועד הבית";
            return (html, text);
        }
    }

    // Checks once an hour; each building gets each reminder kind at most once per billing cycle.
    public class PaymentReminderBackgroundService : BackgroundService
    {
        private readonly IServiceScopeFactory _scopeFactory;
        private readonly ILogger<PaymentReminderBackgroundService> _logger;

        public PaymentReminderBackgroundService(IServiceScopeFactory scopeFactory, ILogger<PaymentReminderBackgroundService> logger)
        {
            _scopeFactory = scopeFactory;
            _logger = logger;
        }

        protected override async Task ExecuteAsync(CancellationToken stoppingToken)
        {
            // Let startup (migrations) finish first
            try { await Task.Delay(TimeSpan.FromMinutes(2), stoppingToken); } catch (TaskCanceledException) { return; }

            while (!stoppingToken.IsCancellationRequested)
            {
                try
                {
                    using var scope = _scopeFactory.CreateScope();
                    var service = scope.ServiceProvider.GetRequiredService<IPaymentReminderService>();
                    await service.RunDueRemindersAsync(stoppingToken);
                }
                catch (Exception ex) when (ex is not OperationCanceledException)
                {
                    _logger.LogError(ex, "Payment reminder job failed");
                }

                try { await Task.Delay(TimeSpan.FromHours(1), stoppingToken); } catch (TaskCanceledException) { return; }
            }
        }
    }
}
