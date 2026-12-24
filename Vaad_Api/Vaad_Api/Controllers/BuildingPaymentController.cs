using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using System.Globalization;
using Vaad_Api.ModelDTO;
using Vaad_Api.Models;
using Vaad_Api.Services;
using VaadReact.Server.Data;
using VaadReact.Server.Models;

namespace Vaad_Api.Controllers
{
    [Authorize(Policy = "AdminOnly")] // vaad-admin only (system billing of buildings)
    [ApiController]
    [Route("api/[controller]")]
    public class BuildingPaymentController : ControllerBase
    {
        private readonly ApplicationDbContext _context;

        public BuildingPaymentController(ApplicationDbContext context)
        {
            _context = context;
        }

        // GET: api/BuildingPayment
        [HttpGet]
        public async Task<ActionResult<IEnumerable<BuildingPaymentDTO>>> GetBuildingPayments()
        {
            try
            {
                var payments = await _context.BuildingPayments
                    .Include(bp => bp.Building)
                    .OrderByDescending(bp => bp.Year)
                    .ThenByDescending(bp => bp.Month)
                    .Select(bp => new BuildingPaymentDTO
                    {
                        Id = bp.Id,
                        BuildingId = bp.BuildingId,
                        Year = bp.Year,
                        Month = bp.Month,
                        Money = bp.Money,
                        CreatedDate = bp.CreatedDate,
                        UpdatedDate = bp.UpdatedDate,
                        BuildingAddress = bp.Building.Address,
                        BuildingCity = bp.Building.City,
                        MonthName = CultureInfo.GetCultureInfo("he-IL").DateTimeFormat.GetMonthName(bp.Month)
                    })
                    .ToListAsync();

                return Ok(payments);
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine(ex);
                return StatusCode(500, new { success = false, message = "אירעה שגיאה בשרת. אנא נסה שוב." });
            }
        }

        // GET: api/BuildingPayment/5
        [HttpGet("{id}")]
        public async Task<ActionResult<BuildingPaymentDTO>> GetBuildingPayment(int id)
        {
            try
            {
                var payment = await _context.BuildingPayments
                    .Include(bp => bp.Building)
                    .Where(bp => bp.Id == id)
                    .Select(bp => new BuildingPaymentDTO
                    {
                        Id = bp.Id,
                        BuildingId = bp.BuildingId,
                        Year = bp.Year,
                        Month = bp.Month,
                        Money = bp.Money,
                        CreatedDate = bp.CreatedDate,
                        UpdatedDate = bp.UpdatedDate,
                        BuildingAddress = bp.Building.Address,
                        BuildingCity = bp.Building.City,
                        MonthName = CultureInfo.GetCultureInfo("he-IL").DateTimeFormat.GetMonthName(bp.Month)
                    })
                    .FirstOrDefaultAsync();

                if (payment == null)
                {
                    return NotFound(new { message = "התשלום לא נמצא" });
                }

                return Ok(payment);
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine(ex);
                return StatusCode(500, new { success = false, message = "אירעה שגיאה בשרת. אנא נסה שוב." });
            }
        }

        // POST: api/BuildingPayment
        [HttpPost]
        public async Task<ActionResult<BuildingPaymentDTO>> CreateBuildingPayment(BuildingPaymentCreateDTO createDto)
        {
            try
            {
                // Check if building exists
                var building = await _context.Buildings.FindAsync(createDto.BuildingId);
                if (building == null)
                {
                    return BadRequest(new { message = "הבניין לא נמצא" });
                }

                // Check if payment for this building, year, and month already exists
                var existingPayment = await _context.BuildingPayments
                    .FirstOrDefaultAsync(bp => bp.BuildingId == createDto.BuildingId &&
                                             bp.Year == createDto.Year &&
                                             bp.Month == createDto.Month);

                if (existingPayment != null)
                {
                    return BadRequest(new { message = $"כבר קיים תשלום לבניין זה עבור {createDto.Month}/{createDto.Year}" });
                }

                var payment = new BuildingPayment
                {
                    BuildingId = createDto.BuildingId,
                    Year = createDto.Year,
                    Month = createDto.Month,
                    Money = createDto.Money,
                    CreatedDate = DateTime.Now
                };

                _context.BuildingPayments.Add(payment);
                await _context.SaveChangesAsync();
                await SyncSubscriptionWithManualPaymentAsync(payment.BuildingId, payment.Year, payment.Month);

                var paymentDto = new BuildingPaymentDTO
                {
                    Id = payment.Id,
                    BuildingId = payment.BuildingId,
                    Year = payment.Year,
                    Month = payment.Month,
                    Money = payment.Money,
                    CreatedDate = payment.CreatedDate,
                    UpdatedDate = payment.UpdatedDate,
                    BuildingAddress = building.Address,
                    BuildingCity = building.City,
                    MonthName = CultureInfo.GetCultureInfo("he-IL").DateTimeFormat.GetMonthName(payment.Month)
                };

                return CreatedAtAction(nameof(GetBuildingPayment), new { id = payment.Id }, paymentDto);
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine(ex);
                return StatusCode(500, new { success = false, message = "אירעה שגיאה בשרת. אנא נסה שוב." });
            }
        }

        // PUT: api/BuildingPayment/5
        [HttpPut("{id}")]
        public async Task<IActionResult> UpdateBuildingPayment(int id, BuildingPaymentCreateDTO updateDto)
        {
            try
            {
                var payment = await _context.BuildingPayments.FindAsync(id);
                if (payment == null)
                {
                    return NotFound(new { message = "התשלום לא נמצא" });
                }

                // Check if building exists
                var building = await _context.Buildings.FindAsync(updateDto.BuildingId);
                if (building == null)
                {
                    return BadRequest(new { message = "הבניין לא נמצא" });
                }

                // Check if another payment for this building, year, and month already exists
                var existingPayment = await _context.BuildingPayments
                    .FirstOrDefaultAsync(bp => bp.Id != id &&
                                             bp.BuildingId == updateDto.BuildingId &&
                                             bp.Year == updateDto.Year &&
                                             bp.Month == updateDto.Month);

                if (existingPayment != null)
                {
                    return BadRequest(new { message = $"כבר קיים תשלום לבניין זה עבור {updateDto.Month}/{updateDto.Year}" });
                }

                payment.BuildingId = updateDto.BuildingId;
                payment.Year = updateDto.Year;
                payment.Month = updateDto.Month;
                payment.Money = updateDto.Money;
                payment.UpdatedDate = DateTime.Now;

                await _context.SaveChangesAsync();
                await SyncSubscriptionWithManualPaymentAsync(payment.BuildingId, payment.Year, payment.Month);

                return NoContent();
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine(ex);
                return StatusCode(500, new { success = false, message = "אירעה שגיאה בשרת. אנא נסה שוב." });
            }
        }

        // DELETE: api/BuildingPayment/5
        [HttpDelete("{id}")]
        public async Task<IActionResult> DeleteBuildingPayment(int id)
        {
            try
            {
                var payment = await _context.BuildingPayments.FindAsync(id);
                if (payment == null)
                {
                    return NotFound(new { message = "התשלום לא נמצא" });
                }

                _context.BuildingPayments.Remove(payment);
                await _context.SaveChangesAsync();

                return NoContent();
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine(ex);
                return StatusCode(500, new { success = false, message = "אירעה שגיאה בשרת. אנא נסה שוב." });
            }
        }

        // GET: api/BuildingPayment/building/{buildingId}
        [HttpGet("building/{buildingId}")]
        public async Task<ActionResult<IEnumerable<BuildingPaymentDTO>>> GetBuildingPaymentsByBuildingId(int buildingId)
        {
            try
            {
                var payments = await _context.BuildingPayments
                    .Include(bp => bp.Building)
                    .Where(bp => bp.BuildingId == buildingId)
                    .OrderByDescending(bp => bp.Year)
                    .ThenByDescending(bp => bp.Month)
                    .Select(bp => new BuildingPaymentDTO
                    {
                        Id = bp.Id,
                        BuildingId = bp.BuildingId,
                        Year = bp.Year,
                        Month = bp.Month,
                        Money = bp.Money,
                        CreatedDate = bp.CreatedDate,
                        UpdatedDate = bp.UpdatedDate,
                        BuildingAddress = bp.Building.Address,
                        BuildingCity = bp.Building.City,
                        MonthName = CultureInfo.GetCultureInfo("he-IL").DateTimeFormat.GetMonthName(bp.Month)
                    })
                    .ToListAsync();

                return Ok(payments);
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine(ex);
                return StatusCode(500, new { success = false, message = "אירעה שגיאה בשרת. אנא נסה שוב." });
            }
        }

        // GET: api/BuildingPayment/summary/{year}/{month}
        [HttpGet("summary/{year}/{month}")]
        public async Task<ActionResult<object>> GetPaymentSummary(int year, int month)
        {
            try
            {
                var totalAmount = await _context.BuildingPayments
                    .Where(bp => bp.Year == year && bp.Month == month)
                    .SumAsync(bp => bp.Money);

                var buildingsPaid = await _context.BuildingPayments
                    .Where(bp => bp.Year == year && bp.Month == month)
                    .CountAsync();

                var totalBuildings = await _context.Buildings.CountAsync();

                return Ok(new
                {
                    Year = year,
                    Month = month,
                    MonthName = CultureInfo.GetCultureInfo("he-IL").DateTimeFormat.GetMonthName(month),
                    TotalAmount = totalAmount,
                    BuildingsPaid = buildingsPaid,
                    TotalBuildings = totalBuildings,
                    BuildingsNotPaid = totalBuildings - buildingsPaid,
                    PaymentPercentage = totalBuildings > 0 ? (double)buildingsPaid / totalBuildings * 100 : 0
                });
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine(ex);
                return StatusCode(500, new { success = false, message = "אירעה שגיאה בשרת. אנא נסה שוב." });
            }
        }

        // GET: api/BuildingPayment/admin/dashboard
        // Paid / not paid comes from BillingStatusCalculator (same rules as admin/billing-overview and the lock).
        [HttpGet("admin/dashboard")]
        public async Task<ActionResult<AdminDashboardDTO>> GetAdminDashboard()
        {
            try
            {
                var now = DateTime.Now;
                var rows = await LoadBillingAsync(now.Year, null, now);
                var totalUsers = await _context.Users.CountAsync();

                var statuses = rows.Select(r => new BuildingPaymentStatusDTO
                {
                    BuildingId = r.Building.BuildingID,
                    Address = r.Building.Address,
                    City = r.Building.City,
                    AddressNumber = int.TryParse(r.Building.AddressNumber, out int addrNum) ? addrNum : 0,
                    HasPaidThisMonth = r.State.CurrentStatus == "paid",
                    AmountPaid = r.State.PaidThisMonth > 0 ? r.State.PaidThisMonth : null,
                    PaymentDate = r.LastPaymentDate,
                    NextPaymentDue = r.Subscription?.NextPaymentDue,
                    TrialEndDate = r.Subscription?.TrialEndDate,
                    SubscriptionStatus = r.Subscription?.SubscriptionStatus ?? "Unknown"
                }).ToList();

                var paid = statuses.Count(s => s.HasPaidThisMonth);
                return Ok(new AdminDashboardDTO
                {
                    TotalBuildings = rows.Count,
                    TotalUsers = totalUsers,
                    TotalPaymentsThisMonth = rows.Sum(r => r.State.PaidThisMonth),
                    BuildingsPaidThisMonth = paid,
                    BuildingsNotPaidThisMonth = rows.Count - paid,
                    BuildingPaymentStatuses = statuses
                });
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine(ex);
                return StatusCode(500, new { success = false, message = "אירעה שגיאה בשרת. אנא נסה שוב." });
            }
        }

        /*
         * GET: api/BuildingPayment/admin/billing-overview?year=2026[&building=5]
         * The single data source of the vaad-admin billing screens (dashboard, annual matrix, building card).
         * Per building: building details, subscription, and the computed billing state (BillingStatusCalculator):
         *   currentStatus: paid | trial | grace | unpaid | blocked, isLocked, paidThrough, paidThisMonth,
         *   months[12]: paid | trial | unpaid | upcoming | none (for `year`), monthAmounts[12].
         * With `building` (one building) the subscription payments and manual month payments are included too.
         * ("building", not "buildingId": BuildingAccessMiddleware, when enabled, blocks locked buildings by that name.)
         */
        [HttpGet("admin/billing-overview")]
        public async Task<IActionResult> GetBillingOverview([FromQuery] int? year, [FromQuery] int? building)
        {
            try
            {
                var now = DateTime.Now;
                var y = year is >= 2000 and <= 2100 ? year.Value : now.Year;
                var rows = await LoadBillingAsync(y, building, now);
                if (building.HasValue && rows.Count == 0) return NotFound(new { message = "הבניין לא נמצא" });

                var heMonths = CultureInfo.GetCultureInfo("he-IL").DateTimeFormat;

                // Bank transfers the vaad reported and the admin has not confirmed yet: "pending" over an unpaid month
                var pendingQuery = _context.SubscriptionMonthRequests.AsNoTracking()
                    .Where(r => r.Status == Vaad_Api.Models.SubscriptionMonthRequest.Pending);
                if (building.HasValue) pendingQuery = pendingQuery.Where(r => r.BuildingId == building.Value);
                var pendingRows = await pendingQuery.Select(r => new { r.BuildingId, r.Year, r.Month }).ToListAsync();
                var pendingCount = pendingRows.GroupBy(r => r.BuildingId)
                    .ToDictionary(g => g.Key, g => g.Select(r => (r.Year, r.Month)).Distinct().Count());
                string[] WithPending(int buildingId, string[] months)
                {
                    var result = (string[])months.Clone();
                    foreach (var r in pendingRows.Where(r => r.BuildingId == buildingId && r.Year == y))
                        if (result[r.Month - 1] != "paid") result[r.Month - 1] = "pending";
                    return result;
                }

                return Ok(new
                {
                    year = y,
                    today = now,
                    currentYear = now.Year,
                    currentMonth = now.Month,
                    graceDays = SubscriptionRules.GraceDays,
                    buildings = rows.Select(r => new
                    {
                        buildingId = r.Building.BuildingID,
                        address = r.Building.Address,
                        addressNumber = r.Building.AddressNumber,
                        city = r.Building.City,
                        numFloors = r.Building.NumFloors,
                        numApartments = r.Building.NumApartments,
                        // Monthly plan by apartment count (SubscriptionPricing: the single price source)
                        plan = new
                        {
                            id = SubscriptionPricing.ForApartments(r.Building.NumApartments).Id,
                            name = SubscriptionPricing.ForApartments(r.Building.NumApartments).Name,
                            price = SubscriptionPricing.ForApartments(r.Building.NumApartments).Price,
                        },
                        zipCode = r.Building.ZipCode,
                        createDate = r.Building.CreateDate,
                        accountNumber = r.Building.AccountNumber,
                        bankNumber = r.Building.BankNumber,
                        bankName = r.Building.BankName,
                        bankAccountName = r.Building.BankAccountName,
                        subscription = r.Subscription == null ? null : new
                        {
                            subscriptionId = r.Subscription.SubscriptionID,
                            status = r.Subscription.SubscriptionStatus,
                            trialStartDate = r.Subscription.TrialStartDate,
                            trialEndDate = r.Subscription.TrialEndDate,
                            lastPaymentDate = r.Subscription.LastPaymentDate,
                            nextPaymentDue = r.Subscription.NextPaymentDue,
                            monthlyPrice = r.Subscription.MonthlyPrice,
                        },
                        billing = new
                        {
                            currentStatus = r.State.CurrentStatus,
                            isLocked = r.State.IsLocked,
                            paidThrough = r.State.PaidThrough,
                            paidThisMonth = r.State.PaidThisMonth,
                            lastPaymentDate = r.LastPaymentDate,
                            months = WithPending(r.Building.BuildingID, r.State.Months),
                            pendingMonths = pendingCount.GetValueOrDefault(r.Building.BuildingID),
                            monthAmounts = r.State.MonthAmounts,
                        },
                        payments = building.HasValue
                            ? PaymentsWithPeriods(r.Subscription, r.Payments)
                            : null,
                        manualPayments = building.HasValue
                            ? r.Manual.OrderByDescending(m => m.Year).ThenByDescending(m => m.Month).Select(m => new
                            {
                                id = m.Id,
                                buildingId = m.BuildingId,
                                year = m.Year,
                                month = m.Month,
                                monthName = heMonths.GetMonthName(m.Month),
                                money = m.Money,
                                createdDate = m.CreatedDate,
                            }).Cast<object>().ToList()
                            : null,
                    }),
                });
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine(ex);
                return StatusCode(500, new { success = false, message = "אירעה שגיאה בשרת. אנא נסה שוב." });
            }
        }

        // Subscription payments, newest first, each with the period it covers (periodStart / periodEnd): the same spans
        // BillingStatusCalculator uses, so a payment without a stored PaidThrough still shows its period.
        private static List<object> PaymentsWithPeriods(Subscription? subscription, IEnumerable<PaymentApp> payments)
        {
            var list = payments.ToList();
            var completed = list.Where(p => BillingStatusCalculator.IsCompleted(p.PaymentStatus)).OrderBy(p => p.PaymentDate).ToList();
            var spans = BillingStatusCalculator.PaymentSpans(
                subscription,
                completed.Select(p => new BillingPaymentFact(p.PaymentDate, p.Amount, p.PaymentStatus, SubscriptionRules.ReadPaidThrough(p.PaymentGatewayResponse))).ToList()
            ).ToList();
            var periodById = completed.Select((p, i) => (p.PaymentAppID, Span: spans[i])).ToDictionary(x => x.PaymentAppID, x => x.Span);

            return list.OrderByDescending(p => p.PaymentDate).Select(p =>
            {
                var hasPeriod = periodById.TryGetValue(p.PaymentAppID, out var span);
                return (object)new
                {
                    paymentAppId = p.PaymentAppID,
                    amount = p.Amount,
                    paymentDate = p.PaymentDate,
                    paymentStatus = p.PaymentStatus,
                    paymentMethod = p.PaymentMethod,
                    transactionId = p.TransactionID,
                    paidThrough = SubscriptionRules.ReadPaidThrough(p.PaymentGatewayResponse),
                    periodStart = hasPeriod ? span.Start : (DateTime?)null,
                    periodEnd = hasPeriod ? span.End : (DateTime?)null,
                };
            }).ToList();
        }

        private sealed record BillingRow(
            Building Building,
            Subscription? Subscription,
            List<PaymentApp> Payments,
            List<BuildingPayment> Manual,
            DateTime? LastPaymentDate,
            BuildingBillingState State);

        // Buildings (all, or one) + subscription + payments, and their state from the shared calculator.
        private async Task<List<BillingRow>> LoadBillingAsync(int year, int? buildingId, DateTime now)
        {
            var buildingsQuery = _context.Buildings.AsNoTracking();
            var subsQuery = _context.Subscriptions.AsNoTracking();
            var appsQuery = _context.PaymentApps.AsNoTracking();
            var manualQuery = _context.BuildingPayments.AsNoTracking();
            if (buildingId.HasValue)
            {
                var id = buildingId.Value;
                buildingsQuery = buildingsQuery.Where(b => b.BuildingID == id);
                subsQuery = subsQuery.Where(s => s.BuildingID == id);
                appsQuery = appsQuery.Where(p => p.BuildingID == id);
                manualQuery = manualQuery.Where(p => p.BuildingId == id);
            }

            var buildings = await buildingsQuery.OrderBy(b => b.City).ThenBy(b => b.Address).ToListAsync();
            var subs = (await subsQuery.ToListAsync())
                .GroupBy(s => s.BuildingID)
                .ToDictionary(g => g.Key, g => g.OrderByDescending(s => s.SubscriptionID).First());
            var apps = (await appsQuery.ToListAsync()).GroupBy(p => p.BuildingID).ToDictionary(g => g.Key, g => g.ToList());
            var manual = (await manualQuery.ToListAsync()).GroupBy(p => p.BuildingId).ToDictionary(g => g.Key, g => g.ToList());

            return buildings.Select(b =>
            {
                subs.TryGetValue(b.BuildingID, out var sub);
                var buildingApps = apps.TryGetValue(b.BuildingID, out var a) ? a : new List<PaymentApp>();
                var buildingManual = manual.TryGetValue(b.BuildingID, out var m) ? m : new List<BuildingPayment>();

                var state = BillingStatusCalculator.Compute(
                    sub,
                    b.CreateDate,
                    buildingApps.Select(p => new BillingPaymentFact(p.PaymentDate, p.Amount, p.PaymentStatus, SubscriptionRules.ReadPaidThrough(p.PaymentGatewayResponse))),
                    buildingManual.Select(p => new BillingManualFact(p.Year, p.Month, p.Money)),
                    year,
                    now);

                var lastPayment = buildingApps.Where(p => p.PaymentStatus == "Completed").Select(p => (DateTime?)p.PaymentDate)
                    .Concat(buildingManual.Select(p => (DateTime?)p.CreatedDate))
                    .Max();

                return new BillingRow(b, sub, buildingApps, buildingManual, lastPayment ?? sub?.LastPaymentDate, state);
            }).ToList();
        }

        // A manual month payment keeps the subscription in step (SubscriptionRules.ApplyManualMonthPayment), so a paid
        // month can no longer sit next to an Overdue / locked subscription.
        private async Task SyncSubscriptionWithManualPaymentAsync(int buildingId, int year, int month)
        {
            var subscription = await _context.Subscriptions
                .Where(s => s.BuildingID == buildingId)
                .OrderByDescending(s => s.SubscriptionID)
                .FirstOrDefaultAsync();
            if (subscription == null) return;

            var latestPayment = await _context.PaymentApps
                .Where(p => p.SubscriptionID == subscription.SubscriptionID && p.PaymentStatus == "Completed")
                .OrderByDescending(p => p.PaymentDate)
                .FirstOrDefaultAsync();

            if (SubscriptionRules.ApplyManualMonthPayment(subscription, latestPayment, year, month, DateTime.Now))
            {
                await _context.SaveChangesAsync();
            }
        }

        // GET: api/BuildingPayment/unpaid/{year}/{month}
        [HttpGet("unpaid/{year}/{month}")]
        public async Task<ActionResult<IEnumerable<BuildingPaymentStatusDTO>>> GetUnpaidBuildings(int year, int month)
        {
            try
            {
                var paidBuildingIds = await _context.BuildingPayments
                    .Where(bp => bp.Year == year && bp.Month == month)
                    .Select(bp => bp.BuildingId)
                    .ToListAsync();

                // Get unpaid buildings
                var unpaidBuildingsData = await _context.Buildings
                    .Where(b => !paidBuildingIds.Contains(b.BuildingID))
                    .Select(b => new { b.BuildingID, b.Address, b.City, b.AddressNumber })
                    .ToListAsync();

                // Get subscriptions for unpaid buildings
                var unpaidBuildingIds = unpaidBuildingsData.Select(b => b.BuildingID).ToList();
                var unpaidSubscriptions = await _context.Subscriptions
                    .Where(s => unpaidBuildingIds.Contains(s.BuildingID))
                    .Select(s => new { s.BuildingID, s.TrialEndDate, s.SubscriptionStatus, s.NextPaymentDue })
                    .ToListAsync();

                // Combine the data
                var unpaidBuildings = unpaidBuildingsData.Select(building =>
                {
                    var subscription = unpaidSubscriptions.FirstOrDefault(s => s.BuildingID == building.BuildingID);
                    
                    return new BuildingPaymentStatusDTO
                    {
                        BuildingId = building.BuildingID,
                        Address = building.Address,
                        City = building.City,
                        AddressNumber = int.TryParse(building.AddressNumber, out int addrNum) ? addrNum : 0,
                        HasPaidThisMonth = false,
                        AmountPaid = null,
                        PaymentDate = null,
                        NextPaymentDue = subscription?.NextPaymentDue,
                        TrialEndDate = subscription?.TrialEndDate,
                        SubscriptionStatus = subscription?.SubscriptionStatus ?? "Unknown"
                    };
                }).ToList();

                return Ok(unpaidBuildings);
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine(ex);
                return StatusCode(500, new { success = false, message = "אירעה שגיאה בשרת. אנא נסה שוב." });
            }
        }
    }
}