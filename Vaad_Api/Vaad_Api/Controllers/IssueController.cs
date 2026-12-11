using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Vaad_Api.ModelDTO;
using Vaad_Api.Services;
using VaadReact.Server.Data;

[ApiController]
[Route("api/[controller]")]
public class IssueController : ControllerBase
{
    private readonly IConfiguration _config;
    public ApplicationDbContext _context;
    private readonly ILogger<IssueController> _logger;
    private readonly IEmailService _emailService;
    private readonly ILoggerService _loggerService;

    public IssueController(IConfiguration config, ApplicationDbContext context, ILogger<IssueController> logger, IEmailService emailService, ILoggerService loggerService)
    {
        _config = config;
        _context = context;
        _logger = logger;
        _emailService = emailService;
        _loggerService = loggerService;
    }

    [HttpPost("AddIssue")]
    public async Task<IActionResult> AddIssue([FromBody] IssueRequest request)
    {
        try
        {
            _logger.LogInformation("Received new issue request for: {FullName}", request.FullName);

            // Validate the request
            if (string.IsNullOrWhiteSpace(request.FullName))
            {
                return BadRequest(new { message = "Full name is required" });
            }

            if (string.IsNullOrWhiteSpace(request.Subject))
            {
                return BadRequest(new { message = "Subject is required" });
            }

            if (string.IsNullOrWhiteSpace(request.Email))
            {
                return BadRequest(new { message = "Email is required" });
            }

            // Create new issue entity
            var issue = new Issue
            {
                FullName = request.FullName.Trim(),
                Subject = request.Subject.Trim(),
                Text = request.Text?.Trim(),
                Email = request.Email.Trim(), // Make sure to add Email property to Issue model
                Phone = request.Phone?.Trim(), // Make sure to add Phone property to Issue model
                CreatedAt = DateTime.UtcNow // Make sure to add CreatedAt property to Issue model
            };

            // Add to database
            _context.Issues.Add(issue);
            await _context.SaveChangesAsync();

            _logger.LogInformation("Issue created successfully with ID: {IssueId}", issue.Id);

            // Send email notifications
            try
            {
                // Send confirmation email to the user
                await SendUserConfirmationEmail(request);

                // Send notification email to admin/support team
                await SendAdminNotificationEmail(request, issue.Id);

                _logger.LogInformation("Email notifications sent successfully for issue ID: {IssueId}", issue.Id);
            }
            catch (Exception emailEx)
            {
                _logger.LogError(emailEx, "Failed to send email notifications for issue ID: {IssueId}", issue.Id);
                // Don't fail the entire request if email fails
            }

            // Return success response
            return Ok(new
            {
                message = "פנייתך התקבלה ונחזור אליך בהקדם",
                issueId = issue.Id,
                success = true
            });
        }
        catch (DbUpdateException ex)
        {
            _logger.LogError(ex, "Database error while creating issue");
            _loggerService.LogErrorAsync("IssueController", "AddIssue", ex, $"User: {request?.FullName}, Email: {request?.Email}");
            return StatusCode(500, new { message = "אירעה שגיאה במערכת. אנא נסה שנית." });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Unexpected error while creating issue");
            _loggerService.LogErrorAsync("IssueController", "AddIssue", ex, $"User: {request?.FullName}, Email: {request?.Email}");
            return StatusCode(500, new { message = "אירעה שגיאה במערכת. אנא נסה שנית." });
        }
    }

    private async Task SendUserConfirmationEmail(IssueRequest request)
    {
        var subject = "אישור קבלת פנייה - מערכת ניהול ועד בית";
        var htmlContent = GenerateUserConfirmationEmailHtml(request);

        await _emailService.SendEmailAsync(request.Email, subject, htmlContent);
    }

    private async Task SendAdminNotificationEmail(IssueRequest request, int issueId)
    {
        // Always send admin notifications to the main support email
        var adminEmail = "vaadbite@gmail.com";
        var subject = $"פנייה חדשה מס' {issueId} - {request.Subject}";
        var htmlContent = GenerateAdminNotificationEmailHtml(request, issueId);

        await _emailService.SendEmailAsync(adminEmail, subject, htmlContent);
    }

    private string GenerateUserConfirmationEmailHtml(IssueRequest request)
    {
        return $@"
        <!DOCTYPE html>
        <html dir=""rtl"" lang=""he"">
        <head>
            <meta charset=""UTF-8"">
            <meta name=""viewport"" content=""width=device-width, initial-scale=1.0"">
            <title>אישור קבלת פנייה</title>
            <style>
                body {{
                    font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
                    direction: rtl;
                    text-align: right;
                    background-color: #f5f5f5;
                    margin: 0;
                    padding: 20px;
                }}
                .container {{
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
                    padding: 30px;
                    text-align: center;
                }}
                .content {{
                    padding: 30px;
                }}
                .success-badge {{
                    background-color: #ecfdf5;
                    border: 2px solid #10b981;
                    border-radius: 8px;
                    padding: 20px;
                    text-align: center;
                    margin: 20px 0;
                }}
                .details-box {{
                    background-color: #f8f9fa;
                    border-radius: 8px;
                    padding: 20px;
                    margin: 20px 0;
                }}
                .footer {{
                    background-color: #f8f9fa;
                    padding: 20px;
                    text-align: center;
                    color: #6c757d;
                    font-size: 14px;
                }}
            </style>
        </head>
        <body>
            <div class=""container"">
                <div class=""header"">
                    <h1>✓ פנייתך התקבלה!</h1>
                    <p>מערכת ניהול ועד בית</p>
                </div>
                <div class=""content"">
                    <h2>שלום {request.FullName},</h2>
                    <p>תודה על פנייתך אלינו. קיבלנו את הפנייה שלך ונחזור אליך בהקדם.</p>
                    
                    <div class=""success-badge"">
                        <h3>פנייתך התקבלה ונחזור אליך בהקדם</h3>
                    </div>
                    
                    <div class=""details-box"">
                        <h3>פרטי הפנייה:</h3>
                        <p><strong>נושא:</strong> {request.Subject}</p>
                        <p><strong>תאריך:</strong> {DateTime.Now:dd/MM/yyyy HH:mm}</p>
                        {(!string.IsNullOrEmpty(request.Phone) ? $"<p><strong>טלפון ליצירת קשר:</strong> {request.Phone}</p>" : "")}
                    </div>
                    
                    <p><strong>מה הלאה?</strong></p>
                    <ul>
                        <li>אחד מנציגי ועד הבית יטפל בפנייה שלך</li>
                        <li>נחזור אליך תוך 24-48 שעות</li>
                        <li>במקרים דחופים, ניתן ליצור קשר טלפוני</li>
                    </ul>
                    
                    <p>תודה על סבלנותך ועל שיתוף הפעולה.</p>
                </div>
                <div class=""footer"">
                    <p>© 2025 מערכת ניהול ועד בית - כל הזכויות שמורות</p>
                    <p>מייל זה נשלח אוטומטית, אנא אל תשיב עליו</p>
                </div>
            </div>
        </body>
        </html>";
    }

    private string GenerateAdminNotificationEmailHtml(IssueRequest request, int issueId)
    {
        return $@"
        <!DOCTYPE html>
        <html dir=""rtl"" lang=""he"">
        <head>
            <meta charset=""UTF-8"">
            <meta name=""viewport"" content=""width=device-width, initial-scale=1.0"">
            <title>פנייה חדשה - מערכת ניהול ועד בית</title>
            <style>
                body {{
                    font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
                    direction: rtl;
                    text-align: right;
                    background-color: #f5f5f5;
                    margin: 0;
                    padding: 20px;
                }}
                .container {{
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
                    padding: 30px;
                    text-align: center;
                }}
                .content {{
                    padding: 30px;
                }}
                .alert-badge {{
                    background-color: #fef3c7;
                    border: 2px solid #f59e0b;
                    border-radius: 8px;
                    padding: 20px;
                    text-align: center;
                    margin: 20px 0;
                }}
                .details-table {{
                    width: 100%;
                    border-collapse: collapse;
                    margin: 20px 0;
                    background-color: #f8f9fa;
                    border-radius: 8px;
                    overflow: hidden;
                }}
                .details-table th,
                .details-table td {{
                    padding: 12px;
                    text-align: right;
                    border-bottom: 1px solid #e5e7eb;
                }}
                .details-table th {{
                    background-color: #374151;
                    color: white;
                    font-weight: bold;
                }}
                .message-box {{
                    background-color: #f3f4f6;
                    border: 1px solid #d1d5db;
                    border-radius: 8px;
                    padding: 15px;
                    margin: 15px 0;
                    max-height: 200px;
                    overflow-y: auto;
                }}
                .footer {{
                    background-color: #f8f9fa;
                    padding: 20px;
                    text-align: center;
                    color: #6c757d;
                    font-size: 14px;
                }}
            </style>
        </head>
        <body>
            <div class=""container"">
                <div class=""header"">
                    <h1>🔔 פנייה חדשה התקבלה</h1>
                    <p>מערכת ניהול ועד בית</p>
                </div>
                <div class=""content"">
                    <div class=""alert-badge"">
                        <h3>פנייה מס' {issueId} דורשת טיפול</h3>
                        <p>התקבלה ב: {DateTime.Now:dd/MM/yyyy HH:mm}</p>
                    </div>
                    
                    <table class=""details-table"">
                        <thead>
                            <tr>
                                <th>פרט</th>
                                <th>מידע</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr>
                                <td><strong>שם מלא:</strong></td>
                                <td>{request.FullName}</td>
                            </tr>
                            <tr>
                                <td><strong>אימייל:</strong></td>
                                <td>{request.Email}</td>
                            </tr>
                            {(!string.IsNullOrEmpty(request.Phone) ? $@"
                            <tr>
                                <td><strong>טלפון:</strong></td>
                                <td>{request.Phone}</td>
                            </tr>" : "")}
                            <tr>
                                <td><strong>נושא:</strong></td>
                                <td>{request.Subject}</td>
                            </tr>
                        </tbody>
                    </table>
                    
                    {(!string.IsNullOrEmpty(request.Text) ? $@"
                    <h3>תוכן הפנייה:</h3>
                    <div class=""message-box"">
                        {request.Text.Replace("\n", "<br>")}
                    </div>" : "")}
                    
                    <p><strong>פעולות נדרשות:</strong></p>
                    <ul>
                        <li>מענה לפונה תוך 24-48 שעות</li>
                        <li>עדכון סטטוס הפנייה במערכת</li>
                        <li>תיעוד הטיפול והפתרון</li>
                    </ul>
                </div>
                <div class=""footer"">
                    <p>© 2025 מערכת ניהול ועד בית - התראה אוטומטית</p>
                    <p>נשלחה ב: {DateTime.Now:dd/MM/yyyy HH:mm}</p>
                </div>
            </div>
        </body>
        </html>";
    }

    [HttpGet("issues")]
    [Authorize] // Assuming you want this protected
    public async Task<IActionResult> GetIssues([FromQuery] int page = 1, [FromQuery] int pageSize = 10)
    {
        try
        {
            var skip = (page - 1) * pageSize;

            var issues = await _context.Issues
                .OrderByDescending(i => i.Id) // Assuming you want newest first
                .Skip(skip)
                .Take(pageSize)
                .ToListAsync();

            var totalCount = await _context.Issues.CountAsync();

            return Ok(new
            {
                issues,
                totalCount,
                page,
                pageSize,
                totalPages = (int)Math.Ceiling(totalCount / (double)pageSize)
            });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error retrieving issues");
            _loggerService.LogErrorAsync("IssueController", "GetIssues", ex, $"Page: {page}, PageSize: {pageSize}");
            return StatusCode(500, new { message = "Error retrieving issues" });
        }
    }

    [HttpGet("issues/{id}")]
    [Authorize]
    public async Task<IActionResult> GetIssue(int id)
    {
        try
        {
            var issue = await _context.Issues.FindAsync(id);

            if (issue == null)
            {
                return NotFound(new { message = "Issue not found" });
            }

            return Ok(issue);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error retrieving issue {IssueId}", id);
            _loggerService.LogErrorAsync("IssueController", "GetIssue", ex, $"Issue ID: {id}");
            return StatusCode(500, new { message = "Error retrieving issue" });
        }
    }
}

// Request DTO for the frontend
public class IssueRequest
{
    public string FullName { get; set; }
    public string Email { get; set; }
    public string Phone { get; set; }
    public string Subject { get; set; }
    public string Text { get; set; }
}