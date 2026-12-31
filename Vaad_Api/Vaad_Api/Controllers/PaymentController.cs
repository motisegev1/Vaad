using Vaad_Api.Middleware;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using System.ComponentModel.DataAnnotations;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Vaad_Api.ModelDTO;
using Vaad_Api.Models;
using Vaad_Api.Services;
using Vaad_Api.Validation;
using VaadReact.Server.Data;
using VaadReact.Server.Models;

namespace Vaad_Api.Controllers
{
    [ApiController]
    [Route("api/[controller]")]
    public class PaymentController : Controller
    {
        public ApplicationDbContext _context;
        private readonly ILogger<PaymentController> _logger;
        private readonly IEmailService _emailService;
        private readonly IHttpClientFactory _httpClientFactory;
        private readonly IConfiguration _configuration;
        private readonly ILoggerService _loggerService;
        private readonly IBuildingAccess _access;

        public PaymentController(ApplicationDbContext context, ILogger<PaymentController> logger,
            IEmailService emailService, IHttpClientFactory httpClientFactory, IConfiguration configuration,
            ILoggerService loggerService, IBuildingAccess access)
        {
            _context = context;
            _logger = logger;
            _emailService = emailService;
            _httpClientFactory = httpClientFactory;
            _configuration = configuration;
            _loggerService = loggerService;
            _access = access;
        }

        public const string CheckMethod = "צ'ק";
        internal const string OneTimeType = "חד פעמי";
        public const string CheckPending = "pending";
        public const string CheckCleared = "cleared";

        private static string NormalizeCheckStatus(string? status) =>
            string.Equals(status?.Trim(), CheckCleared, StringComparison.OrdinalIgnoreCase) ? CheckCleared : CheckPending;

        /// <summary>
        /// Keeps CheckStatus / CheckClearedDate in step with the payment method: a check gets "pending" or "cleared"
        /// (status null = keep the stored one, or pending for a new check); any other method clears both.
        /// </summary>
        private static void ApplyCheckStatus(Payment payment, string? status)
        {
            if (payment.PaymentMethod != CheckMethod)
            {
                payment.CheckStatus = null;
                payment.CheckClearedDate = null;
                return;
            }
            var normalized = status == null ? (payment.CheckStatus ?? CheckPending) : NormalizeCheckStatus(status);
            if (normalized == CheckCleared && payment.CheckStatus != CheckCleared) payment.CheckClearedDate = DateTime.Now;
            else if (normalized != CheckCleared) payment.CheckClearedDate = null;
            payment.CheckStatus = normalized;
        }

        public class PaymentCheckStatusRequest
        {
            public string? Status { get; set; }
        }

        // ------------------------------------------------------------------ checks (PaymentChecks)

        private const int MaxChecksPerBatch = 60;

        /// <summary>Checks whose batch still has a check payment row (a deleted Payment row is hidden by the soft-delete filter).</summary>
        public static IQueryable<PaymentCheck> ActiveChecks(ApplicationDbContext context) =>
            context.PaymentChecks.Where(c => context.Payments.Any(p =>
                p.ApartmentID == c.ApartmentID && p.ReferenceNumber == c.PaymentReference && p.PaymentMethod == CheckMethod));

        private static void SetCheckStatus(PaymentCheck check, string? status)
        {
            var normalized = NormalizeCheckStatus(status);
            if (normalized == CheckCleared && check.Status != CheckCleared) check.ClearedDate = DateTime.Now;
            else if (normalized != CheckCleared) check.ClearedDate = null;
            check.Status = normalized;
        }

        /// <summary>Null when the list is valid, else a Hebrew error message.</summary>
        private static string? ValidateChecks(List<PaymentCheckInput>? checks)
        {
            if (checks == null || checks.Count == 0) return "יש להזין לפחות צ'ק אחד";
            if (checks.Count > MaxChecksPerBatch) return $"ניתן להזין עד {MaxChecksPerBatch} צ'קים בתשלום אחד";
            for (var i = 0; i < checks.Count; i++)
            {
                var c = checks[i];
                var row = checks.Count > 1 ? $" (צ'ק {i + 1})" : "";
                var number = c.CheckNumber?.Trim();
                if (string.IsNullOrEmpty(number)) return "יש להזין מספר צ'ק" + row;
                if (number.Length > 30) return "מספר הצ'ק ארוך מדי" + row;
                if (c.Amount <= 0 || c.Amount > 10_000_000) return "יש להזין סכום צ'ק תקין" + row;
                if (c.DueDate is not DateTime due || due.Year < 2000 || due.Year > 2100) return "יש להזין תאריך פירעון תקין" + row;
            }
            return null;
        }

        /// <summary>
        /// Makes the batch's checks equal to <paramref name="inputs"/>: an input with the id of one of them updates it
        /// (keeping its cleared date while it stays cleared), the rest are added; checks not in the list are removed.
        /// Returns the batch's checks after the change (not saved yet).
        /// </summary>
        private async Task<List<PaymentCheck>> ReplaceBatchChecksAsync(int apartmentId, string reference, IEnumerable<PaymentCheckInput> inputs)
        {
            var existing = await _context.PaymentChecks
                .Where(c => c.ApartmentID == apartmentId && c.PaymentReference == reference)
                .ToListAsync();
            var byId = existing.ToDictionary(c => c.PaymentCheckID);
            var result = new List<PaymentCheck>();
            foreach (var input in inputs)
            {
                if (input.PaymentCheckId is not int id || !byId.Remove(id, out var check))
                {
                    check = new PaymentCheck { ApartmentID = apartmentId, PaymentReference = reference, CreatedAt = DateTime.UtcNow };
                    _context.PaymentChecks.Add(check);
                }
                check.CheckNumber = input.CheckNumber?.Trim();
                check.Amount = input.Amount;
                check.DueDate = (input.DueDate ?? DateTime.Today).Date;
                SetCheckStatus(check, input.Status);
                result.Add(check);
            }
            _context.PaymentChecks.RemoveRange(byId.Values);
            return result;
        }

        /// <summary>
        /// The summary the batch's check rows keep (so lists, filters and old clients work): CheckNumber = the check
        /// numbers, CheckStatus = "pending" while any check is not cleared. Rows paid otherwise get no check fields.
        /// </summary>
        private static void ApplyBatchCheckSummary(IEnumerable<Payment> rows, IReadOnlyCollection<PaymentCheck> checks)
        {
            var numbers = string.Join(", ", checks.Select(c => c.CheckNumber).Where(n => !string.IsNullOrWhiteSpace(n)));
            var allCleared = checks.Count > 0 && checks.All(c => c.Status == CheckCleared);
            var clearedDate = allCleared ? checks.Max(c => c.ClearedDate) ?? DateTime.Now : (DateTime?)null;
            foreach (var row in rows)
            {
                if (row.PaymentMethod != CheckMethod)
                {
                    ApplyCheckStatus(row, null);
                    continue;
                }
                row.CheckNumber = numbers;
                row.CheckStatus = allCleared ? CheckCleared : CheckPending;
                row.CheckClearedDate = clearedDate;
            }
        }

        private Task<List<Payment>> BatchRowsAsync(int apartmentId, string reference) =>
            _context.Payments.Where(p => p.ApartmentID == apartmentId && p.ReferenceNumber == reference).ToListAsync();

        internal static object CheckDto(PaymentCheck c) => new
        {
            paymentCheckId = c.PaymentCheckID,
            checkNumber = c.CheckNumber,
            amount = c.Amount,
            dueDate = c.DueDate,
            status = c.Status,
            clearedDate = c.ClearedDate
        };

        // One-click status change for a single check (body: { "status": "cleared" | "pending" })
        [Authorize]
        [HttpPatch("checks/{checkId:int}/status")]
        public async Task<IActionResult> UpdatePaymentCheckStatus(int checkId, [FromBody] PaymentCheckStatusRequest request)
        {
            try
            {
                var check = await _context.PaymentChecks.FindAsync(checkId);
                if (check == null) return NotFound(new { success = false, message = "הצ'ק לא נמצא" });
                var buildingId = await _context.Apartments.Where(a => a.ApartmentID == check.ApartmentID).Select(a => (int?)a.BuildingID).FirstOrDefaultAsync();
                if (buildingId is not int bid || !await _access.CanManageAsync(User, bid)) return _access.Forbidden();

                SetCheckStatus(check, request?.Status ?? CheckPending);
                var checks = await _context.PaymentChecks
                    .Where(c => c.ApartmentID == check.ApartmentID && c.PaymentReference == check.PaymentReference).ToListAsync();
                ApplyBatchCheckSummary(await BatchRowsAsync(check.ApartmentID, check.PaymentReference), checks);
                await _context.SaveChangesAsync();
                return Ok(new { success = true, data = CheckDto(check) });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error updating payment check {CheckId}", checkId);
                return StatusCode(500, new { success = false, message = "שגיאה בעדכון סטטוס הצ'ק" });
            }
        }

        // One-click status change for a single check payment (body: { "status": "cleared" | "pending" })
        [Authorize]
        [HttpPatch("{paymentId:int}/CheckStatus")]
        public async Task<IActionResult> UpdateCheckStatus(int paymentId, [FromBody] PaymentCheckStatusRequest request)
        {
            try
            {
                var payment = await _context.Payments.FindAsync(paymentId);
                if (payment == null) return NotFound(new { success = false, message = "התשלום לא נמצא" });
                if (await PaymentBuildingIdAsync(paymentId) is not int buildingId || !await _access.CanManageAsync(User, buildingId))
                    return _access.Forbidden();
                if (payment.PaymentMethod != CheckMethod) return BadRequest(new { success = false, message = "התשלום אינו בצ'ק" });

                // Every check of the payment's batch gets the status (batches without PaymentChecks rows: the row only)
                var checks = await _context.PaymentChecks
                    .Where(c => c.ApartmentID == payment.ApartmentID && c.PaymentReference == payment.ReferenceNumber).ToListAsync();
                if (checks.Count == 0)
                {
                    ApplyCheckStatus(payment, request?.Status ?? CheckPending);
                }
                else
                {
                    foreach (var c in checks) SetCheckStatus(c, request?.Status ?? CheckPending);
                    ApplyBatchCheckSummary(await BatchRowsAsync(payment.ApartmentID, payment.ReferenceNumber), checks);
                }
                await _context.SaveChangesAsync();
                return Ok(new
                {
                    success = true,
                    data = new { paymentID = payment.PaymentID, checkStatus = payment.CheckStatus, checkClearedDate = payment.CheckClearedDate }
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error updating payment check status");
                return StatusCode(500, new { success = false, message = "שגיאה בעדכון סטטוס הצ'ק" });
            }
        }

        /// <summary>The building a payment belongs to (via its apartment), or null if the payment / apartment is missing.</summary>
        private async Task<int?> PaymentBuildingIdAsync(int paymentId) =>
            await (from p in _context.Payments
                   join a in _context.Apartments on p.ApartmentID equals a.ApartmentID
                   where p.PaymentID == paymentId
                   select (int?)a.BuildingID).FirstOrDefaultAsync();

        [Authorize]
        [HttpPost("addVaadPayment")]
        public async Task<IActionResult> AddVaadPayment([FromBody] AddPaymentRequest request)
        {
            try
            {
                await _loggerService.LogInfoAsync("PaymentController", "AddVaadPayment", 
                    $"Received payment request: ApartmentNumber='{request?.ApartmentNumber}', Amount={request?.Amount}, Months={string.Join(",", request?.SelectedMonths ?? new string[0])}");
                
                _logger.LogInformation($"Received payment request: ApartmentNumber='{request?.ApartmentNumber}', Amount={request?.Amount}, Months={string.Join(",", request?.SelectedMonths ?? new string[0])}");

                if (request == null)
                {
                    await _loggerService.LogWarningAsync("PaymentController", "AddVaadPayment", "Request is null");
                    return BadRequest(new { success = false, message = "לא התקבלו נתוני תשלום" });
                }

                if (!await _access.CanManageAsync(User, request.BuildingId)) return _access.Forbidden();

                if (string.IsNullOrEmpty(request.ApartmentNumber))
                {
                    await _loggerService.LogWarningAsync("PaymentController", "AddVaadPayment", 
                        $"ApartmentNumber is required. Received: '{request.ApartmentNumber}'");
                    return BadRequest(new { success = false, message = "יש לבחור דירה" });
                }

                if (InputRules.Amount(request.Amount) is string amountError)
                {
                    await _loggerService.LogWarningAsync("PaymentController", "AddVaadPayment", 
                        $"Amount must be greater than 0. Received: {request.Amount}");
                    return BadRequest(new { success = false, message = amountError });
                }

                if (request.SelectedMonths == null || request.SelectedMonths.Length == 0)
                {
                    await _loggerService.LogWarningAsync("PaymentController", "AddVaadPayment", 
                        "At least one month must be selected");
                    return BadRequest(new { success = false, message = "יש לבחור לפחות חודש אחד" });
                }

                if (!InputRules.IsYear(request.PaymentYear))
                {
                    await _loggerService.LogWarningAsync("PaymentController", "AddVaadPayment", 
                        "Valid payment year is required");
                    return BadRequest(new { success = false, message = "שנת התשלום אינה תקינה" });
                }

                // Method per month (MonthMethods overrides PaymentMethod); checks are required for check months
                var defaultMethod = string.IsNullOrWhiteSpace(request.PaymentMethod) ? "Unknown" : request.PaymentMethod.Trim();
                var monthMethods = new Dictionary<int, string>();
                foreach (var (key, value) in request.MonthMethods ?? new())
                {
                    if (int.TryParse(key, out var m) && m >= 1 && m <= 12 && !string.IsNullOrWhiteSpace(value))
                        monthMethods[m] = value.Trim().Length > 50 ? value.Trim()[..50] : value.Trim();
                }
                string MethodFor(int month) => monthMethods.TryGetValue(month, out var method) ? method : defaultMethod;
                var anyCheckMonth = request.SelectedMonths.Any(s => int.TryParse(s, out var m) && MethodFor(m) == CheckMethod);
                if (anyCheckMonth && request.Checks != null && ValidateChecks(request.Checks) is string checksError)
                {
                    return BadRequest(new { success = false, message = checksError });
                }

                // Variables for user and apartment information
                string tenantName = "";
                string tenantEmail = request.TenantEmail;
                int apartmentId = 0;

                // Find apartment by building ID and apartment number string
                var apartment = await _context.Apartments
    .FirstOrDefaultAsync(a => a.Number == request.ApartmentNumber && a.BuildingID == request.BuildingId);

                if (apartment == null)
                {
                    return BadRequest(new { success = false, message = $"דירה {request.ApartmentNumber} לא נמצאה בבניין" });
                }

                apartmentId = apartment.ApartmentID;

                // A payment of a one-time collection charge
                if (request.OneTimeChargeId is int chargeId)
                {
                    var charge = await _context.OneTimeCharges.Include(c => c.Collection)
                        .FirstOrDefaultAsync(c => c.OneTimeChargeID == chargeId && c.ApartmentID == apartmentId);
                    if (charge == null) return BadRequest(new { success = false, message = "החיוב החד־פעמי לא נמצא. יש לרענן את העמוד ולנסות שוב" });
                    if (request.SelectedMonths.Length != 1) return BadRequest(new { success = false, message = "תשלום חד־פעמי נרשם בתאריך אחד" });
                    var balance = await OneTimeCollectionsController.BalanceAsync(_context, charge);
                    if (balance <= 0) return BadRequest(new { success = false, message = "החיוב כבר שולם במלואו" });
                    if (request.Amount > balance) return BadRequest(new { success = false, message = $"הסכום גבוה מהיתרה לתשלום (₪{balance:#,0.##})" });
                    request.PaymentType = OneTimeType;
                    // What was paid for: shown on the receipt and in the e-mail
                    request.AdditionalDetails = string.IsNullOrWhiteSpace(request.AdditionalDetails)
                        ? charge.Collection.Title
                        : $"{charge.Collection.Title} — {request.AdditionalDetails.Trim()}";
                }

                // Get user information if email is provided
                Users user = null;
                if (request.TenantId.HasValue && request.TenantId.Value > 0)
                {
                    // Search by user ID first
                    user = await _context.Users.FirstOrDefaultAsync(x => x.UserID == request.TenantId.Value);

                    if (user != null)
                    {
                        tenantName = user.FullName;
                        // Use the user's email from database if request email is empty
                        // (a one-time charge's form shows the address: empty means don't send)
                        if (string.IsNullOrEmpty(tenantEmail) && request.OneTimeChargeId == null)
                        {
                            tenantEmail = user.Email;
                        }
                    }
                    else
                    {
                        _logger.LogWarning($"User with ID {request.TenantId.Value} not found");
                    }
                }
                else if (!string.IsNullOrEmpty(request.TenantEmail))
                {
                    // Fallback to email search if no user ID provided
                    user = await _context.Users.FirstOrDefaultAsync(x => x.Email == request.TenantEmail);
                    if (user != null)
                    {
                        tenantName = user.FullName;
                    }
                }

                if (user == null && (request.TenantId.HasValue || !string.IsNullOrEmpty(request.TenantEmail)))
                {
                    _logger.LogWarning($"User not found with TenantId: {request.TenantId}, TenantEmail: {request.TenantEmail}");
                }

                // Generate reference number (shared for all payments in this batch)
                var referenceNumber = $"PAY{DateTime.UtcNow:yyyyMMddHHmmss}{Random.Shared.Next(1000, 9999)}";

                // Create multiple payments for each selected month
                var createdPayments = new List<Payment>();

                foreach (var monthString in request.SelectedMonths.Distinct())
                {
                    if (!int.TryParse(monthString, out int month) || month < 1 || month > 12)
                    {
                        return BadRequest(new { success = false, message = "אחד החודשים שנבחרו אינו תקין" });
                    }

                    // Create payment date for the specific month/year
                    var paymentDate = new DateTime(request.PaymentYear, month, 1);
                    // A one-time charge keeps the day it was paid on
                    if (request.OneTimeChargeId != null && request.Date.Year == request.PaymentYear && request.Date.Month == month)
                        paymentDate = request.Date.Date;

                    // Check if payment already exists for this apartment/month/year
                    // BUT: Allow duplicate payments for one-time payments (חד פעמי)
                    bool isOneTimePayment = request.PaymentType == "חד פעמי";

                    if (!isOneTimePayment)
                    {
                        // Only check for existing regular payments (ועד בית), not one-time payments
                        var existingPayment = await _context.Payments
                            .AnyAsync(p => p.ApartmentID == apartmentId &&
                                          p.PaymentYear == request.PaymentYear &&
                                          p.PaymentMonth == month &&
                                          p.PaymentType != "חד פעמי"); // Exclude one-time payments from duplicate check

                        if (existingPayment)
                        {
                            _logger.LogWarning($"Regular payment already exists for apartment {apartmentId}, month {month}, year {request.PaymentYear}");
                            continue; // Skip this month for regular payments only
                        }
                    }

                    var payment = new Payment
                    {
                        ApartmentID = apartmentId,
                        Date = paymentDate,
                        Amount = request.Amount,
                        PaymentMethod = MethodFor(month),
                        ReferenceNumber = referenceNumber,
                        IsPaid = true,
                        AdditionalDetails = request.AdditionalDetails ?? "",
                        PaymentType = request.PaymentType ?? "Unknown",
                        TenantName = tenantName,
                        TenantEmail = tenantEmail,
                        PaymentYear = request.PaymentYear, // New field
                        PaymentMonth = month, // New field
                        CheckNumber = request.CheckNumber ?? "",
                        OneTimeChargeID = request.OneTimeChargeId,
                        CreatedAt = DateTime.UtcNow
                    };
                    ApplyCheckStatus(payment, request.CheckStatus);

                    _context.Payments.Add(payment);
                    createdPayments.Add(payment);
                }

                if (createdPayments.Count == 0)
                {
                    return BadRequest(new { success = false, message = "לא נוצרו תשלומים: לכל החודשים שנבחרו כבר קיים תשלום" });
                }

                // The batch's checks: as sent, or (older clients: one CheckNumber) one check per check month
                var checkRows = createdPayments.Where(p => p.PaymentMethod == CheckMethod).ToList();
                var createdChecks = new List<PaymentCheck>();
                if (checkRows.Count > 0)
                {
                    var inputs = request.Checks ?? checkRows.Select(p => new PaymentCheckInput
                    {
                        CheckNumber = request.CheckNumber,
                        Amount = p.Amount,
                        DueDate = p.Date,
                        Status = request.CheckStatus
                    }).ToList();
                    createdChecks = await ReplaceBatchChecksAsync(apartmentId, referenceNumber, inputs);
                    ApplyBatchCheckSummary(createdPayments, createdChecks);
                }

                await _context.SaveChangesAsync();

                _logger.LogInformation($"Created {createdPayments.Count} payments successfully. Reference: {referenceNumber}");

                // Generate and save email content, and send email confirmation for each payment
                foreach (var payment in createdPayments)
                {
                    if (!string.IsNullOrEmpty(tenantEmail))
                    {
                        try
                        {
                            var monthInHebrew = ConvertMonthNumbersToHebrew(new int[] { payment.PaymentMonth });

                            // Generate payment confirmation email HTML for individual payment
                            var emailHtml = await GeneratePaymentConfirmationHtml(
                                tenantEmail,
                                payment.ReferenceNumber,
                                tenantName,
                                payment.Amount,
                                request.ApartmentNumber,
                                request.BuildingNumber,
                                request.PaymentType,
                                payment.PaymentMethod,
                                DateTime.Now,
                                request.AdditionalDetails,
                                request.CardLastFour,
                                monthInHebrew,
                                payment.PaymentYear
                            );

                            // Save email content as file for each payment
                            var emailFilePath = await SaveEmailContentAsFile(
                                emailHtml,
                                request.BuildingId,
                                payment.PaymentID.ToString(),
                                payment.ReferenceNumber,
                                "payment_confirmation"
                            );

                            // Update payment record with email file path
                            if (!string.IsNullOrEmpty(emailFilePath))
                            {
                                payment.EmailFilePath = emailFilePath;
                                payment.EmailFileName = Path.GetFileName(emailFilePath);
                                payment.EmailGeneratedAt = DateTime.Now;
                            }

                            // Send email confirmation for individual payment
                            var emailSent = await _emailService.SendPaymentConfirmationEmailAsync(
                                tenantEmail,
                                payment.ReferenceNumber,
                                tenantName,
                                payment.Amount,
                                request.ApartmentNumber,
                                request.BuildingNumber,
                                request.PaymentType,
                                payment.PaymentMethod,
                                DateTime.Now,
                                request.AdditionalDetails,
                                request.CardLastFour,
                                monthInHebrew,
                                payment.PaymentYear
                            );

                            if (!emailSent)
                            {
                                _logger.LogWarning($"Failed to send payment confirmation email for payment {payment.PaymentID}");
                            }
                            else
                            {
                                payment.EmailSentAt = DateTime.Now;
                                _logger.LogInformation($"Payment confirmation email sent successfully for payment {payment.PaymentID}");
                            }
                        }
                        catch (Exception emailEx)
                        {
                            _logger.LogError(emailEx, $"Error processing email/receipt for payment {payment.PaymentID}");
                        }
                    }
                }

                // Save email file paths and sent times to database
                await _context.SaveChangesAsync();

                return Ok(new
                {
                    success = true,
                    message = $"נוספו {createdPayments.Count} תשלומים בהצלחה",
                    referenceNumber = referenceNumber,
                    paymentIds = createdPayments.Select(p => p.PaymentID).ToArray(),
                    apartmentId = apartmentId,
                    paymentsCreated = createdPayments.Select(p => new
                    {
                        paymentId = p.PaymentID,
                        month = p.PaymentMonth,
                        year = p.PaymentYear,
                        amount = p.Amount,
                        paymentMethod = p.PaymentMethod
                    }).ToArray(),
                    checks = createdChecks.Select(CheckDto).ToArray(),
                    emailsSaved = createdPayments.Count(p => !string.IsNullOrEmpty(p.EmailFilePath))
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error in AddVaadPayment");
                return StatusCode(500, new
                {
                    success = false,
                    message = "שגיאת שרת. אנא נסה שוב."
                });
            }
        }

        [Authorize]
        [HttpPost("UpdateVaadPayment")]
        public async Task<IActionResult> UpdateVaadPayment([FromBody] UpdateVaadPaymentRequest request)
        {
            try
            {
                _logger.LogInformation("UpdateVaadPayment called with data: {@Request}", request);

                if (request == null)
                {
                    return BadRequest(new { success = false, message = "לא התקבלו נתוני תשלום" });
                }

                if (request.PaymentId <= 0)
                {
                    return BadRequest(new { success = false, message = "לא נבחר תשלום לעדכון" });
                }

                if (request.BuildingId <= 0)
                {
                    return BadRequest(new { success = false, message = "לא נבחר בניין" });
                }

                if (string.IsNullOrEmpty(request.ApartmentNumber))
                {
                    return BadRequest(new { success = false, message = "יש לבחור דירה" });
                }

                if (InputRules.Amount(request.Amount) is string amountError)
                {
                    return BadRequest(new { success = false, message = amountError });
                }

                if (request.PaymentMonth < 1 || request.PaymentMonth > 12)
                {
                    return BadRequest(new { success = false, message = "חודש התשלום אינו תקין" });
                }

                if (!InputRules.IsYear(request.PaymentYear))
                {
                    return BadRequest(new { success = false, message = "שנת התשלום אינה תקינה" });
                }

                // Check if payment exists
                var existingPayment = await _context.Payments
                    .FirstOrDefaultAsync(p => p.PaymentID == request.PaymentId);

                if (existingPayment == null)
                {
                    return NotFound(new { success = false, message = "התשלום לא נמצא" });
                }

                // Caller must manage both the payment's current building and the (possibly new) building in the body
                var storedBuildingId = await PaymentBuildingIdAsync(existingPayment.PaymentID);
                if (storedBuildingId.HasValue && !await _access.CanManageAsync(User, storedBuildingId.Value)) return _access.Forbidden();
                if (!storedBuildingId.HasValue && !_access.IsAdmin(User)) return _access.Forbidden();
                if (request.BuildingId != storedBuildingId && !await _access.CanManageAsync(User, request.BuildingId)) return _access.Forbidden();

                // Find apartment by apartment number string and building ID
                var apartment = await _context.Apartments
                    .FirstOrDefaultAsync(a => a.Number == request.ApartmentNumber && a.BuildingID == request.BuildingId);

                if (apartment == null)
                {
                    return BadRequest(new { success = false, message = $"דירה {request.ApartmentNumber} לא נמצאה בבניין" });
                }

                // Fields that were not sent keep their stored value
                if (string.IsNullOrWhiteSpace(request.PaymentMethod)) request.PaymentMethod = existingPayment.PaymentMethod;
                if (string.IsNullOrWhiteSpace(request.PaymentType)) request.PaymentType = existingPayment.PaymentType;

                // A payment of a one-time collection stays on its apartment and within the charge
                if (existingPayment.OneTimeChargeID is int chargeId)
                {
                    if (existingPayment.ApartmentID != apartment.ApartmentID)
                        return BadRequest(new { success = false, message = "אי אפשר להעביר לדירה אחרת תשלום של גבייה חד־פעמית" });
                    request.PaymentType = existingPayment.PaymentType;
                    var charge = await _context.OneTimeCharges.FirstOrDefaultAsync(c => c.OneTimeChargeID == chargeId);
                    if (charge != null && request.Amount > await OneTimeCollectionsController.BalanceAsync(_context, charge, existingPayment.PaymentID))
                        return BadRequest(new { success = false, message = "הסכום גבוה מהיתרה לתשלום בגבייה זו" });
                }

                // Get updated tenant name from email (a resident without e-mail keeps the stored name)
                string tenantName = existingPayment.ApartmentID == apartment.ApartmentID ? existingPayment.TenantName ?? "" : "";
                if (!string.IsNullOrEmpty(request.TenantEmail))
                {
                    var user = await _context.Users.FirstOrDefaultAsync(x => x.Email == request.TenantEmail);
                    if (user != null)
                    {
                        tenantName = user.FullName;
                    }
                }

                // Create payment date from month and year
                var paymentDate = new DateTime(request.PaymentYear, request.PaymentMonth, 1);

                // Update the payment record with all fields including new ones
                existingPayment.ApartmentID = apartment.ApartmentID;
                existingPayment.Date = paymentDate;
                existingPayment.Amount = request.Amount;
                existingPayment.PaymentMethod = request.PaymentMethod;
                existingPayment.PaymentType = request.PaymentType;
                existingPayment.AdditionalDetails = request.AdditionalDetails ?? "";
                existingPayment.TenantName = tenantName;
                existingPayment.TenantEmail = request.TenantEmail;
                existingPayment.PaymentYear = request.PaymentYear; // New field
                existingPayment.PaymentMonth = request.PaymentMonth; // New field

                existingPayment.CheckNumber = request.CheckNumber ?? "";
                ApplyCheckStatus(existingPayment, request.CheckStatus);

                // Checks of the payment's batch
                if (string.IsNullOrEmpty(existingPayment.ReferenceNumber)) existingPayment.ReferenceNumber = $"PAY-{existingPayment.PaymentID}";
                var batchRows = await BatchRowsAsync(existingPayment.ApartmentID, existingPayment.ReferenceNumber);
                if (!batchRows.Contains(existingPayment)) batchRows.Add(existingPayment);
                if (existingPayment.PaymentMethod == CheckMethod && request.Checks != null)
                {
                    if (ValidateChecks(request.Checks) is string checksError) return BadRequest(new { success = false, message = checksError });
                    var checks = await ReplaceBatchChecksAsync(existingPayment.ApartmentID, existingPayment.ReferenceNumber, request.Checks);
                    ApplyBatchCheckSummary(batchRows, checks);
                }
                else if (existingPayment.PaymentMethod == CheckMethod)
                {
                    // Older client (single CheckNumber / CheckStatus): keep one check for this row in step
                    var checks = await _context.PaymentChecks
                        .Where(c => c.ApartmentID == existingPayment.ApartmentID && c.PaymentReference == existingPayment.ReferenceNumber).ToListAsync();
                    if (checks.Count == 0)
                    {
                        checks = await ReplaceBatchChecksAsync(existingPayment.ApartmentID, existingPayment.ReferenceNumber, new[]
                        {
                            new PaymentCheckInput { CheckNumber = request.CheckNumber, Amount = request.Amount, DueDate = paymentDate, Status = existingPayment.CheckStatus }
                        });
                    }
                    else if (checks.Count == 1)
                    {
                        checks[0].CheckNumber = request.CheckNumber?.Trim();
                        SetCheckStatus(checks[0], existingPayment.CheckStatus);
                    }
                    ApplyBatchCheckSummary(batchRows, checks);
                }
                else if (!batchRows.Any(p => p.PaymentMethod == CheckMethod))
                {
                    // No check left in the batch: its checks go
                    _context.PaymentChecks.RemoveRange(await _context.PaymentChecks
                        .Where(c => c.ApartmentID == existingPayment.ApartmentID && c.PaymentReference == existingPayment.ReferenceNumber).ToListAsync());
                }

                // Save changes to database
                var rowsAffected = await _context.SaveChangesAsync();

                if (rowsAffected == 0)
                {
                    return StatusCode(500, new { success = false, message = "השינויים לא נשמרו. אנא נסה שוב." });
                }

                _logger.LogInformation("Payment updated successfully. PaymentId: {PaymentId}, RowsAffected: {RowsAffected}",
                    existingPayment.PaymentID, rowsAffected);

                // Generate updated email content
                var monthsInHebrew = ConvertMonthNumbersToHebrew(new int[] { request.PaymentMonth });

                // Save updated email content as file
                try
                {
                    var updatedEmailHtml = await GeneratePaymentConfirmationHtml(
                        request.TenantEmail,
                        existingPayment.ReferenceNumber ?? $"UPD{existingPayment.PaymentID}",
                        tenantName,
                        request.Amount,
                        request.ApartmentNumber,
                        request.BuildingNumber,
                        request.PaymentType,
                        request.PaymentMethod,
                        DateTime.Now,
                        request.AdditionalDetails,
                        request.CardLastFour,
                        monthsInHebrew,
                        request.PaymentYear
                    );

                    var updatedEmailFilePath = await SaveEmailContentAsFile(
                        updatedEmailHtml,
                        request.BuildingId,
                        existingPayment.PaymentID.ToString(),
                        existingPayment.ReferenceNumber ?? $"UPD{existingPayment.PaymentID}",
                        "payment_confirmation_updated"
                    );

                    if (!string.IsNullOrEmpty(updatedEmailFilePath))
                    {
                        // Delete old email file if it exists
                        if (!string.IsNullOrEmpty(existingPayment.EmailFilePath) && System.IO.File.Exists(existingPayment.EmailFilePath))
                        {
                            try
                            {
                                System.IO.File.Delete(existingPayment.EmailFilePath);
                                _logger.LogInformation($"Deleted old email file: {existingPayment.EmailFilePath}");
                            }
                            catch (Exception deleteEx)
                            {
                                _logger.LogWarning(deleteEx, $"Could not delete old email file: {existingPayment.EmailFilePath}");
                            }
                        }

                        existingPayment.EmailFilePath = updatedEmailFilePath;
                        existingPayment.EmailFileName = Path.GetFileName(updatedEmailFilePath);
                        existingPayment.EmailGeneratedAt = DateTime.Now;
                        await _context.SaveChangesAsync();
                    }
                }
                catch (Exception emailSaveEx)
                {
                    _logger.LogError(emailSaveEx, $"Error saving updated email content for payment {existingPayment.PaymentID}");
                }

                // Send updated payment confirmation email
                if (!string.IsNullOrEmpty(request.TenantEmail))
                {
                    try
                    {
                        var emailSent = await _emailService.SendPaymentConfirmationEmailAsync(
                            request.TenantEmail,
                            existingPayment.ReferenceNumber ?? $"UPD{existingPayment.PaymentID}",
                            tenantName,
                            request.Amount,
                            request.ApartmentNumber,
                            request.BuildingNumber,
                            request.PaymentType,
                            request.PaymentMethod,
                            DateTime.Now,
                            request.AdditionalDetails,
                            request.CardLastFour,
                            monthsInHebrew,
                            request.PaymentYear
                        );

                        if (!emailSent)
                        {
                            _logger.LogWarning($"Failed to send updated payment confirmation email to {request.TenantEmail}");
                        }
                        else
                        {
                            existingPayment.EmailSentAt = DateTime.Now;
                            await _context.SaveChangesAsync();
                        }
                    }
                    catch (Exception emailEx)
                    {
                        _logger.LogError(emailEx, $"Error sending updated payment confirmation email to {request.TenantEmail}");
                    }
                }

                return Ok(new
                {
                    success = true,
                    message = "התשלום עודכן בהצלחה",
                    paymentId = existingPayment.PaymentID,
                    updatedAt = existingPayment.Date,
                    apartmentId = existingPayment.ApartmentID,
                    paymentMonth = request.PaymentMonth,
                    paymentYear = request.PaymentYear,
                    receiptUpdated = !string.IsNullOrEmpty(existingPayment.ReceiptFilePath),
                    emailSaved = !string.IsNullOrEmpty(existingPayment.EmailFilePath)
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error updating payment: {ErrorMessage}", ex.Message);
                return StatusCode(500, new
                {
                    success = false,
                    message = "שגיאה בעדכון התשלום. אנא נסה שוב."
                });
            }
        }

        [Authorize]
        [HttpPost("DeleteVaadPayment")]
        public async Task<IActionResult> DeleteVaadPayment([FromBody] DeleteVaadPaymentRequest request)
        {
            try
            {
                _logger.LogInformation("DeleteVaadPayment called with PaymentId: {PaymentId}", request?.PaymentId);

                if (request == null || request.PaymentId <= 0)
                {
                    return BadRequest(new { success = false, message = "התשלום לא נמצא" });
                }

                // Find the payment
                var payment = await _context.Payments
                    .FirstOrDefaultAsync(p => p.PaymentID == request.PaymentId);

                if (payment == null)
                {
                    return NotFound(new { success = false, message = "התשלום לא נמצא" });
                }

                var paymentBuildingId = await PaymentBuildingIdAsync(payment.PaymentID);
                if (paymentBuildingId.HasValue ? !await _access.CanManageAsync(User, paymentBuildingId.Value) : !_access.IsAdmin(User))
                    return _access.Forbidden();

                // Delete associated email file if it exists
                if (!string.IsNullOrEmpty(payment.EmailFilePath) && System.IO.File.Exists(payment.EmailFilePath))
                {
                    try
                    {
                        System.IO.File.Delete(payment.EmailFilePath);
                        _logger.LogInformation($"Deleted email file: {payment.EmailFilePath}");
                    }
                    catch (Exception deleteEx)
                    {
                        _logger.LogWarning(deleteEx, $"Could not delete email file: {payment.EmailFilePath}");
                    }
                }

                // Remove the payment from database
                _context.Payments.Remove(payment);
                await _context.SaveChangesAsync();

                _logger.LogInformation("Payment {PaymentId} deleted successfully", request.PaymentId);

                return Ok(new
                {
                    success = true,
                    message = "תשלום נמחק בהצלחה",
                    paymentId = request.PaymentId
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error deleting payment {PaymentId}", request?.PaymentId);
                return StatusCode(500, new
                {
                    success = false,
                    message = "שגיאה במחיקת התשלום"
                });
            }
        }

        [AllowAnonymous]
        [HttpPost("getListPaymentsByBuildingId"), ReadsOnly]
        public async Task<IActionResult> GetListPaymentsByBuildingId([FromBody] int BuildingId)
        {
            try
            {
                // Read by the building's staff, or by the public external dashboard with a signed token for this building
                if (!await _access.CanReadBuildingAsync(HttpContext, BuildingId)) return _access.Forbidden();

                // A dashboard link holder gets only what the income total and the unpaid-months count need:
                // no tenant names, e-mails, checks, references or receipt files
                if (!await _access.CanManageAsync(User, BuildingId))
                {
                    return Ok(await (from payment in _context.Payments
                                     join apartment in _context.Apartments on payment.ApartmentID equals apartment.ApartmentID
                                     where apartment.BuildingID == BuildingId
                                     orderby payment.Date descending
                                     select new
                                     {
                                         payment.Date,
                                         payment.Amount,
                                         payment.PaymentType,
                                         ApartmentNumber = apartment.Number,
                                         payment.PaymentYear,
                                         payment.PaymentMonth
                                     }).ToListAsync());
                }

                var paymentsWithDetails = await (from payment in _context.Payments
                                                 join apartment in _context.Apartments on payment.ApartmentID equals apartment.ApartmentID
                                                 where apartment.BuildingID == BuildingId
                                                 orderby payment.Date descending
                                                 select new
                                                 {
                                                     PaymentID = payment.PaymentID,
                                                     Date = payment.Date,
                                                     Amount = payment.Amount,
                                                     PaymentMethod = payment.PaymentMethod,
                                                     CheckNumber = payment.CheckNumber,
                                                     CheckStatus = payment.CheckStatus,
                                                     CheckClearedDate = payment.CheckClearedDate,
                                                     PaymentType = payment.PaymentType,
                                                     AdditionalDetails = payment.AdditionalDetails,
                                                     ReferenceNumber = payment.ReferenceNumber,
                                                     TenantName = payment.TenantName,
                                                     TenantEmail = payment.TenantEmail,
                                                     ApartmentNumber = apartment.Number,
                                                     Floor = apartment.Floor,
                                                     ApartmentID = apartment.ApartmentID,
                                                     BuildingNumber = "",
                                                     ReceiptFilePath = payment.ReceiptFilePath,
                                                     ReceiptFileName = payment.ReceiptFileName,
                                                     ReceiptGeneratedAt = payment.ReceiptGeneratedAt,
                                                     EmailFilePath = payment.EmailFilePath,
                                                     EmailFileName = payment.EmailFileName,
                                                     EmailGeneratedAt = payment.EmailGeneratedAt,
                                                     EmailSentAt = payment.EmailSentAt,
                                                     CreatedAt = payment.CreatedAt,
                                                     PaymentYear = payment.PaymentYear, // New field
                                                     PaymentMonth = payment.PaymentMonth // New field
                                                 }).ToListAsync();

                // The checks of each batch, on its check rows
                var checksByBatch = (await (from c in _context.PaymentChecks
                                            join apartment in _context.Apartments on c.ApartmentID equals apartment.ApartmentID
                                            where apartment.BuildingID == BuildingId
                                            orderby c.DueDate, c.PaymentCheckID
                                            select c).ToListAsync())
                    .GroupBy(c => (c.ApartmentID, c.PaymentReference))
                    .ToDictionary(g => g.Key, g => g.Select(CheckDto).ToList());
                var receiptUpdates = await ReceiptUpdates.ForBuildingAsync(_context, BuildingId);
                var result = paymentsWithDetails.Select(p => new
                {
                    p.PaymentID, p.Date, p.Amount, p.PaymentMethod, p.CheckNumber, p.CheckStatus, p.CheckClearedDate,
                    p.PaymentType, p.AdditionalDetails, p.ReferenceNumber, p.TenantName, p.TenantEmail, p.ApartmentNumber,
                    p.Floor, p.ApartmentID, p.BuildingNumber, p.ReceiptFilePath, p.ReceiptFileName, p.ReceiptGeneratedAt,
                    p.EmailFilePath, p.EmailFileName, p.EmailGeneratedAt, p.EmailSentAt, p.CreatedAt, p.PaymentYear, p.PaymentMonth,
                    ReceiptUpdatedAt = receiptUpdates.TryGetValue(p.PaymentID, out var updatedAt) ? updatedAt : (DateTime?)null,
                    Checks = p.PaymentMethod == CheckMethod && checksByBatch.TryGetValue((p.ApartmentID, p.ReferenceNumber), out var list)
                        ? list : new List<object>()
                });

                return Ok(result);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error getting payments for building {BuildingId}", BuildingId);
                return BadRequest(new { message = "שגיאה בטעינת התשלומים" });
            }
        }

        [Authorize]
        [HttpPost("getListVaadMonthlyByBuildingId"), ReadsOnly]
        public async Task<IActionResult> GetListVaadMonthlyByBuildingId([FromBody] int BuildingId)
        {
            try
            {
                _logger.LogInformation($"Getting VaadMonthly data for building {BuildingId}");

                if (BuildingId <= 0)
                {
                    return BadRequest(new { success = false, message = "Valid Building ID is required" });
                }

                if (!await _access.CanManageAsync(User, BuildingId)) return _access.Forbidden();

                var buildingExists = await _context.Buildings.AnyAsync(b => b.BuildingID == BuildingId);
                if (!buildingExists)
                {
                    return NotFound(new { success = false, message = $"Building with ID {BuildingId} not found" });
                }

                var vaadMonthlyData = await (from ua in _context.UserApartments
                                             join apartment in _context.Apartments on ua.ApartmentID equals apartment.ApartmentID
                                             join user in _context.Users on ua.UserID equals user.UserID
                                             where ua.BuildingID == BuildingId &&
                                                   ua.IsActive == true &&
                                                   apartment.BuildingID == BuildingId
                                             group new { ua, apartment, user } by new
                                             {
                                                 apartment.ApartmentID,
                                                 apartment.Number
                                             } into grouped
                                             select new
                                             {
                                                 apartmentID = grouped.Key.ApartmentID,
                                                 apartmentNumber = grouped.Key.Number,
                                                 vaadMonthly = grouped.Select(g => g.ua.VaadMonthly ?? 0).FirstOrDefault(),
                                                 users = grouped.Select(g => new
                                                 {
                                                     userID = g.user.UserID,
                                                     fullName = g.user.FullName,
                                                     email = g.user.Email,
                                                     phone = g.user.Phone,
                                                     vaadMonthly = g.ua.VaadMonthly ?? 0
                                                 }).ToList(),
                                                 buildingId = BuildingId,
                                                 activeUsersCount = grouped.Count()
                                             }).OrderBy(x => x.apartmentNumber).ToListAsync();

                var individualUserData = await (from ua in _context.UserApartments
                                                join apartment in _context.Apartments on ua.ApartmentID equals apartment.ApartmentID
                                                join user in _context.Users on ua.UserID equals user.UserID
                                                where ua.BuildingID == BuildingId &&
                                                      ua.IsActive == true &&
                                                      apartment.BuildingID == BuildingId
                                                select new
                                                {
                                                    userID = user.UserID,
                                                    fullName = user.FullName,
                                                    email = user.Email,
                                                    phone = user.Phone,
                                                    apartmentID = apartment.ApartmentID,
                                                    apartmentNumber = apartment.Number,
                                                    floorNumber = apartment.Floor,
                                                    vaadMonthly = ua.VaadMonthly ?? 0,
                                                    relationshipType = ua.RelationshipType,
                                                    buildingId = BuildingId
                                                }).OrderBy(x => x.apartmentNumber).ThenBy(x => x.fullName).ToListAsync();

                _logger.LogInformation($"Retrieved VaadMonthly data for {vaadMonthlyData.Count} apartments and {individualUserData.Count} users in building {BuildingId}");

                return Ok(new
                {
                    success = true,
                    buildingId = BuildingId,
                    apartmentData = vaadMonthlyData,
                    userData = individualUserData,
                    summary = new
                    {
                        totalApartments = vaadMonthlyData.Count,
                        totalUsers = individualUserData.Count,
                        averageVaadMonthly = vaadMonthlyData.Count > 0 ? vaadMonthlyData.Average(x => x.vaadMonthly) : 0,
                        minVaadMonthly = vaadMonthlyData.Count > 0 ? vaadMonthlyData.Min(x => x.vaadMonthly) : 0,
                        maxVaadMonthly = vaadMonthlyData.Count > 0 ? vaadMonthlyData.Max(x => x.vaadMonthly) : 0
                    }
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, $"Error getting VaadMonthly data for building {BuildingId}: {ex.Message}");
                return StatusCode(500, new
                {
                    success = false,
                    message = "An error occurred while retrieving VaadMonthly data"
                });
            }
        }

        [Authorize]
        [HttpPost("getVaadMonthlySimple"), ReadsOnly]
        public async Task<IActionResult> GetVaadMonthlySimple([FromBody] int BuildingId)
        {
            try
            {
                _logger.LogInformation($"Getting simple VaadMonthly data for building {BuildingId}");

                if (BuildingId <= 0)
                {
                    return BadRequest(new { success = false, message = "Valid Building ID is required" });
                }

                if (!await _access.CanManageAsync(User, BuildingId)) return _access.Forbidden();

                // The fee of each apartment: a resident's own amount, else the apartment's, else the building's default
                // (same order as PaymentReminderService); 0 = no fee was set
                var defaultMonthly = await _context.Buildings
                    .Where(b => b.BuildingID == BuildingId)
                    .Select(b => b.DefaultVaadMonthly)
                    .FirstOrDefaultAsync() ?? 0;
                var fees = await (from ua in _context.UserApartments
                                  join apartment in _context.Apartments on ua.ApartmentID equals apartment.ApartmentID
                                  where ua.BuildingID == BuildingId &&
                                        ua.IsActive == true &&
                                        apartment.BuildingID == BuildingId
                                  select new { apartment.Number, Resident = ua.VaadMonthly ?? 0, Apartment = apartment.VaadMonthly ?? 0 })
                    .ToListAsync();
                var vaadMonthlySimple = fees
                    .GroupBy(x => x.Number ?? "")
                    .ToDictionary(g => g.Key, g =>
                        g.Select(x => x.Resident).Concat(g.Select(x => x.Apartment)).FirstOrDefault(v => v > 0, defaultMonthly));

                _logger.LogInformation($"Retrieved simple VaadMonthly data for {vaadMonthlySimple.Count} apartments in building {BuildingId}");

                return Ok(vaadMonthlySimple);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, $"Error getting simple VaadMonthly data for building {BuildingId}: {ex.Message}");
                return StatusCode(500, new
                {
                    success = false,
                    message = "An error occurred while retrieving VaadMonthly data"
                });
            }
        }

        // WhatsApp and Download Link Methods
        [HttpPost("generate-download-link"), ReadsOnly]
        [Authorize]
        public async Task<IActionResult> GenerateDownloadLink([FromBody] GenerateDownloadLinkRequest request)
        {
            try
            {
                _logger.LogInformation($"Generating download link for payment {request.PaymentId}");

                if (request.PaymentId <= 0)
                {
                    return BadRequest(new { success = false, message = "Valid Payment ID is required" });
                }

                var payment = await _context.Payments
                    .Include(p => p.Apartment)
                    .FirstOrDefaultAsync(p => p.PaymentID == request.PaymentId);

                if (payment == null)
                {
                    return NotFound(new { success = false, message = "התשלום לא נמצא" });
                }

                if (payment.Apartment == null ? !_access.IsAdmin(User) : !await _access.CanManageAsync(User, payment.Apartment.BuildingID))
                    return _access.Forbidden();

                if (string.IsNullOrEmpty(payment.EmailFilePath) || !System.IO.File.Exists(payment.EmailFilePath))
                {
                    return NotFound(new { success = false, message = "Email file not found" });
                }

                // ✅ FIXED: Use minimal token data (same as test method)
                var tokenData = new
                {
                    p = payment.PaymentID,                                    // Only payment ID
                    e = DateTime.UtcNow.AddDays(30).ToString("yyyyMMddHHmm") // Compact expiry format
                };

                var encryptedToken = EncryptDownloadToken(JsonSerializer.Serialize(tokenData));

                // Properly URL encode the token
                var urlEncodedToken = Uri.EscapeDataString(encryptedToken);

                var baseUrl = $"{Request.Scheme}://{Request.Host}";
                var downloadUrl = $"{baseUrl}/api/payment/download/{urlEncodedToken}";

                _logger.LogInformation($"Generated download link for payment {request.PaymentId}. URL length: {downloadUrl.Length}");

                return Ok(new
                {
                    success = true,
                    downloadUrl = downloadUrl,
                    fileName = payment.EmailFileName ?? $"receipt_{payment.PaymentID}.html",
                    expiresAt = DateTime.UtcNow.AddDays(30),
                    paymentId = payment.PaymentID
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, $"Error generating download link for payment {request.PaymentId}");
                return StatusCode(500, new
                {
                    success = false,
                    message = "Error generating download link"
                });
            }
        }


        [HttpGet("download/{encryptedToken}")]
        [AllowAnonymous]
        public async Task<IActionResult> DownloadEmailFile(string encryptedToken)
        {
            try
            {
                var clientIp = Request.HttpContext.Connection.RemoteIpAddress?.ToString();
                _logger.LogInformation($"Processing download request from IP: {clientIp}");
                _logger.LogInformation($"Received token length: {encryptedToken?.Length}");

                if (string.IsNullOrEmpty(encryptedToken))
                {
                    _logger.LogWarning("Download attempt with empty token");
                    return BadRequest("Invalid download token");
                }

                // URL decode the token
                encryptedToken = Uri.UnescapeDataString(encryptedToken);
                _logger.LogInformation($"Decoded token length: {encryptedToken.Length}");

                string decryptedTokenJson;
                try
                {
                    decryptedTokenJson = DecryptDownloadToken(encryptedToken);
                    _logger.LogInformation("Token decryption successful");
                }
                catch (Exception ex)
                {
                    _logger.LogWarning($"Invalid or corrupted download token from IP {clientIp}: {ex.Message}");
                    return BadRequest("Invalid or expired download link");
                }

                var tokenData = JsonSerializer.Deserialize<JsonElement>(decryptedTokenJson);

                // Validate token expiration
                if (tokenData.TryGetProperty("e", out var expiryElement))
                {
                    var expiryString = expiryElement.GetString();
                    if (DateTime.TryParseExact(expiryString, "yyyyMMddHHmm", null, System.Globalization.DateTimeStyles.None, out var expiresAt))
                    {
                        if (DateTime.UtcNow > expiresAt)
                        {
                            _logger.LogWarning($"Download token has expired from IP {clientIp}");
                            return BadRequest("Download link has expired");
                        }
                    }
                }

                var paymentId = tokenData.GetProperty("p").GetInt32();

                // Get payment details fresh from database (since we minimized token data)
                var payment = await _context.Payments
                    .Include(p => p.Apartment)
                    .FirstOrDefaultAsync(p => p.PaymentID == paymentId);

                if (payment == null)
                {
                    _logger.LogWarning($"Payment {paymentId} not found");
                    return NotFound("Payment not found");
                }

                var filePath = payment.EmailFilePath;
                var fileName = payment.EmailFileName ?? $"receipt_{payment.PaymentID}.html";

                _logger.LogInformation($"Payment found - PaymentId: {paymentId}, FilePath: {filePath}, FileName: {fileName}");

                // Verify file still exists and path is secure
                if (string.IsNullOrEmpty(filePath) || !System.IO.File.Exists(filePath))
                {
                    _logger.LogWarning($"File not found for payment {paymentId}: {filePath}");
                    return NotFound("File not found or has been removed");
                }

                // Security check: the file must be inside the images folder
                if (!IsPathSecure(filePath))
                {
                    _logger.LogError($"Attempted access to a path outside the images folder from IP {clientIp}");
                    return BadRequest("Access denied");
                }

                // Read file content
                var fileContent = await System.IO.File.ReadAllBytesAsync(filePath);
                var contentType = GetContentType(fileName);

                _logger.LogInformation($"Successfully serving download for payment {paymentId}, file: {fileName} to IP: {clientIp}");

                // Return file with proper headers
                Response.Headers.Add("Content-Disposition", $"attachment; filename=\"{fileName}\"");
                Response.Headers.Add("X-Content-Type-Options", "nosniff");
                Response.Headers.Add("X-Frame-Options", "DENY");
                Response.Headers.Add("Cache-Control", "no-cache, no-store, must-revalidate");
                Response.Headers.Add("Pragma", "no-cache");
                Response.Headers.Add("Expires", "0");

                return File(fileContent, contentType, fileName);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, $"Error processing download request from IP: {Request.HttpContext.Connection.RemoteIpAddress}");
                return StatusCode(500, "Error processing download request");
            }
        }

        [HttpPost("generate-payment-summary"), ReadsOnly]
        [Authorize]
        public async Task<IActionResult> GeneratePaymentSummary([FromBody] GeneratePaymentSummaryRequest request)
        {
            try
            {
                _logger.LogInformation($"Generating payment summary for {request.PaymentIds?.Length ?? 0} payments");

                if (request.PaymentIds == null || request.PaymentIds.Length == 0)
                {
                    return BadRequest(new { success = false, message = "At least one Payment ID is required" });
                }

                // Get payments from database
                var payments = await _context.Payments
                    .Include(p => p.Apartment)
                    .Where(p => request.PaymentIds.Contains(p.PaymentID))
                    .OrderBy(p => p.Date)
                    .ToListAsync();

                if (!payments.Any())
                {
                    return NotFound(new { success = false, message = "No payments found" });
                }

                // Every requested payment must belong to a building the caller manages
                if (payments.Any(p => p.Apartment == null) && !_access.IsAdmin(User)) return _access.Forbidden();
                foreach (var summaryBuildingId in payments.Where(p => p.Apartment != null).Select(p => p.Apartment.BuildingID).Distinct())
                {
                    if (!await _access.CanManageAsync(User, summaryBuildingId)) return _access.Forbidden();
                }

                // Generate PDF/image content
                var summaryHtml = await GeneratePaymentSummaryHtml(payments, request);
                
                // Save as file and get URL
                var summaryFilePath = await SavePaymentSummaryAsFile(
                    summaryHtml, 
                    payments.First().Apartment.BuildingID, 
                    string.Join("-", request.PaymentIds),
                    "payment_summary"
                );

                if (string.IsNullOrEmpty(summaryFilePath))
                {
                    return StatusCode(500, new { success = false, message = "Failed to generate summary file" });
                }

                // Create short download token
                var tokenData = new
                {
                    f = summaryFilePath, // File path
                    e = DateTime.UtcNow.AddDays(30).ToString("yyyyMMddHHmm") // Expiry
                };

                var encryptedToken = EncryptDownloadToken(JsonSerializer.Serialize(tokenData));
                var urlEncodedToken = Uri.EscapeDataString(encryptedToken);
                var baseUrl = $"{Request.Scheme}://{Request.Host}";
                var summaryUrl = $"{baseUrl}/api/payment/summary/{urlEncodedToken}";

                // Create simple WhatsApp message with short URL
                var apartmentNumber = payments.First().Apartment.Number;
                var totalAmount = payments.Sum(p => p.Amount);
                var paymentCount = payments.Count;
                
                var whatsappMessage = $"📄 סיכום תשלומים - דירה {apartmentNumber}\n" +
                                    $"💰 סה\"כ: ₪{totalAmount:N0} ({paymentCount} תשלומים)\n" +
                                    $"📥 צפייה בפירוט: {summaryUrl}\n\n" +
                                    "תודה על התשלומים! 🙏";

                _logger.LogInformation($"Generated payment summary with URL length: {summaryUrl.Length}");

                return Ok(new
                {
                    success = true,
                    message = whatsappMessage,
                    summaryUrl = summaryUrl,
                    paymentCount = paymentCount,
                    totalAmount = totalAmount,
                    apartmentNumber = apartmentNumber,
                    urlLength = summaryUrl.Length
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, $"Error generating payment summary");
                return StatusCode(500, new
                {
                    success = false,
                    message = "Error generating payment summary"
                });
            }
        }

        [HttpGet("summary/{encryptedToken}")]
        [AllowAnonymous]
        public async Task<IActionResult> ViewPaymentSummary(string encryptedToken)
        {
            try
            {
                if (string.IsNullOrEmpty(encryptedToken))
                {
                    return BadRequest("Invalid summary token");
                }

                // Decrypt token
                encryptedToken = Uri.UnescapeDataString(encryptedToken);
                string decryptedTokenJson;
                try
                {
                    decryptedTokenJson = DecryptDownloadToken(encryptedToken);
                }
                catch
                {
                    return BadRequest("Invalid or expired summary link");
                }
                var tokenData = JsonSerializer.Deserialize<JsonElement>(decryptedTokenJson);

                // Validate expiration
                if (tokenData.TryGetProperty("e", out var expiryElement))
                {
                    var expiryString = expiryElement.GetString();
                    if (DateTime.TryParseExact(expiryString, "yyyyMMddHHmm", null, System.Globalization.DateTimeStyles.None, out var expiresAt))
                    {
                        if (DateTime.UtcNow > expiresAt)
                        {
                            return BadRequest("Summary link has expired");
                        }
                    }
                }

                var filePath = tokenData.GetProperty("f").GetString();

                if (string.IsNullOrEmpty(filePath) || !IsPathSecure(filePath) || !System.IO.File.Exists(filePath))
                {
                    return NotFound("Summary file not found");
                }

                // Read and return HTML content
                var fileContent = await System.IO.File.ReadAllTextAsync(filePath);
                Response.Headers["X-Content-Type-Options"] = "nosniff";
                Response.Headers["Content-Security-Policy"] = "sandbox; default-src 'none'; img-src * data:; style-src 'unsafe-inline'";
                return Content(fileContent, "text/html; charset=utf-8");
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error viewing payment summary");
                return StatusCode(500, "Error loading payment summary");
            }
        }

        [HttpPost("generate-whatsapp-message"), ReadsOnly]
        [Authorize]
        public async Task<IActionResult> GenerateWhatsAppMessage([FromBody] GenerateWhatsAppMessageRequest request)
        {
            try
            {
                _logger.LogInformation($"Generating WhatsApp message for payment {request.PaymentId}");

                if (request.PaymentId <= 0)
                {
                    return BadRequest(new { success = false, message = "Valid Payment ID is required" });
                }

                var payment = await _context.Payments
                    .Include(p => p.Apartment)
                    .FirstOrDefaultAsync(p => p.PaymentID == request.PaymentId);

                if (payment == null)
                {
                    return NotFound(new { success = false, message = "התשלום לא נמצא" });
                }

                if (payment.Apartment == null ? !_access.IsAdmin(User) : !await _access.CanManageAsync(User, payment.Apartment.BuildingID))
                    return _access.Forbidden();

                string downloadUrl = null;
                if (!string.IsNullOrEmpty(payment.EmailFilePath) && System.IO.File.Exists(payment.EmailFilePath))
                {
                    try
                    {
                        // ✅ FIXED: Use minimal token data (same as generate-download-link)
                        var tokenData = new
                        {
                            p = payment.PaymentID,                                    // Only payment ID
                            e = DateTime.UtcNow.AddDays(30).ToString("yyyyMMddHHmm") // Compact expiry format
                        };

                        var encryptedToken = EncryptDownloadToken(JsonSerializer.Serialize(tokenData));
                        var urlEncodedToken = Uri.EscapeDataString(encryptedToken);
                        var baseUrl = $"{Request.Scheme}://{Request.Host}";
                        downloadUrl = $"{baseUrl}/api/payment/download/{urlEncodedToken}";

                        _logger.LogInformation($"Generated download URL for payment {request.PaymentId}: URL length {downloadUrl.Length}");
                    }
                    catch (Exception ex)
                    {
                        _logger.LogError(ex, $"Failed to generate download link for payment {request.PaymentId}");
                        downloadUrl = null;
                    }
                }
                else
                {
                    _logger.LogWarning($"No email file found for payment {request.PaymentId}. EmailFilePath: {payment.EmailFilePath}");
                }

                var monthName = GetMonthNameInHebrew(payment.Date.Month);

                var message = $@" אישור תשלום - דירה {payment.Apartment.Number}

 שם: {payment.TenantName ?? "לא צוין"}
 תקופת תשלום: {monthName} {payment.Date.Year}
 סכום: ₪{payment.Amount:N0}
 דירה: {payment.Apartment.Number}
 סוג תשלום: {payment.PaymentType ?? "לא צוין"}
 אמצעי תשלום: {payment.PaymentMethod ?? "לא צוין"}
 מספר אסמכתא: {payment.ReferenceNumber ?? "לא צוין"}

{(!string.IsNullOrEmpty(downloadUrl) ? $" הורד קבלה: {downloadUrl}" : " קבלה לא זמינה להורדה")}

תודה על התשלום! ";

                _logger.LogInformation($"Generated WhatsApp message for payment {request.PaymentId}. Download link included: {!string.IsNullOrEmpty(downloadUrl)}");

                return Ok(new
                {
                    success = true,
                    message = message,
                    downloadUrl = downloadUrl,
                    hasDownloadLink = !string.IsNullOrEmpty(downloadUrl),
                    paymentDetails = new
                    {
                        paymentId = payment.PaymentID,
                        apartmentNumber = payment.Apartment.Number,
                        amount = payment.Amount,
                        paymentType = payment.PaymentType,
                        paymentMethod = payment.PaymentMethod,
                        referenceNumber = payment.ReferenceNumber,
                        month = monthName,
                        year = payment.Date.Year,
                        tenantName = payment.TenantName,
                        tenantEmail = payment.TenantEmail,
                        emailFilePath = payment.EmailFilePath,
                        emailFileName = payment.EmailFileName
                    }
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, $"Error generating WhatsApp message for payment {request.PaymentId}");
                return StatusCode(500, new
                {
                    success = false,
                    message = "Error generating WhatsApp message"
                });
            }
        }


        [HttpGet("get-payment-details/{paymentId}")]
        [Authorize]
        public async Task<IActionResult> GetPaymentDetails(int paymentId)
        {
            try
            {
                _logger.LogInformation($"Getting payment details for payment {paymentId}");

                if (paymentId <= 0)
                {
                    return BadRequest(new { success = false, message = "Valid Payment ID is required" });
                }

                var payment = await _context.Payments
                    .Include(p => p.Apartment)
                    .ThenInclude(a => a.Building)
                    .FirstOrDefaultAsync(p => p.PaymentID == paymentId);

                if (payment == null)
                {
                    return NotFound(new { success = false, message = "התשלום לא נמצא" });
                }

                if (payment.Apartment == null ? !_access.IsAdmin(User) : !await _access.CanManageAsync(User, payment.Apartment.BuildingID))
                    return _access.Forbidden();

                var paymentDetails = new
                {
                    paymentId = payment.PaymentID,
                    date = payment.Date,
                    amount = payment.Amount,
                    paymentMethod = payment.PaymentMethod,
                    paymentType = payment.PaymentType,
                    additionalDetails = payment.AdditionalDetails,
                    referenceNumber = payment.ReferenceNumber,
                    tenantName = payment.TenantName,
                    tenantEmail = payment.TenantEmail,
                    apartment = new
                    {
                        apartmentId = payment.Apartment.ApartmentID,
                        number = payment.Apartment.Number,
                        floor = payment.Apartment.Floor,
                        buildingId = payment.Apartment.BuildingID
                    },
                    building = payment.Apartment.Building != null ? new
                    {
                        buildingId = payment.Apartment.Building.BuildingID,
                        address = payment.Apartment.Building.Address,
                        city = payment.Apartment.Building.City
                    } : null,
                    receipt = new
                    {
                        hasReceipt = !string.IsNullOrEmpty(payment.ReceiptFilePath),
                        receiptFilePath = payment.ReceiptFilePath,
                        receiptFileName = payment.ReceiptFileName,
                        receiptGeneratedAt = payment.ReceiptGeneratedAt
                    },
                    email = new
                    {
                        hasEmailFile = !string.IsNullOrEmpty(payment.EmailFilePath),
                        emailFilePath = payment.EmailFilePath,
                        emailFileName = payment.EmailFileName,
                        emailGeneratedAt = payment.EmailGeneratedAt
                    }
                };

                return Ok(new
                {
                    success = true,
                    payment = paymentDetails
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, $"Error getting payment details for payment {paymentId}");
                return StatusCode(500, new
                {
                    success = false,
                    message = "Error getting payment details"
                });
            }
        }

        /// <summary>
        /// Check if one-time payments already exist for an apartment
        /// </summary>
        [HttpGet("check-one-time-payment/{buildingId}/{apartmentNumber}")]
        [Authorize]
        public async Task<IActionResult> CheckOneTimePayment(int buildingId, string apartmentNumber)
        {
            try
            {
                _logger.LogInformation($"Checking one-time payments for building {buildingId}, apartment {apartmentNumber}");

                if (!await _access.CanManageAsync(User, buildingId)) return _access.Forbidden();

                // Find the apartment
                var apartment = await _context.Apartments
                    .FirstOrDefaultAsync(a => a.BuildingID == buildingId && a.Number == apartmentNumber);

                if (apartment == null)
                {
                    return Ok(new { success = true, exists = false, message = "Apartment not found" });
                }

                // Find existing one-time payments for this apartment
                var existingOneTimePayments = await _context.Payments
                    .Where(p => p.ApartmentID == apartment.ApartmentID && p.PaymentType == "חד פעמי")
                    .OrderByDescending(p => p.Date)
                    .Take(5) // Get the last 5 one-time payments
                    .Select(p => new
                    {
                        paymentId = p.PaymentID,
                        date = p.Date,
                        amount = p.Amount,
                        paymentMethod = p.PaymentMethod,
                        referenceNumber = p.ReferenceNumber,
                        tenantName = p.TenantName
                    })
                    .ToListAsync();

                if (existingOneTimePayments.Count == 0)
                {
                    return Ok(new { success = true, exists = false });
                }

                return Ok(new
                {
                    success = true,
                    exists = true,
                    count = existingOneTimePayments.Count,
                    payments = existingOneTimePayments,
                    lastPayment = existingOneTimePayments.First()
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, $"Error checking one-time payments for building {buildingId}, apartment {apartmentNumber}");
                return StatusCode(500, new { success = false, message = "Error checking one-time payments" });
            }
        }

        // Helper Methods
        private static string H(string? value) => System.Net.WebUtility.HtmlEncode(value ?? "");

        private async Task<string> GeneratePaymentSummaryHtml(List<Payment> payments, GeneratePaymentSummaryRequest request)
        {
            var firstPayment = payments.First();
            // DB values go into HTML: encode them
            var apartmentNumber = H(firstPayment.Apartment.Number);
            var tenantName = H(firstPayment.TenantName ?? "לא צוין");
            var totalAmount = payments.Sum(p => p.Amount);
            
            var paymentRows = string.Join("\n", payments.Select(p =>
            {
                var monthName = GetMonthNameInHebrew(p.Date.Month);
                return $@"
                <tr>
                    <td>{monthName} {p.Date.Year}</td>
                    <td>₪{p.Amount:N0}</td>
                    <td>{H(p.PaymentMethod ?? "לא צוין")}</td>
                    <td>{H(p.ReferenceNumber ?? "לא צוין")}</td>
                </tr>";
            }));

            return $@"<!DOCTYPE html>
<html dir=""rtl"" lang=""he"">
<head>
    <meta charset=""UTF-8"">
    <meta name=""viewport"" content=""width=device-width, initial-scale=1.0"">
    <title>סיכום תשלומים - דירה {apartmentNumber}</title>
    <style>
        body {{
            font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
            direction: rtl;
            text-align: right;
            margin: 0;
            padding: 20px;
            background-color: #f5f5f5;
        }}
        .container {{
            max-width: 800px;
            margin: 0 auto;
            background-color: white;
            border-radius: 10px;
            box-shadow: 0 4px 6px rgba(0, 0, 0, 0.1);
            overflow: hidden;
        }}
        .header {{
            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
            color: white;
            padding: 30px;
            text-align: center;
        }}
        .header h1 {{
            margin: 0;
            font-size: 32px;
            font-weight: 600;
        }}
        .summary-info {{
            background-color: #f8f9fa;
            padding: 25px;
            border-bottom: 1px solid #dee2e6;
        }}
        .summary-row {{
            display: flex;
            justify-content: space-between;
            margin: 10px 0;
            font-size: 18px;
        }}
        .total-amount {{
            font-size: 28px;
            font-weight: bold;
            color: #28a745;
            text-align: center;
            background-color: #d4edda;
            border: 1px solid #c3e6cb;
            border-radius: 6px;
            padding: 20px;
            margin: 20px 0;
        }}
        .payments-table {{
            width: 100%;
            border-collapse: collapse;
            margin: 20px 0;
        }}
        .payments-table th,
        .payments-table td {{
            padding: 12px;
            border: 1px solid #dee2e6;
            text-align: right;
        }}
        .payments-table th {{
            background-color: #6c757d;
            color: white;
            font-weight: bold;
        }}
        .payments-table tr:nth-child(even) {{
            background-color: #f8f9fa;
        }}
        .footer {{
            background-color: #f8f9fa;
            padding: 20px;
            text-align: center;
            color: #6c757d;
        }}
    </style>
</head>
<body>
    <div class=""container"">
        <div class=""header"">
            <h1>📄 סיכום תשלומים</h1>
            <p>דירה {apartmentNumber}</p>
        </div>
        
        <div class=""summary-info"">
            <div class=""summary-row"">
                <span><strong>שם הדייר:</strong></span>
                <span>{tenantName}</span>
            </div>
            <div class=""summary-row"">
                <span><strong>מספר דירה:</strong></span>
                <span>{apartmentNumber}</span>
            </div>
            <div class=""summary-row"">
                <span><strong>מספר תשלומים:</strong></span>
                <span>{payments.Count}</span>
            </div>
            <div class=""summary-row"">
                <span><strong>תאריך יצירה:</strong></span>
                <span>{DateTime.Now:dd/MM/yyyy HH:mm}</span>
            </div>
        </div>

        <div class=""total-amount"">
            <strong>סה""כ סכום: ₪{totalAmount:N0}</strong>
        </div>

        <div style=""padding: 0 25px;"">
            <h3>פירוט התשלומים:</h3>
            <table class=""payments-table"">
                <thead>
                    <tr>
                        <th>תקופה</th>
                        <th>סכום</th>
                        <th>אמצעי תשלום</th>
                        <th>אסמכתא</th>
                    </tr>
                </thead>
                <tbody>
                    {paymentRows}
                </tbody>
            </table>
        </div>

        <div class=""footer"">
            <p><strong>ועד הבית</strong></p>
            <p>מסמך זה נוצר אוטומטית ומשמש כסיכום תשלומים</p>
        </div>
    </div>
</body>
</html>";
        }

        private async Task<string> SavePaymentSummaryAsFile(string summaryContent, int buildingId, string paymentIds, string description)
        {
            try
            {
                _logger.LogInformation("Saving payment summary as file for payments {PaymentIds}", paymentIds);

                var httpClient = _httpClientFactory.CreateClient();
                var baseUrl = $"{Request.Scheme}://{Request.Host}";
                var authHeader = Request.Headers["Authorization"].ToString();

                var requestData = new
                {
                    EmailContent = summaryContent,
                    BuildingId = buildingId,
                    SubFolder = "summaries",
                    PaymentId = paymentIds,
                    ReferenceNumber = $"SUMMARY_{DateTime.UtcNow:yyyyMMddHHmmss}",
                    Description = description
                };

                var jsonContent = new StringContent(JsonSerializer.Serialize(requestData), Encoding.UTF8, "application/json");

                if (!string.IsNullOrEmpty(authHeader))
                {
                    httpClient.DefaultRequestHeaders.Add("Authorization", authHeader);
                }

                var response = await httpClient.PostAsync($"{baseUrl}/api/UploadImage/SaveEmailContent", jsonContent);

                if (response.IsSuccessStatusCode)
                {
                    var responseContent = await response.Content.ReadAsStringAsync();
                    var result = JsonSerializer.Deserialize<JsonElement>(responseContent);

                    if (result.TryGetProperty("success", out var successElement) && successElement.GetBoolean())
                    {
                        if (result.TryGetProperty("data", out var dataElement) &&
                            dataElement.TryGetProperty("filePath", out var filePathElement))
                        {
                            var filePath = filePathElement.GetString();
                            _logger.LogInformation("Payment summary saved successfully to {FilePath}", filePath);
                            return filePath;
                        }
                    }
                }

                _logger.LogWarning("Failed to save payment summary as file. Status: {StatusCode}", response.StatusCode);
                return null;
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error saving payment summary as file");
                return null;
            }
        }

        private async Task<string> SaveEmailContentAsFile(string emailContent, int buildingId, string paymentId, string referenceNumber, string description)
        {
            try
            {
                _logger.LogInformation("Saving email content as file for payment {PaymentId}", paymentId);

                var httpClient = _httpClientFactory.CreateClient();
                var baseUrl = $"{Request.Scheme}://{Request.Host}";
                var authHeader = Request.Headers["Authorization"].ToString();

                var requestData = new
                {
                    EmailContent = emailContent,
                    BuildingId = buildingId,
                    SubFolder = "receipts",
                    PaymentId = paymentId,
                    ReferenceNumber = referenceNumber,
                    Description = description
                };

                var jsonContent = new StringContent(JsonSerializer.Serialize(requestData), Encoding.UTF8, "application/json");

                if (!string.IsNullOrEmpty(authHeader))
                {
                    httpClient.DefaultRequestHeaders.Add("Authorization", authHeader);
                }

                var response = await httpClient.PostAsync($"{baseUrl}/api/UploadImage/SaveEmailContent", jsonContent);

                if (response.IsSuccessStatusCode)
                {
                    var responseContent = await response.Content.ReadAsStringAsync();
                    var result = JsonSerializer.Deserialize<JsonElement>(responseContent);

                    if (result.TryGetProperty("success", out var successElement) && successElement.GetBoolean())
                    {
                        if (result.TryGetProperty("data", out var dataElement) &&
                            dataElement.TryGetProperty("filePath", out var filePathElement))
                        {
                            var filePath = filePathElement.GetString();
                            _logger.LogInformation("Email content saved successfully to {FilePath}", filePath);
                            return filePath;
                        }
                    }
                }

                _logger.LogWarning("Failed to save email content as file. Status: {StatusCode}", response.StatusCode);
                return null;
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error saving email content as file");
                return null;
            }
        }

        private async Task<string> GeneratePaymentConfirmationHtml(
             string toEmail, string referenceNumber, string tenantName, decimal amount,
             string apartmentNumber, string buildingNumber, string paymentType, string paymentMethod,
             DateTime paymentDate, string additionalDetails, string cardLastFour,
             string monthsPaid, int paymentYear)
        {
            // Values come from the request / DB: encode them before they go into the HTML
            referenceNumber = H(referenceNumber); tenantName = H(tenantName); apartmentNumber = H(apartmentNumber);
            buildingNumber = H(buildingNumber); paymentType = H(paymentType); paymentMethod = H(paymentMethod);
            additionalDetails = H(additionalDetails); cardLastFour = H(cardLastFour); monthsPaid = H(monthsPaid);
            var buildingPart = !string.IsNullOrEmpty(buildingNumber) ? $", בניין {buildingNumber}" : "";
            var paymentPeriod = !string.IsNullOrEmpty(monthsPaid) ? $"{monthsPaid} {paymentYear}" : paymentYear.ToString();

            return $@"<!DOCTYPE html>
<html dir=""rtl"" lang=""he"">
<head>
    <meta charset=""UTF-8"">
    <meta name=""viewport"" content=""width=device-width, initial-scale=1.0"">
    <title>אישור תשלום - ועד הבית</title>
    <style>
        body {{
            font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
            direction: rtl;
            text-align: right;
            margin: 0;
            padding: 20px;
            background-color: #f5f5f5;
        }}
        .container {{
            max-width: 600px;
            margin: 0 auto;
            background-color: white;
            border-radius: 10px;
            box-shadow: 0 4px 6px rgba(0, 0, 0, 0.1);
            overflow: hidden;
        }}
        .header {{
            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
            color: white;
            padding: 30px;
            text-align: center;
        }}
        .header h1 {{
            margin: 0;
            font-size: 28px;
            font-weight: 600;
        }}
        .header p {{
            margin: 10px 0 0 0;
            font-size: 16px;
            opacity: 0.9;
        }}
        .content {{
            padding: 30px;
        }}
        .payment-info {{
            background-color: #f8f9fa;
            border-radius: 8px;
            padding: 20px;
            margin: 20px 0;
            border-right: 4px solid #667eea;
        }}
        .info-row {{
            display: flex;
            justify-content: space-between;
            align-items: center;
            margin: 10px 0;
            padding: 5px 0;
            border-bottom: 1px solid #e9ecef;
        }}
        .info-row:last-child {{
            border-bottom: none;
        }}
        .info-label {{
            font-weight: 600;
            color: #495057;
        }}
        .info-value {{
            color: #212529;
            font-weight: 500;
        }}
        .amount {{
            font-size: 24px;
            font-weight: bold;
            color: #28a745;
            text-align: center;
            background-color: #d4edda;
            border: 1px solid #c3e6cb;
            border-radius: 6px;
            padding: 15px;
            margin: 20px 0;
        }}
        .footer {{
            background-color: #f8f9fa;
            padding: 20px;
            text-align: center;
            color: #6c757d;
            font-size: 14px;
        }}
        .footer p {{
            margin: 5px 0;
        }}
        .reference-number {{
            background-color: #e9ecef;
            padding: 10px;
            border-radius: 6px;
            font-family: 'Courier New', monospace;
            font-weight: bold;
            text-align: center;
            margin: 15px 0;
        }}
        .payment-method {{
            display: inline-block;
            padding: 5px 10px;
            background-color: #6c757d;
            color: white;
            border-radius: 15px;
            font-size: 12px;
            font-weight: bold;
        }}
        .success-icon {{
            font-size: 48px;
            color: #28a745;
            text-align: center;
            margin: 20px 0;
        }}
    </style>
</head>
<body>
    <div class=""container"">
        <div class=""header"">
            <h1>✅ אישור תשלום</h1>
            <p>התשלום התקבל בהצלחה</p>
        </div>
        
        <div class=""content"">
            <div class=""success-icon"">🎉</div>
            
            <div class=""reference-number"">
                <strong>מספר אסמכתא:</strong> {referenceNumber}
            </div>
            
            <div class=""payment-info"">
                <h3 style=""margin-top: 0; color: #495057;"">פרטי התשלום</h3>
                
                <div class=""info-row"">
                    <span class=""info-label"">שם הדייר:</span>
                    <span class=""info-value"">{tenantName}</span>
                </div>
                
                <div class=""info-row"">
                    <span class=""info-label"">דירה:</span>
                    <span class=""info-value"">{apartmentNumber}{buildingPart}</span>
                </div>
                
                <div class=""info-row"">
                    <span class=""info-label"">תקופת תשלום:</span>
                    <span class=""info-value"">{paymentPeriod}</span>
                </div>
                
                <div class=""info-row"">
                    <span class=""info-label"">סוג תשלום:</span>
                    <span class=""info-value"">{paymentType}</span>
                </div>
                
                <div class=""info-row"">
                    <span class=""info-label"">אמצעי תשלום:</span>
                    <span class=""info-value"">
                        <span class=""payment-method"">{paymentMethod}</span>
                    </span>
                </div>
                
                <div class=""info-row"">
                    <span class=""info-label"">תאריך התשלום:</span>
                    <span class=""info-value"">{paymentDate:dd/MM/yyyy HH:mm}</span>
                </div>
                
                {(!string.IsNullOrEmpty(additionalDetails) ? $@"
                <div class=""info-row"">
                    <span class=""info-label"">פרטים נוספים:</span>
                    <span class=""info-value"">{additionalDetails}</span>
                </div>" : "")}
                
                {(!string.IsNullOrEmpty(cardLastFour) ? $@"
                <div class=""info-row"">
                    <span class=""info-label"">4 ספרות אחרונות:</span>
                    <span class=""info-value"">****{cardLastFour}</span>
                </div>" : "")}
            </div>
            
            <div class=""amount"">
                <strong>סכום שולם: ₪{amount:N2}</strong>
            </div>
            
            <div style=""background-color: #d1ecf1; border: 1px solid #bee5eb; border-radius: 6px; padding: 15px; margin: 20px 0;"">
                <p style=""margin: 0; color: #0c5460; font-size: 14px;"">
                    <strong>חשוב לשמור:</strong> קבלה זו משמשת כאסמכתא לתשלום. אנא שמור אותה לרשומותיך.
                </p>
            </div>
        </div>
        
        <div class=""footer"">
            <p><strong>ועד הבית</strong></p>
            <p>תאריך יצירת הקבלה: {DateTime.Now:dd/MM/yyyy HH:mm}</p>
            <p>במידה ויש לך שאלות, אנא צור קשר עם ועד הבית</p>
        </div>
    </div>
</body>
</html>";
        }

        // Download / summary links: AES-encrypted and HMAC-signed (encrypt-then-MAC), so a token can be neither
        // read nor forged or altered without the server secret. The secret is FileDownload:EncryptionKey when it is
        // set to a real value, otherwise the JWT signing key; with neither, links are refused.
        private (byte[] EncKey, byte[] MacKey) GetDownloadTokenKeys()
        {
            static bool IsReal(string? v) => !string.IsNullOrWhiteSpace(v) && v.Length >= 32 &&
                !v.StartsWith("YOUR_", StringComparison.OrdinalIgnoreCase) && !v.StartsWith("TestKey123!", StringComparison.Ordinal);

            var secret = _configuration?["FileDownload:EncryptionKey"];
            if (!IsReal(secret)) secret = _configuration?["Jwt:Key"];
            if (!IsReal(secret))
            {
                throw new InvalidOperationException("No download-link secret is configured (FileDownload:EncryptionKey or Jwt:Key)");
            }

            var secretBytes = Encoding.UTF8.GetBytes(secret!);
            return (HMACSHA256.HashData(secretBytes, Encoding.UTF8.GetBytes("bildi-download-enc")),
                    HMACSHA256.HashData(secretBytes, Encoding.UTF8.GetBytes("bildi-download-mac")));
        }

        private string EncryptDownloadToken(string plainText)
        {
            var (encKey, macKey) = GetDownloadTokenKeys();

            using var aes = Aes.Create();
            aes.Key = encKey;
            aes.GenerateIV();
            var cipher = aes.EncryptCbc(Encoding.UTF8.GetBytes(plainText), aes.IV);

            var body = new byte[aes.IV.Length + cipher.Length];
            Buffer.BlockCopy(aes.IV, 0, body, 0, aes.IV.Length);
            Buffer.BlockCopy(cipher, 0, body, aes.IV.Length, cipher.Length);

            var mac = HMACSHA256.HashData(macKey, body);
            var token = new byte[body.Length + mac.Length];
            Buffer.BlockCopy(body, 0, token, 0, body.Length);
            Buffer.BlockCopy(mac, 0, token, body.Length, mac.Length);

            return Base64UrlEncoder.Encode(token);
        }

        private string DecryptDownloadToken(string encryptedText)
        {
            var (encKey, macKey) = GetDownloadTokenKeys();
            var token = Base64UrlEncoder.DecodeBytes(encryptedText.TrimEnd('='));

            const int ivLength = 16, macLength = 32;
            if (token.Length < ivLength + 16 + macLength)
            {
                throw new CryptographicException("Invalid token");
            }

            var body = token.AsSpan(0, token.Length - macLength).ToArray();
            var mac = token.AsSpan(token.Length - macLength).ToArray();
            if (!CryptographicOperations.FixedTimeEquals(mac, HMACSHA256.HashData(macKey, body)))
            {
                throw new CryptographicException("Invalid token signature");
            }

            using var aes = Aes.Create();
            aes.Key = encKey;
            var plain = aes.DecryptCbc(body.AsSpan(ivLength).ToArray(), body.AsSpan(0, ivLength).ToArray());
            return Encoding.UTF8.GetString(plain);
        }

        private string GetContentType(string fileName)
        {
            var extension = Path.GetExtension(fileName).ToLowerInvariant();
            return extension switch
            {
                ".html" => "text/html",
                ".htm" => "text/html",
                ".pdf" => "application/pdf",
                ".txt" => "text/plain",
                ".json" => "application/json",
                _ => "application/octet-stream"
            };
        }

        // Download / summary files must live inside the images folder (see UploadImageController)
        private bool IsPathSecure(string filePath)
        {
            try
            {
                var root = Path.GetFullPath(@"c:\images").TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar;
                return Path.GetFullPath(filePath).StartsWith(root, StringComparison.OrdinalIgnoreCase);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error validating file path security");
                return false;
            }
        }


        private string GetMonthNameInHebrew(int month)
        {
            var monthNames = new Dictionary<int, string>
            {
                {1, "ינואר"}, {2, "פברואר"}, {3, "מרץ"}, {4, "אפריל"},
                {5, "מאי"}, {6, "יוני"}, {7, "יולי"}, {8, "אוגוסט"},
                {9, "ספטמבר"}, {10, "אוקטובר"}, {11, "נובמבר"}, {12, "דצמבר"}
            };

            return monthNames.ContainsKey(month) ? monthNames[month] : month.ToString();
        }

        private string ConvertMonthNumbersToHebrew(int[] monthNumbers)
        {
            var monthNames = new Dictionary<int, string>
            {
                {1, "ינואר"}, {2, "פברואר"}, {3, "מרץ"}, {4, "אפריל"},
                {5, "מאי"}, {6, "יוני"}, {7, "יולי"}, {8, "אוגוסט"},
                {9, "ספטמבר"}, {10, "אוקטובר"}, {11, "נובמבר"}, {12, "דצמבר"}
            };

            return string.Join(", ", monthNumbers.OrderBy(m => m).Select(m => monthNames.ContainsKey(m) ? monthNames[m] : m.ToString()));
        }

        // Additional methods (payment reminders, bank transfers, etc.) - unchanged
        [Authorize]
        [HttpPost("send-payment-reminder")]
        public async Task<IActionResult> SendPaymentReminder([FromBody] PaymentReminderRequest request)
        {
            try
            {
                _logger.LogInformation($"Received payment reminder request for {request.Email}");

                if (string.IsNullOrEmpty(request.Email) ||
                    string.IsNullOrEmpty(request.TenantName) ||
                    string.IsNullOrEmpty(request.ApartmentNumber))
                {
                    return BadRequest(new { message = "חסרים פרטי הדייר (שם, דירה או מייל)" });
                }

                // The request carries no building id: resolve the recipient's buildings and require the caller to manage one of them
                if (!_access.IsAdmin(User))
                {
                    var recipientEmail = request.Email.Trim();
                    var apartmentBuildingIds = await (from u in _context.Users
                                                      join ua in _context.UserApartments on u.UserID equals ua.UserID
                                                      where u.Email == recipientEmail && ua.IsActive && ua.BuildingID != null
                                                      select ua.BuildingID!.Value).ToListAsync();
                    var memberBuildingIds = await (from u in _context.Users
                                                   join ub in _context.UserBuildings on u.UserID equals ub.UserID
                                                   where u.Email == recipientEmail && ub.IsActive
                                                   select ub.BuildingID).ToListAsync();

                    var allowed = false;
                    foreach (var recipientBuildingId in apartmentBuildingIds.Concat(memberBuildingIds).Distinct())
                    {
                        if (await _access.CanManageAsync(User, recipientBuildingId)) { allowed = true; break; }
                    }
                    if (!allowed) return _access.Forbidden("אין לך הרשאה לשלוח תזכורת לדייר זה");
                }

                var result = await _emailService.SendPaymentReminderEmailAsync(
                    request.Email,
                    request.TenantName,
                    request.ApartmentNumber,
                    request.BuildingNumber,
                    request.UnpaidMonths,
                    request.MonthsUnpaidCount,
                    request.EstimatedAmount
                );

                if (result)
                {
                    _logger.LogInformation($"Payment reminder email sent successfully to {request.Email}");
                    return Ok(new
                    {
                        success = true,
                        message = "תזכורת התשלום נשלחה בהצלחה"
                    });
                }
                else
                {
                    _logger.LogError($"Failed to send payment reminder email to {request.Email}");
                    return StatusCode(500, new
                    {
                        success = false,
                        message = "שגיאה בשליחת התזכורת"
                    });
                }
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, $"Exception in SendPaymentReminder: {ex.Message}");
                return StatusCode(500, new
                {
                    success = false,
                    message = "שגיאה בשליחת התזכורת"
                });
            }
        }

        // Vaad-facing (staff JWT) notice to the Bildi inbox that a building's subscription was paid by bank transfer.
        // Not a resident/tenant-portal flow. Caller must be a manager/vaad member (of BuildingId when sent) or an admin.
        [Authorize]
        [HttpPost("notify-bank-transfer")]
        public async Task<IActionResult> NotifyBankTransfer([FromBody] BankTransferNotificationRequest request)
        {
            try
            {
                _logger.LogInformation($"Received bank transfer notification request from {request?.TenantEmail}");

                if (request == null ||
                    string.IsNullOrEmpty(request.TenantEmail) ||
                    string.IsNullOrEmpty(request.TenantName) ||
                    string.IsNullOrEmpty(request.ApartmentNumber) ||
                    request.Amount <= 0)
                {
                    return BadRequest(new
                    {
                        success = false,
                        message = "חסרים פרטים לשליחת ההודעה (שם, מייל, דירה או סכום)"
                    });
                }

                if (request.BuildingId is int notifyBuildingId && notifyBuildingId > 0)
                {
                    if (!await _access.CanManageAsync(User, notifyBuildingId)) return _access.Forbidden();
                }
                else if (!_access.IsAdmin(User))
                {
                    var callerId = _access.UserId(User);
                    var isStaff = callerId.HasValue && await _context.UserBuildings.AnyAsync(ub =>
                        ub.UserID == callerId.Value && ub.IsActive && (ub.IsManager == "כן" || ub.IsVaad == "כן"));
                    if (!isStaff) return _access.Forbidden("אין לך הרשאה לשלוח הודעה זו");
                }

                var fullBuildingAddress = BuildFullAddressString(request.City, request.Address, request.AddressNumber);

                var result = await _emailService.SendBankTransferNotificationEmailAsync(
                    request.TenantName,
                    request.TenantEmail,
                    request.ApartmentNumber,
                    request.BuildingNumber,
                    fullBuildingAddress,
                    request.Amount,
                    request.SubscriptionDetails,
                    DateTime.Now
                );

                if (result)
                {
                    _logger.LogInformation($"Bank transfer notification email sent successfully for {request.TenantName}");
                    return Ok(new
                    {
                        success = true,
                        message = "הודעת ההעברה הבנקאית נשלחה בהצלחה לועד הבית"
                    });
                }
                else
                {
                    _logger.LogError($"Failed to send bank transfer notification email for {request.TenantName}");
                    return StatusCode(500, new
                    {
                        success = false,
                        message = "שגיאה בשליחת ההודעה לועד הבית"
                    });
                }
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, $"Exception in NotifyBankTransfer: {ex.Message}");
                return StatusCode(500, new
                {
                    success = false,
                    message = "שגיאה בעיבוד הבקשה"
                });
            }
        }

        [Authorize]
        [HttpPost("getUsersForExcelUpload"), ReadsOnly]
        public async Task<IActionResult> GetUsersForExcelUpload([FromBody] int buildingId)
        {
            try
            {
                _logger.LogInformation($"Getting users for Excel upload for building {buildingId}");

                if (buildingId <= 0)
                {
                    return BadRequest(new { success = false, message = "Valid Building ID is required" });
                }

                if (!await _access.CanManageAsync(User, buildingId)) return _access.Forbidden();

                var usersData = await (from ua in _context.UserApartments
                                       join user in _context.Users on ua.UserID equals user.UserID
                                       join apartment in _context.Apartments on ua.ApartmentID equals apartment.ApartmentID
                                       where ua.BuildingID == buildingId && ua.IsActive == true
                                       select new
                                       {
                                           userId = user.UserID,
                                           fullName = user.FullName,
                                           email = user.Email,
                                           phone = user.Phone,
                                           apartmentId = apartment.ApartmentID,
                                           apartmentNumber = apartment.Number,
                                           buildingId = buildingId,
                                           relationshipType = ua.RelationshipType
                                       }).ToListAsync();

                _logger.LogInformation($"Retrieved {usersData.Count} users for building {buildingId}");

                return Ok(usersData);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, $"Error getting users for building {buildingId}");
                return StatusCode(500, new
                {
                    success = false,
                    message = "Error retrieving users"
                });
            }
        }


        [Authorize]
        [HttpPost("CreatePaymentsFromExcel")]
        public async Task<IActionResult> CreatePaymentsFromExcel([FromBody] List<CreatePaymentFromExcelRequest> paymentsData)
        {
            try
            {
                _logger.LogInformation($"Received bulk payment creation request with {paymentsData?.Count ?? 0} payments");

                if (paymentsData == null || !paymentsData.Any())
                {
                    return BadRequest(new { success = false, message = "לא נמצאו תשלומים בקובץ" });
                }

                // All-or-nothing: the caller must manage every building referenced by the rows (invalid ids are reported per row below)
                foreach (var excelBuildingId in paymentsData.Where(p => p != null && p.BuildingId > 0).Select(p => p.BuildingId).Distinct())
                {
                    if (!await _access.CanManageAsync(User, excelBuildingId)) return _access.Forbidden();
                }

                var results = new
                {
                    successes = new List<object>(),
                    errors = new List<object>()
                };

                var successCount = 0;
                var errorCount = 0;

                // Process each payment
                for (int i = 0; i < paymentsData.Count; i++)
                {
                    var paymentData = paymentsData[i];
                    var paymentIndex = i + 1;
                    _context.ChangeTracker.Clear(); // a row that failed must not be saved again with the next one

                    try
                    {
                        // Validate required fields
                        if (paymentData.UserId <= 0)
                        {
                            results.errors.Add(new
                            {
                                paymentIndex = paymentIndex,
                                user = paymentData._userValue ?? "Unknown",
                                amount = paymentData.Amount,
                                error = "הדייר לא זוהה"
                            });
                            errorCount++;
                            continue;
                        }

                        if (paymentData.BuildingId <= 0)
                        {
                            results.errors.Add(new
                            {
                                paymentIndex = paymentIndex,
                                user = paymentData._userValue ?? "Unknown",
                                amount = paymentData.Amount,
                                error = "לא נבחר בניין"
                            });
                            errorCount++;
                            continue;
                        }

                        if (InputRules.Amount(paymentData.Amount) is string amountError)
                        {
                            results.errors.Add(new
                            {
                                paymentIndex = paymentIndex,
                                user = paymentData._userValue ?? "Unknown",
                                amount = paymentData.Amount,
                                error = amountError
                            });
                            errorCount++;
                            continue;
                        }

                        if (string.IsNullOrEmpty(paymentData.PaymentType))
                        {
                            results.errors.Add(new
                            {
                                paymentIndex = paymentIndex,
                                user = paymentData._userValue ?? "Unknown",
                                amount = paymentData.Amount,
                                error = "חסר סוג תשלום"
                            });
                            errorCount++;
                            continue;
                        }

                        // Find user and their apartment through UserApartment table
                        var userApartment = await _context.UserApartments
                            .Include(ua => ua.User)
                            .Include(ua => ua.Apartment)
                            .FirstOrDefaultAsync(ua => ua.UserID == paymentData.UserId &&
                                                     ua.BuildingID == paymentData.BuildingId &&
                                                     ua.IsActive == true);

                        if (userApartment?.ApartmentID == null)
                        {
                            results.errors.Add(new
                            {
                                paymentIndex = paymentIndex,
                                user = paymentData._userValue ?? "Unknown",
                                amount = paymentData.Amount,
                                error = "הדייר אינו משויך לדירה בבניין"
                            });
                            errorCount++;
                            continue;
                        }

                        // Parse payment date
                        DateTime paymentDate = DateTime.Now; // no date in the file
                        if (!string.IsNullOrWhiteSpace(paymentData.PaymentDate))
                        {
                            if (InputRules.ParseDate(paymentData.PaymentDate) is not DateTime parsed)
                            {
                                results.errors.Add(new
                                {
                                    paymentIndex = paymentIndex,
                                    user = paymentData._userValue ?? userApartment.User.FullName,
                                    amount = paymentData.Amount,
                                    error = "תאריך התשלום אינו תקין"
                                });
                                errorCount++;
                                continue;
                            }
                            paymentDate = parsed;
                        }

                        // Extract month and year from payment date
                        var paymentMonth = paymentDate.Month;
                        var paymentYear = paymentDate.Year;

                        // One monthly payment per apartment and month. One-time payments are separate: several are allowed,
                        // and only an identical one is refused (the same file uploaded twice).
                        var paymentType = paymentData.PaymentType.Trim();
                        var isOneTime = paymentType.Replace('-', ' ').Replace('־', ' ').Contains(OneTimeType);
                        if (isOneTime) paymentType = OneTimeType;
                        var description = paymentData.Description?.Trim() ?? "";
                        var sameMonth = _context.Payments.Where(p => p.ApartmentID == userApartment.ApartmentID &&
                                                                     p.PaymentYear == paymentYear &&
                                                                     p.PaymentMonth == paymentMonth);
                        var existingPayment = isOneTime
                            ? await sameMonth.AnyAsync(p => p.PaymentType.Contains(OneTimeType) && p.Date == paymentDate &&
                                                            p.Amount == paymentData.Amount && p.AdditionalDetails == description)
                            : await sameMonth.AnyAsync(p => !p.PaymentType.Contains(OneTimeType));

                        if (existingPayment)
                        {
                            results.errors.Add(new
                            {
                                paymentIndex = paymentIndex,
                                user = paymentData._userValue ?? userApartment.User.FullName,
                                amount = paymentData.Amount,
                                error = isOneTime ? "תשלום חד פעמי זהה כבר קיים" : $"כבר קיים תשלום עבור {paymentMonth}/{paymentYear}"
                            });
                            errorCount++;
                            continue;
                        }

                        // Generate reference number if not provided
                        var referenceNumber = !string.IsNullOrEmpty(paymentData.ReferenceNumber)
                            ? paymentData.ReferenceNumber
                            : $"EXCEL{DateTime.UtcNow:yyyyMMddHHmmss}{Random.Shared.Next(100, 999)}";

                        // Create payment record
                        var payment = new Payment
                        {
                            ApartmentID = userApartment.ApartmentID.Value,
                            PaymentYear = paymentYear,
                            PaymentMonth = paymentMonth,
                            Date = paymentDate,
                            Amount = paymentData.Amount,
                            PaymentMethod = paymentData.PaymentMethod ?? "מזומן",
                            ReferenceNumber = referenceNumber,
                            PaymentType = paymentType,
                            AdditionalDetails = description,
                            IsPaid = true, // Excel uploads are considered paid
                            TenantName = userApartment.User.FullName,
                            TenantEmail = userApartment.User.Email,
                            CreatedAt = DateTime.UtcNow
                        };
                        ApplyCheckStatus(payment, null); // a check from Excel starts as "לא נפרע"
                        if (payment.PaymentMethod == CheckMethod)
                        {
                            _context.PaymentChecks.Add(new PaymentCheck
                            {
                                ApartmentID = payment.ApartmentID,
                                PaymentReference = referenceNumber,
                                Amount = payment.Amount,
                                DueDate = payment.Date.Date,
                                Status = CheckPending,
                                CreatedAt = DateTime.UtcNow
                            });
                        }

                        _context.Payments.Add(payment);
                        await _context.SaveChangesAsync();

                        // Add to success results
                        results.successes.Add(new
                        {
                            paymentIndex = paymentIndex,
                            PaymentID = payment.PaymentID,
                            ApartmentID = payment.ApartmentID,
                            Amount = payment.Amount,
                            PaymentType = payment.PaymentType,
                            PaymentMethod = payment.PaymentMethod,
                            PaymentDate = payment.Date,
                            PaymentYear = payment.PaymentYear,
                            PaymentMonth = payment.PaymentMonth,
                            ReferenceNumber = payment.ReferenceNumber,
                            TenantName = payment.TenantName,
                            TenantEmail = payment.TenantEmail,
                            ApartmentNumber = userApartment.Apartment?.Number ?? "Unknown"
                        });

                        successCount++;

                        _logger.LogInformation($"Successfully created payment {payment.PaymentID} for user {userApartment.User.FullName}");
                    }
                    catch (Exception paymentEx)
                    {
                        _logger.LogError(paymentEx, $"Error creating payment for index {paymentIndex}");

                        results.errors.Add(new
                        {
                            paymentIndex = paymentIndex,
                            user = paymentData._userValue ?? "Unknown",
                            amount = paymentData.Amount,
                            error = SaveGuard.RowMessage(paymentEx)
                        });
                        errorCount++;
                    }
                }

                _logger.LogInformation($"Bulk payment creation completed. Success: {successCount}, Errors: {errorCount}");

                return Ok(new
                {
                    success = true,
                    message = $"טופלו {paymentsData.Count} תשלומים: {successCount} נשמרו, {errorCount} שגיאות",
                    successes = results.successes,
                    errors = results.errors,
                    summary = new
                    {
                        totalProcessed = paymentsData.Count,
                        successCount = successCount,
                        errorCount = errorCount
                    }
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error in CreatePaymentsFromExcel");
                return StatusCode(500, new
                {
                    success = false,
                    message = "שגיאת שרת. אנא נסה שוב."
                });
            }
        }

        // Request model for Excel payment creation
        public class CreatePaymentFromExcelRequest
        {
            public int UserId { get; set; }
            public int BuildingId { get; set; }
            public string? PaymentType { get; set; }
            public decimal Amount { get; set; }
            public string? PaymentDate { get; set; }
            public string? PaymentMethod { get; set; }
            public string? Description { get; set; }
            public string? ReferenceNumber { get; set; } // Made optional
            public string? Status { get; set; }

            // Additional properties for error tracking (from React component)
            public int _rowIndex { get; set; }
            public int _originalRowNumber { get; set; }
            public string? _userValue { get; set; }
        }

        // 1. ULTRA-SHORT token generation (add this method)
        private string CreateUltraShortToken(int paymentId)
        {
            // Use timestamp + payment ID for ultra-short tokens
            var timestamp = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
            var shortData = $"{paymentId}:{timestamp}";

            // Use simple base64 encoding for shorter tokens
            var bytes = Encoding.UTF8.GetBytes(shortData);
            var base64 = Convert.ToBase64String(bytes)
                .Replace("+", "-")
                .Replace("/", "_")
                .TrimEnd('='); // Remove padding

            return base64;
        }

        private (int paymentId, bool isValid) DecodeUltraShortToken(string token)
        {
            try
            {
                // Add padding back
                var base64 = token.Replace("-", "+").Replace("_", "/");
                switch (base64.Length % 4)
                {
                    case 2: base64 += "=="; break;
                    case 3: base64 += "="; break;
                }

                var bytes = Convert.FromBase64String(base64);
                var decoded = Encoding.UTF8.GetString(bytes);
                var parts = decoded.Split(':');

                if (parts.Length == 2 && int.TryParse(parts[0], out var paymentId) && long.TryParse(parts[1], out var timestamp))
                {
                    var tokenTime = DateTimeOffset.FromUnixTimeSeconds(timestamp);
                    var isValid = DateTimeOffset.UtcNow - tokenTime < TimeSpan.FromDays(30); // 30 days expiry

                    return (paymentId, isValid);
                }

                return (0, false);
            }
            catch
            {
                return (0, false);
            }
        }

        private string BuildFullAddressString(string city, string address, string addressNumber)
        {
            var addressParts = new List<string>();

            if (!string.IsNullOrEmpty(address))
                addressParts.Add(address);

            if (!string.IsNullOrEmpty(addressNumber))
                addressParts.Add(addressNumber);

            if (!string.IsNullOrEmpty(city))
                addressParts.Add(city);

            return addressParts.Count > 0 ? string.Join(" ", addressParts) : "כתובת לא זמינה";
        }

        // Request classes
        public class GenerateDownloadLinkRequest
        {
            public int PaymentId { get; set; }
        }

        public class GeneratePaymentSummaryRequest
        {
            public int[] PaymentIds { get; set; }
            public string TenantName { get; set; }
            public string ApartmentNumber { get; set; }
        }

        public class GenerateWhatsAppMessageRequest
        {
            public int PaymentId { get; set; }
        }

        public class BankTransferNotificationRequest
        {
            public string? TenantName { get; set; }
            public string? TenantEmail { get; set; }
            public string? ApartmentNumber { get; set; }
            public string? City { get; set; }
            public string? Address { get; set; }
            public string? AddressNumber { get; set; }
            public string? BuildingNumber { get; set; }
            public decimal Amount { get; set; }
            public string? SubscriptionDetails { get; set; }
            public int? BuildingId { get; set; } // optional; when sent, the caller must manage this building
        }

        public class DeleteVaadPaymentRequest
        {
            public int PaymentId { get; set; }
        }
    }
}