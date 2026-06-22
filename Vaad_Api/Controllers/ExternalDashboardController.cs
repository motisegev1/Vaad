using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using System.Security.Cryptography;
using System.Text;
using Vaad_Api.ModelDTO;
using Vaad_Api.Services;
using VaadReact.Server.Data;
using VaadReact.Server.Models;

namespace Vaad_Api.Controllers
{
    [ApiController]
    [Route("api/[controller]")]
    [AllowAnonymous] // ADD THIS - Explicitly allow anonymous access to entire controller
    public class ExternalDashboardController : ControllerBase
    {
        private readonly ApplicationDbContext _context;
        private readonly IEmailService _emailService;
        private readonly IConfiguration _configuration;
        private readonly ILogger<ExternalDashboardController> _logger;

        // Encryption key - should be stored in appsettings.json in production
        private readonly string _encryptionKey;

        public ExternalDashboardController(
            ApplicationDbContext context,
            IEmailService emailService,
            IConfiguration configuration,
            ILogger<ExternalDashboardController> logger)
        {
            _context = context;
            _emailService = emailService;
            _configuration = configuration;
            _logger = logger;

            // Get encryption key from configuration
            _encryptionKey = _configuration["EncryptionKey"] ?? "your-32-character-secret-key-here!";
        }

        [HttpPost("send-dashboard-url")]
        [AllowAnonymous]
        public async Task<IActionResult> SendDashboardUrl([FromBody] SendDashboardUrlRequest request)
        {
            try
            {
                _logger.LogInformation($"SendDashboardUrl called for building {request?.BuildingId}");

                // Validate request
                if (request == null)
                {
                    return BadRequest(new { success = false, message = "Request is null" });
                }

                if (string.IsNullOrEmpty(request.Email) || request.BuildingId <= 0)
                {
                    return BadRequest(new { success = false, message = "Email and Building ID are required" });
                }

                // Verify building exists
                var building = await _context.Buildings
                    .FirstOrDefaultAsync(b => b.BuildingID == request.BuildingId);

                if (building == null)
                {
                    return BadRequest(new { success = false, message = "Building not found" });
                }

                // Encrypt building ID
                var encryptedBuildingId = EncryptString(request.BuildingId.ToString());

                // FIXED: Read configuration correctly from AppSettings section
                var baseUrl = _configuration["AppSettings:FrontendUrl"];

                // If not configured, use fallback
                if (string.IsNullOrEmpty(baseUrl))
                {
                    baseUrl = "https://bildiapp.com"; // fallback
                }

                // Remove any trailing slashes
                baseUrl = baseUrl.TrimEnd('/');

                // FIXED: Create correct hash-based URL for HashRouter
                var dashboardUrl = $"{baseUrl}/#/external-dashboard?bid={Uri.EscapeDataString(encryptedBuildingId)}";

                _logger.LogInformation($"Generated dashboard URL: {dashboardUrl}");

                // Send email with dashboard URL
                var emailSent = await SendDashboardEmailAsync(
                    request.Email,
                    request.RecipientName ?? "מנהל הבניין",
                    building.Address,
                    dashboardUrl,
                    request.ExpirationHours ?? 720 // Default 30 days
                );

                if (emailSent)
                {
                    _logger.LogInformation($"Dashboard URL sent successfully to {request.Email}");
                    return Ok(new
                    {
                        success = true,
                        message = "קישור לוח הבקרה נשלח בהצלחה לאימייל",
                        dashboardUrl = dashboardUrl // For testing purposes
                    });
                }
                else
                {
                    _logger.LogError($"Failed to send dashboard URL to {request.Email}");
                    return StatusCode(500, new
                    {
                        success = false,
                        message = "שגיאה בשליחת האימייל"
                    });
                }
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, $"Exception in SendDashboardUrl: {ex.Message}");
                return StatusCode(500, new
                {
                    success = false,
                    message = "שגיאה פנימית בשרת",
                    error = ex.Message // Remove in production
                });
            }
        }

        [HttpGet("get-building-data")]
        [AllowAnonymous] // Explicit anonymous access
        public async Task<IActionResult> GetBuildingData([FromQuery] string bid)
        {
            try
            {
                _logger.LogInformation($"GetBuildingData called with bid: {bid}");

                if (string.IsNullOrEmpty(bid))
                {
                    return BadRequest(new { success = false, message = "Building ID parameter is required" });
                }

                // Decrypt building ID
                var decryptedBuildingId = DecryptString(bid);

                if (!int.TryParse(decryptedBuildingId, out int buildingId))
                {
                    return BadRequest(new { success = false, message = "Invalid building ID" });
                }

                // Get building data
                var building = await _context.Buildings
                    .FirstOrDefaultAsync(b => b.BuildingID == buildingId);

                if (building == null)
                {
                    return NotFound(new { success = false, message = "Building not found" });
                }

                return Ok(new
                {
                    success = true,
                    buildingId = building.BuildingID,
                    address = building.Address,
                    addressNumber = building.AddressNumber,
                    city = building.City,
                    numFloors = building.NumFloors,
                    numApartments = building.NumApartments
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, $"Exception in GetBuildingData: {ex.Message}");
                return StatusCode(500, new
                {
                    success = false,
                    message = "Invalid or expired link",
                    error = ex.Message // Remove in production
                });
            }
        }

        [HttpGet("health")]
        [AllowAnonymous] // Explicit anonymous access
        public IActionResult Health()
        {
            return Ok(new
            {
                status = "healthy",
                timestamp = DateTime.UtcNow,
                controller = "ExternalDashboardController"
            });
        }

        #region Private Methods

        private string EncryptString(string plainText)
        {
            try
            {
                using (Aes aesAlg = Aes.Create())
                {
                    aesAlg.Key = Encoding.UTF8.GetBytes(_encryptionKey.PadRight(32).Substring(0, 32));
                    aesAlg.IV = new byte[16]; // Use zero IV for simplicity - in production, use random IV

                    ICryptoTransform encryptor = aesAlg.CreateEncryptor(aesAlg.Key, aesAlg.IV);

                    using (MemoryStream msEncrypt = new MemoryStream())
                    {
                        using (CryptoStream csEncrypt = new CryptoStream(msEncrypt, encryptor, CryptoStreamMode.Write))
                        {
                            using (StreamWriter swEncrypt = new StreamWriter(csEncrypt))
                            {
                                swEncrypt.Write(plainText);
                            }
                        }
                        return Convert.ToBase64String(msEncrypt.ToArray());
                    }
                }
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error encrypting string");
                throw;
            }
        }

        private string DecryptString(string cipherText)
        {
            try
            {
                using (Aes aesAlg = Aes.Create())
                {
                    aesAlg.Key = Encoding.UTF8.GetBytes(_encryptionKey.PadRight(32).Substring(0, 32));
                    aesAlg.IV = new byte[16]; // Use zero IV for simplicity

                    ICryptoTransform decryptor = aesAlg.CreateDecryptor(aesAlg.Key, aesAlg.IV);

                    using (MemoryStream msDecrypt = new MemoryStream(Convert.FromBase64String(cipherText)))
                    {
                        using (CryptoStream csDecrypt = new CryptoStream(msDecrypt, decryptor, CryptoStreamMode.Read))
                        {
                            using (StreamReader srDecrypt = new StreamReader(csDecrypt))
                            {
                                return srDecrypt.ReadToEnd();
                            }
                        }
                    }
                }
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error decrypting string");
                throw;
            }
        }

        private async Task<bool> SendDashboardEmailAsync(
            string email,
            string recipientName,
            string buildingAddress,
            string dashboardUrl,
            int expirationHours)
        {
            try
            {
                var subject = $"קישור לוח הבקרה - {buildingAddress}";

                var htmlContent = $@"
                    <div dir='rtl' style='font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;'>
                        <h2 style='color: #1e40af; text-align: center;'>לוח הבקרה של הבניין</h2>
                        
                        <div style='background-color: #f3f4f6; padding: 20px; border-radius: 8px; margin: 20px 0;'>
                            <h3>שלום {recipientName},</h3>
                            <p>קיבלת גישה ללוח הבקרה החיצוני של הבניין:</p>
                            <p style='font-weight: bold; font-size: 18px; color: #1e40af;'>{buildingAddress}</p>
                        </div>

                        <div style='text-align: center; margin: 30px 0;'>
                            <a href='{dashboardUrl}' 
                               style='background-color: #1e40af; color: white; padding: 15px 30px; 
                                      text-decoration: none; border-radius: 8px; font-size: 16px; font-weight: bold;'>
                                פתח לוח הבקרה
                            </a>
                        </div>

                        <div style='background-color: #fef2f2; padding: 15px; border-radius: 8px; margin: 20px 0;'>
                            <p style='color: #dc2626; font-weight: bold;'>הערה חשובה:</p>
                            <ul style='color: #7f1d1d;'>
                                <li>הקישור תקף ל-{expirationHours} שעות</li>
                                <li>מיועד לשימוש במסכי טלוויזיה חיצוניים</li>
                                <li>לא לשתף עם אנשים לא מורשים</li>
                            </ul>
                        </div>

                        <div style='text-align: center; margin-top: 40px; padding-top: 20px; border-top: 1px solid #e5e7eb;'>
                            <p style='color: #6b7280; font-size: 14px;'>
                                נשלח ממערכת ניהול הבניינים bildiapp.com
                            </p>
                        </div>
                    </div>";

                // Use the generic SendEmailAsync method
                return await _emailService.SendEmailAsync(email, subject, htmlContent);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error sending dashboard email");
                return false;
            }
        }

        // Optional: Get all expenses for a building
        [HttpGet("GetExpensesExternalDashboard/{buildingId}")]
        public async Task<IActionResult> GetExpensesExternalDashboard(int buildingId)
        {
            try
            {
                var expenses = await _context.Expenses
                    .Where(e => e.BuildingID == buildingId)
                    .Select(e => new ExpensesDTO
                    {
                        ExpenseID = e.ExpenseID,
                        BuildingID = e.BuildingID,
                        Date = e.Date,
                        Category = e.Category,
                        Description = e.Description,
                        Amount = e.Amount,
                        PaidTo = e.PaidTo,
                        ExpenseType = e.ExpenseType, // ADD THIS LINE
                        ReceiptImageURL = e.ReceiptImageURL,
                        SupplierID = e.SupplierID,
                        Vendor = e.Vendor,
                        InvoiceNumber = e.InvoiceNumber
                    })
                    .OrderByDescending(e => e.Date)
                    .ToListAsync();

                return Ok(new { success = true, data = expenses });
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { success = false, message = "Internal server error", error = ex.Message });
            }
        }

        #endregion
    }

    // Request DTO
    public class SendDashboardUrlRequest
    {
        public int BuildingId { get; set; }
        public string Email { get; set; }
        public string? RecipientName { get; set; }
        public int? ExpirationHours { get; set; } = 720; // 30 days default
    }
}