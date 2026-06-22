using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using System.Text;
using System.Text.Json;
using Vaad_Api.Models;

namespace Vaad_Api.Controllers
{
    [ApiController]
    [Route("api/notifications")]
    public class MetaWhatsAppController : ControllerBase
    {
        private readonly IHttpClientFactory _httpClientFactory;
        private readonly IConfiguration _configuration;
        private readonly ILogger<MetaWhatsAppController> _logger;

        public MetaWhatsAppController(
            IHttpClientFactory httpClientFactory,
            IConfiguration configuration,
            ILogger<MetaWhatsAppController> logger)
        {
            _httpClientFactory = httpClientFactory;
            _configuration = configuration;
            _logger = logger;
        }

        [Authorize]
        [HttpPost("whatsapp/payment-reminder")]
        public async Task<IActionResult> SendWhatsAppPaymentReminder([FromBody] WhatsAppPaymentReminderRequest request)
        {
            try
            {
                _logger.LogInformation("🎯 Meta WhatsApp endpoint HIT! Request for {TenantName}", request?.TenantName ?? "null");

                if (request == null)
                {
                    return BadRequest(new { success = false, message = "Request body is required" });
                }

                // Meta WhatsApp Cloud API Configuration
                var accessToken = _configuration["Meta:WhatsApp:AccessToken"];
                var phoneNumberId = _configuration["Meta:WhatsApp:PhoneNumberId"];
                var templateName = _configuration["Meta:WhatsApp:PaymentReminderTemplateName"];
                var apiVersion = _configuration["Meta:WhatsApp:ApiVersion"] ?? "v21.0";

                // Enhanced configuration logging
                _logger.LogInformation("📋 Meta WhatsApp Configuration:");
                _logger.LogInformation("  - AccessToken exists: {HasToken}", !string.IsNullOrEmpty(accessToken));
                _logger.LogInformation("  - PhoneNumberId: {PhoneNumberId}", phoneNumberId ?? "NULL");
                _logger.LogInformation("  - TemplateName: {TemplateName}", templateName ?? "NULL");
                _logger.LogInformation("  - API Version: {ApiVersion}", apiVersion);

                if (string.IsNullOrEmpty(accessToken) || string.IsNullOrEmpty(phoneNumberId) || string.IsNullOrEmpty(templateName))
                {
                    _logger.LogError("❌ Missing Meta WhatsApp configuration");
                    return BadRequest(new { success = false, message = "Meta WhatsApp configuration is missing" });
                }

                // Validate all required fields
                if (string.IsNullOrEmpty(request.Phone) || string.IsNullOrEmpty(request.TenantName) ||
                    string.IsNullOrEmpty(request.ApartmentNumber) || request.EstimatedAmount <= 0 ||
                    request.MonthsUnpaidCount <= 0)
                {
                    _logger.LogWarning("❌ Missing required fields");
                    return BadRequest(new { success = false, message = "All required fields must be provided" });
                }

                var httpClient = _httpClientFactory.CreateClient();
                httpClient.DefaultRequestHeaders.Add("Authorization", $"Bearer {accessToken}");

                // Clean phone number for international format
                var phoneNumber = CleanPhoneNumber(request.Phone);
                _logger.LogInformation("📱 Phone number: {OriginalPhone} -> {CleanedPhone}", request.Phone, phoneNumber);

                // Meta WhatsApp Cloud API Message Format
                var metaWhatsAppMessage = new
                {
                    messaging_product = "whatsapp",
                    to = phoneNumber,
                    type = "template",
                    template = new
                    {
                        name = templateName,
                        language = new
                        {
                            code = "he" // Hebrew - change to your template language
                        },
                        components = new object[]
                        {
                            new
                            {
                                type = "body",
                                parameters = new object[]
                                {
                                    new { type = "text", text = request.TenantName },
                                    new { type = "text", text = request.ApartmentNumber },
                                    new { type = "text", text = request.EstimatedAmount.ToString("C") },
                                    new { type = "text", text = request.MonthsUnpaidCount.ToString() },
                                    new { type = "text", text = CalculateMonthlyAmount(request.EstimatedAmount, request.MonthsUnpaidCount).ToString("C") }
                                }
                            }
                        }
                    }
                };

                var json = JsonSerializer.Serialize(metaWhatsAppMessage, new JsonSerializerOptions { WriteIndented = true });
                _logger.LogInformation("📤 Sending to Meta WhatsApp API:\n{MetaPayload}", json);

                var content = new StringContent(json, Encoding.UTF8, "application/json");
                var apiUrl = $"https://graph.facebook.com/{apiVersion}/{phoneNumberId}/messages";

                _logger.LogInformation("🌐 Making API call to: {ApiUrl}", apiUrl);

                var response = await httpClient.PostAsync(apiUrl, content);
                var responseContent = await response.Content.ReadAsStringAsync();

                _logger.LogInformation("📥 Meta API Response:");
                _logger.LogInformation("  - Status Code: {StatusCode}", response.StatusCode);
                _logger.LogInformation("  - Response Content: {ResponseContent}", responseContent);

                if (response.IsSuccessStatusCode)
                {
                    _logger.LogInformation("✅ Meta WhatsApp message sent successfully to {TenantName} ({PhoneNumber})",
                        request.TenantName, phoneNumber);

                    // Parse response to get message ID
                    dynamic responseObj = JsonSerializer.Deserialize<dynamic>(responseContent);

                    return Ok(new
                    {
                        success = true,
                        message = "WhatsApp reminder sent successfully via Meta Cloud API",
                        phoneNumber = phoneNumber,
                        tenantName = request.TenantName,
                        templateName = templateName,
                        messageId = responseObj?.GetProperty("messages")?[0]?.GetProperty("id")?.GetString(),
                        response = responseContent
                    });
                }
                else
                {
                    _logger.LogError("❌ Meta API failed with status {StatusCode}: {ErrorContent}",
                        response.StatusCode, responseContent);

                    return BadRequest(new
                    {
                        success = false,
                        message = "Failed to send WhatsApp reminder via Meta API",
                        error = responseContent,
                        statusCode = response.StatusCode,
                        templateName = templateName,
                        phoneNumber = phoneNumber
                    });
                }
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "💥 Error sending Meta WhatsApp payment reminder");
                return StatusCode(500, new
                {
                    success = false,
                    message = "Internal server error",
                    error = ex.Message
                });
            }
        }

        [HttpGet("whatsapp/account-info")]
        public async Task<IActionResult> GetWhatsAppAccountInfo()
        {
            try
            {
                var accessToken = _configuration["Meta:WhatsApp:AccessToken"];
                var phoneNumberId = _configuration["Meta:WhatsApp:PhoneNumberId"];
                var apiVersion = _configuration["Meta:WhatsApp:ApiVersion"] ?? "v21.0";

                if (string.IsNullOrEmpty(accessToken) || string.IsNullOrEmpty(phoneNumberId))
                {
                    return BadRequest(new { success = false, message = "Meta configuration not found" });
                }

                var httpClient = _httpClientFactory.CreateClient();
                httpClient.DefaultRequestHeaders.Add("Authorization", $"Bearer {accessToken}");

                // Get phone number info
                var response = await httpClient.GetAsync($"https://graph.facebook.com/{apiVersion}/{phoneNumberId}");
                var responseContent = await response.Content.ReadAsStringAsync();

                _logger.LogInformation("Meta WhatsApp Account Info: {Response}", responseContent);

                if (response.IsSuccessStatusCode)
                {
                    return Ok(new
                    {
                        success = true,
                        phoneNumberInfo = JsonSerializer.Deserialize<dynamic>(responseContent),
                        provider = "Meta WhatsApp Cloud API"
                    });
                }
                else
                {
                    return BadRequest(new
                    {
                        success = false,
                        error = responseContent,
                        statusCode = response.StatusCode
                    });
                }
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error getting Meta WhatsApp account info");
                return StatusCode(500, new
                {
                    success = false,
                    message = "Internal server error",
                    error = ex.Message
                });
            }
        }

        [HttpGet("whatsapp/templates")]
        public async Task<IActionResult> GetWhatsAppTemplates()
        {
            try
            {
                var accessToken = _configuration["Meta:WhatsApp:AccessToken"];
                var whatsappBusinessAccountId = _configuration["Meta:WhatsApp:BusinessAccountId"];
                var apiVersion = _configuration["Meta:WhatsApp:ApiVersion"] ?? "v21.0";

                if (string.IsNullOrEmpty(accessToken) || string.IsNullOrEmpty(whatsappBusinessAccountId))
                {
                    return BadRequest(new { success = false, message = "Meta configuration missing for templates" });
                }

                var httpClient = _httpClientFactory.CreateClient();
                httpClient.DefaultRequestHeaders.Add("Authorization", $"Bearer {accessToken}");

                // Get templates
                var response = await httpClient.GetAsync($"https://graph.facebook.com/{apiVersion}/{whatsappBusinessAccountId}/message_templates");
                var responseContent = await response.Content.ReadAsStringAsync();

                if (response.IsSuccessStatusCode)
                {
                    return Ok(new
                    {
                        success = true,
                        templates = JsonSerializer.Deserialize<dynamic>(responseContent)
                    });
                }
                else
                {
                    return BadRequest(new
                    {
                        success = false,
                        error = responseContent,
                        statusCode = response.StatusCode
                    });
                }
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error getting WhatsApp templates");
                return StatusCode(500, new
                {
                    success = false,
                    message = "Internal server error",
                    error = ex.Message
                });
            }
        }

        private string CleanPhoneNumber(string phoneNumber)
        {
            if (string.IsNullOrEmpty(phoneNumber))
                return string.Empty;

            // Remove all non-digit characters
            var cleaned = new string(phoneNumber.Where(char.IsDigit).ToArray());

            // Add country code if not present (Israel +972)
            if (cleaned.StartsWith("0"))
            {
                cleaned = "972" + cleaned.Substring(1);
            }
            else if (!cleaned.StartsWith("972"))
            {
                cleaned = "972" + cleaned;
            }

            return cleaned;
        }

        private decimal CalculateMonthlyAmount(decimal totalAmount, int monthsCount)
        {
            return monthsCount > 0 ? totalAmount / monthsCount : totalAmount;
        }
    }

    // Keep your existing request classes
    public class WhatsAppPaymentReminderRequest : PaymentReminderRequest
    {
        public string Phone { get; set; }
    }

    public class UnifiedPaymentReminderRequest : PaymentReminderRequest
    {
        public string Phone { get; set; }
        public bool SendEmail { get; set; } = true;
        public bool SendWhatsApp { get; set; } = true;
    }

    public class NotificationResult
    {
        public string Type { get; set; }
        public bool Success { get; set; }
        public string Message { get; set; }
        public string Recipient { get; set; }
    }
}