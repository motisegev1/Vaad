using System.Net;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using System.Security.Cryptography;
using System.Text;
using Vaad_Api.ModelDTO;
using Vaad_Api.Middleware;
using Vaad_Api.Services;
using VaadReact.Server.Data;
using VaadReact.Server.Models;

namespace Vaad_Api.Controllers
{
    // Public read-only dashboard of one building. The link carries a signed token for that building
    // (IBuildingAccess.CreateDashboardTokenAsync); only the building's manager / vaad (or an admin) can create or revoke one.
    [ApiController]
    [Route("api/[controller]")]
    public class ExternalDashboardController : ControllerBase
    {
        private const int DefaultExpirationHours = 720;     // 30 days
        private const int MaxExpirationHours = 366 * 24;

        private readonly ApplicationDbContext _context;
        private readonly IEmailService _emailService;
        private readonly IConfiguration _configuration;
        private readonly ILogger<ExternalDashboardController> _logger;
        private readonly IBuildingAccess _access;

        public ExternalDashboardController(
            ApplicationDbContext context,
            IEmailService emailService,
            IConfiguration configuration,
            ILogger<ExternalDashboardController> logger,
            IBuildingAccess access)
        {
            _context = context;
            _emailService = emailService;
            _configuration = configuration;
            _logger = logger;
            _access = access;
        }

        [HttpPost("send-dashboard-url")]
        [Authorize]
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

                var expirationHours = request.ExpirationHours ?? DefaultExpirationHours;
                if (expirationHours is < 1 or > MaxExpirationHours)
                {
                    return BadRequest(new { success = false, message = "תוקף הקישור חייב להיות בין שעה לשנה" });
                }

                if (!await _access.CanManageAsync(User, request.BuildingId))
                {
                    return _access.Forbidden();
                }

                // Verify building exists
                var building = await _context.Buildings
                    .FirstOrDefaultAsync(b => b.BuildingID == request.BuildingId);

                if (building == null)
                {
                    return BadRequest(new { success = false, message = "Building not found" });
                }

                // Signed, unforgeable token for this building, valid until expiresUtc
                var expiresUtc = DateTime.UtcNow.AddHours(expirationHours);
                var token = await _access.CreateDashboardTokenAsync(request.BuildingId, expiresUtc);
                if (token == null)
                {
                    return BadRequest(new { success = false, message = "Building not found" });
                }

                // FIXED: Read configuration correctly from AppSettings section
                var baseUrl = _configuration["AppSettings:FrontendUrl"];

                // If not configured, use fallback
                if (string.IsNullOrEmpty(baseUrl))
                {
                    baseUrl = "https://vaad-ai.co.il"; // fallback
                }

                // Remove any trailing slashes
                baseUrl = baseUrl.TrimEnd('/');

                // FIXED: Create correct hash-based URL for HashRouter
                var dashboardUrl = $"{baseUrl}/#/external-dashboard?bid={Uri.EscapeDataString(token)}";

                // The link is a credential: never write it to the log

                // Send email with dashboard URL
                var emailSent = await SendDashboardEmailAsync(
                    request.Email,
                    request.RecipientName ?? "מנהל הבניין",
                    building.Address,
                    dashboardUrl,
                    expiresUtc
                );

                if (emailSent)
                {
                    _logger.LogInformation($"Dashboard URL sent successfully to {request.Email}");
                    return Ok(new
                    {
                        success = true,
                        message = "קישור לוח הבקרה נשלח בהצלחה לאימייל"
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
                    message = "שגיאה פנימית בשרת"
                });
            }
        }

        /// <summary>Revokes every dashboard link sent for the building so far. Screens need a new link afterwards.</summary>
        [HttpPost("revoke-links/{buildingId:int}")]
        [Authorize]
        public async Task<IActionResult> RevokeLinks(int buildingId)
        {
            if (!await _access.CanManageAsync(User, buildingId)) return _access.Forbidden();

            try
            {
                var building = await _context.Buildings.FirstOrDefaultAsync(b => b.BuildingID == buildingId);
                if (building == null) return NotFound(new { success = false, message = "הבניין לא נמצא" });

                building.DashboardLinkVersion++;
                await _context.SaveChangesAsync();
                return Ok(new { success = true, message = "כל הקישורים הקודמים בוטלו" });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error revoking dashboard links of building {BuildingId}", buildingId);
                return StatusCode(500, new { success = false, message = "שגיאה בביטול הקישורים" });
            }
        }

        // The signed token is the credential. The page sends it as the X-Dashboard-Token header, so it does not reach
        // the web server's URL logs; ?bid= is still accepted from pages loaded before that change.
        [HttpGet("get-building-data")]
        [AllowAnonymous]
        public async Task<IActionResult> GetBuildingData()
        {
            try
            {
                // Only a valid signed token identifies the building
                if (await _access.DashboardBuildingIdAsync(Request) is not int buildingId)
                {
                    return BadRequest(new { success = false, message = "הקישור אינו תקין או שפג תוקפו" });
                }

                if (await SubscriptionLock.RefusePublicLinkAsync(HttpContext, buildingId) is { } refused) return refused;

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
                    numApartments = building.NumApartments,
                    // Needed for the unpaid-months count (the dashboard used to read it from the admin building list)
                    createDate = building.CreateDate
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, $"Exception in GetBuildingData: {ex.Message}");
                return StatusCode(500, new
                {
                    success = false,
                    message = "Invalid or expired link"
                });
            }
        }

        [HttpGet("health")]
        [AllowAnonymous]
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

        private async Task<bool> SendDashboardEmailAsync(
            string email,
            string recipientName,
            string buildingAddress,
            string dashboardUrl,
            DateTime expiresUtc)
        {
            try
            {
                var subject = $"קישור לוח הבקרה - {buildingAddress}";
                recipientName = WebUtility.HtmlEncode(recipientName);
                buildingAddress = WebUtility.HtmlEncode(buildingAddress);
                dashboardUrl = WebUtility.HtmlEncode(dashboardUrl);
                var validUntil = TimeZoneInfo.ConvertTimeBySystemTimeZoneId(expiresUtc, "Israel Standard Time");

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
                                <li>מיועד לשימוש במסכי טלוויזיה חיצוניים</li>
                                <li>לא לשתף עם אנשים לא מורשים</li>
                                <li>הקישור בתוקף עד {validUntil:dd/MM/yyyy HH:mm}</li>
                            </ul>
                        </div>

                        <div style='text-align: center; margin-top: 40px; padding-top: 20px; border-top: 1px solid #e5e7eb;'>
                            <p style='color: #6b7280; font-size: 14px;'>
                                נשלח ממערכת ניהול הבניינים וועד AI (vaad-ai.co.il)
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

        // Only what the dashboard needs for the monthly total: no suppliers, invoices or receipts
        [HttpGet("GetExpensesExternalDashboard/{buildingId}")]
        [AllowAnonymous] // dashboard token (X-Dashboard-Token) or a staff user of the building
        public async Task<IActionResult> GetExpensesExternalDashboard(int buildingId)
        {
            try
            {
                if (!await _access.CanReadBuildingAsync(HttpContext, buildingId))
                {
                    return _access.Forbidden();
                }

                var expenses = await _context.Expenses
                    .Where(e => e.BuildingID == buildingId)
                    .OrderByDescending(e => e.Date)
                    .Select(e => new { e.Date, e.Amount })
                    .ToListAsync();

                return Ok(new { success = true, data = expenses });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error in GetExpensesExternalDashboard");
                return StatusCode(500, new { success = false, message = "Internal server error" });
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
        public int? ExpirationHours { get; set; } // 30 days when missing
    }
}