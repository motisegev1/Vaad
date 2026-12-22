// Services/EmailService.cs
using brevo_csharp.Api;
using brevo_csharp.Client;
using brevo_csharp.Model;
using System.Collections.Generic;
using System.Text.RegularExpressions;

namespace Vaad_Api.Services
{
    public class EmailService : IEmailService
    {
        private readonly TransactionalEmailsApi _emailApi;
        private readonly string _senderEmail;
        private readonly string _senderName;
        private readonly ILogger<EmailService> _logger;

        public EmailService(IConfiguration configuration, ILogger<EmailService> logger)
        {
            // Try environment variable first, then configuration
            var apiKey = Environment.GetEnvironmentVariable("BREVO_API_KEY")
                             ?? configuration["Brevo:ApiKey"];

            if (string.IsNullOrEmpty(apiKey))
            {
                throw new InvalidOperationException("Brevo API Key is not configured. Set BREVO_API_KEY environment variable or Brevo:ApiKey in appsettings.json");
            }

            // Thread-safe way to configure the API key only once
            lock (brevo_csharp.Client.Configuration.Default.ApiKey)
            {
                if (!brevo_csharp.Client.Configuration.Default.ApiKey.ContainsKey("api-key"))
                {
                    brevo_csharp.Client.Configuration.Default.ApiKey.Add("api-key", apiKey);
                }
                else
                {
                    brevo_csharp.Client.Configuration.Default.ApiKey["api-key"] = apiKey;
                }
            }

            _emailApi = new TransactionalEmailsApi();

            _senderEmail = Environment.GetEnvironmentVariable("SENDER_EMAIL")
                          ?? configuration["Brevo:SenderEmail"];

            _senderName = configuration["Brevo:SenderName"] ?? "מערכת ניהול ועד בית";
            _logger = logger;

            _logger.LogInformation($"EmailService initialized with Brevo sender: {_senderEmail}");
        }

        // Generic email sending method with HTML content only
        public async Task<bool> SendEmailAsync(string toEmail, string subject, string htmlContent)
        {
            // Generate plain text from HTML for better compatibility
            var plainTextContent = ConvertHtmlToPlainText(htmlContent);
            return await SendEmailAsync(toEmail, subject, htmlContent, plainTextContent);
        }

        // Generic email sending method with both HTML and plain text
        public async Task<bool> SendEmailAsync(string toEmail, string subject, string htmlContent, string plainTextContent)
        {
            try
            {
                _logger.LogInformation($"Attempting to send email to {toEmail} from {_senderEmail}");

                var sender = new SendSmtpEmailSender(_senderName, _senderEmail);
                var recipient = new SendSmtpEmailTo(toEmail);

                var sendSmtpEmail = new SendSmtpEmail
                {
                    Sender = sender,
                    To = new List<SendSmtpEmailTo> { recipient },
                    Subject = subject,
                    HtmlContent = htmlContent,
                    TextContent = plainTextContent
                };

                _logger.LogInformation($"Sending email with Brevo API...");
                var result = await _emailApi.SendTransacEmailAsync(sendSmtpEmail);

                if (result != null && !string.IsNullOrEmpty(result.MessageId))
                {
                    _logger.LogInformation($"Email sent successfully to {toEmail}. MessageId: {result.MessageId}");
                    return true;
                }
                else
                {
                    _logger.LogError($"Failed to send email - no message ID returned");
                    return false;
                }
            }
            catch (ApiException ex)
            {
                _logger.LogError(ex, $"Brevo API exception while sending email to {toEmail}. Status: {ex.ErrorCode}, Message: {ex.Message}");
                return false;
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, $"Exception occurred while sending email to {toEmail}");
                return false;
            }
        }

        public async Task<bool> SendVerificationEmailAsync(string toEmail, string verificationCode, string fullName)
        {
            try
            {
                _logger.LogInformation($"Attempting to send verification email to {toEmail} from {_senderEmail}");

                var sender = new SendSmtpEmailSender(_senderName, _senderEmail);
                var recipient = new SendSmtpEmailTo(toEmail, fullName);
                var subject = "אימות כתובת מייל - מערכת ניהול ועד בית";

                var htmlContent = GenerateVerificationEmailHtml(verificationCode, fullName);
                var plainTextContent = GenerateVerificationEmailText(verificationCode, fullName);

                var sendSmtpEmail = new SendSmtpEmail
                {
                    Sender = sender,
                    To = new List<SendSmtpEmailTo> { recipient },
                    Subject = subject,
                    HtmlContent = htmlContent,
                    TextContent = plainTextContent
                };

                _logger.LogInformation($"Sending verification email with Brevo API...");
                var result = await _emailApi.SendTransacEmailAsync(sendSmtpEmail);

                if (result != null && !string.IsNullOrEmpty(result.MessageId))
                {
                    _logger.LogInformation($"Verification email sent successfully to {toEmail}. MessageId: {result.MessageId}");
                    return true;
                }
                else
                {
                    _logger.LogError($"Failed to send verification email - no message ID returned");
                    return false;
                }
            }
            catch (ApiException ex)
            {
                _logger.LogError(ex, $"Brevo API exception while sending verification email to {toEmail}. Status: {ex.ErrorCode}, Message: {ex.Message}");
                return false;
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, $"Exception occurred while sending verification email to {toEmail}");
                return false;
            }
        }

        public async Task<bool> SendPasswordResetEmailAsync(string toEmail, string resetCode, string fullName)
        {
            try
            {
                _logger.LogInformation($"[EMAIL-SERVICE] Starting SendPasswordResetEmailAsync");
                _logger.LogInformation($"[EMAIL-SERVICE] To: {toEmail}, From: {_senderEmail}, SenderName: {_senderName}");
                _logger.LogInformation("[EMAIL-SERVICE] Sending password reset code");

                // Check if API key is configured
                if (!brevo_csharp.Client.Configuration.Default.ApiKey.ContainsKey("api-key") || 
                    string.IsNullOrEmpty(brevo_csharp.Client.Configuration.Default.ApiKey["api-key"]))
                {
                    _logger.LogError("[EMAIL-SERVICE] Brevo API key is not configured!");
                    return false;
                }

                var sender = new SendSmtpEmailSender(_senderName, _senderEmail);
                var recipient = new SendSmtpEmailTo(toEmail, fullName);
                var subject = "איפוס סיסמה - מערכת ניהול ועד בית";

                _logger.LogInformation($"[EMAIL-SERVICE] Generating email content...");
                var htmlContent = GeneratePasswordResetEmailHtml(resetCode, fullName);
                var plainTextContent = GeneratePasswordResetEmailText(resetCode, fullName);

                _logger.LogInformation($"[EMAIL-SERVICE] HTML content length: {htmlContent?.Length ?? 0}");
                _logger.LogInformation($"[EMAIL-SERVICE] Text content length: {plainTextContent?.Length ?? 0}");

                var sendSmtpEmail = new SendSmtpEmail
                {
                    Sender = sender,
                    To = new List<SendSmtpEmailTo> { recipient },
                    Subject = subject,
                    HtmlContent = htmlContent,
                    TextContent = plainTextContent
                };

                _logger.LogInformation($"[EMAIL-SERVICE] Calling Brevo API to send email...");
                var result = await _emailApi.SendTransacEmailAsync(sendSmtpEmail);

                if (result != null && !string.IsNullOrEmpty(result.MessageId))
                {
                    _logger.LogInformation($"[EMAIL-SERVICE] SUCCESS! Email sent to {toEmail}. MessageId: {result.MessageId}");
                    return true;
                }
                else
                {
                    _logger.LogError($"[EMAIL-SERVICE] FAILED! No message ID returned from Brevo");
                    _logger.LogError($"[EMAIL-SERVICE] Result: {result?.ToString() ?? "null"}");
                    return false;
                }
            }
            catch (ApiException ex)
            {
                _logger.LogError($"[EMAIL-SERVICE] Brevo API Exception!");
                _logger.LogError($"[EMAIL-SERVICE] Status Code: {ex.ErrorCode}");
                _logger.LogError($"[EMAIL-SERVICE] Message: {ex.Message}");
                _logger.LogError($"[EMAIL-SERVICE] Response Content: {ex.ErrorContent}");
                _logger.LogError(ex, $"[EMAIL-SERVICE] Full exception details");
                return false;
            }
            catch (Exception ex)
            {
                _logger.LogError($"[EMAIL-SERVICE] General Exception!");
                _logger.LogError($"[EMAIL-SERVICE] Type: {ex.GetType().Name}");
                _logger.LogError($"[EMAIL-SERVICE] Message: {ex.Message}");
                _logger.LogError(ex, $"[EMAIL-SERVICE] Full exception details");
                return false;
            }
        }

        // Payment confirmation email with month and year support
        public async Task<bool> SendPaymentConfirmationEmailAsync(string toEmail, string referenceNumber,
            string tenantName, decimal amount, string apartmentNumber, string buildingNumber,
            string paymentType, string paymentMethod, DateTime paymentDate,
            string additionalDetails, string cardLastFour, string monthsPaid, int paymentYear)
        {
            try
            {
                _logger.LogInformation($"Attempting to send payment confirmation email to {toEmail} from {_senderEmail}");

                var sender = new SendSmtpEmailSender(_senderName, _senderEmail);
                var recipient = new SendSmtpEmailTo(toEmail, tenantName);
                var subject = "אישור תשלום - ועד בית";

                var htmlContent = GeneratePaymentConfirmationEmailHtml(referenceNumber, tenantName, amount,
                    apartmentNumber, buildingNumber, paymentType, paymentMethod, paymentDate,
                    additionalDetails, cardLastFour, monthsPaid, paymentYear);

                var plainTextContent = GeneratePaymentConfirmationEmailText(referenceNumber, tenantName, amount,
                    apartmentNumber, buildingNumber, paymentType, paymentMethod, paymentDate,
                    additionalDetails, cardLastFour, monthsPaid, paymentYear);

                var sendSmtpEmail = new SendSmtpEmail
                {
                    Sender = sender,
                    To = new List<SendSmtpEmailTo> { recipient },
                    Subject = subject,
                    HtmlContent = htmlContent,
                    TextContent = plainTextContent
                };

                _logger.LogInformation($"Sending payment confirmation email with Brevo API...");
                var result = await _emailApi.SendTransacEmailAsync(sendSmtpEmail);

                if (result != null && !string.IsNullOrEmpty(result.MessageId))
                {
                    _logger.LogInformation($"Payment confirmation email sent successfully to {toEmail}. MessageId: {result.MessageId}");
                    return true;
                }
                else
                {
                    _logger.LogError($"Failed to send payment confirmation email - no message ID returned");
                    return false;
                }
            }
            catch (ApiException ex)
            {
                _logger.LogError(ex, $"Brevo API exception while sending payment confirmation email to {toEmail}. Status: {ex.ErrorCode}, Message: {ex.Message}");
                return false;
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, $"Exception occurred while sending payment confirmation email to {toEmail}");
                return false;
            }
        }

        // Payment reminder email
        public async Task<bool> SendPaymentReminderEmailAsync(string toEmail, string tenantName,
            string apartmentNumber, string buildingNumber, string[] unpaidMonths,
            int monthsUnpaidCount, decimal estimatedAmount)
        {
            try
            {
                _logger.LogInformation($"Attempting to send payment reminder email to {toEmail} from {_senderEmail}");

                var sender = new SendSmtpEmailSender(_senderName, _senderEmail);
                var recipient = new SendSmtpEmailTo(toEmail, tenantName);
                var subject = "תזכורת תשלום - ועד בית";

                var htmlContent = GeneratePaymentReminderEmailHtml(tenantName, apartmentNumber,
                    buildingNumber, unpaidMonths, monthsUnpaidCount, estimatedAmount);

                var plainTextContent = GeneratePaymentReminderEmailText(tenantName, apartmentNumber,
                    buildingNumber, unpaidMonths, monthsUnpaidCount, estimatedAmount);

                var sendSmtpEmail = new SendSmtpEmail
                {
                    Sender = sender,
                    To = new List<SendSmtpEmailTo> { recipient },
                    Subject = subject,
                    HtmlContent = htmlContent,
                    TextContent = plainTextContent
                };

                _logger.LogInformation($"Sending payment reminder email with Brevo API...");
                var result = await _emailApi.SendTransacEmailAsync(sendSmtpEmail);

                if (result != null && !string.IsNullOrEmpty(result.MessageId))
                {
                    _logger.LogInformation($"Payment reminder email sent successfully to {toEmail}. MessageId: {result.MessageId}");
                    return true;
                }
                else
                {
                    _logger.LogError($"Failed to send payment reminder email - no message ID returned");
                    return false;
                }
            }
            catch (ApiException ex)
            {
                _logger.LogError(ex, $"Brevo API exception while sending payment reminder email to {toEmail}. Status: {ex.ErrorCode}, Message: {ex.Message}");
                return false;
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, $"Exception occurred while sending payment reminder email to {toEmail}");
                return false;
            }
        }

        #region Private Helper Methods

        // Helper method to convert HTML to plain text for email compatibility
        private string ConvertHtmlToPlainText(string htmlContent)
        {
            if (string.IsNullOrEmpty(htmlContent))
                return string.Empty;

            try
            {
                // Simple HTML to text conversion
                // Remove HTML tags and decode entities
                string text = htmlContent;

                // Replace common HTML elements with text equivalents
                text = text.Replace("<br>", "\n")
                          .Replace("<br/>", "\n")
                          .Replace("<br />", "\n")
                          .Replace("</p>", "\n\n")
                          .Replace("</div>", "\n")
                          .Replace("</h1>", "\n\n")
                          .Replace("</h2>", "\n\n")
                          .Replace("</h3>", "\n\n")
                          .Replace("</li>", "\n");

                // Remove all HTML tags
                text = Regex.Replace(text, @"<[^>]+>", "");

                // Decode common HTML entities
                text = text.Replace("&amp;", "&")
                          .Replace("&lt;", "<")
                          .Replace("&gt;", ">")
                          .Replace("&quot;", "\"")
                          .Replace("&#39;", "'")
                          .Replace("&nbsp;", " ");

                // Clean up multiple whitespace
                text = Regex.Replace(text, @"\s+", " ");
                text = Regex.Replace(text, @"\n\s+", "\n");
                text = Regex.Replace(text, @"\n{3,}", "\n\n");

                return text.Trim();
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Failed to convert HTML to plain text, returning original");
                return htmlContent;
            }
        }

        #endregion

        #region Email Template Methods

        private static string H(string? value) => System.Net.WebUtility.HtmlEncode(value ?? "");

        private string GenerateVerificationEmailHtml(string verificationCode, string fullName)
        {
            // Values come from users: encode them before they go into the HTML
            verificationCode = H(verificationCode);
            fullName = H(fullName);
            return $@"
            <!DOCTYPE html>
            <html dir=""rtl"" lang=""he"">
            <head>
                <meta charset=""UTF-8"">
                <meta name=""viewport"" content=""width=device-width, initial-scale=1.0"">
                <meta name=""format-detection"" content=""telephone=no"">
                <title>אימות כתובת מייל</title>
                <!--[if mso]>
                <style type=""text/css"">
                    body, table, td {{ font-family: Arial, sans-serif !important; }}
                </style>
                <![endif]-->
                <style>
                    body {{
                        font-family: 'Segoe UI', Tahoma, Geneva, Verdana, Arial, sans-serif;
                        direction: rtl;
                        text-align: right;
                        background-color: #f5f5f5;
                        margin: 0;
                        padding: 0;
                        width: 100% !important;
                        min-width: 100%;
                        -webkit-text-size-adjust: 100%;
                        -ms-text-size-adjust: 100%;
                    }}
                    table {{
                        border-collapse: collapse;
                        mso-table-lspace: 0pt;
                        mso-table-rspace: 0pt;
                    }}
                    .email-wrapper {{
                        width: 100%;
                        background-color: #f5f5f5;
                        padding: 20px 0;
                    }}
                    .email-container {{
                        max-width: 600px;
                        margin: 0 auto;
                        background-color: white;
                        border-radius: 10px;
                        box-shadow: 0 2px 10px rgba(0,0,0,0.1);
                        overflow: hidden;
                    }}
                    .header {{
                        background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
                        color: white;
                        padding: 30px 20px;
                        text-align: center;
                    }}
                    .header h1 {{
                        margin: 0 0 10px 0;
                        font-size: 24px;
                        line-height: 1.2;
                    }}
                    .header p {{
                        margin: 0;
                        font-size: 16px;
                    }}
                    .content {{
                        padding: 30px 20px;
                        direction: rtl;
                        text-align: right;
                    }}
                    .content h2 {{
                        margin: 0 0 15px 0;
                        font-size: 20px;
                        color: #333;
                    }}
                    .content p {{
                        margin: 0 0 15px 0;
                        line-height: 1.6;
                        font-size: 16px;
                        color: #555;
                    }}
                    .code-container {{
                        background-color: #f8f9fa;
                        border: 2px dashed #007bff;
                        border-radius: 8px;
                        padding: 20px;
                        text-align: center;
                        margin: 20px 0;
                    }}
                    .verification-code {{
                        font-size: 28px;
                        font-weight: bold;
                        color: #007bff;
                        letter-spacing: 3px;
                        font-family: 'Courier New', monospace;
                        word-break: break-all;
                    }}
                    .footer {{
                        background-color: #f8f9fa;
                        padding: 20px;
                        text-align: center;
                        color: #6c757d;
                        font-size: 14px;
                        line-height: 1.4;
                    }}
                    .footer p {{
                        margin: 0 0 5px 0;
                    }}
                    ul {{
                        padding-right: 20px;
                        margin: 15px 0;
                    }}
                    li {{
                        margin-bottom: 8px;
                        line-height: 1.5;
                    }}
                    
                    /* Mobile Styles */
                    @media only screen and (max-width: 600px) {{
                        .email-wrapper {{
                            padding: 10px 0 !important;
                        }}
                        .email-container {{
                            width: 100% !important;
                            max-width: 100% !important;
                            margin: 0 10px !important;
                            border-radius: 5px !important;
                        }}
                        .header {{
                            padding: 20px 15px !important;
                        }}
                        .header h1 {{
                            font-size: 20px !important;
                            line-height: 1.3 !important;
                        }}
                        .header p {{
                            font-size: 14px !important;
                        }}
                        .content {{
                            padding: 20px 15px !important;
                        }}
                        .content h2 {{
                            font-size: 18px !important;
                        }}
                        .content p {{
                            font-size: 15px !important;
                        }}
                        .code-container {{
                            padding: 15px 10px !important;
                            margin: 15px 0 !important;
                        }}
                        .verification-code {{
                            font-size: 24px !important;
                            letter-spacing: 2px !important;
                        }}
                        .footer {{
                            padding: 15px 10px !important;
                            font-size: 13px !important;
                        }}
                        ul {{
                            padding-right: 15px !important;
                        }}
                        li {{
                            font-size: 14px !important;
                        }}
                    }}
                    
                    @media only screen and (max-width: 480px) {{
                        .verification-code {{
                            font-size: 20px !important;
                            letter-spacing: 1px !important;
                        }}
                        .content h2 {{
                            font-size: 16px !important;
                        }}
                        .content p {{
                            font-size: 14px !important;
                        }}
                    }}
                </style>
            </head>
            <body>
                <table role=""presentation"" cellpadding=""0"" cellspacing=""0"" border=""0"" width=""100%"" class=""email-wrapper"">
                    <tr>
                        <td align=""center"">
                            <table role=""presentation"" cellpadding=""0"" cellspacing=""0"" border=""0"" class=""email-container"" style=""width: 600px;"">
                                <tr>
                                    <td class=""header"">
                                        <h1>ברוך הבא למערכת ניהול ועד בית!</h1>
                                        <p>אימות כתובת מייל</p>
                                    </td>
                                </tr>
                                <tr>
                                    <td class=""content"">
                                        <h2>שלום {fullName},</h2>
                                        <p>תודה על הרשמתך למערכת ניהול ועד בית. כדי להשלים את תהליך ההרשמה, אנא אמת את כתובת המייל שלך.</p>
                                        
                                        <div class=""code-container"">
                                            <p>קוד האימות שלך הוא:</p>
                                            <div class=""verification-code"">{verificationCode}</div>
                                        </div>
                                        
                                        <p><strong>הוראות:</strong></p>
                                        <ul>
                                            <li>הזן את קוד האימות בדף ההרשמה</li>
                                            <li>הקוד תקף למשך 15 דקות</li>
                                            <li>אל תשתף את הקוד עם אחרים</li>
                                        </ul>
                                        
                                        <p>אם לא ביקשת להירשם למערכת שלנו, אנא התעלם ממייל זה.</p>
                                    </td>
                                </tr>
                                <tr>
                                    <td class=""footer"">
                                        <p>© 2025 מערכת ניהול ועד בית - כל הזכויות שמורות</p>
                                        <p>מייל זה נשלח אוטומטית, אנא אל תשיב עליו</p>
                                    </td>
                                </tr>
                            </table>
                        </td>
                    </tr>
                </table>
            </body>
            </html>";
        }

        private string GenerateVerificationEmailText(string verificationCode, string fullName)
        {
            return $@"
            שלום {fullName},

            תודה על הרשמתך למערכת ניהול ועד בית.
            
            קוד האימות שלך הוא: {verificationCode}
            
            אנא הזן את הקוד בדף ההרשמה כדי להשלים את התהליך.
            הקוד תקף למשך 15 דקות.
            
            אם לא ביקשת להירשם למערכת שלנו, אנא התעלם ממייל זה.
            
            © 2025 מערכת ניהול ועד בית";
        }

        private string GeneratePasswordResetEmailHtml(string resetCode, string fullName)
        {
            // Values come from users: encode them before they go into the HTML
            resetCode = H(resetCode);
            fullName = H(fullName);
            return $@"
            <!DOCTYPE html>
            <html dir=""rtl"" lang=""he"">
            <head>
                <meta charset=""UTF-8"">
                <meta name=""viewport"" content=""width=device-width, initial-scale=1.0"">
                <meta name=""format-detection"" content=""telephone=no"">
                <title>איפוס סיסמה</title>
                <!--[if mso]>
                <style type=""text/css"">
                    body, table, td {{ font-family: Arial, sans-serif !important; }}
                </style>
                <![endif]-->
                <style>
                    body {{
                        font-family: 'Segoe UI', Tahoma, Geneva, Verdana, Arial, sans-serif;
                        direction: rtl;
                        text-align: right;
                        background-color: #f5f5f5;
                        margin: 0;
                        padding: 0;
                        width: 100% !important;
                        min-width: 100%;
                        -webkit-text-size-adjust: 100%;
                        -ms-text-size-adjust: 100%;
                    }}
                    table {{
                        border-collapse: collapse;
                        mso-table-lspace: 0pt;
                        mso-table-rspace: 0pt;
                    }}
                    .email-wrapper {{
                        width: 100%;
                        background-color: #f5f5f5;
                        padding: 20px 0;
                    }}
                    .email-container {{
                        max-width: 600px;
                        margin: 0 auto;
                        background-color: white;
                        border-radius: 10px;
                        box-shadow: 0 2px 10px rgba(0,0,0,0.1);
                        overflow: hidden;
                    }}
                    .header {{
                        background: linear-gradient(135deg, #ff6b6b 0%, #ee5a24 100%);
                        color: white;
                        padding: 30px 20px;
                        text-align: center;
                    }}
                    .header h1 {{
                        margin: 0 0 10px 0;
                        font-size: 24px;
                        line-height: 1.2;
                    }}
                    .header p {{
                        margin: 0;
                        font-size: 16px;
                    }}
                    .content {{
                        padding: 30px 20px;
                        direction: rtl;
                        text-align: right;
                    }}
                    .content h2 {{
                        margin: 0 0 15px 0;
                        font-size: 20px;
                        color: #333;
                    }}
                    .content p {{
                        margin: 0 0 15px 0;
                        line-height: 1.6;
                        font-size: 16px;
                        color: #555;
                    }}
                    .code-container {{
                        background-color: #fff5f5;
                        border: 2px dashed #ff6b6b;
                        border-radius: 8px;
                        padding: 20px;
                        text-align: center;
                        margin: 20px 0;
                    }}
                    .reset-code {{
                        font-size: 28px;
                        font-weight: bold;
                        color: #ff6b6b;
                        letter-spacing: 3px;
                        font-family: 'Courier New', monospace;
                        word-break: break-all;
                    }}
                    .footer {{
                        background-color: #f8f9fa;
                        padding: 20px;
                        text-align: center;
                        color: #6c757d;
                        font-size: 14px;
                        line-height: 1.4;
                    }}
                    .footer p {{
                        margin: 0 0 5px 0;
                    }}
                    .warning {{
                        background-color: #fff3cd;
                        border: 1px solid #ffeaa7;
                        border-radius: 5px;
                        padding: 15px;
                        margin: 15px 0;
                        color: #856404;
                    }}
                    .warning ul {{
                        margin: 10px 0 0 0;
                        padding-right: 20px;
                    }}
                    .warning li {{
                        margin-bottom: 8px;
                        line-height: 1.5;
                    }}
                    
                    /* Mobile Styles */
                    @media only screen and (max-width: 600px) {{
                        .email-wrapper {{
                            padding: 10px 0 !important;
                        }}
                        .email-container {{
                            width: 100% !important;
                            max-width: 100% !important;
                            margin: 0 10px !important;
                            border-radius: 5px !important;
                        }}
                        .header {{
                            padding: 20px 15px !important;
                        }}
                        .header h1 {{
                            font-size: 20px !important;
                            line-height: 1.3 !important;
                        }}
                        .header p {{
                            font-size: 14px !important;
                        }}
                        .content {{
                            padding: 20px 15px !important;
                        }}
                        .content h2 {{
                            font-size: 18px !important;
                        }}
                        .content p {{
                            font-size: 15px !important;
                        }}
                        .code-container {{
                            padding: 15px 10px !important;
                            margin: 15px 0 !important;
                        }}
                        .reset-code {{
                            font-size: 24px !important;
                            letter-spacing: 2px !important;
                        }}
                        .warning {{
                            padding: 12px !important;
                            margin: 12px 0 !important;
                            font-size: 14px !important;
                        }}
                        .warning ul {{
                            padding-right: 15px !important;
                        }}
                        .warning li {{
                            font-size: 13px !important;
                        }}
                        .footer {{
                            padding: 15px 10px !important;
                            font-size: 13px !important;
                        }}
                    }}
                    
                    @media only screen and (max-width: 480px) {{
                        .reset-code {{
                            font-size: 20px !important;
                            letter-spacing: 1px !important;
                        }}
                        .content h2 {{
                            font-size: 16px !important;
                        }}
                        .content p {{
                            font-size: 14px !important;
                        }}
                    }}
                </style>
            </head>
            <body>
                <table role=""presentation"" cellpadding=""0"" cellspacing=""0"" border=""0"" width=""100%"" class=""email-wrapper"">
                    <tr>
                        <td align=""center"">
                            <table role=""presentation"" cellpadding=""0"" cellspacing=""0"" border=""0"" class=""email-container"" style=""width: 600px;"">
                                <tr>
                                    <td class=""header"">
                                        <h1>איפוס סיסמה</h1>
                                        <p>מערכת ניהול ועד בית</p>
                                    </td>
                                </tr>
                                <tr>
                                    <td class=""content"">
                                        <h2>שלום {fullName},</h2>
                                        <p>קיבלנו בקשה לאיפוס הסיסמה עבור החשבון שלך במערכת ניהול ועד בית.</p>
                                        
                                        <div class=""code-container"">
                                            <p>קוד איפוס הסיסמה שלך הוא:</p>
                                            <div class=""reset-code"">{resetCode}</div>
                                        </div>
                                        
                                        <div class=""warning"">
                                            <strong>חשוב:</strong>
                                            <ul>
                                                <li>הקוד תקף למשך 30 דקות בלבד</li>
                                                <li>אל תשתף את הקוד עם אחרים</li>
                                                <li>השתמש בקוד רק באתר הרשמי שלנו</li>
                                            </ul>
                                        </div>
                                        
                                        <p>אם לא ביקשת לאפס את הסיסמה שלך, אנא התעלם ממייל זה וחשבונך יישאר מוגן.</p>
                                    </td>
                                </tr>
                                <tr>
                                    <td class=""footer"">
                                        <p>© 2025 מערכת ניהול ועד בית - כל הזכויות שמורות</p>
                                        <p>מייל זה נשלח אוטומטית, אנא אל תשיב עליו</p>
                                    </td>
                                </tr>
                            </table>
                        </td>
                    </tr>
                </table>
            </body>
            </html>";
        }

        private string GeneratePasswordResetEmailText(string resetCode, string fullName)
        {
            return $@"
            שלום {fullName},

            קיבלנו בקשה לאיפוס הסיסמה עבור החשבון שלך במערכת ניהול ועד בית.
            
            קוד איפוס הסיסמה שלך הוא: {resetCode}
            
            הקוד תקף למשך 30 דקות בלבד.
            אל תשתף את הקוד עם אחרים.
            
            אם לא ביקשת לאפס את הסיסמה שלך, אנא התעלם ממייל זה.
            
            © 2025 מערכת ניהול ועד בית";
        }

        // Payment confirmation email HTML template with month support
        private string GeneratePaymentConfirmationEmailHtml(string referenceNumber, string tenantName,
     decimal amount, string apartmentNumber, string buildingNumber, string paymentType,
     string paymentMethod, DateTime paymentDate, string additionalDetails, string cardLastFour,
     string monthsPaid, int paymentYear)
        {
            // Values come from users: encode them before they go into the HTML
            referenceNumber = H(referenceNumber);
            tenantName = H(tenantName);
            apartmentNumber = H(apartmentNumber);
            buildingNumber = H(buildingNumber);
            paymentType = H(paymentType);
            paymentMethod = H(paymentMethod);
            additionalDetails = H(additionalDetails);
            cardLastFour = H(cardLastFour);
            monthsPaid = H(monthsPaid);
            // Build conditional parts first
            var buildingPart = !string.IsNullOrEmpty(buildingNumber) ? $", בניין {buildingNumber}" : "";
            var cardPart = !string.IsNullOrEmpty(cardLastFour) ?
                $@"<tr>
        <td style=""padding: 12px 8px; border-bottom: 1px solid #e5e7eb; text-align: right; font-weight: bold; color: #374151; font-size: 14px;"">כרטיס:</td>
        <td style=""padding: 12px 8px; border-bottom: 1px solid #e5e7eb; text-align: left; color: #6b7280; font-size: 14px;"">**** **** **** {cardLastFour}</td>
    </tr>" : "";
            var additionalDetailsPart = !string.IsNullOrEmpty(additionalDetails) ?
                $@"<tr>
        <td style=""padding: 12px 8px; border-bottom: 1px solid #e5e7eb; text-align: right; font-weight: bold; color: #374151; font-size: 14px;"">פרטים נוספים:</td>
        <td style=""padding: 12px 8px; border-bottom: 1px solid #e5e7eb; text-align: left; color: #6b7280; font-size: 14px;"">{additionalDetails}</td>
    </tr>" : "";

            // Format the payment period display
            var paymentPeriod = !string.IsNullOrEmpty(monthsPaid) ? $"{monthsPaid} {paymentYear}" : paymentYear.ToString();

            return $@"<!DOCTYPE html>
<html dir=""rtl"" lang=""he"">
<head>
    <meta charset=""UTF-8"">
    <meta name=""viewport"" content=""width=device-width, initial-scale=1.0"">
    <meta name=""format-detection"" content=""telephone=no"">
    <title>אישור תשלום</title>
    <!--[if mso]>
    <style type=""text/css"">
        body, table, td {{ font-family: Arial, sans-serif !important; }}
    </style>
    <![endif]-->
    <style>
        body {{
            font-family: 'Segoe UI', Tahoma, Geneva, Verdana, Arial, sans-serif;
            direction: rtl !important;
            text-align: right !important;
            background-color: #f5f5f5;
            margin: 0;
            padding: 0;
            width: 100% !important;
            min-width: 100%;
            -webkit-text-size-adjust: 100%;
            -ms-text-size-adjust: 100%;
        }}
        table {{
            border-collapse: collapse;
            mso-table-lspace: 0pt;
            mso-table-rspace: 0pt;
        }}
        .email-wrapper {{
            width: 100%;
            background-color: #f5f5f5;
            padding: 20px 0;
        }}
        .email-container {{
            max-width: 600px;
            margin: 0 auto;
            background-color: white;
            border-radius: 10px;
            box-shadow: 0 2px 10px rgba(0,0,0,0.1);
            overflow: hidden;
        }}
        .header {{
            background: linear-gradient(135deg, #10b981 0%, #059669 100%);
            color: white;
            padding: 30px 20px;
            text-align: center;
        }}
        .checkmark {{
            color: #ffffff;
            font-size: 36px;
            font-weight: bold;
            margin-bottom: 15px;
        }}
        .header h1 {{
            margin: 0 0 10px 0;
            font-size: 24px;
            line-height: 1.2;
            color: white;
        }}
        .header p {{
            margin: 0;
            font-size: 16px;
            color: white;
        }}
        .content {{
            padding: 30px 20px;
            direction: rtl;
            text-align: right;
        }}
        .content h2 {{
            margin: 0 0 15px 0;
            font-size: 20px;
            color: #333;
        }}
        .content p {{
            margin: 0 0 15px 0;
            line-height: 1.6;
            font-size: 16px;
            color: #555;
            text-align: right;
        }}
        .success-badge {{
            background-color: #ecfdf5;
            border: 2px solid #10b981;
            border-radius: 8px;
            padding: 20px;
            text-align: center;
            margin: 20px 0;
        }}
        .reference-number {{
            font-size: 20px;
            font-weight: bold;
            color: #059669;
            font-family: 'Courier New', monospace;
            letter-spacing: 1px;
            margin-top: 10px;
            word-break: break-all;
        }}
        .payment-details {{
            background-color: #f8f9fa;
            border-radius: 8px;
            padding: 20px;
            margin: 20px 0;
        }}
        .payment-details h3 {{
            margin-top: 0;
            margin-bottom: 15px;
            color: #374151;
            border-bottom: 2px solid #10b981;
            padding-bottom: 10px;
            text-align: right;
            font-size: 18px;
        }}
        .details-table {{
            width: 100%;
            border-collapse: collapse;
            direction: rtl;
        }}
        .details-table td {{
            padding: 12px 8px;
            border-bottom: 1px solid #e5e7eb;
            vertical-align: top;
            font-size: 14px;
        }}
        .details-table tr:last-child td {{
            border-bottom: none;
        }}
        .detail-label {{
            font-weight: bold;
            color: #374151;
            text-align: right;
            width: 40%;
        }}
        .detail-value {{
            color: #6b7280;
            text-align: left;
            width: 60%;
        }}
        .amount {{
            color: #059669 !important;
            font-weight: bold;
            font-size: 16px;
        }}
        .payment-period {{
            color: #059669 !important;
            font-weight: bold;
            font-size: 14px;
        }}
        .footer {{
            background-color: #f8f9fa;
            padding: 20px;
            text-align: center;
            color: #6c757d;
            font-size: 14px;
            line-height: 1.4;
        }}
        .footer p {{
            margin: 0 0 5px 0;
        }}
        .important-notes {{
            background-color: #fff3cd;
            border: 1px solid #ffeaa7;
            border-radius: 8px;
            padding: 20px;
            margin: 20px 0;
            direction: rtl;
            text-align: right;
        }}
        .important-notes ul {{
            margin: 0;
            padding-right: 20px;
            list-style-type: disc;
        }}
        .important-notes li {{
            margin-bottom: 8px;
            text-align: right;
            line-height: 1.5;
        }}
        .ltr {{
            direction: ltr !important;
            text-align: left !important;
        }}
        
        /* Mobile Styles */
        @media only screen and (max-width: 600px) {{
            .email-wrapper {{
                padding: 10px 0 !important;
            }}
            .email-container {{
                width: 100% !important;
                max-width: 100% !important;
                margin: 0 10px !important;
                border-radius: 5px !important;
            }}
            .header {{
                padding: 20px 15px !important;
            }}
            .checkmark {{
                font-size: 28px !important;
                margin-bottom: 10px !important;
            }}
            .header h1 {{
                font-size: 20px !important;
                line-height: 1.3 !important;
            }}
            .header p {{
                font-size: 14px !important;
            }}
            .content {{
                padding: 20px 15px !important;
            }}
            .content h2 {{
                font-size: 18px !important;
            }}
            .content p {{
                font-size: 15px !important;
            }}
            .success-badge {{
                padding: 15px 10px !important;
                margin: 15px 0 !important;
            }}
            .reference-number {{
                font-size: 16px !important;
                letter-spacing: 0.5px !important;
            }}
            .payment-details {{
                padding: 15px !important;
                margin: 15px 0 !important;
            }}
            .payment-details h3 {{
                font-size: 16px !important;
                margin-bottom: 12px !important;
            }}
            .details-table td {{
                padding: 10px 5px !important;
                font-size: 13px !important;
            }}
            .detail-label {{
                width: 45% !important;
            }}
            .detail-value {{
                width: 55% !important;
            }}
            .amount {{
                font-size: 14px !important;
            }}
            .payment-period {{
                font-size: 13px !important;
            }}
            .important-notes {{
                padding: 15px !important;
                margin: 15px 0 !important;
                font-size: 14px !important;
            }}
            .important-notes ul {{
                padding-right: 15px !important;
            }}
            .important-notes li {{
                font-size: 13px !important;
                margin-bottom: 6px !important;
            }}
            .footer {{
                padding: 15px 10px !important;
                font-size: 13px !important;
            }}
        }}
        
        @media only screen and (max-width: 480px) {{
            .details-table {{
                font-size: 12px !important;
            }}
            .details-table td {{
                padding: 8px 3px !important;
                font-size: 12px !important;
            }}
            .reference-number {{
                font-size: 14px !important;
            }}
            .content h2 {{
                font-size: 16px !important;
            }}
            .content p {{
                font-size: 14px !important;
            }}
        }}
    </style>
</head>
<body dir=""rtl"">
    <table role=""presentation"" cellpadding=""0"" cellspacing=""0"" border=""0"" width=""100%"" class=""email-wrapper"">
        <tr>
            <td align=""center"">
                <table role=""presentation"" cellpadding=""0"" cellspacing=""0"" border=""0"" class=""email-container"" style=""width: 600px;"">
                    <tr>
                        <td class=""header"">
                            <div class=""checkmark"">✓</div>
                            <h1>התשלום בוצע בהצלחה!</h1>
                            <p>קבלה על {(paymentType?.Contains("חד פעמי") == true ? "תשלום חד פעמי" : "תשלום לועד בית")}</p>
                        </td>
                    </tr>
                    <tr>
                        <td class=""content"">
                            <h2>שלום {tenantName},</h2>
                            <p>תודה על התשלום! קבלה זו משמשת כאישור על ביצוע התשלום במערכת ניהול ועד בית.</p>
                            
                            <div class=""success-badge"">
                                <p><strong>מספר אסמכתא:</strong></p>
                                <div class=""reference-number"">{referenceNumber}</div>
                            </div>
                            
                            <div class=""payment-details"">
                                <h3>פרטי התשלום:</h3>
                                <table class=""details-table"" role=""presentation"" cellpadding=""0"" cellspacing=""0"" border=""0"">
                                    <tr>
                                        <td class=""detail-label"">דירה:</td>
                                        <td class=""detail-value"">{apartmentNumber}{buildingPart}</td>
                                    </tr>
                                    <tr>
                                        <td class=""detail-label"">תקופת תשלום:</td>
                                        <td class=""detail-value payment-period"">{paymentPeriod}</td>
                                    </tr>
                                    <tr>
                                        <td class=""detail-label"">סכום:</td>
                                        <td class=""detail-value amount"">₪{amount:N2}</td>
                                    </tr>
                                    <tr>
                                        <td class=""detail-label"">סוג תשלום:</td>
                                        <td class=""detail-value"">{paymentType ?? "תשלום ועד בית"}</td>
                                    </tr>
                                    <tr>
                                        <td class=""detail-label"">אמצעי תשלום:</td>
                                        <td class=""detail-value"">{paymentMethod}</td>
                                    </tr>
                                    {cardPart}
                                    <tr>
                                        <td class=""detail-label"">תאריך ושעה:</td>
                                        <td class=""detail-value ltr"">{paymentDate:dd/MM/yyyy HH:mm}</td>
                                    </tr>
                                    {additionalDetailsPart}
                                </table>
                            </div>
                            
                            <p><strong>הערות חשובות:</strong></p>
                            <div class=""important-notes"">
                                <ul>
                                    <li>שמור קבלה זו לרישומיך</li>
                                    <li>במקרה של שאלות, פנה אלינו עם מספר האסמכתא</li>
                                    <li>התשלום יעובד תוך 1-2 ימי עסקים</li>
                                    <li>התשלום מכסה את התקופה: {paymentPeriod}</li>
                                </ul>
                            </div>
                        </td>
                    </tr>
                    <tr>
                        <td class=""footer"">
                            <p>© 2025 מערכת ניהול ועד בית - כל הזכויות שמורות</p>
                            <p>מייל זה נשלח אוטומטית, אנא אל תשיב עליו</p>
                        </td>
                    </tr>
                </table>
            </td>
        </tr>
    </table>
</body>
</html>";
        }

        // Payment confirmation email text template with month support
        private string GeneratePaymentConfirmationEmailText(string referenceNumber, string tenantName,
            decimal amount, string apartmentNumber, string buildingNumber, string paymentType,
            string paymentMethod, DateTime paymentDate, string additionalDetails, string cardLastFour,
            string monthsPaid, int paymentYear)
        {
            // Format the payment period display
            var paymentPeriod = !string.IsNullOrEmpty(monthsPaid) ? $"{monthsPaid} {paymentYear}" : paymentYear.ToString();

            return $@"
            שלום {tenantName},

            התשלום שלך בוצע בהצלחה!

            פרטי התשלום:
            מספר אסמכתא: {referenceNumber}
            דירה: {apartmentNumber}{(!string.IsNullOrEmpty(buildingNumber) ? $", בניין {buildingNumber}" : "")}
            תקופת תשלום: {paymentPeriod}
            סכום: ₪{amount:N2}
            סוג תשלום: {paymentType ?? "תשלום ועד בית"}
            אמצעי תשלום: {paymentMethod}
            {(!string.IsNullOrEmpty(cardLastFour) ? $"כרטיס: **** **** **** {cardLastFour}" : "")}
            תאריך ושעה: {paymentDate:dd/MM/yyyy HH:mm}
            {(!string.IsNullOrEmpty(additionalDetails) ? $"פרטים נוספים: {additionalDetails}" : "")}

            הערות חשובות:
            - שמור קבלה זו לרישומיך
            - במקרה של שאלות, פנה אלינו עם מספר האסמכתא
            - התשלום יעובד תוך 1-2 ימי עסקים
            - התשלום מכסה את התקופה: {paymentPeriod}

            תודה על התשלום!

            © 2025 מערכת ניהול ועד בית";
        }

        // Payment reminder email HTML template
        private string GeneratePaymentReminderEmailHtml(string tenantName, string apartmentNumber,
     string buildingNumber, string[] unpaidMonths, int monthsUnpaidCount, decimal estimatedAmount)
        {
            // Values come from users: encode them before they go into the HTML
            tenantName = H(tenantName);
            apartmentNumber = H(apartmentNumber);
            buildingNumber = H(buildingNumber);
            unpaidMonths = unpaidMonths?.Select(H).ToArray();
            var buildingPart = !string.IsNullOrEmpty(buildingNumber) ? $", בניין {buildingNumber}" : "";
            var unpaidMonthsList = unpaidMonths != null && unpaidMonths.Length > 0
                ? string.Join("</li><li style=\"margin-bottom: 5px; list-style-type: disc;\">", unpaidMonths)
                : "לא זמין";

            return $@"<!DOCTYPE html>
<html dir=""rtl"" lang=""he"">
<head>
    <meta charset=""UTF-8"">
    <meta name=""viewport"" content=""width=device-width, initial-scale=1.0"">
    <meta name=""format-detection"" content=""telephone=no"">
    <title>תזכורת תשלום</title>
    <!--[if mso]>
    <style type=""text/css"">
        body, table, td {{ font-family: Arial, sans-serif !important; }}
    </style>
    <![endif]-->
    <style>
        body {{
            margin: 0;
            padding: 0;
            font-family: Arial, sans-serif;
            background-color: #f5f5f5;
            direction: rtl;
            -webkit-text-size-adjust: 100%;
            -ms-text-size-adjust: 100%;
        }}
        table {{
            border-collapse: collapse;
            mso-table-lspace: 0pt;
            mso-table-rspace: 0pt;
        }}
        .email-wrapper {{
            width: 100%;
            background-color: #f5f5f5;
            padding: 20px 0;
        }}
        .email-container {{
            max-width: 600px;
            background-color: #ffffff;
            border-radius: 8px;
            margin: 0 auto;
            overflow: hidden;
        }}
        .header {{
            background-color: #f59e0b;
            color: #ffffff;
            padding: 30px 20px;
            text-align: center;
        }}
        .warning-icon {{
            font-size: 28px;
            margin-bottom: 10px;
        }}
        .header h1 {{
            margin: 0;
            font-size: 24px;
            font-weight: bold;
            color: #ffffff;
            line-height: 1.2;
        }}
        .header p {{
            margin: 10px 0 0 0;
            font-size: 16px;
            color: #ffffff;
        }}
        .content {{
            padding: 30px 20px;
            direction: rtl;
            text-align: right;
        }}
        .content h2 {{
            margin: 0 0 15px 0;
            color: #333333;
            font-size: 20px;
        }}
        .content p {{
            margin: 0 0 20px 0;
            line-height: 1.6;
            color: #555555;
            font-size: 16px;
        }}
        .amount-badge {{
            background-color: #fef3c7;
            border: 2px solid #f59e0b;
            border-radius: 8px;
            padding: 20px;
            text-align: center;
            margin: 20px 0;
        }}
        .amount-badge p {{
            margin: 0 0 10px 0;
            font-weight: bold;
            color: #333333;
            font-size: 16px;
        }}
        .amount {{
            font-size: 20px;
            font-weight: bold;
            color: #d97706;
            margin: 10px 0;
        }}
        .months-count {{
            margin: 10px 0 0 0;
            font-size: 14px;
            color: #666666;
        }}
        .details-section {{
            margin: 20px 0;
            background-color: #f8f9fa;
            border-radius: 8px;
            padding: 20px;
        }}
        .details-section h3 {{
            margin: 0 0 15px 0;
            color: #374151;
            font-size: 18px;
            border-bottom: 2px solid #f59e0b;
            padding-bottom: 10px;
            text-align: right;
        }}
        .details-table {{
            width: 100%;
            border-collapse: collapse;
            direction: rtl;
        }}
        .details-table td {{
            font-weight: bold;
            color: #374151;
            text-align: right;
            width: 40%;
            border-bottom: 1px solid #e5e7eb;
            padding: 12px 8px;
            font-size: 14px;
        }}
        .details-table td:nth-child(2) {{
            color: #6b7280;
            text-align: left;
            width: 60%;
            font-weight: normal;
        }}
        .details-table tr:last-child td {{
            border-bottom: none;
        }}
        .unpaid-months {{
            margin: 20px 0;
        }}
        .unpaid-months-box {{
            background-color: #fef2f2;
            border: 1px solid #fca5a5;
            border-radius: 8px;
            padding: 15px;
        }}
        .unpaid-months h4 {{
            color: #dc2626;
            margin: 0 0 10px 0;
            font-size: 16px;
        }}
        .unpaid-months ul {{
            margin: 0;
            padding-right: 20px;
            color: #7f1d1d;
        }}
        .unpaid-months li {{
            margin-bottom: 5px;
            list-style-type: disc;
        }}
        .important-notes {{
            background-color: #dbeafe;
            border: 1px solid #93c5fd;
            border-radius: 8px;
            padding: 20px;
            margin: 10px 0 20px 0;
            direction: rtl;
            text-align: right;
        }}
        .important-notes ul {{
            margin: 0;
            padding-right: 20px;
            color: #333333;
        }}
        .important-notes li {{
            margin-bottom: 8px;
            list-style-type: disc;
            line-height: 1.5;
        }}
        .footer {{
            background-color: #f8f9fa;
            padding: 20px;
            text-align: center;
            color: #6c757d;
            font-size: 14px;
            line-height: 1.4;
        }}
        .footer p {{
            margin: 0 0 5px 0;
        }}
        
        /* Mobile Styles */
        @media only screen and (max-width: 600px) {{
            .email-wrapper {{
                padding: 10px 0 !important;
            }}
            .email-container {{
                width: 100% !important;
                max-width: 100% !important;
                margin: 0 10px !important;
                border-radius: 5px !important;
            }}
            .header {{
                padding: 20px 15px !important;
            }}
            .warning-icon {{
                font-size: 24px !important;
                margin-bottom: 8px !important;
            }}
            .header h1 {{
                font-size: 20px !important;
                line-height: 1.3 !important;
            }}
            .header p {{
                font-size: 14px !important;
            }}
            .content {{
                padding: 20px 15px !important;
            }}
            .content h2 {{
                font-size: 18px !important;
            }}
            .content p {{
                font-size: 15px !important;
            }}
            .amount-badge {{
                padding: 15px 10px !important;
                margin: 15px 0 !important;
            }}
            .amount {{
                font-size: 18px !important;
            }}
            .details-section {{
                padding: 15px !important;
                margin: 15px 0 !important;
            }}
            .details-section h3 {{
                font-size: 16px !important;
                margin-bottom: 12px !important;
            }}
            .details-table td {{
                padding: 10px 5px !important;
                font-size: 13px !important;
            }}
            .unpaid-months-box {{
                padding: 12px !important;
            }}
            .unpaid-months h4 {{
                font-size: 14px !important;
            }}
            .unpaid-months ul {{
                padding-right: 15px !important;
            }}
            .unpaid-months li {{
                font-size: 13px !important;
            }}
            .important-notes {{
                padding: 15px !important;
                margin: 8px 0 15px 0 !important;
            }}
            .important-notes ul {{
                padding-right: 15px !important;
            }}
            .important-notes li {{
                font-size: 14px !important;
                margin-bottom: 6px !important;
            }}
            .footer {{
                padding: 15px 10px !important;
                font-size: 13px !important;
            }}
        }}
        
        @media only screen and (max-width: 480px) {{
            .details-table td {{
                padding: 8px 3px !important;
                font-size: 12px !important;
            }}
            .amount {{
                font-size: 16px !important;
            }}
            .content h2 {{
                font-size: 16px !important;
            }}
            .content p {{
                font-size: 14px !important;
            }}
        }}
    </style>
</head>
<body>
    <table role=""presentation"" cellpadding=""0"" cellspacing=""0"" border=""0"" width=""100%"" class=""email-wrapper"">
        <tr>
            <td align=""center"">
                <table role=""presentation"" cellpadding=""0"" cellspacing=""0"" border=""0"" class=""email-container"" style=""width: 600px;"">
                    <tr>
                        <td class=""header"">
                            <div class=""warning-icon"">⚠️</div>
                            <h1>תזכורת תשלום</h1>
                            <p>מערכת ניהול ועד בית</p>
                        </td>
                    </tr>
                    <tr>
                        <td class=""content"">
                            <h2>שלום {tenantName},</h2>
                            <p>זוהי תזכורת ידידותית בדבר תשלומי ועד בית שטרם שולמו עבור דירתך.</p>
                            
                            <table role=""presentation"" cellpadding=""0"" cellspacing=""0"" border=""0"" width=""100%"" class=""amount-badge"">
                                <tr>
                                    <td>
                                        <p>סכום לתשלום משוער:</p>
                                        <div class=""amount"">₪{estimatedAmount:N2}</div>
                                        <p class=""months-count"">({monthsUnpaidCount} חודשים לא שולמו)</p>
                                    </td>
                                </tr>
                            </table>
                            
                            <table role=""presentation"" cellpadding=""0"" cellspacing=""0"" border=""0"" width=""100%"" class=""details-section"">
                                <tr>
                                    <td>
                                        <h3>פרטי הדירה:</h3>
                                        
                                        <table role=""presentation"" cellpadding=""0"" cellspacing=""0"" border=""0"" width=""100%"" class=""details-table"">
                                            <tr>
                                                <td>דירה:</td>
                                                <td>{apartmentNumber}{buildingPart}</td>
                                            </tr>
                                            <tr>
                                                <td>שם הדייר:</td>
                                                <td>{tenantName}</td>
                                            </tr>
                                            <tr>
                                                <td>מספר חודשים לא שולמו:</td>
                                                <td>{monthsUnpaidCount}</td>
                                            </tr>
                                        </table>
                                    </td>
                                </tr>
                            </table>
                            
                            {(unpaidMonths != null && unpaidMonths.Length > 0 ? $@"
                            <div class=""unpaid-months"">
                                <table role=""presentation"" cellpadding=""0"" cellspacing=""0"" border=""0"" width=""100%"" class=""unpaid-months-box"">
                                    <tr>
                                        <td>
                                            <h4>חודשים שלא שולמו:</h4>
                                            <ul>
                                                <li style=""margin-bottom: 5px; list-style-type: disc;"">{unpaidMonthsList}</li>
                                            </ul>
                                        </td>
                                    </tr>
                                </table>
                            </div>" : "")}
                            
                            <p style=""margin: 20px 0 10px 0; font-weight: bold; color: #333333; font-size: 16px;"">הערות חשובות:</p>
                            
                            <table role=""presentation"" cellpadding=""0"" cellspacing=""0"" border=""0"" width=""100%"" class=""important-notes"">
                                <tr>
                                    <td>
                                        <ul>
                                            <li>אנא צור קשר עם ועד הבית לביצוע התשלום</li>
                                            <li>במקרה של טעות או שאלות, אנא פנה אלינו בהקדם</li>
                                            <li>ניתן לשלם באמצעות המערכת המקוונת או בדרכים אחרות שיוסכמו</li>
                                            <li>תשלום מהיר יסייע בתחזוקה השוטפת של הבניין</li>
                                        </ul>
                                    </td>
                                </tr>
                            </table>
                            
                            <p>תודה על שיתוף הפעולה וההבנה.</p>
                        </td>
                    </tr>
                    <tr>
                        <td class=""footer"">
                            <p>© 2025 מערכת ניהול ועד בית - כל הזכויות שמורות</p>
                            <p>מייל זה נשלח אוטומטית, אנא אל תשיב עליו</p>
                        </td>
                    </tr>
                </table>
            </td>
        </tr>
    </table>
</body>
</html>";
        }

        // Enhanced text version for better compatibility
        private string GeneratePaymentReminderEmailText(string tenantName, string apartmentNumber,
            string buildingNumber, string[] unpaidMonths, int monthsUnpaidCount, decimal estimatedAmount)
        {
            var buildingPart = !string.IsNullOrEmpty(buildingNumber) ? $", בניין {buildingNumber}" : "";
            var unpaidMonthsList = unpaidMonths != null && unpaidMonths.Length > 0
                ? string.Join(", ", unpaidMonths)
                : "לא זמין";

            return $@"תזכורת תשלום - מערכת ניהול ועד בית

שלום {tenantName},

זוהי תזכורת ידידותית בדבר תשלומי ועד בית שטרם שולמו עבור דירתך.

פרטי הדירה:
דירה: {apartmentNumber}{buildingPart}
שם הדייר: {tenantName}
מספר חודשים לא שולמו: {monthsUnpaidCount}
סכום לתשלום משוער: ₪{estimatedAmount:N2}

{(unpaidMonths != null && unpaidMonths.Length > 0 ? $"חודשים שלא שולמו: {unpaidMonthsList}" : "")}

הערות חשובות:
• אנא צור קשר עם ועד הבית לביצוע התשלום
• במקרה של טעות או שאלות, אנא פנה אלינו בהקדם
• ניתן לשלם באמצעות המערכת המקוונת או בדרכים אחרות שיוסכמו
• תשלום מהיר יסייע בתחזוקה השוטפת של הבניין

תודה על שיתוף הפעולה וההבנה.

© 2025 מערכת ניהול ועד בית
מייל זה נשלח אוטומטית, אנא אל תשיב עליו";
        }

        // Add this method to the EmailService class (after SendPaymentReminderEmailAsync)

        // Welcome email for new users
        public async Task<bool> SendWelcomeEmailAsync(string toEmail, string fullName, string apartmentNumber,
            string buildingNumber, string relationshipType, bool isStaff,
            string buildingAddress)
        {
            try
            {
                _logger.LogInformation($"Attempting to send welcome email to {toEmail} from {_senderEmail}");

                var sender = new SendSmtpEmailSender(_senderName, _senderEmail);
                var recipient = new SendSmtpEmailTo(toEmail, fullName);
                var subject = "ברוך הבא לוועד AI - איך נכנסים למערכת";

                var htmlContent = GenerateWelcomeEmailHtml(fullName, toEmail, apartmentNumber, buildingNumber,
                    relationshipType, isStaff, buildingAddress);
                var plainTextContent = GenerateWelcomeEmailText(fullName, toEmail, apartmentNumber, buildingNumber,
                    relationshipType, isStaff, buildingAddress);

                var sendSmtpEmail = new SendSmtpEmail
                {
                    Sender = sender,
                    To = new List<SendSmtpEmailTo> { recipient },
                    Subject = subject,
                    HtmlContent = htmlContent,
                    TextContent = plainTextContent
                };

                _logger.LogInformation($"Sending welcome email with Brevo API...");
                var result = await _emailApi.SendTransacEmailAsync(sendSmtpEmail);

                if (result != null && !string.IsNullOrEmpty(result.MessageId))
                {
                    _logger.LogInformation($"Welcome email sent successfully to {toEmail}. MessageId: {result.MessageId}");
                    return true;
                }
                else
                {
                    _logger.LogError($"Failed to send welcome email - no message ID returned");
                    return false;
                }
            }
            catch (ApiException ex)
            {
                _logger.LogError(ex, $"Brevo API exception while sending welcome email to {toEmail}. Status: {ex.ErrorCode}, Message: {ex.Message}");
                return false;
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, $"Exception occurred while sending welcome email to {toEmail}");
                return false;
            }
        }

        #region Welcome Email Templates

        private string GenerateWelcomeEmailHtml(string fullName, string email, string apartmentNumber, string buildingNumber,
            string relationshipType, bool isStaff, string buildingAddress)
        {
            // Values come from users: encode them before they go into the HTML
            fullName = H(fullName);
            email = H(email);
            apartmentNumber = H(apartmentNumber);
            buildingNumber = H(buildingNumber);
            relationshipType = H(relationshipType);
            buildingAddress = H(buildingAddress);
            var buildingPart = !string.IsNullOrEmpty(buildingNumber) ? $", בניין {buildingNumber}" : "";
            var addressPart = !string.IsNullOrEmpty(buildingAddress) ? buildingAddress : "לא צוין";
            // How to log in (no password is ever sent by e-mail)
            var loginRows = isStaff
                ? $@"<tr><td class=""credential-label"">כתובת דוא""ל:</td><td class=""credential-value"">{email}</td></tr>
                                         <tr><td class=""credential-label"">סיסמה:</td><td class=""credential-value"" style=""font-family:inherit;font-weight:normal"">בדף הכניסה לחצו ""שכחתי סיסמה"" והזינו את כתובת הדוא""ל כדי להגדיר סיסמה אישית</td></tr>"
                : @"<tr><td class=""credential-label"">כניסה לפורטל הדיירים:</td><td class=""credential-value"" style=""font-family:inherit;font-weight:normal"">מספר הטלפון הנייד שלך + מספר תעודת הזהות</td></tr>";
            var loginNote = isStaff
                ? @"<li><strong>הגדרת סיסמה</strong> - בכניסה הראשונה לחצו ""שכחתי סיסמה"" והזינו את כתובת הדוא""ל, ותקבלו קישור להגדרת סיסמה אישית</li>"
                : @"<li><strong>כניסה בלי סיסמה</strong> - נכנסים עם מספר הטלפון הנייד ומספר תעודת הזהות. אם תעודת הזהות לא עודכנה במערכת, פנו לועד הבית</li>";


            return $@"
    <!DOCTYPE html>
    <html dir=""rtl"" lang=""he"">
    <head>
        <meta charset=""UTF-8"">
        <meta name=""viewport"" content=""width=device-width, initial-scale=1.0"">
        <meta name=""format-detection"" content=""telephone=no"">
        <title>ברוך הבא למערכת ועד בית</title>
        <!--[if mso]>
        <style type=""text/css"">
            body, table, td {{ font-family: Arial, sans-serif !important; }}
        </style>
        <![endif]-->
        <style>
            body {{
                font-family: 'Segoe UI', Tahoma, Geneva, Verdana, Arial, sans-serif;
                direction: rtl;
                text-align: right;
                background-color: #f5f5f5;
                margin: 0;
                padding: 0;
                width: 100% !important;
                min-width: 100%;
                -webkit-text-size-adjust: 100%;
                -ms-text-size-adjust: 100%;
            }}
            table {{
                border-collapse: collapse;
                mso-table-lspace: 0pt;
                mso-table-rspace: 0pt;
            }}
            .email-wrapper {{
                width: 100%;
                background-color: #f5f5f5;
                padding: 20px 0;
            }}
            .email-container {{
                max-width: 600px;
                margin: 0 auto;
                background-color: white;
                border-radius: 10px;
                box-shadow: 0 2px 10px rgba(0,0,0,0.1);
                overflow: hidden;
            }}
            .header {{
                background: linear-gradient(135deg, #3b82f6 0%, #1d4ed8 100%);
                color: white;
                padding: 30px 20px;
                text-align: center;
            }}
            .welcome-icon {{
                font-size: 36px;
                margin-bottom: 15px;
            }}
            .header h1 {{
                margin: 0 0 10px 0;
                font-size: 24px;
                line-height: 1.2;
            }}
            .header p {{
                margin: 0;
                font-size: 16px;
            }}
            .content {{
                padding: 30px 20px;
                direction: rtl;
                text-align: right;
            }}
            .content h2 {{
                margin: 0 0 15px 0;
                font-size: 20px;
                color: #333;
            }}
            .content p {{
                margin: 0 0 15px 0;
                line-height: 1.6;
                font-size: 16px;
                color: #555;
            }}
            .welcome-message {{
                background-color: #eff6ff;
                border: 2px solid #3b82f6;
                border-radius: 8px;
                padding: 20px;
                text-align: center;
                margin: 20px 0;
            }}
            .credentials-box {{
                background-color: #f8f9fa;
                border-radius: 8px;
                padding: 20px;
                margin: 20px 0;
                border: 1px solid #e5e7eb;
            }}
            .credentials-box h3 {{
                margin-top: 0;
                margin-bottom: 15px;
                color: #374151;
                border-bottom: 2px solid #3b82f6;
                padding-bottom: 10px;
                text-align: right;
                font-size: 18px;
            }}
            .credentials-table {{
                width: 100%;
                border-collapse: collapse;
                direction: rtl;
            }}
            .credentials-table td {{
                padding: 12px 8px;
                border-bottom: 1px solid #e5e7eb;
                vertical-align: top;
                font-size: 14px;
            }}
            .credentials-table tr:last-child td {{
                border-bottom: none;
            }}
            .credential-label {{
                font-weight: bold;
                color: #374151;
                text-align: right;
                width: 40%;
            }}
            .credential-value {{
                color: #6b7280;
                text-align: left;
                width: 60%;
                font-family: 'Courier New', monospace;
                font-weight: bold;
            }}
            .password-highlight {{
                color: #dc2626 !important;
                background-color: #fef2f2;
                padding: 4px 8px;
                border-radius: 4px;
                font-size: 16px;
            }}
            .user-details {{
                background-color: #f0f9ff;
                border-radius: 8px;
                padding: 20px;
                margin: 20px 0;
            }}
            .user-details h3 {{
                margin-top: 0;
                margin-bottom: 15px;
                color: #374151;
                border-bottom: 2px solid #0ea5e9;
                padding-bottom: 10px;
                text-align: right;
                font-size: 18px;
            }}
            .details-table {{
                width: 100%;
                border-collapse: collapse;
                direction: rtl;
            }}
            .details-table td {{
                padding: 10px 8px;
                border-bottom: 1px solid #e0f2fe;
                font-size: 14px;
            }}
            .details-table tr:last-child td {{
                border-bottom: none;
            }}
            .detail-label {{
                font-weight: bold;
                color: #374151;
                text-align: right;
                width: 40%;
            }}
            .detail-value {{
                color: #0f172a;
                text-align: left;
                width: 60%;
            }}
            .important-notes {{
                background-color: #fff3cd;
                border: 1px solid #ffeaa7;
                border-radius: 8px;
                padding: 20px;
                margin: 20px 0;
                direction: rtl;
                text-align: right;
            }}
            .important-notes h4 {{
                margin-top: 0;
                margin-bottom: 15px;
                color: #856404;
                font-size: 16px;
            }}
            .important-notes ul {{
                margin: 0;
                padding-right: 20px;
                list-style-type: disc;
            }}
            .important-notes li {{
                margin-bottom: 8px;
                text-align: right;
                line-height: 1.5;
                color: #856404;
            }}
            .footer {{
                background-color: #f8f9fa;
                padding: 20px;
                text-align: center;
                color: #6c757d;
                font-size: 14px;
                line-height: 1.4;
            }}
            .footer p {{
                margin: 0 0 5px 0;
            }}
            
            /* Mobile Styles */
            @media only screen and (max-width: 600px) {{
                .email-wrapper {{
                    padding: 10px 0 !important;
                }}
                .email-container {{
                    width: 100% !important;
                    max-width: 100% !important;
                    margin: 0 10px !important;
                    border-radius: 5px !important;
                }}
                .header {{
                    padding: 20px 15px !important;
                }}
                .welcome-icon {{
                    font-size: 28px !important;
                    margin-bottom: 10px !important;
                }}
                .header h1 {{
                    font-size: 20px !important;
                    line-height: 1.3 !important;
                }}
                .header p {{
                    font-size: 14px !important;
                }}
                .content {{
                    padding: 20px 15px !important;
                }}
                .content h2 {{
                    font-size: 18px !important;
                }}
                .content p {{
                    font-size: 15px !important;
                }}
                .welcome-message {{
                    padding: 15px 10px !important;
                    margin: 15px 0 !important;
                }}
                .credentials-box {{
                    padding: 15px !important;
                    margin: 15px 0 !important;
                }}
                .credentials-box h3 {{
                    font-size: 16px !important;
                    margin-bottom: 12px !important;
                }}
                .credentials-table td {{
                    padding: 10px 5px !important;
                    font-size: 13px !important;
                }}
                .credential-label {{
                    width: 45% !important;
                }}
                .credential-value {{
                    width: 55% !important;
                    font-size: 13px !important;
                }}
                .password-highlight {{
                    font-size: 14px !important;
                    padding: 3px 6px !important;
                }}
                .user-details {{
                    padding: 15px !important;
                    margin: 15px 0 !important;
                }}
                .user-details h3 {{
                    font-size: 16px !important;
                    margin-bottom: 12px !important;
                }}
                .details-table td {{
                    padding: 8px 5px !important;
                    font-size: 13px !important;
                }}
                .important-notes {{
                    padding: 15px !important;
                    margin: 15px 0 !important;
                }}
                .important-notes h4 {{
                    font-size: 14px !important;
                }}
                .important-notes ul {{
                    padding-right: 15px !important;
                }}
                .important-notes li {{
                    font-size: 13px !important;
                    margin-bottom: 6px !important;
                }}
                .footer {{
                    padding: 15px 10px !important;
                    font-size: 13px !important;
                }}
            }}
            
            @media only screen and (max-width: 480px) {{
                .credentials-table td {{
                    padding: 8px 3px !important;
                    font-size: 12px !important;
                }}
                .details-table td {{
                    padding: 6px 3px !important;
                    font-size: 12px !important;
                }}
                .password-highlight {{
                    font-size: 13px !important;
                }}
                .content h2 {{
                    font-size: 16px !important;
                }}
                .content p {{
                    font-size: 14px !important;
                }}
            }}
        </style>
    </head>
    <body>
        <table role=""presentation"" cellpadding=""0"" cellspacing=""0"" border=""0"" width=""100%"" class=""email-wrapper"">
            <tr>
                <td align=""center"">
                    <table role=""presentation"" cellpadding=""0"" cellspacing=""0"" border=""0"" class=""email-container"" style=""width: 600px;"">
                        <tr>
                            <td class=""header"">
                                <div class=""welcome-icon"">🏠</div>
                                <h1>ברוך הבא למערכת ועד בית!</h1>
                                <p>חשבונך נוצר בהצלחה</p>
                            </td>
                        </tr>
                        <tr>
                            <td class=""content"">
                                <h2>שלום {fullName},</h2>
                                <p>אנו שמחים לבשר לך שחשבונך במערכת ניהול ועד בית נוצר בהצלחה! כעת תוכל לגשת למערכת ולנהל את הנושים הקשורים לדירתך ולבניין.</p>
                                
                                <div class=""welcome-message"">
                                    <p><strong>🎉 ברוך הבא למשפחת ועד הבית! 🎉</strong></p>
                                    <p>המערכת שלנו תעזור לך לנהל תשלומים, לקבל עדכונים ולהיות בקשר עם ועד הבית.</p>
                                </div>
                                
                                <div class=""credentials-box"">
                                    <h3>איך נכנסים למערכת:</h3>
                                    <table class=""credentials-table"" role=""presentation"" cellpadding=""0"" cellspacing=""0"" border=""0"">
                                         {loginRows}
                                    </table>
                                </div>
                                
                                <div class=""user-details"">
                                    <h3>פרטי הדירה והחשבון:</h3>
                                    <table class=""details-table"" role=""presentation"" cellpadding=""0"" cellspacing=""0"" border=""0"">
                                        <tr>
                                            <td class=""detail-label"">שם מלא:</td>
                                            <td class=""detail-value"">{fullName}</td>
                                        </tr>
                                        <tr>
                                            <td class=""detail-label"">דירה:</td>
                                            <td class=""detail-value"">{apartmentNumber}{buildingPart}</td>
                                        </tr>
                                        <tr>
                                            <td class=""detail-label"">סוג יחס:</td>
                                            <td class=""detail-value"">{relationshipType ?? "לא צוין"}</td>
                                        </tr>
                                        <tr>
                                            <td class=""detail-label"">כתובת הבניין:</td>
                                            <td class=""detail-value"">{addressPart}</td>
                                        </tr>

                                    </table>
                                </div>
                                
                                <div class=""important-notes"">
                                    <h4>⚠️ הערות חשובות:</h4>
                                    <ul>
                                        {loginNote}
                                        <li><strong>בדוק עדכונים</strong> - היכנס למערכת באופן קבוע לקבלת עדכונים חשובים</li>
                                        <li><strong>צור קשר בבעיות</strong> - במקרה של בעיות בכניסה או שאלות, פנה לועד הבית</li>
                                        <li><strong>הודעות דוא""ל</strong> - תקבל הודעות חשובות על תשלומים ועדכונים דרך הדוא""ל</li>
                                    </ul>
                                </div>
                                
                                <p><strong>מה תוכל לעשות במערכת?</strong></p>
                                <ul style=""padding-right: 20px; color: #555; line-height: 1.6;"">
                                    <li>צפייה בפרטי הדירה והתשלומים</li>
                                    <li>ביצוע תשלומים מקוונים</li>
                                    <li>קבלת עדכונים מועד הבית</li>
                                    <li>צפייה בהיסטוריית תשלומים</li>
                                    <li>יצירת קשר עם ועד הבית</li>
                                </ul>
                                
                                <p>אנו כאן לעזור לך! במקרה של שאלות או בעיות, אל תהסס לפנות אלינו.</p>
                            </td>
                        </tr>
                        <tr>
                            <td class=""footer"">
                                <p>© 2025 מערכת ניהול ועד בית - כל הזכויות שמורות</p>
                                <p>מייל זה נשלח אוטומטית, אנא אל תשיב עליו</p>
                            </td>
                        </tr>
                    </table>
                </td>
            </tr>
        </table>
    </body>
    </html>";
        }

        private string GenerateWelcomeEmailText(string fullName, string email, string apartmentNumber, string buildingNumber,
            string relationshipType, bool isStaff, string buildingAddress)
        {
            var buildingPart = !string.IsNullOrEmpty(buildingNumber) ? $", בניין {buildingNumber}" : "";
            var addressPart = !string.IsNullOrEmpty(buildingAddress) ? buildingAddress : "לא צוין";

            return $@"
    ברוך הבא למערכת ועד בית!

    שלום {fullName},

    אנו שמחים לבשר לך שחשבונך במערכת ניהול ועד בית נוצר בהצלחה!

    איך נכנסים למערכת:
    {(isStaff
        ? $"כתובת דוא\"ל: {email}\n    סיסמה: בדף הכניסה לחצו \"שכחתי סיסמה\" והזינו את כתובת הדוא\"ל כדי להגדיר סיסמה אישית"
        : "כניסה לפורטל הדיירים: מספר הטלפון הנייד שלך + מספר תעודת הזהות")}

    פרטי הדירה והחשבון:
    שם מלא: {fullName}
    דירה: {apartmentNumber}{buildingPart}
    סוג יחס: {relationshipType ?? "לא צוין"}
    כתובת הבניין: {addressPart}

    הערות חשובות:
    • {(isStaff ? "הגדרת סיסמה - בכניסה הראשונה לחצו \"שכחתי סיסמה\" והזינו את כתובת הדוא\"ל" : "כניסה בלי סיסמה - נכנסים עם מספר הטלפון הנייד ומספר תעודת הזהות")}
    • בדוק עדכונים - היכנס למערכת באופן קבוע לקבלת עדכונים חשובים
    • צור קשר בבעיות - במקרה של בעיות בכניסה או שאלות, פנה לועד הבית
    • הודעות דוא""ל - תקבל הודעות חשובות על תשלומים ועדכונים דרך הדוא""ל

    מה תוכל לעשות במערכת?
    • צפייה בפרטי הדירה והתשלומים
    • ביצוע תשלומים מקוונים
    • קבלת עדכונים מועד הבית
    • צפייה בהיסטוריית תשלומים
    • יצירת קשר עם ועד הבית

    אנו כאן לעזור לך! במקרה של שאלות או בעיות, אל תהסס לפנות אלינו.

    © 2025 מערכת ניהול ועד בית
    מייל זה נשלח אוטומטית, אנא אל תשיב עליו";
        }

        #endregion

        // HELPER: Convert month numbers to Hebrew month names
        public static string ConvertMonthNumbersToHebrew(int[] monthNumbers)
        {
            var monthNames = new Dictionary<int, string>
            {
                {1, "ינואר"}, {2, "פברואר"}, {3, "מרץ"}, {4, "אפריל"},
                {5, "מאי"}, {6, "יוני"}, {7, "יולי"}, {8, "אוגוסט"},
                {9, "ספטמבר"}, {10, "אוקטובר"}, {11, "נובמבר"}, {12, "דצמבר"}
            };

            return string.Join(", ", monthNumbers.OrderBy(m => m).Select(m => monthNames.ContainsKey(m) ? monthNames[m] : m.ToString()));
        }

        // Add this method to the EmailService.cs class, after the SendWelcomeEmailAsync method

        // Event invitation email
        // Update the SendEventInvitationEmailAsync method in EmailService.cs

        public async Task<bool> SendEventInvitationEmailAsync(string toEmail, string recipientName,
            string userId, string eventName, string dateTime, string encryptedBuildingId, string baseUrl)
        {
            try
            {
                _logger.LogInformation($"Attempting to send event invitation email to {toEmail} from {_senderEmail}");

                var sender = new SendSmtpEmailSender(_senderName, _senderEmail);
                var recipient = new SendSmtpEmailTo(toEmail, recipientName);
                var subject = eventName;

                // IMPORTANT: Properly URL encode all parameters
                var encodedBuildingId = Uri.EscapeDataString(encryptedBuildingId);
                var encodedUserId = Uri.EscapeDataString(userId);
                var encodedEventName = Uri.EscapeDataString(eventName);
                var encodedDateTime = Uri.EscapeDataString(dateTime);

                // Build the approval URL with properly encoded parameters
                var approvalUrl = $"{baseUrl}/api/Approvers/AcceptedApproved?buildingId={encodedBuildingId}&userId={encodedUserId}&eventName={encodedEventName}&dateTime={encodedDateTime}";

                _logger.LogInformation($"Generated approval URL: {approvalUrl}");

                var htmlContent = GenerateEventInvitationEmailHtml(recipientName, eventName, dateTime, approvalUrl);
                var plainTextContent = GenerateEventInvitationEmailText(recipientName, eventName, dateTime, approvalUrl);

                var sendSmtpEmail = new SendSmtpEmail
                {
                    Sender = sender,
                    To = new List<SendSmtpEmailTo> { recipient },
                    Subject = subject,
                    HtmlContent = htmlContent,
                    TextContent = plainTextContent
                };

                _logger.LogInformation($"Sending event invitation email with Brevo API...");
                var result = await _emailApi.SendTransacEmailAsync(sendSmtpEmail);

                if (result != null && !string.IsNullOrEmpty(result.MessageId))
                {
                    _logger.LogInformation($"Event invitation email sent successfully to {toEmail}. MessageId: {result.MessageId}");
                    return true;
                }
                else
                {
                    _logger.LogError($"Failed to send event invitation email - no message ID returned");
                    return false;
                }
            }
            catch (ApiException ex)
            {
                _logger.LogError(ex, $"Brevo API exception while sending event invitation email to {toEmail}. Status: {ex.ErrorCode}, Message: {ex.Message}");
                return false;
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, $"Exception occurred while sending event invitation email to {toEmail}");
                return false;
            }
        }

        #region Event Invitation Email Templates

        private string GenerateEventInvitationEmailHtml(string recipientName, string eventName, string dateTime, string approvalUrl)
        {
            // Values come from users: encode them before they go into the HTML
            recipientName = H(recipientName);
            eventName = H(eventName);
            dateTime = H(dateTime);
            approvalUrl = H(approvalUrl);
            return $@"<!DOCTYPE html>
<html dir=""rtl"" lang=""he"">
<head>
    <meta charset=""UTF-8"">
    <meta name=""viewport"" content=""width=device-width, initial-scale=1.0"">
    <meta name=""format-detection"" content=""telephone=no"">
    <title>הזמנה לאירוע</title>
    <!--[if mso]>
    <style type=""text/css"">
        body, table, td {{ font-family: Arial, sans-serif !important; }}
    </style>
    <![endif]-->
    <style>
        body {{
            font-family: 'Segoe UI', Tahoma, Geneva, Verdana, Arial, sans-serif;
            direction: rtl;
            text-align: right;
            background-color: #f5f5f5;
            margin: 0;
            padding: 0;
            width: 100% !important;
            min-width: 100%;
            -webkit-text-size-adjust: 100%;
            -ms-text-size-adjust: 100%;
        }}
        table {{
            border-collapse: collapse;
            mso-table-lspace: 0pt;
            mso-table-rspace: 0pt;
        }}
        .email-wrapper {{
            width: 100%;
            background-color: #f5f5f5;
            padding: 20px 0;
        }}
        .email-container {{
            max-width: 600px;
            margin: 0 auto;
            background-color: white;
            border-radius: 10px;
            box-shadow: 0 2px 10px rgba(0,0,0,0.1);
            overflow: hidden;
        }}
        .header {{
            background: linear-gradient(135deg, #3b82f6 0%, #1d4ed8 100%);
            color: white;
            padding: 30px 20px;
            text-align: center;
        }}
        .event-icon {{
            font-size: 36px;
            margin-bottom: 15px;
        }}
        .header h1 {{
            margin: 0 0 10px 0;
            font-size: 24px;
            line-height: 1.2;
        }}
        .header p {{
            margin: 0;
            font-size: 16px;
        }}
        .content {{
            padding: 30px 20px;
            direction: rtl;
            text-align: right;
        }}
        .content h2 {{
            margin: 0 0 15px 0;
            font-size: 20px;
            color: #333;
        }}
        .content p {{
            margin: 0 0 15px 0;
            line-height: 1.6;
            font-size: 16px;
            color: #555;
        }}
        .event-details {{
            background-color: #eff6ff;
            border: 2px solid #3b82f6;
            border-radius: 8px;
            padding: 20px;
            text-align: center;
            margin: 20px 0;
        }}
        .event-name {{
            font-size: 20px;
            font-weight: bold;
            color: #1e40af;
            margin-bottom: 10px;
        }}
        .event-datetime {{
            font-size: 16px;
            color: #374151;
            margin-bottom: 20px;
        }}
        .approval-button {{
            display: inline-block;
            background: linear-gradient(135deg, #10b981 0%, #059669 100%);
            color: white;
            text-decoration: none;
            padding: 15px 30px;
            border-radius: 8px;
            font-size: 16px;
            font-weight: bold;
            text-align: center;
            transition: all 0.3s ease;
            box-shadow: 0 4px 15px rgba(16, 185, 129, 0.3);
        }}
        .approval-button:hover {{
            transform: translateY(-2px);
            box-shadow: 0 8px 25px rgba(16, 185, 129, 0.4);
        }}
        .footer {{
            background-color: #f8f9fa;
            padding: 20px;
            text-align: center;
            color: #6c757d;
            font-size: 14px;
            line-height: 1.4;
        }}
        .footer p {{
            margin: 0 0 5px 0;
        }}
        .important-note {{
            background-color: #fff3cd;
            border: 1px solid #ffeaa7;
            border-radius: 8px;
            padding: 15px;
            margin: 20px 0;
            color: #856404;
            font-size: 14px;
        }}
        
        /* Mobile Styles */
        @media only screen and (max-width: 600px) {{
            .email-wrapper {{
                padding: 10px 0 !important;
            }}
            .email-container {{
                width: 100% !important;
                max-width: 100% !important;
                margin: 0 10px !important;
                border-radius: 5px !important;
            }}
            .header {{
                padding: 20px 15px !important;
            }}
            .event-icon {{
                font-size: 28px !important;
                margin-bottom: 10px !important;
            }}
            .header h1 {{
                font-size: 20px !important;
                line-height: 1.3 !important;
            }}
            .header p {{
                font-size: 14px !important;
            }}
            .content {{
                padding: 20px 15px !important;
            }}
            .content h2 {{
                font-size: 18px !important;
            }}
            .content p {{
                font-size: 15px !important;
            }}
            .event-details {{
                padding: 15px 10px !important;
                margin: 15px 0 !important;
            }}
            .event-name {{
                font-size: 18px !important;
            }}
            .event-datetime {{
                font-size: 14px !important;
            }}
            .approval-button {{
                padding: 12px 24px !important;
                font-size: 14px !important;
            }}
            .important-note {{
                padding: 12px !important;
                margin: 15px 0 !important;
                font-size: 13px !important;
            }}
            .footer {{
                padding: 15px 10px !important;
                font-size: 13px !important;
            }}
        }}
        
        @media only screen and (max-width: 480px) {{
            .event-name {{
                font-size: 16px !important;
            }}
            .content h2 {{
                font-size: 16px !important;
            }}
            .content p {{
                font-size: 14px !important;
            }}
        }}
    </style>
</head>
<body>
    <table role=""presentation"" cellpadding=""0"" cellspacing=""0"" border=""0"" width=""100%"" class=""email-wrapper"">
        <tr>
            <td align=""center"">
                <table role=""presentation"" cellpadding=""0"" cellspacing=""0"" border=""0"" class=""email-container"" style=""width: 600px;"">
                    <tr>
                        <td class=""header"">
                            <div class=""event-icon"">📅</div>
                            <h1>הזמנה לאירוע</h1>
                            <p>מערכת ניהול ועד בית</p>
                        </td>
                    </tr>
                    <tr>
                        <td class=""content"">
                            <h2>שלום {recipientName},</h2>
                            <p>הזמנה ל{eventName} בתאריך {dateTime}</p>
                            
                            <div class=""event-details"">
                                <div class=""event-name"">{eventName}</div>
                                <div class=""event-datetime"">📅 {dateTime}</div>
                                
                                <p style=""margin: 20px 0 10px 0; font-weight: bold; color: #374151;"">לאישור הגעה לחץ על הקישור הנל:</p>
                                
                                <a href=""{approvalUrl}"" class=""approval-button"">
                                    ✓ אשר הגעה
                                </a>
                            </div>
                            
                            <div class=""important-note"">
                                <strong>הערה:</strong> הקישור מיועד לאישור הגעתך לאירוע. לחיצה על הקישור תרשום את אישורך במערכת.
                            </div>
                            
                            <p>מצפים לראותך באירוע!</p>
                        </td>
                    </tr>
                    <tr>
                        <td class=""footer"">
                            <p>© 2025 מערכת ניהול ועד בית - כל הזכויות שמורות</p>
                            <p>מייל זה נשלח אוטומטית, אנא אל תשיב עליו</p>
                        </td>
                    </tr>
                </table>
            </td>
        </tr>
    </table>
</body>
</html>";
        }

        private string GenerateEventInvitationEmailText(string recipientName, string eventName, string dateTime, string approvalUrl)
        {
            return $@"
שלום {recipientName},

הזמנה ל{eventName} בתאריך {dateTime}

פרטי האירוע:
אירוע: {eventName}
תאריך ושעה: {dateTime}

לאישור הגעה לחץ על הקישור הנל:
{approvalUrl}

הערה: הקישור מיועד לאישור הגעתך לאירוע. לחיצה על הקישור תרשום את אישורך במערכת.

מצפים לראותך באירוע!

© 2025 מערכת ניהול ועד בית
מייל זה נשלח אוטומטית, אנא אל תשיב עליו";
        }

        #endregion

        #endregion


        // NEW: Send message via email
        public async Task<bool> SendMessageEmailAsync(string toEmail, string recipientName,
            string messageTitle, string messageBody, DateTime messageDate, string buildingAddress)
        {
            try
            {
                _logger.LogInformation($"Attempting to send message email to {toEmail} from {_senderEmail}");

                var sender = new SendSmtpEmailSender(_senderName, _senderEmail);
                var recipient = new SendSmtpEmailTo(toEmail, recipientName);
                var subject = $"הודעה מועד הבית: {messageTitle}";

                var htmlContent = GenerateMessageEmailHtml(recipientName, messageTitle, messageBody, messageDate, buildingAddress);
                var plainTextContent = GenerateMessageEmailText(recipientName, messageTitle, messageBody, messageDate, buildingAddress);

                var sendSmtpEmail = new SendSmtpEmail
                {
                    Sender = sender,
                    To = new List<SendSmtpEmailTo> { recipient },
                    Subject = subject,
                    HtmlContent = htmlContent,
                    TextContent = plainTextContent
                };

                _logger.LogInformation($"Sending message email with Brevo API...");
                var result = await _emailApi.SendTransacEmailAsync(sendSmtpEmail);

                if (result != null && !string.IsNullOrEmpty(result.MessageId))
                {
                    _logger.LogInformation($"Message email sent successfully to {toEmail}. MessageId: {result.MessageId}");
                    return true;
                }
                else
                {
                    _logger.LogError($"Failed to send message email - no message ID returned");
                    return false;
                }
            }
            catch (ApiException ex)
            {
                _logger.LogError(ex, $"Brevo API exception while sending message email to {toEmail}. Status: {ex.ErrorCode}, Message: {ex.Message}");
                return false;
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, $"Exception occurred while sending message email to {toEmail}");
                return false;
            }
        }

        #region Message Email Templates

        private string GenerateMessageEmailHtml(string recipientName, string messageTitle, string messageBody, DateTime messageDate, string buildingAddress)
        {
            // Values come from users: encode them before they go into the HTML
            recipientName = H(recipientName);
            messageTitle = H(messageTitle);
            messageBody = H(messageBody);
            buildingAddress = H(buildingAddress);
            var formattedDate = messageDate.ToString("dd/MM/yyyy HH:mm");

            return $@"<!DOCTYPE html>
<html dir=""rtl"" lang=""he"">
<head>
    <meta charset=""UTF-8"">
    <meta name=""viewport"" content=""width=device-width, initial-scale=1.0"">
    <meta name=""format-detection"" content=""telephone=no"">
    <title>הודעה מועד הבית</title>
    <!--[if mso]>
    <style type=""text/css"">
        body, table, td {{ font-family: Arial, sans-serif !important; }}
    </style>
    <![endif]-->
    <style>
        body {{
            font-family: 'Segoe UI', Tahoma, Geneva, Verdana, Arial, sans-serif;
            direction: rtl;
            text-align: right;
            background-color: #f5f5f5;
            margin: 0;
            padding: 0;
            width: 100% !important;
            min-width: 100%;
            -webkit-text-size-adjust: 100%;
            -ms-text-size-adjust: 100%;
        }}
        table {{
            border-collapse: collapse;
            mso-table-lspace: 0pt;
            mso-table-rspace: 0pt;
        }}
        .email-wrapper {{
            width: 100%;
            background-color: #f5f5f5;
            padding: 20px 0;
        }}
        .email-container {{
            max-width: 600px;
            margin: 0 auto;
            background-color: white;
            border-radius: 10px;
            box-shadow: 0 2px 10px rgba(0,0,0,0.1);
            overflow: hidden;
        }}
        .header {{
            background: linear-gradient(135deg, #6366f1 0%, #4f46e5 100%);
            color: white;
            padding: 30px 20px;
            text-align: center;
        }}
        .message-icon {{
            font-size: 36px;
            margin-bottom: 15px;
        }}
        .header h1 {{
            margin: 0 0 10px 0;
            font-size: 24px;
            line-height: 1.2;
        }}
        .header p {{
            margin: 0;
            font-size: 16px;
        }}
        .content {{
            padding: 30px 20px;
            direction: rtl;
            text-align: right;
        }}
        .content h2 {{
            margin: 0 0 15px 0;
            font-size: 20px;
            color: #333;
        }}
        .content p {{
            margin: 0 0 15px 0;
            line-height: 1.6;
            font-size: 16px;
            color: #555;
        }}
        .message-details {{
            background-color: #f8fafc;
            border: 2px solid #e2e8f0;
            border-radius: 8px;
            padding: 20px;
            margin: 20px 0;
        }}
        .message-title {{
            font-size: 20px;
            font-weight: bold;
            color: #1e293b;
            margin-bottom: 15px;
            border-bottom: 2px solid #6366f1;
            padding-bottom: 10px;
        }}
        .message-body {{
            font-size: 16px;
            color: #374151;
            line-height: 1.6;
            white-space: pre-wrap;
            word-wrap: break-word;
            margin-bottom: 15px;
        }}
        .message-meta {{
            display: flex;
            justify-content: space-between;
            align-items: center;
            flex-wrap: wrap;
            gap: 10px;
            padding-top: 15px;
            border-top: 1px solid #e2e8f0;
            font-size: 14px;
            color: #6b7280;
        }}
        .building-info {{
            display: flex;
            align-items: center;
            gap: 5px;
        }}
        .date-info {{
            display: flex;
            align-items: center;
            gap: 5px;
        }}
        .footer {{
            background-color: #f8f9fa;
            padding: 20px;
            text-align: center;
            color: #6c757d;
            font-size: 14px;
            line-height: 1.4;
        }}
        .footer p {{
            margin: 0 0 5px 0;
        }}
        
        /* Mobile Styles */
        @media only screen and (max-width: 600px) {{
            .email-wrapper {{
                padding: 10px 0 !important;
            }}
            .email-container {{
                width: 100% !important;
                max-width: 100% !important;
                margin: 0 10px !important;
                border-radius: 5px !important;
            }}
            .header {{
                padding: 20px 15px !important;
            }}
            .message-icon {{
                font-size: 28px !important;
                margin-bottom: 10px !important;
            }}
            .header h1 {{
                font-size: 20px !important;
                line-height: 1.3 !important;
            }}
            .header p {{
                font-size: 14px !important;
            }}
            .content {{
                padding: 20px 15px !important;
            }}
            .content h2 {{
                font-size: 18px !important;
            }}
            .content p {{
                font-size: 15px !important;
            }}
            .message-details {{
                padding: 15px 10px !important;
                margin: 15px 0 !important;
            }}
            .message-title {{
                font-size: 18px !important;
            }}
            .message-body {{
                font-size: 14px !important;
            }}
            .message-meta {{
                flex-direction: column;
                align-items: flex-start !important;
                gap: 8px !important;
                font-size: 13px !important;
            }}
            .footer {{
                padding: 15px 10px !important;
                font-size: 13px !important;
            }}
        }}
        
        @media only screen and (max-width: 480px) {{
            .message-title {{
                font-size: 16px !important;
            }}
            .content h2 {{
                font-size: 16px !important;
            }}
            .content p {{
                font-size: 14px !important;
            }}
        }}
    </style>
</head>
<body>
    <table role=""presentation"" cellpadding=""0"" cellspacing=""0"" border=""0"" width=""100%"" class=""email-wrapper"">
        <tr>
            <td align=""center"">
                <table role=""presentation"" cellpadding=""0"" cellspacing=""0"" border=""0"" class=""email-container"" style=""width: 600px;"">
                    <tr>
                        <td class=""header"">
                            <div class=""message-icon"">📢</div>
                            <h1>הודעה מועד הבית</h1>
                            <p>מערכת ניהול ועד בית</p>
                        </td>
                    </tr>
                    <tr>
                        <td class=""content"">
                            <h2>שלום {recipientName},</h2>
                            <p>קיבלת הודעה חדשה מועד הבית:</p>
                            
                            <div class=""message-details"">
                                <div class=""message-title"">📝 {messageTitle}</div>
                                <div class=""message-body"">{messageBody}</div>
                                <div class=""message-meta"">
                                    <div class=""building-info"">
                                        <span>🏠</span>
                                        <span>{buildingAddress}</span>
                                    </div>
                                    <div class=""date-info"">
                                        <span>📅</span>
                                        <span>{formattedDate}</span>
                                    </div>
                                </div>
                            </div>
                            
                            <p>תודה על קריאת ההודעה!</p>
                        </td>
                    </tr>
                    <tr>
                        <td class=""footer"">
                            <p>© 2025 מערכת ניהול ועד בית - כל הזכויות שמורות</p>
                            <p>מייל זה נשלח אוטומטית, אנא אל תשיב עליו</p>
                        </td>
                    </tr>
                </table>
            </td>
        </tr>
    </table>
</body>
</html>";
        }

        private string GenerateMessageEmailText(string recipientName, string messageTitle, string messageBody, DateTime messageDate, string buildingAddress)
        {
            var formattedDate = messageDate.ToString("dd/MM/yyyy HH:mm");

            return $@"
הודעה מועד הבית

שלום {recipientName},

קיבלת הודעה חדשה מועד הבית:

כותרת: {messageTitle}

תוכן ההודעה:
{messageBody}

פרטים נוספים:
כתובת: {buildingAddress}
תאריך: {formattedDate}

תודה על קריאת ההודעה!

© 2025 מערכת ניהול ועד בית
מייל זה נשלח אוטומטית, אנא אל תשיב עליו";
        }


        // הוסף את המתודה הזו לתוך EmailService.cs אחרי המתודות הקיימות

        // Bank transfer notification email to management
        public async Task<bool> SendBankTransferNotificationEmailAsync(
     string tenantName,
     string tenantEmail,
     string apartmentNumber,
     string buildingNumber,
     string fullBuildingAddress,  // Add this parameter here too
     decimal amount,
     string subscriptionDetails,
     DateTime requestDate)
        {
            try
            {
                _logger.LogInformation($"Attempting to send bank transfer notification email to vaadbite@gmail.com");
                var sender = new SendSmtpEmailSender(_senderName, _senderEmail);
                var recipient = new SendSmtpEmailTo("vaadbite@gmail.com", "ועד הבית");
                var subject = $"בקשת העברה בנקאית חדשה - {tenantName}";

                // Now you can use fullBuildingAddress in your email generation methods
                var htmlContent = GenerateBankTransferNotificationEmailHtml(tenantName, tenantEmail,
                    apartmentNumber, buildingNumber, fullBuildingAddress, amount, subscriptionDetails, requestDate);
                var plainTextContent = GenerateBankTransferNotificationEmailText(tenantName, tenantEmail,
                    apartmentNumber, buildingNumber, fullBuildingAddress, amount, subscriptionDetails, requestDate);

                var sendSmtpEmail = new SendSmtpEmail
                {
                    Sender = sender,
                    To = new List<SendSmtpEmailTo> { recipient },
                    Subject = subject,
                    HtmlContent = htmlContent,
                    TextContent = plainTextContent
                };

                _logger.LogInformation($"Sending bank transfer notification email with Brevo API...");
                var result = await _emailApi.SendTransacEmailAsync(sendSmtpEmail);

                if (result != null && !string.IsNullOrEmpty(result.MessageId))
                {
                    _logger.LogInformation($"Bank transfer notification email sent successfully. MessageId: {result.MessageId}");
                    return true;
                }
                else
                {
                    _logger.LogError($"Failed to send bank transfer notification email - no message ID returned");
                    return false;
                }
            }
            catch (ApiException ex)
            {
                _logger.LogError(ex, $"Brevo API exception while sending bank transfer notification email. Status: {ex.ErrorCode}, Message: {ex.Message}");
                return false;
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, $"Exception occurred while sending bank transfer notification email");
                return false;
            }
        }

        #region Bank Transfer Notification Email Templates
        /// <summary>
        ///  the buildingNumber is (full address)
        /// </summary>
        /// <param name="tenantName"></param>
        /// <param name="tenantEmail"></param>
        /// <param name="apartmentNumber"></param>
        /// <param name="buildingNumber"></param>
        /// <param name="fullBuildingAddress"></param>
        /// <param name="amount"></param>
        /// <param name="subscriptionDetails"></param>
        /// <param name="requestDate"></param>
        /// <returns></returns>
        private string GenerateBankTransferNotificationEmailHtml(string tenantName, string tenantEmail,
     string apartmentNumber, string buildingNumber, string fullBuildingAddress, decimal amount,
     string subscriptionDetails, DateTime requestDate)
        {
            // Values come from users: encode them before they go into the HTML
            tenantName = H(tenantName);
            tenantEmail = H(tenantEmail);
            apartmentNumber = H(apartmentNumber);
            buildingNumber = H(buildingNumber);
            fullBuildingAddress = H(fullBuildingAddress);
            subscriptionDetails = H(subscriptionDetails);
            // במקום buildingPart השתמש בכתובת המלאה
            var buildingAddress = !string.IsNullOrEmpty(buildingNumber) ? buildingNumber : "כתובת לא זמינה";
            var formattedDate = requestDate.ToString("dd/MM/yyyy HH:mm");

            return $@"<!DOCTYPE html>
<html dir=""rtl"" lang=""he"">
<head>
    <meta charset=""UTF-8"">
    <meta name=""viewport"" content=""width=device-width, initial-scale=1.0"">
    <title>בקשת העברה בנקאית חדשה</title>
    <style>
        body {{
            font-family: 'Segoe UI', Tahoma, Geneva, Verdana, Arial, sans-serif;
            direction: rtl;
            text-align: right;
            background-color: #f5f5f5;
            margin: 0;
            padding: 0;
            width: 100% !important;
            min-width: 100%;
        }}
        table {{
            border-collapse: collapse;
        }}
        .email-wrapper {{
            width: 100%;
            background-color: #f5f5f5;
            padding: 20px 0;
        }}
        .email-container {{
            max-width: 600px;
            margin: 0 auto;
            background-color: white;
            border-radius: 10px;
            box-shadow: 0 2px 10px rgba(0,0,0,0.1);
            overflow: hidden;
        }}
        .header {{
            background: linear-gradient(135deg, #f59e0b 0%, #d97706 100%);
            color: white;
            padding: 30px 20px;
            text-align: center;
        }}
        .bank-icon {{
            font-size: 36px;
            margin-bottom: 15px;
        }}
        .header h1 {{
            margin: 0 0 10px 0;
            font-size: 24px;
            line-height: 1.2;
        }}
        .header p {{
            margin: 0;
            font-size: 16px;
        }}
        .content {{
            padding: 30px 20px;
            direction: rtl;
            text-align: right;
        }}
        .content h2 {{
            margin: 0 0 15px 0;
            font-size: 20px;
            color: #333;
        }}
        .content p {{
            margin: 0 0 15px 0;
            line-height: 1.6;
            font-size: 16px;
            color: #555;
        }}
        .transfer-details {{
            background-color: #fef3c7;
            border: 2px solid #f59e0b;
            border-radius: 8px;
            padding: 20px;
            margin: 20px 0;
        }}
        .transfer-details h3 {{
            margin-top: 0;
            margin-bottom: 15px;
            color: #92400e;
            border-bottom: 2px solid #f59e0b;
            padding-bottom: 10px;
            text-align: right;
            font-size: 18px;
        }}
        .details-table {{
            width: 100%;
            border-collapse: collapse;
            direction: rtl;
        }}
        .details-table td {{
            padding: 12px 8px;
            border-bottom: 1px solid #fbbf24;
            vertical-align: top;
            font-size: 14px;
        }}
        .details-table tr:last-child td {{
            border-bottom: none;
        }}
        .detail-label {{
            font-weight: bold;
            color: #92400e;
            text-align: right;
            width: 40%;
        }}
        .detail-value {{
            color: #451a03;
            text-align: left;
            width: 60%;
        }}
        .amount-highlight {{
            color: #dc2626 !important;
            font-weight: bold;
            font-size: 18px;
            background-color: #fef2f2;
            padding: 4px 8px;
            border-radius: 4px;
        }}
        .important-note {{
            background-color: #dbeafe;
            border: 1px solid #93c5fd;
            border-radius: 8px;
            padding: 20px;
            margin: 20px 0;
            color: #1e40af;
        }}
        .important-note h4 {{
            margin-top: 0;
            margin-bottom: 15px;
            color: #1e40af;
            font-size: 16px;
        }}
        .important-note ul {{
            margin: 0;
            padding-right: 20px;
        }}
        .important-note li {{
            margin-bottom: 8px;
            line-height: 1.5;
        }}
        .footer {{
            background-color: #f8f9fa;
            padding: 20px;
            text-align: center;
            color: #6c757d;
            font-size: 14px;
            line-height: 1.4;
        }}
        .footer p {{
            margin: 0 0 5px 0;
        }}
    </style>
</head>
<body>
    <table role=""presentation"" cellpadding=""0"" cellspacing=""0"" border=""0"" width=""100%"" class=""email-wrapper"">
        <tr>
            <td align=""center"">
                <table role=""presentation"" cellpadding=""0"" cellspacing=""0"" border=""0"" class=""email-container"" style=""width: 600px;"">
                    <tr>
                        <td class=""header"">
                            <div class=""bank-icon"">🏦</div>
                            <h1>בקשת העברה בנקאית חדשה</h1>
                            <p>מערכת ניהול ועד בית</p>
                        </td>
                    </tr>
                    <tr>
                        <td class=""content"">
                            <h2>בקשת העברה בנקאית חדשה התקבלה</h2>
                            <p>דייר ביקש לבצע העברה בנקאית עבור מנוי במערכת ועד הבית.</p>
                            
                            <div class=""transfer-details"">
                                <h3>פרטי הבקשה:</h3>
                                <table class=""details-table"" role=""presentation"" cellpadding=""0"" cellspacing=""0"" border=""0"">
                                    <tr>
                                        <td class=""detail-label"">שם הדייר:</td>
                                        <td class=""detail-value"">{tenantName}</td>
                                    </tr>
                                    <tr>
                                        <td class=""detail-label"">כתובת מייל:</td>
                                        <td class=""detail-value"">{tenantEmail}</td>
                                    </tr>
                                    <tr>
                                        <td class=""detail-label"">כתובת הבניין:</td>
                                        <td class=""detail-value"">{buildingAddress}</td>
                                    </tr>
                                    <tr>
                                        <td class=""detail-label"">סכום:</td>
                                        <td class=""detail-value amount-highlight"">₪{amount:N2}</td>
                                    </tr>
                                    <tr>
                                        <td class=""detail-label"">פרטי מנוי:</td>
                                        <td class=""detail-value"">{subscriptionDetails ?? "לא צוין"}</td>
                                    </tr>
                                    <tr>
                                        <td class=""detail-label"">תאריך הבקשה:</td>
                                        <td class=""detail-value"">{formattedDate}</td>
                                    </tr>
                                </table>
                            </div>
                            
                            <div class=""important-note"">
                                <h4>📋 פעולות נדרשות:</h4>
                                <ul>
                                    <li>בדוק את פרטי החשבון הבנקאי לקבלת ההעברה</li>
                                    <li>עקוב אחר קבלת הכסף בחשבון הבנק</li>
                                    <li>לאחר קבלת ההעברה, עדכן את המערכת בהתאם</li>
                                    <li>שלח אישור למשתמש על קבלת התשלום</li>
                                    <li>במקרה של בעיה, צור קשר עם הדייר בכתובת המייל המצורפת</li>
                                </ul>
                            </div>
                            
                            <p><strong>פרטי החשבון לקבלת העברות:</strong></p>
                            <div style=""background-color: #f3f4f6; border-radius: 8px; padding: 15px; margin: 15px 0; font-family: monospace;"">
                                <strong>🏦 בנק הפועלים (12)</strong><br>
                                📍 סניף: 638<br>
                                💳 חשבון: 367397<br>
                                👥 על שם: הילה ומוטי שגב
                            </div>
                            
                            <div style=""background-color: #f0f9ff; border: 1px solid #0ea5e9; border-radius: 8px; padding: 15px; margin: 15px 0;"">
                                <p style=""margin: 0; color: #0c4a6e; font-size: 14px;"">
                                    <strong>🏠 עבור הבניין:</strong> {buildingAddress}<br>
                                    <strong>🚪 דירה:</strong> {apartmentNumber}<br>
                                    <strong>👤 דייר:</strong> {tenantName}
                                </p>
                            </div>
                        </td>
                    </tr>
                    <tr>
                        <td class=""footer"">
                            <p>© 2025 מערכת ניהול ועד בית - כל הזכויות שמורות</p>
                            <p>הודעה אוטומטית ממערכת ניהול ועד הבית</p>
                        </td>
                    </tr>
                </table>
            </td>
        </tr>
    </table>
</body>
</html>";
        }


        private string GenerateBankTransferNotificationEmailText(string tenantName, string tenantEmail,
            string apartmentNumber, string buildingNumber, string fullBuildingAddress, decimal amount,
            string subscriptionDetails, DateTime requestDate)
        {
            var buildingPart = !string.IsNullOrEmpty(buildingNumber) ? $", בניין {buildingNumber}" : "";
            var formattedDate = requestDate.ToString("dd/MM/yyyy HH:mm");

            return $@"
בקשת העברה בנקאית חדשה - מערכת ניהול ועד בית

דייר חדש ביקש לבצע העברה בנקאית עבור מנוי במערכת ועד הבית.

פרטי הבקשה:
שם הדייר: {tenantName}
כתובת מייל: {tenantEmail}
דירה: {apartmentNumber}{buildingPart}
סכום: ₪{amount:N2}
פרטי מנוי: {subscriptionDetails ?? "לא צוין"}
תאריך הבקשה: {formattedDate}

פעולות נדרשות:
• בדוק את פרטי החשבון הבנקאי לקבלת ההעברה
• עקוב אחר קבלת הכסף בחשבון הבנק
• לאחר קבלת ההעברה, עדכן את המערכת בהתאם
• שלח אישור למשתמש על קבלת התשלום
• במקרה של בעיה, צור קשר עם הדייר בכתובת המייל המצורפת

פרטי החשבון לקבלת העברות:
בנק הפועלים (12)
סניף: 638
חשבון: 367397
על שם: הילה ומוטי שגב

© 2025 מערכת ניהול ועד בית
הודעה אוטומטית ממערכת ניהול ועד הבית";
        }

        #endregion

        #endregion

        // Add this method to EmailService.cs class (after the existing email methods)

        public async Task<bool> SendAdminRegistrationNotificationAsync(string adminEmail, string newUserName,
            string newUserEmail, string buildingAddress, string userPhone)
        {
            try
            {
                _logger.LogInformation($"Attempting to send admin registration notification to {adminEmail}");

                var sender = new SendSmtpEmailSender(_senderName, _senderEmail);
                var recipient = new SendSmtpEmailTo(adminEmail, "מנהל המערכת");
                var subject = $"הרשמה חדשה למערכת - {newUserName}";

                var htmlContent = GenerateAdminRegistrationNotificationHtml(newUserName, newUserEmail, buildingAddress, userPhone);
                var plainTextContent = GenerateAdminRegistrationNotificationText(newUserName, newUserEmail, buildingAddress, userPhone);

                var sendSmtpEmail = new SendSmtpEmail
                {
                    Sender = sender,
                    To = new List<SendSmtpEmailTo> { recipient },
                    Subject = subject,
                    HtmlContent = htmlContent,
                    TextContent = plainTextContent
                };

                _logger.LogInformation($"Sending admin registration notification with Brevo API...");
                var result = await _emailApi.SendTransacEmailAsync(sendSmtpEmail);

                if (result != null && !string.IsNullOrEmpty(result.MessageId))
                {
                    _logger.LogInformation($"Admin registration notification sent successfully. MessageId: {result.MessageId}");
                    return true;
                }
                else
                {
                    _logger.LogError($"Failed to send admin registration notification - no message ID returned");
                    return false;
                }
            }
            catch (ApiException ex)
            {
                _logger.LogError(ex, $"Brevo API exception while sending admin registration notification. Status: {ex.ErrorCode}, Message: {ex.Message}");
                return false;
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, $"Exception occurred while sending admin registration notification");
                return false;
            }
        }

        #region Admin Registration Notification Email Templates

        private string GenerateAdminRegistrationNotificationHtml(string newUserName, string newUserEmail,
            string buildingAddress, string userPhone)
        {
            // Values come from users: encode them before they go into the HTML
            newUserName = H(newUserName);
            newUserEmail = H(newUserEmail);
            buildingAddress = H(buildingAddress);
            userPhone = H(userPhone);
            var registrationTime = DateTime.Now.ToString("dd/MM/yyyy HH:mm");

            return $@"<!DOCTYPE html>
<html dir=""rtl"" lang=""he"">
<head>
    <meta charset=""UTF-8"">
    <meta name=""viewport"" content=""width=device-width, initial-scale=1.0"">
    <title>הרשמה חדשה למערכת</title>
    <style>
        body {{
            font-family: 'Segoe UI', Tahoma, Geneva, Verdana, Arial, sans-serif;
            direction: rtl;
            text-align: right;
            background-color: #f5f5f5;
            margin: 0;
            padding: 0;
            width: 100% !important;
            min-width: 100%;
        }}
        table {{
            border-collapse: collapse;
        }}
        .email-wrapper {{
            width: 100%;
            background-color: #f5f5f5;
            padding: 20px 0;
        }}
        .email-container {{
            max-width: 600px;
            margin: 0 auto;
            background-color: white;
            border-radius: 10px;
            box-shadow: 0 2px 10px rgba(0,0,0,0.1);
            overflow: hidden;
        }}
        .header {{
            background: linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%);
            color: white;
            padding: 30px 20px;
            text-align: center;
        }}
        .notification-icon {{
            font-size: 36px;
            margin-bottom: 15px;
        }}
        .header h1 {{
            margin: 0 0 10px 0;
            font-size: 24px;
            line-height: 1.2;
        }}
        .header p {{
            margin: 0;
            font-size: 16px;
        }}
        .content {{
            padding: 30px 20px;
            direction: rtl;
            text-align: right;
        }}
        .content h2 {{
            margin: 0 0 15px 0;
            font-size: 20px;
            color: #333;
        }}
        .content p {{
            margin: 0 0 15px 0;
            line-height: 1.6;
            font-size: 16px;
            color: #555;
        }}
        .user-details {{
            background-color: #f8fafc;
            border: 2px solid #e2e8f0;
            border-radius: 8px;
            padding: 20px;
            margin: 20px 0;
        }}
        .user-details h3 {{
            margin-top: 0;
            margin-bottom: 15px;
            color: #1e293b;
            border-bottom: 2px solid #2563eb;
            padding-bottom: 10px;
            text-align: right;
            font-size: 18px;
        }}
        .details-table {{
            width: 100%;
            border-collapse: collapse;
            direction: rtl;
        }}
        .details-table td {{
            padding: 12px 8px;
            border-bottom: 1px solid #e2e8f0;
            vertical-align: top;
            font-size: 14px;
        }}
        .details-table tr:last-child td {{
            border-bottom: none;
        }}
        .detail-label {{
            font-weight: bold;
            color: #374151;
            text-align: right;
            width: 40%;
        }}
        .detail-value {{
            color: #6b7280;
            text-align: left;
            width: 60%;
        }}
        .footer {{
            background-color: #f8f9fa;
            padding: 20px;
            text-align: center;
            color: #6c757d;
            font-size: 14px;
            line-height: 1.4;
        }}
        .footer p {{
            margin: 0 0 5px 0;
        }}
    </style>
</head>
<body>
    <table role=""presentation"" cellpadding=""0"" cellspacing=""0"" border=""0"" width=""100%"" class=""email-wrapper"">
        <tr>
            <td align=""center"">
                <table role=""presentation"" cellpadding=""0"" cellspacing=""0"" border=""0"" class=""email-container"" style=""width: 600px;"">
                    <tr>
                        <td class=""header"">
                            <div class=""notification-icon"">🏠</div>
                            <h1>הרשמה חדשה למערכת</h1>
                            <p>מערכת ניהול ועד בית</p>
                        </td>
                    </tr>
                    <tr>
                        <td class=""content"">
                            <h2>הרשמה חדשה במערכת</h2>
                            <p>משתמש חדש השלים הרשמה למערכת ניהול ועד בית.</p>
                            
                            <div class=""user-details"">
                                <h3>פרטי המשתמש החדש:</h3>
                                <table class=""details-table"" role=""presentation"" cellpadding=""0"" cellspacing=""0"" border=""0"">
                                    <tr>
                                        <td class=""detail-label"">שם מלא:</td>
                                        <td class=""detail-value"">{newUserName}</td>
                                    </tr>
                                    <tr>
                                        <td class=""detail-label"">כתובת מייל:</td>
                                        <td class=""detail-value"">{newUserEmail}</td>
                                    </tr>
                                    <tr>
                                        <td class=""detail-label"">טלפון:</td>
                                        <td class=""detail-value"">{userPhone ?? "לא צוין"}</td>
                                    </tr>
                                    <tr>
                                        <td class=""detail-label"">כתובת בניין:</td>
                                        <td class=""detail-value"">{buildingAddress ?? "לא צוין"}</td>
                                    </tr>
                                    <tr>
                                        <td class=""detail-label"">תאריך הרשמה:</td>
                                        <td class=""detail-value"">{registrationTime}</td>
                                    </tr>
                                </table>
                            </div>
                            
                            <p>המשתמש הושלם את תהליך אימות המייל ונוצר חשבון פעיל במערכת.</p>
                        </td>
                    </tr>
                    <tr>
                        <td class=""footer"">
                            <p>© 2025 מערכת ניהול ועד בית - כל הזכויות שמורות</p>
                            <p>הודעה אוטומטית ממערכת ניהול ועד הבית</p>
                        </td>
                    </tr>
                </table>
            </td>
        </tr>
    </table>
</body>
</html>";
        }

        private string GenerateAdminRegistrationNotificationText(string newUserName, string newUserEmail,
            string buildingAddress, string userPhone)
        {
            var registrationTime = DateTime.Now.ToString("dd/MM/yyyy HH:mm");

            return $@"
הרשמה חדשה למערכת ניהול ועד בית

משתמש חדש השלים הרשמה למערכת:

פרטי המשתמש החדש:
שם מלא: {newUserName}
כתובת מייל: {newUserEmail}
טלפון: {userPhone ?? "לא צוין"}
כתובת בניין: {buildingAddress ?? "לא צוין"}
תאריך הרשמה: {registrationTime}

המשתמש השלים את תהליך אימות המייל ונוצר חשבון פעיל במערכת.

© 2025 מערכת ניהול ועד בית
הודעה אוטומטית ממערכת ניהול ועד הבית";
        }

        #endregion

    }







}