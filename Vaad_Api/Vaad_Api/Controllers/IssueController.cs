using System.Net;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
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

    // Stays public: the landing-page contact widget (components/landing/ChatWidget.jsx) posts here without a login
    [AllowAnonymous]
    [EnableRateLimiting(AuthRateLimit.Policy)] // public contact form: limit email spam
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

            // Public form (also the landing-page contact widget): keep fields bounded and the reply address sane
            if (request.FullName.Length > 100 || request.Subject.Length > 200 || request.Email.Length > 200 ||
                (request.Phone?.Length ?? 0) > 30 || (request.Text?.Length ?? 0) > 2000)
            {
                return BadRequest(new { message = "אחד השדות ארוך מדי" });
            }

            if (!new System.ComponentModel.DataAnnotations.EmailAddressAttribute().IsValid(request.Email.Trim()) ||
                request.Email.IndexOfAny(new[] { '\r', '\n' }) >= 0)
            {
                return BadRequest(new { message = "כתובת אימייל לא תקינה" });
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

    /*
     * Help request from inside the app (Pages/Issues/Issue.jsx, signed in): contact details prefilled from the user,
     * a category (technical | billing | operational | suggestion), urgency (normal | urgent), the active building and an
     * optional screenshot / file (jpg, png, gif, webp, pdf, up to 5MB). Same emails as AddIssue, with the extra fields.
     */
    private const string IssueFilesRoot = @"c:\images\issues";
    private const long MaxAttachmentBytes = 5 * 1024 * 1024;
    private static readonly Dictionary<string, byte[][]> AttachmentSignatures = new()
    {
        [".jpg"] = new[] { new byte[] { 0xFF, 0xD8, 0xFF } },
        [".jpeg"] = new[] { new byte[] { 0xFF, 0xD8, 0xFF } },
        [".png"] = new[] { new byte[] { 0x89, 0x50, 0x4E, 0x47 } },
        [".gif"] = new[] { new byte[] { 0x47, 0x49, 0x46, 0x38 } },
        [".webp"] = new[] { new byte[] { 0x52, 0x49, 0x46, 0x46 } },
        [".pdf"] = new[] { new byte[] { 0x25, 0x50, 0x44, 0x46 } },
    };

    private int? CurrentUserId() => int.TryParse(User.FindFirst("userId")?.Value, out var id) ? id : null;

    private static string BuildingLabel(VaadReact.Server.Models.Building b) =>
        string.Join(", ", new[] { string.Join(" ", new[] { b.Address, b.AddressNumber }.Where(x => !string.IsNullOrWhiteSpace(x))), b.City }
            .Where(x => !string.IsNullOrWhiteSpace(x)));

    // Who is asking: prefill for the form (name, email, phone, the user's buildings) + their recent requests
    [Authorize]
    [HttpGet("my")]
    public async Task<IActionResult> GetMyIssues()
    {
        var userId = CurrentUserId();
        if (userId == null) return Unauthorized();

        var user = await _context.Users.AsNoTracking().FirstOrDefaultAsync(u => u.UserID == userId);
        if (user == null) return Unauthorized();

        var buildings = await _context.UserBuildings.AsNoTracking()
            .Where(ub => ub.UserID == userId && ub.IsActive)
            .Select(ub => ub.Building)
            .Distinct()
            .ToListAsync();

        var email = user.Email;
        var issues = await _context.Issues.AsNoTracking()
            .Where(i => i.UserId == userId || (i.UserId == null && i.Email == email))
            .OrderByDescending(i => i.Id)
            .Take(8)
            .Select(i => new { id = i.Id, subject = i.Subject, category = i.Category, urgency = i.Urgency, status = i.Status, createdAt = i.CreatedAt })
            .ToListAsync();

        return Ok(new
        {
            contact = new { fullName = user.FullName, email = user.Email, phone = user.Phone },
            buildings = buildings.Where(b => b != null).Select(b => new { buildingId = b!.BuildingID, name = BuildingLabel(b) }),
            issues = issues.Select(i => new
            {
                i.id,
                i.subject,
                i.category,
                categoryName = i.category != null && IssueOptions.Categories.TryGetValue(i.category, out var c) ? c : null,
                i.urgency,
                status = i.status == IssueStatus.Resolved || i.status == IssueStatus.Closed ? "resolved" : "in_progress",
                statusName = i.status == IssueStatus.Resolved || i.status == IssueStatus.Closed ? "טופל" : "בטיפול",
                i.createdAt
            })
        });
    }

    [Authorize]
    [EnableRateLimiting(AuthRateLimit.Policy)]
    [HttpPost("support")]
    [RequestSizeLimit(6 * 1024 * 1024)]
    public async Task<IActionResult> AddSupportIssue([FromForm] SupportIssueForm form)
    {
        try
        {
            var userId = CurrentUserId();
            if (userId == null) return Unauthorized();

            var fullName = form.FullName?.Trim() ?? string.Empty;
            var email = form.Email?.Trim() ?? string.Empty;
            var phone = form.Phone?.Trim();
            var subject = form.Subject?.Trim() ?? string.Empty;
            var text = form.Text?.Trim();
            var category = form.Category?.Trim().ToLowerInvariant();
            var urgency = string.IsNullOrWhiteSpace(form.Urgency) ? "normal" : form.Urgency.Trim().ToLowerInvariant();

            if (fullName.Length < 2) return BadRequest(new { message = "יש להזין שם מלא" });
            if (subject.Length == 0) return BadRequest(new { message = "נושא הפנייה הוא שדה חובה" });
            if (category == null || !IssueOptions.Categories.ContainsKey(category)) return BadRequest(new { message = "יש לבחור סוג פנייה" });
            if (!IssueOptions.Urgencies.ContainsKey(urgency)) return BadRequest(new { message = "דחיפות לא תקינה" });
            if (fullName.Length > 100 || subject.Length > 200 || email.Length > 200 || (phone?.Length ?? 0) > 30 || (text?.Length ?? 0) > 2000)
                return BadRequest(new { message = "אחד השדות ארוך מדי" });
            if (!new System.ComponentModel.DataAnnotations.EmailAddressAttribute().IsValid(email) || email.IndexOfAny(new[] { '\r', '\n' }) >= 0)
                return BadRequest(new { message = "כתובת אימייל לא תקינה" });

            // The building must be one of the user's
            VaadReact.Server.Models.Building? building = null;
            if (form.BuildingId is int bid && bid > 0)
            {
                building = await _context.UserBuildings.AsNoTracking()
                    .Where(ub => ub.UserID == userId && ub.BuildingID == bid && ub.IsActive)
                    .Select(ub => ub.Building)
                    .FirstOrDefaultAsync();
            }

            // Optional attachment: checked by size, extension and file signature; stored outside the web root
            string? attachmentPath = null;
            string? attachmentName = null;
            if (form.Attachment != null && form.Attachment.Length > 0)
            {
                if (form.Attachment.Length > MaxAttachmentBytes) return BadRequest(new { message = "הקובץ גדול מ-5MB" });
                var ext = Path.GetExtension(form.Attachment.FileName ?? string.Empty).ToLowerInvariant();
                if (!AttachmentSignatures.TryGetValue(ext, out var signatures))
                    return BadRequest(new { message = "אפשר לצרף תמונה (JPG, PNG, GIF, WEBP) או PDF" });

                var head = new byte[8];
                await using (var probe = form.Attachment.OpenReadStream())
                {
                    var read = await probe.ReadAsync(head.AsMemory(0, head.Length));
                    if (!signatures.Any(sig => read >= sig.Length && head.Take(sig.Length).SequenceEqual(sig)))
                        return BadRequest(new { message = "הקובץ אינו תקין" });
                }

                var folder = Path.Combine(IssueFilesRoot, DateTime.UtcNow.ToString("yyyy-MM"));
                Directory.CreateDirectory(folder);
                var fileName = $"{DateTime.UtcNow:yyyyMMddHHmmss}_{Guid.NewGuid():N}{ext}";
                await using (var target = System.IO.File.Create(Path.Combine(folder, fileName)))
                {
                    await form.Attachment.CopyToAsync(target);
                }
                attachmentPath = Path.Combine(DateTime.UtcNow.ToString("yyyy-MM"), fileName);
                attachmentName = Path.GetFileName(form.Attachment.FileName ?? fileName);
                if (attachmentName.Length > 200) attachmentName = attachmentName[^200..];
            }

            var issue = new Issue
            {
                FullName = fullName,
                Email = email,
                Phone = phone,
                Subject = subject,
                Text = text,
                Category = category,
                Urgency = urgency,
                UserId = userId,
                BuildingId = building?.BuildingID,
                AttachmentPath = attachmentPath,
                AttachmentName = attachmentName,
                CreatedAt = DateTime.UtcNow
            };
            _context.Issues.Add(issue);
            await _context.SaveChangesAsync();

            var request = new IssueRequest
            {
                FullName = fullName,
                Email = email,
                Phone = phone,
                Subject = subject,
                Text = text,
                Category = IssueOptions.Categories[category],
                Urgency = IssueOptions.Urgencies[urgency],
                BuildingName = building != null ? $"{BuildingLabel(building)} (#{building.BuildingID})" : null,
                AttachmentName = attachmentName
            };

            var emailSent = false;
            try
            {
                await SendUserConfirmationEmail(request);
                emailSent = true;
                await SendAdminNotificationEmail(request, issue.Id);
            }
            catch (Exception emailEx)
            {
                _logger.LogError(emailEx, "Failed to send email notifications for issue ID: {IssueId}", issue.Id);
            }

            return Ok(new
            {
                success = true,
                issueId = issue.Id,
                email,
                emailSent,
                message = "פנייתך התקבלה ונחזור אליך בהקדם"
            });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Unexpected error while creating support issue");
            _loggerService.LogErrorAsync("IssueController", "AddSupportIssue", ex, $"User: {CurrentUserId()}");
            return StatusCode(500, new { message = "אירעה שגיאה במערכת. אנא נסה שנית." });
        }
    }

    // Admin (vaad-admin "פניות" screen): every request, newest first (up to 2000), with the building, type / urgency
    // names and whether a file is attached. Filtering and paging happen in the screen.
    [HttpGet("admin/list")]
    [Authorize(Policy = "AdminOnly")]
    public async Task<IActionResult> GetAdminIssues()
    {
        var issues = await _context.Issues.AsNoTracking()
            .OrderByDescending(i => i.Id)
            .Take(2000)
            .ToListAsync();

        var buildingIds = issues.Where(i => i.BuildingId.HasValue).Select(i => i.BuildingId!.Value).Distinct().ToList();
        var buildings = await _context.Buildings.AsNoTracking()
            .Where(b => buildingIds.Contains(b.BuildingID))
            .ToDictionaryAsync(b => b.BuildingID, b => BuildingLabel(b));

        return Ok(issues.Select(i => new
        {
            id = i.Id,
            fullName = i.FullName,
            email = i.Email,
            phone = i.Phone,
            subject = i.Subject,
            text = i.Text,
            createdAt = i.CreatedAt,
            updatedAt = i.UpdatedAt,
            status = (int)i.Status,
            category = i.Category,
            categoryName = i.Category != null && IssueOptions.Categories.TryGetValue(i.Category, out var c) ? c : null,
            urgency = i.Urgency,
            urgencyName = i.Urgency != null && IssueOptions.Urgencies.TryGetValue(i.Urgency, out var u) ? u : null,
            buildingId = i.BuildingId,
            buildingName = i.BuildingId.HasValue && buildings.TryGetValue(i.BuildingId.Value, out var bn) ? bn : null,
            userId = i.UserId,
            source = i.UserId.HasValue ? "app" : "public",
            hasAttachment = !string.IsNullOrEmpty(i.AttachmentPath),
            attachmentName = i.AttachmentName
        }));
    }

    // Admin: mark a request in progress / resolved (shown to the user as "בטיפול" / "טופל")
    [HttpPut("issues/{id:int}/status")]
    [Authorize(Policy = "AdminOnly")]
    public async Task<IActionResult> UpdateIssueStatus(int id, [FromBody] IssueStatusRequest request)
    {
        var issue = await _context.Issues.FindAsync(id);
        if (issue == null) return NotFound(new { message = "Issue not found" });
        if (request == null || !Enum.IsDefined(typeof(IssueStatus), request.Status)) return BadRequest(new { message = "Invalid status" });
        var wasResolved = issue.Status == IssueStatus.Resolved;
        issue.Status = request.Status;
        issue.UpdatedAt = DateTime.UtcNow;
        await _context.SaveChangesAsync();

        // Marked "טופל" (and wasn't already): tell the requester. A failed email doesn't undo the status.
        bool? emailSent = null;
        if (request.Status == IssueStatus.Resolved && !wasResolved && !string.IsNullOrWhiteSpace(issue.Email))
        {
            try
            {
                var safeSubject = (issue.Subject ?? string.Empty).Replace("\r", " ").Replace("\n", " ");
                emailSent = await _emailService.SendEmailAsync(
                    issue.Email.Trim(),
                    $"הפנייה שלך מס' {issue.Id} טופלה - {safeSubject}",
                    GenerateResolvedEmailHtml(issue));
            }
            catch (Exception ex)
            {
                emailSent = false;
                _logger.LogError(ex, "Failed to send resolved email for issue {IssueId}", issue.Id);
            }
        }

        return Ok(new { success = true, id, status = issue.Status, emailSent });
    }

    private static string GenerateResolvedEmailHtml(Issue issue)
    {
        var name = WebUtility.HtmlEncode(issue.FullName ?? string.Empty);
        var subject = WebUtility.HtmlEncode(issue.Subject ?? string.Empty);
        var created = issue.CreatedAt.ToLocalTime().ToString("dd/MM/yyyy");
        return $@"
        <!DOCTYPE html>
        <html dir=""rtl"" lang=""he"">
        <head><meta charset=""UTF-8""><meta name=""viewport"" content=""width=device-width, initial-scale=1.0""><title>הפנייה טופלה</title></head>
        <body style=""margin:0;padding:20px;background:#f5f5f5;font-family:'Segoe UI',Tahoma,Arial,sans-serif;direction:rtl;text-align:right;"">
            <div style=""max-width:600px;margin:0 auto;background:#ffffff;border-radius:10px;overflow:hidden;box-shadow:0 2px 10px rgba(0,0,0,0.08);"">
                <div style=""background:#005C55;color:#ffffff;padding:24px 28px;"">
                    <div style=""font-size:20px;font-weight:700;"">✓ הפנייה שלך טופלה</div>
                    <div style=""font-size:14px;opacity:.9;margin-top:4px;"">פנייה מס' {issue.Id}</div>
                </div>
                <div style=""padding:24px 28px;color:#1f2937;font-size:15px;line-height:1.6;"">
                    <p style=""margin:0 0 12px;"">שלום {name},</p>
                    <p style=""margin:0 0 16px;"">רצינו לעדכן שהפנייה שפתחת טופלה וסומנה כסגורה.</p>
                    <div style=""background:#f3f6f6;border-radius:8px;padding:14px 16px;margin:0 0 16px;"">
                        <div><strong>נושא:</strong> {subject}</div>
                        <div><strong>נפתחה בתאריך:</strong> {created}</div>
                    </div>
                    <p style=""margin:0 0 16px;"">אם משהו עדיין לא עובד כמו שצריך, אפשר לפתוח קריאה חדשה במערכת (תפריט ← פתיחת קריאת עזרה) ונחזור אליך בהקדם.</p>
                    <p style=""margin:0;"">תודה,<br>צוות וועד AI</p>
                </div>
            </div>
        </body>
        </html>";
    }

    // Admin: the request's attachment
    [HttpGet("issues/{id:int}/attachment")]
    [Authorize(Policy = "AdminOnly")]
    public async Task<IActionResult> GetIssueAttachment(int id)
    {
        var issue = await _context.Issues.AsNoTracking().FirstOrDefaultAsync(i => i.Id == id);
        if (issue?.AttachmentPath == null) return NotFound(new { message = "No attachment" });
        var root = Path.GetFullPath(IssueFilesRoot);
        var full = Path.GetFullPath(Path.Combine(root, issue.AttachmentPath));
        if (!full.StartsWith(root, StringComparison.OrdinalIgnoreCase) || !System.IO.File.Exists(full)) return NotFound(new { message = "No attachment" });
        var contentType = Path.GetExtension(full).ToLowerInvariant() switch
        {
            ".png" => "image/png",
            ".gif" => "image/gif",
            ".webp" => "image/webp",
            ".pdf" => "application/pdf",
            _ => "image/jpeg"
        };
        return PhysicalFile(full, contentType, issue.AttachmentName ?? Path.GetFileName(full));
    }

    private async Task SendUserConfirmationEmail(IssueRequest request)
    {
        var subject = "אישור קבלת פנייה - מערכת ניהול ועד בית";
        var htmlContent = GenerateUserConfirmationEmailHtml(request);

        await _emailService.SendEmailAsync(request.Email, subject, htmlContent);
    }

    private async Task SendAdminNotificationEmail(IssueRequest request, int issueId)
    {
        // Who hears about a new request: Issues:NotifyEmails (appsettings), else the support mailbox + the system admins
        var recipients = (_config.GetSection("Issues:NotifyEmails").Get<string[]>() ?? Array.Empty<string>())
            .Where(e => !string.IsNullOrWhiteSpace(e))
            .ToList();
        if (recipients.Count == 0)
        {
            recipients.Add("vaadbite@gmail.com");
            recipients.AddRange(_config.GetSection("Admin:Emails").Get<string[]>() ?? Array.Empty<string>());
        }

        // The email subject is a header: no line breaks from user input
        var safeSubject = (request.Subject ?? string.Empty).Replace("\r", " ").Replace("\n", " ");
        var urgentTag = request.Urgency == IssueOptions.Urgencies["urgent"] ? "[דחופה] " : string.Empty;
        var subject = $"{urgentTag}פנייה חדשה מס' {issueId} - {safeSubject}";
        var htmlContent = GenerateAdminNotificationEmailHtml(request, issueId);

        foreach (var to in recipients.Select(e => e.Trim()).Distinct(StringComparer.OrdinalIgnoreCase))
        {
            try
            {
                await _emailService.SendEmailAsync(to, subject, htmlContent);
            }
            catch (Exception ex)
            {
                // One failed address must not stop the others
                _logger.LogError(ex, "Failed to send new-issue notification {IssueId} to {Recipient}", issueId, to);
            }
        }
    }

    // Every user-supplied value is HTML-encoded before it goes into an email body
    private static IssueRequest HtmlEncoded(IssueRequest request) => new IssueRequest
    {
        FullName = WebUtility.HtmlEncode(request.FullName ?? string.Empty),
        Email = WebUtility.HtmlEncode(request.Email ?? string.Empty),
        Phone = string.IsNullOrEmpty(request.Phone) ? request.Phone : WebUtility.HtmlEncode(request.Phone),
        Subject = WebUtility.HtmlEncode(request.Subject ?? string.Empty),
        Text = string.IsNullOrEmpty(request.Text) ? request.Text : WebUtility.HtmlEncode(request.Text),
        Category = string.IsNullOrEmpty(request.Category) ? request.Category : WebUtility.HtmlEncode(request.Category),
        Urgency = string.IsNullOrEmpty(request.Urgency) ? request.Urgency : WebUtility.HtmlEncode(request.Urgency),
        BuildingName = string.IsNullOrEmpty(request.BuildingName) ? request.BuildingName : WebUtility.HtmlEncode(request.BuildingName),
        AttachmentName = string.IsNullOrEmpty(request.AttachmentName) ? request.AttachmentName : WebUtility.HtmlEncode(request.AttachmentName)
    };

    private string GenerateUserConfirmationEmailHtml(IssueRequest request)
    {
        request = HtmlEncoded(request);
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
        request = HtmlEncoded(request);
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
                            </tr>{(!string.IsNullOrEmpty(request.Category) ? $@"
                            <tr>
                                <td><strong>סוג פנייה:</strong></td>
                                <td>{request.Category}</td>
                            </tr>" : "")}{(!string.IsNullOrEmpty(request.Urgency) ? $@"
                            <tr>
                                <td><strong>דחיפות:</strong></td>
                                <td>{request.Urgency}</td>
                            </tr>" : "")}{(!string.IsNullOrEmpty(request.BuildingName) ? $@"
                            <tr>
                                <td><strong>בניין:</strong></td>
                                <td>{request.BuildingName}</td>
                            </tr>" : "")}{(!string.IsNullOrEmpty(request.AttachmentName) ? $@"
                            <tr>
                                <td><strong>קובץ מצורף:</strong></td>
                                <td>{request.AttachmentName} (במערכת הניהול: api/Issue/issues/{issueId}/attachment)</td>
                            </tr>" : "")}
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

    // Every issue (names, emails, phones): system admins only
    [HttpGet("issues")]
    [Authorize(Policy = "AdminOnly")]
    public async Task<IActionResult> GetIssues([FromQuery] int page = 1, [FromQuery] int pageSize = 10)
    {
        try
        {
            page = Math.Max(1, page);
            pageSize = Math.Clamp(pageSize, 1, 100);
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
    [Authorize(Policy = "AdminOnly")]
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

    // Filled by AddSupportIssue (display names), not read from the public form
    [System.Text.Json.Serialization.JsonIgnore] public string? Category { get; set; }
    [System.Text.Json.Serialization.JsonIgnore] public string? Urgency { get; set; }
    [System.Text.Json.Serialization.JsonIgnore] public string? BuildingName { get; set; }
    [System.Text.Json.Serialization.JsonIgnore] public string? AttachmentName { get; set; }
}

// In-app help request (multipart: fields + optional file)
public class SupportIssueForm
{
    public string? FullName { get; set; }
    public string? Email { get; set; }
    public string? Phone { get; set; }
    public string? Subject { get; set; }
    public string? Text { get; set; }
    public string? Category { get; set; }
    public string? Urgency { get; set; }
    public int? BuildingId { get; set; }
    public IFormFile? Attachment { get; set; }
}

public class IssueStatusRequest
{
    public IssueStatus Status { get; set; }
}