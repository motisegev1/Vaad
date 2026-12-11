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

        public PaymentController(ApplicationDbContext context, ILogger<PaymentController> logger,
            IEmailService emailService, IHttpClientFactory httpClientFactory, IConfiguration configuration,
            ILoggerService loggerService)
        {
            _context = context;
            _logger = logger;
            _emailService = emailService;
            _httpClientFactory = httpClientFactory;
            _configuration = configuration;
            _loggerService = loggerService;
        }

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
                    return BadRequest(new { success = false, message = "Request is null" });
                }

                if (string.IsNullOrEmpty(request.ApartmentNumber))
                {
                    await _loggerService.LogWarningAsync("PaymentController", "AddVaadPayment", 
                        $"ApartmentNumber is required. Received: '{request.ApartmentNumber}'");
                    return BadRequest(new { success = false, message = $"ApartmentNumber is required. Received: '{request.ApartmentNumber}'" });
                }

                if (request.Amount <= 0)
                {
                    await _loggerService.LogWarningAsync("PaymentController", "AddVaadPayment", 
                        $"Amount must be greater than 0. Received: {request.Amount}");
                    return BadRequest(new { success = false, message = $"Amount must be greater than 0. Received: {request.Amount}" });
                }

                if (request.SelectedMonths == null || request.SelectedMonths.Length == 0)
                {
                    await _loggerService.LogWarningAsync("PaymentController", "AddVaadPayment", 
                        "At least one month must be selected");
                    return BadRequest(new { success = false, message = "At least one month must be selected" });
                }

                if (request.PaymentYear <= 0)
                {
                    await _loggerService.LogWarningAsync("PaymentController", "AddVaadPayment", 
                        "Valid payment year is required");
                    return BadRequest(new { success = false, message = "Valid payment year is required" });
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
                    return BadRequest(new { success = false, message = $"Apartment '{request.ApartmentNumber}' not found in building {request.BuildingId}" });
                }

                apartmentId = apartment.ApartmentID;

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
                        if (string.IsNullOrEmpty(tenantEmail))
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

                foreach (var monthString in request.SelectedMonths)
                {
                    if (!int.TryParse(monthString, out int month) || month < 1 || month > 12)
                    {
                        return BadRequest(new { success = false, message = $"Invalid month: {monthString}" });
                    }

                    // Create payment date for the specific month/year
                    var paymentDate = new DateTime(request.PaymentYear, month, 1);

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
                        PaymentMethod = request.PaymentMethod ?? "Unknown",
                        ReferenceNumber = referenceNumber,
                        IsPaid = true,
                        AdditionalDetails = request.AdditionalDetails ?? "",
                        PaymentType = request.PaymentType ?? "Unknown",
                        TenantName = tenantName,
                        TenantEmail = tenantEmail,
                        PaymentYear = request.PaymentYear, // New field
                        PaymentMonth = month, // New field
                        CheckNumber = request.CheckNumber ?? "",
                        CreatedAt = DateTime.UtcNow
                    };

                    _context.Payments.Add(payment);
                    createdPayments.Add(payment);
                }

                if (createdPayments.Count == 0)
                {
                    return BadRequest(new { success = false, message = "No payments were created. All selected months may already have payments." });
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
                                request.PaymentMethod,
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
                                request.PaymentMethod,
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
                                _logger.LogInformation($"Payment confirmation email sent successfully for payment {payment.PaymentID}");
                            }
                        }
                        catch (Exception emailEx)
                        {
                            _logger.LogError(emailEx, $"Error processing email/receipt for payment {payment.PaymentID}");
                        }
                    }
                }

                // Save email file paths to database
                await _context.SaveChangesAsync();

                return Ok(new
                {
                    success = true,
                    message = $"{createdPayments.Count} payments added successfully",
                    referenceNumber = referenceNumber,
                    paymentIds = createdPayments.Select(p => p.PaymentID).ToArray(),
                    apartmentId = apartmentId,
                    paymentsCreated = createdPayments.Select(p => new
                    {
                        paymentId = p.PaymentID,
                        month = p.PaymentMonth,
                        year = p.PaymentYear,
                        amount = p.Amount
                    }).ToArray(),
                    emailsSaved = createdPayments.Count(p => !string.IsNullOrEmpty(p.EmailFilePath))
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error in AddVaadPayment");
                return StatusCode(500, new
                {
                    success = false,
                    message = $"Server error: {ex.Message}",
                    innerException = ex.InnerException?.Message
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
                    return BadRequest(new { success = false, message = "Invalid payment data" });
                }

                if (request.PaymentId <= 0)
                {
                    return BadRequest(new { success = false, message = "Payment ID is required" });
                }

                if (request.BuildingId <= 0)
                {
                    return BadRequest(new { success = false, message = "Building ID is required" });
                }

                if (string.IsNullOrEmpty(request.ApartmentNumber))
                {
                    return BadRequest(new { success = false, message = "Apartment number is required" });
                }

                if (request.Amount <= 0)
                {
                    return BadRequest(new { success = false, message = "Amount must be greater than 0" });
                }

                if (request.PaymentMonth < 1 || request.PaymentMonth > 12)
                {
                    return BadRequest(new { success = false, message = "Payment month must be between 1 and 12" });
                }

                if (request.PaymentYear <= 0)
                {
                    return BadRequest(new { success = false, message = "Valid payment year is required" });
                }

                // Check if payment exists
                var existingPayment = await _context.Payments
                    .FirstOrDefaultAsync(p => p.PaymentID == request.PaymentId);

                if (existingPayment == null)
                {
                    return NotFound(new { success = false, message = "Payment not found" });
                }

                // Find apartment by apartment number string and building ID
                var apartment = await _context.Apartments
                    .FirstOrDefaultAsync(a => a.Number == request.ApartmentNumber && a.BuildingID == request.BuildingId);

                if (apartment == null)
                {
                    return BadRequest(new { success = false, message = $"Apartment {request.ApartmentNumber} does not exist in building {request.BuildingId}" });
                }

                // Get updated tenant name from email
                string tenantName = "";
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

                // Save changes to database
                var rowsAffected = await _context.SaveChangesAsync();

                if (rowsAffected == 0)
                {
                    return StatusCode(500, new { success = false, message = "No changes were saved to the database" });
                }

                _logger.LogInformation("Payment updated successfully. PaymentId: {PaymentId}, RowsAffected: {RowsAffected}",
                    existingPayment.PaymentID, rowsAffected);

                // Generate updated email content
                var monthsInHebrew = ConvertMonthNumbersToHebrew(new int[] { request.PaymentMonth });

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

                // Save updated email content as file
                try
                {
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
                    }
                    catch (Exception emailEx)
                    {
                        _logger.LogError(emailEx, $"Error sending updated payment confirmation email to {request.TenantEmail}");
                    }
                }

                return Ok(new
                {
                    success = true,
                    message = "Payment updated successfully",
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
                    message = "An error occurred while updating the payment",
                    details = ex.Message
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
                    return BadRequest(new { success = false, message = "Invalid payment ID" });
                }

                // Find the payment
                var payment = await _context.Payments
                    .FirstOrDefaultAsync(p => p.PaymentID == request.PaymentId);

                if (payment == null)
                {
                    return NotFound(new { success = false, message = "Payment not found" });
                }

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
                    message = "שגיאה במחיקת התשלום",
                    details = ex.Message
                });
            }
        }

        [HttpPost("getListPaymentsByBuildingId")]
        public async Task<IActionResult> GetListPaymentsByBuildingId([FromBody] int BuildingId)
        {
            try
            {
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
                                                     PaymentYear = payment.PaymentYear, // New field
                                                     PaymentMonth = payment.PaymentMonth // New field
                                                 }).ToListAsync();

                return Ok(paymentsWithDetails);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error getting payments for building {BuildingId}: {ex.Message}", BuildingId);
                return BadRequest(new { message = ex.Message });
            }
        }

        [HttpPost("getListVaadMonthlyByBuildingId")]
        public async Task<IActionResult> GetListVaadMonthlyByBuildingId([FromBody] int BuildingId)
        {
            try
            {
                _logger.LogInformation($"Getting VaadMonthly data for building {BuildingId}");

                if (BuildingId <= 0)
                {
                    return BadRequest(new { success = false, message = "Valid Building ID is required" });
                }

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
                    message = "An error occurred while retrieving VaadMonthly data",
                    details = ex.Message
                });
            }
        }

        [Authorize]
        [HttpPost("getVaadMonthlySimple")]
        public async Task<IActionResult> GetVaadMonthlySimple([FromBody] int BuildingId)
        {
            try
            {
                _logger.LogInformation($"Getting simple VaadMonthly data for building {BuildingId}");

                if (BuildingId <= 0)
                {
                    return BadRequest(new { success = false, message = "Valid Building ID is required" });
                }

                var vaadMonthlySimple = await (from ua in _context.UserApartments
                                               join apartment in _context.Apartments on ua.ApartmentID equals apartment.ApartmentID
                                               where ua.BuildingID == BuildingId &&
                                                     ua.IsActive == true &&
                                                     apartment.BuildingID == BuildingId
                                               group ua by apartment.Number into grouped
                                               select new
                                               {
                                                   apartmentNumber = grouped.Key,
                                                   vaadMonthly = grouped.Select(ua => ua.VaadMonthly ?? 0).FirstOrDefault()
                                               }).ToDictionaryAsync(x => x.apartmentNumber, x => x.vaadMonthly);

                _logger.LogInformation($"Retrieved simple VaadMonthly data for {vaadMonthlySimple.Count} apartments in building {BuildingId}");

                return Ok(vaadMonthlySimple);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, $"Error getting simple VaadMonthly data for building {BuildingId}: {ex.Message}");
                return StatusCode(500, new
                {
                    success = false,
                    message = "An error occurred while retrieving VaadMonthly data",
                    details = ex.Message
                });
            }
        }

        // WhatsApp and Download Link Methods
        [HttpPost("generate-download-link")]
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
                    return NotFound(new { success = false, message = "Payment not found" });
                }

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

                // Security check: Ensure file path is within allowed directories
                var fullPath = Path.GetFullPath(filePath);
                //if (!IsPathSecure(fullPath))
                //{
                //    _logger.LogError($"Attempted access to insecure path: {fullPath} from IP {clientIp}");
                //    return BadRequest("Access denied");
                //}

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

        [HttpGet("test-summary")]
        public IActionResult TestSummaryEndpoint()
        {
            return Ok(new 
            { 
                success = true, 
                message = "Payment summary endpoints are working!",
                timestamp = DateTime.UtcNow,
                endpoints = new[]
                {
                    "POST /api/payment/generate-payment-summary",
                    "GET /api/payment/summary/{token}"
                }
            });
        }

        [HttpPost("generate-payment-summary")]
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
                    message = "Error generating payment summary",
                    details = ex.Message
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
                var decryptedTokenJson = DecryptDownloadToken(encryptedToken);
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

                if (string.IsNullOrEmpty(filePath) || !System.IO.File.Exists(filePath))
                {
                    return NotFound("Summary file not found");
                }

                // Read and return HTML content
                var fileContent = await System.IO.File.ReadAllTextAsync(filePath);
                return Content(fileContent, "text/html; charset=utf-8");
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error viewing payment summary");
                return StatusCode(500, "Error loading payment summary");
            }
        }

        [HttpPost("generate-whatsapp-message")]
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
                    return NotFound(new { success = false, message = "Payment not found" });
                }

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
                    message = "Error generating WhatsApp message",
                    details = ex.Message
                });
            }
        }


        [HttpGet("test-option2-token-generation/{paymentId}")]

        public IActionResult TestOption2TokenGeneration(int paymentId)
        {
            try
            {
                Console.WriteLine("🧪 Testing Option 2 token generation...");

                // ✅ This should be EXACTLY the same as in your generate-download-link method
                var tokenData = new
                {
                    p = paymentId,                                    // ONLY payment ID
                    e = DateTime.UtcNow.AddDays(30).ToString("yyyyMMddHHmm") // ONLY expiry
                };

                var tokenJson = JsonSerializer.Serialize(tokenData);
                Console.WriteLine($"🧪 Token JSON: {tokenJson}");
                Console.WriteLine($"🧪 Token JSON length: {tokenJson.Length}");

                var encryptedToken = EncryptDownloadToken(tokenJson);
                Console.WriteLine($"🧪 Encrypted token length: {encryptedToken.Length}");

                var urlEncodedToken = Uri.EscapeDataString(encryptedToken);
                Console.WriteLine($"🧪 URL encoded token length: {urlEncodedToken.Length}");

                var baseUrl = $"{Request.Scheme}://{Request.Host}";
                var downloadUrl = $"{baseUrl}/api/payment/download/{urlEncodedToken}";

                Console.WriteLine($"🧪 Final URL length: {downloadUrl.Length}");

                return Ok(new
                {
                    success = true,
                    paymentId = paymentId,
                    tokenJson = tokenJson,
                    tokenJsonLength = tokenJson.Length,
                    encryptedTokenLength = encryptedToken.Length,
                    urlEncodedTokenLength = urlEncodedToken.Length,
                    finalUrlLength = downloadUrl.Length,
                    finalUrl = downloadUrl,
                    analysis = new
                    {
                        isOption2Working = downloadUrl.Length < 250,
                        status = downloadUrl.Length < 200 ? "EXCELLENT - Option 2 perfect!" :
                                 downloadUrl.Length < 300 ? "GOOD - Option 2 working" :
                                 "PROBLEM - Option 2 not implemented correctly",
                        expectedLength = "150-200 characters",
                        actualLength = downloadUrl.Length
                    }
                });
            }
            catch (Exception ex)
            {
                Console.WriteLine($"🧪 Test failed: {ex.Message}");
                return BadRequest(new
                {
                    success = false,
                    error = ex.Message,
                    message = "Option 2 test failed - check if methods are updated correctly"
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
                    return NotFound(new { success = false, message = "Payment not found" });
                }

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
        private async Task<string> GeneratePaymentSummaryHtml(List<Payment> payments, GeneratePaymentSummaryRequest request)
        {
            var firstPayment = payments.First();
            var apartmentNumber = firstPayment.Apartment.Number;
            var tenantName = firstPayment.TenantName ?? "לא צוין";
            var totalAmount = payments.Sum(p => p.Amount);
            
            var paymentRows = string.Join("\n", payments.Select(p =>
            {
                var monthName = GetMonthNameInHebrew(p.Date.Month);
                return $@"
                <tr>
                    <td>{monthName} {p.Date.Year}</td>
                    <td>₪{p.Amount:N0}</td>
                    <td>{p.PaymentMethod ?? "לא צוין"}</td>
                    <td>{p.ReferenceNumber ?? "לא צוין"}</td>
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

        private string EncryptDownloadToken(string plainText)
        {
            try
            {
                var key = _configuration?["FileDownload:EncryptionKey"] ?? "TestKey123!TestKey123!TestKey1"; // 32 chars

                if (key.Length != 32)
                {
                    _logger.LogWarning("Encryption key is not 32 characters long. Using padded/truncated version.");
                    key = key.PadRight(32, '!').Substring(0, 32);
                }

                if (key.StartsWith("TestKey123!"))
                {
                    _logger.LogWarning("WARNING: Using default encryption key. Please configure FileDownload:EncryptionKey in production!");
                }

                var keyBytes = Encoding.UTF8.GetBytes(key);

                using (var aes = Aes.Create())
                {
                    aes.Key = keyBytes;
                    aes.GenerateIV();

                    using (var encryptor = aes.CreateEncryptor(aes.Key, aes.IV))
                    {
                        var plainBytes = Encoding.UTF8.GetBytes(plainText);
                        var encryptedBytes = encryptor.TransformFinalBlock(plainBytes, 0, plainBytes.Length);

                        var result = new byte[aes.IV.Length + encryptedBytes.Length];
                        Buffer.BlockCopy(aes.IV, 0, result, 0, aes.IV.Length);
                        Buffer.BlockCopy(encryptedBytes, 0, result, aes.IV.Length, encryptedBytes.Length);

                        // Use standard base64url encoding without removing padding
                        var base64 = Convert.ToBase64String(result)
                            .Replace("+", "-")
                            .Replace("/", "_");
                        // Keep the padding - don't remove "=" characters

                        _logger.LogInformation($"Generated encrypted token length: {base64.Length}");
                        return base64;
                    }
                }
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error encrypting download token");
                throw;
            }
        }

        private string DecryptDownloadToken(string encryptedText)
        {
            try
            {
                var key = _configuration?["FileDownload:EncryptionKey"] ?? "TestKey123!TestKey123!TestKey1"; // 32 chars

                if (key.Length != 32)
                {
                    _logger.LogWarning("Encryption key is not 32 characters long. Using padded/truncated version.");
                    key = key.PadRight(32, '!').Substring(0, 32);
                }

                var keyBytes = Encoding.UTF8.GetBytes(key);

                // Convert base64url back to standard base64
                var base64 = encryptedText.Replace("-", "+").Replace("_", "/");

                // Add padding if necessary
                switch (base64.Length % 4)
                {
                    case 2: base64 += "=="; break;
                    case 3: base64 += "="; break;
                }

                var encryptedData = Convert.FromBase64String(base64);

                using (var aes = Aes.Create())
                {
                    aes.Key = keyBytes;

                    var iv = new byte[aes.IV.Length];
                    var encryptedBytes = new byte[encryptedData.Length - iv.Length];

                    Buffer.BlockCopy(encryptedData, 0, iv, 0, iv.Length);
                    Buffer.BlockCopy(encryptedData, iv.Length, encryptedBytes, 0, encryptedBytes.Length);

                    aes.IV = iv;

                    using (var decryptor = aes.CreateDecryptor(aes.Key, aes.IV))
                    {
                        var decryptedBytes = decryptor.TransformFinalBlock(encryptedBytes, 0, encryptedBytes.Length);
                        return Encoding.UTF8.GetString(decryptedBytes);
                    }
                }
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error decrypting download token");
                throw;
            }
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

        private bool IsPathSecure(string filePath)
        {
            try
            {
                var allowedDirectories = new[]
                {
                    Path.GetFullPath("wwwroot/uploads/"),
                    Path.GetFullPath("uploads/"),
                    Path.GetFullPath("Files/"),
                    Path.GetFullPath("receipts/")
                };

                var fullPath = Path.GetFullPath(filePath);
                return allowedDirectories.Any(dir => fullPath.StartsWith(dir, StringComparison.OrdinalIgnoreCase));
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, $"Error validating file path security: {filePath}");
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
                    return BadRequest(new { message = "Missing required fields" });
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
                        message = "Missing required fields"
                    });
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

        [HttpPost("getUsersForExcelUpload")]
        public async Task<IActionResult> GetUsersForExcelUpload([FromBody] int buildingId)
        {
            try
            {
                _logger.LogInformation($"Getting users for Excel upload for building {buildingId}");

                if (buildingId <= 0)
                {
                    return BadRequest(new { success = false, message = "Valid Building ID is required" });
                }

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
                    message = "Error retrieving users",
                    details = ex.Message
                });
            }
        }


        [HttpPost("CreatePaymentsFromExcel")]
        public async Task<IActionResult> CreatePaymentsFromExcel([FromBody] List<CreatePaymentFromExcelRequest> paymentsData)
        {
            try
            {
                _logger.LogInformation($"Received bulk payment creation request with {paymentsData?.Count ?? 0} payments");

                if (paymentsData == null || !paymentsData.Any())
                {
                    return BadRequest(new { success = false, message = "No payment data provided" });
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
                                error = "Invalid User ID"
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
                                error = "Invalid Building ID"
                            });
                            errorCount++;
                            continue;
                        }

                        if (paymentData.Amount <= 0)
                        {
                            results.errors.Add(new
                            {
                                paymentIndex = paymentIndex,
                                user = paymentData._userValue ?? "Unknown",
                                amount = paymentData.Amount,
                                error = "Amount must be greater than 0"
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
                                error = "Payment type is required"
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

                        if (userApartment == null)
                        {
                            results.errors.Add(new
                            {
                                paymentIndex = paymentIndex,
                                user = paymentData._userValue ?? "Unknown",
                                amount = paymentData.Amount,
                                error = "User apartment relationship not found or inactive"
                            });
                            errorCount++;
                            continue;
                        }

                        // Parse payment date
                        DateTime paymentDate;
                        if (!DateTime.TryParse(paymentData.PaymentDate, out paymentDate))
                        {
                            paymentDate = DateTime.Now; // Default to current date if parsing fails
                        }

                        // Extract month and year from payment date
                        var paymentMonth = paymentDate.Month;
                        var paymentYear = paymentDate.Year;

                        // Check if payment already exists for this user/apartment/month/year
                        var existingPayment = await _context.Payments
                            .AnyAsync(p => p.ApartmentID == userApartment.ApartmentID &&
                                          p.PaymentYear == paymentYear &&
                                          p.PaymentMonth == paymentMonth);

                        if (existingPayment)
                        {
                            results.errors.Add(new
                            {
                                paymentIndex = paymentIndex,
                                user = paymentData._userValue ?? userApartment.User.FullName,
                                amount = paymentData.Amount,
                                error = $"Payment already exists for {paymentMonth}/{paymentYear}"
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
                            ApartmentID = userApartment.ApartmentID ?? 0,
                            PaymentYear = paymentYear,
                            PaymentMonth = paymentMonth,
                            Date = paymentDate,
                            Amount = paymentData.Amount,
                            PaymentMethod = paymentData.PaymentMethod ?? "מזומן",
                            ReferenceNumber = referenceNumber,
                            PaymentType = paymentData.PaymentType,
                            AdditionalDetails = paymentData.Description ?? "",
                            IsPaid = true, // Excel uploads are considered paid
                            TenantName = userApartment.User.FullName,
                            TenantEmail = userApartment.User.Email,
                            CreatedAt = DateTime.UtcNow
                        };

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
                            error = $"Database error: {paymentEx.Message}"
                        });
                        errorCount++;
                    }
                }

                _logger.LogInformation($"Bulk payment creation completed. Success: {successCount}, Errors: {errorCount}");

                return Ok(new
                {
                    success = true,
                    message = $"Processed {paymentsData.Count} payments. Success: {successCount}, Errors: {errorCount}",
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
                    message = $"Server error: {ex.Message}",
                    details = ex.InnerException?.Message
                });
            }
        }

        // Request model for Excel payment creation
        public class CreatePaymentFromExcelRequest
        {
            public int UserId { get; set; }
            public int BuildingId { get; set; }
            public string PaymentType { get; set; }
            public decimal Amount { get; set; }
            public string PaymentDate { get; set; }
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
            public string TenantName { get; set; }
            public string TenantEmail { get; set; }
            public string ApartmentNumber { get; set; }
            public string City { get; set; }
            public string Address { get; set; }
            public string AddressNumber { get; set; }
            public string BuildingNumber { get; set; }
            public decimal Amount { get; set; }
            public string SubscriptionDetails { get; set; }
        }

        public class DeleteVaadPaymentRequest
        {
            public int PaymentId { get; set; }
        }
    }
}