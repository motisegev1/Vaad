using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http.Extensions;
using Microsoft.AspNetCore.Server.Kestrel.Core;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using System.Text;
using System.Text.Encodings.Web;
using System.Text.Json;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.RateLimiting;
using Vaad_Api.Middleware;
using Vaad_Api.Services;
using Vaad_Api.Validation;
using VaadReact.Server.Data;

var builder = WebApplication.CreateBuilder(args);

// Force Development environment when debugging
#if DEBUG
    builder.Environment.EnvironmentName = "Development";
    Console.WriteLine("🔧 FORCED Environment to Development");
#endif

// Add services to the container
builder.Services.AddControllers(options =>
{
    // Add global exception filter
    options.Filters.Add<Vaad_Api.Filters.GlobalExceptionFilter>();
    // Add global logging action filter
    options.Filters.Add<Vaad_Api.Filters.LoggingActionFilter>();
})
// Empty / mistyped form values, Hebrew validation messages, readable save errors
.AddFriendlyValidation();
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen();

// ✅ Configure Kestrel to handle longer URLs (keeping your existing config)
builder.Services.Configure<KestrelServerOptions>(options =>
{
    options.Limits.MaxRequestLineSize = 16384;
    options.Limits.MaxRequestHeadersTotalSize = 65536;
    options.Limits.MaxRequestHeaderCount = 100;
});

// ✅ Configure routing (keeping your existing config)
builder.Services.Configure<RouteOptions>(options =>
{
    options.LowercaseUrls = false;
    options.LowercaseQueryStrings = false;
});

// The DbContext reads the caller (userId / buildingId claims) for soft delete + change history
builder.Services.AddHttpContextAccessor();

// Database context WITH RETRY LOGIC (keeping your existing config)
var connectionString = builder.Configuration.GetConnectionString("DefaultConnection");
Console.WriteLine($"🔧 Environment: {builder.Environment.EnvironmentName}");

builder.Services.AddDbContext<ApplicationDbContext>((services, options) =>
{
    options.AddInterceptors(new Vaad_Api.Middleware.SqlTimingInterceptor(services.GetRequiredService<IHttpContextAccessor>()));
    options.UseSqlServer(connectionString,
        sqlServerOptions =>
        {
            sqlServerOptions.EnableRetryOnFailure(
                maxRetryCount: 5,
                maxRetryDelay: TimeSpan.FromSeconds(30),
                errorNumbersToAdd: null
            );
            sqlServerOptions.CommandTimeout(60);
        });

    if (builder.Environment.IsDevelopment())
    {
        options.EnableSensitiveDataLogging();
        options.EnableDetailedErrors();
    }
});

// Services (keeping your existing services)
builder.Services.AddScoped<ISubscriptionService, SubscriptionService>();
builder.Services.AddHostedService<SubscriptionBackgroundService>();
builder.Services.AddScoped<IPaymentReminderService, PaymentReminderService>();
builder.Services.AddScoped<ISubscriptionMonthsService, SubscriptionMonthsService>();
builder.Services.AddHostedService<PaymentReminderBackgroundService>();
builder.Services.AddScoped<MeetingService>();
builder.Services.AddHostedService<MeetingBackgroundService>();
builder.Services.AddHttpClient();
builder.Services.AddScoped<IEmailService, EmailService>();
builder.Services.AddScoped<IPhoneNumberService, PhoneNumberService>();
builder.Services.AddSingleton<INationalIdService, NationalIdService>();
builder.Services.AddScoped<ITenantAccountService, TenantAccountService>();
builder.Services.AddScoped<LoginCodeService>();
builder.Services.AddMemoryCache();

// Rate limit for tenant login (phone + national ID): per client IP
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    options.OnRejected = async (context, cancellationToken) =>
    {
        context.HttpContext.Response.ContentType = "application/json; charset=utf-8";
        await context.HttpContext.Response.WriteAsync(
            "{\"message\":\"יותר מדי ניסיונות. אנא נסה שוב בעוד כמה דקות.\"}", cancellationToken);
    };
    options.AddPolicy(TenantAuth.LoginRateLimitPolicy, httpContext =>
        RateLimitPartition.GetFixedWindowLimiter(
            httpContext.Connection.RemoteIpAddress?.ToString() ?? "unknown",
            _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = 10,
                Window = TimeSpan.FromMinutes(5),
                QueueLimit = 0
            }));

    // Staff login / register / password reset / verification codes: per client IP
    options.AddPolicy(AuthRateLimit.Policy, httpContext =>
        RateLimitPartition.GetFixedWindowLimiter(
            AuthRateLimit.ClientKey(httpContext),
            _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = AuthRateLimit.PermitLimit,
                Window = AuthRateLimit.Window,
                QueueLimit = 0
            }));

    // Anonymous site-visit tracking (SiteAnalyticsController.Track): per client IP
    options.AddPolicy(SiteAnalytics.RateLimitPolicy, httpContext =>
        RateLimitPartition.GetFixedWindowLimiter(
            AuthRateLimit.ClientKey(httpContext),
            _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = 120,
                Window = TimeSpan.FromMinutes(1),
                QueueLimit = 0
            }));
});

// Add custom logging service
builder.Services.AddScoped<ILoggerService, LoggerService>();

// JWT Authentication (keeping your existing config)
builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidateAudience = true,
            ValidateLifetime = true,
            ValidateIssuerSigningKey = true,
            ValidIssuer = builder.Configuration["Jwt:Issuer"],
            ValidAudience = builder.Configuration["Jwt:Audience"],
            IssuerSigningKey = new SymmetricSecurityKey(
                Encoding.UTF8.GetBytes(builder.Configuration["Jwt:Key"])),
            ClockSkew = TimeSpan.Zero
        };

        options.Events = new JwtBearerEvents
        {
            // A password change rotates the user's security stamp; older tokens are rejected here
            OnTokenValidated = UserSecurityStamp.ValidateAsync
        };
    })
    // Tenant portal tokens: same issuer/key, different audience. Not accepted by the default scheme.
    .AddJwtBearer(TenantAuth.Scheme, options =>
    {
        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidateAudience = true,
            ValidateLifetime = true,
            ValidateIssuerSigningKey = true,
            ValidIssuer = builder.Configuration["Jwt:Issuer"],
            ValidAudience = TenantAuth.Audience(builder.Configuration),
            IssuerSigningKey = new SymmetricSecurityKey(
                Encoding.UTF8.GetBytes(builder.Configuration["Jwt:Key"])),
            ClockSkew = TimeSpan.Zero
        };
    });

// Authorization (keeping your existing config)
builder.Services.AddScoped<IAuthorizationHandler, ManagerAuthorizationHandler>();
// Per-building access checks + external dashboard tokens (see Services/BuildingAccessService.cs)
builder.Services.AddScoped<IBuildingAccess, BuildingAccessService>();
builder.Services.AddSingleton<IVaultCrypto, VaultCrypto>();
builder.Services.AddAuthorization(options =>
{
    // ✅ Manager, committee member (vaad) or system admin — see ManagerAuthorizationHandler
    options.AddPolicy("ManagerOnly", policy =>
        policy.AddRequirements(new ManagerRequirement()));

    // ✅ Vaad only
    options.AddPolicy("VaadOnly", policy =>
        policy.RequireClaim("isVaad", "כן"));

    // ✅ System admin only (vaad-admin app). The claim is issued by AuthController for emails in Admin:Emails.
    options.AddPolicy("AdminOnly", policy =>
        policy.RequireClaim("isAdmin", "true"));

    // ✅ Tenant portal only (token from api/auth/tenant-login)
    options.AddPolicy(TenantAuth.Policy, policy =>
    {
        policy.AddAuthenticationSchemes(TenantAuth.Scheme);
        policy.RequireAuthenticatedUser();
        policy.RequireClaim(TenantAuth.PortalClaim, TenantAuth.PortalValue);
    });
});

// ✅ UPDATED: Simplified CORS Configuration
builder.Services.AddCors(options =>
{
    options.AddPolicy("AllowReactApp", policy =>
    {
        policy.WithOrigins(
            "https://localhost:5000",
            "http://localhost:5000",
            "https://localhost:3000",
            "http://localhost:3000",
            "https://localhost:3001", // vaad-admin (npm start)
            "http://localhost:3001",
            "https://bildiapp.com",
            "http://bildiapp.com",
            "https://www.bildiapp.com",
            "http://www.bildiapp.com",
            "https://new.bildiapp.com",
            "https://vaad-ai.co.il",
            "http://vaad-ai.co.il",
            "https://www.vaad-ai.co.il",
            "http://www.vaad-ai.co.il"
        )
        .AllowAnyMethod()
        .AllowAnyHeader()
        .AllowCredentials();
    });

    // ✅ FIXED: Simple policy for download endpoints
    options.AddPolicy("AllowDownloadAccess", policy =>
    {
        policy.AllowAnyOrigin()
              .AllowAnyMethod()
              .AllowAnyHeader();
    });
});

var app = builder.Build();

// Log connection info using the logger
var logger = app.Services.GetRequiredService<ILogger<Program>>();
logger.LogInformation($"🔧 STARTUP - Connection String: {connectionString}");
logger.LogInformation($"🔧 STARTUP - Environment: {app.Environment.EnvironmentName}");

// Database Migration (keeping your existing code)
try
{
    using (var scope = app.Services.CreateScope())
    {
        var context = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
        Console.WriteLine("Testing database connection...");
        await context.Database.CanConnectAsync();
        Console.WriteLine("Database connection successful!");

        if (context.Database.GetPendingMigrations().Any())
        {
            Console.WriteLine("Applying pending migrations...");
            await context.Database.MigrateAsync();
            Console.WriteLine("Migrations applied successfully!");
        }

        // Building vault: encrypt passwords that are still stored as plain text (idempotent)
        var encrypted = await VaultCrypto.EncryptLegacyAsync(context, scope.ServiceProvider.GetRequiredService<IVaultCrypto>());
        if (encrypted > 0) Console.WriteLine($"Vault: encrypted {encrypted} stored password(s)");
    }
}
catch (Exception ex)
{
    Console.WriteLine($"Database connection failed: {ex.Message}");
}

// ✅ CORS - explicit middleware at the very top so IIS never strips it
var allowedOrigins = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
{
    "https://bildiapp.com",
    "http://bildiapp.com",
    "https://www.bildiapp.com",
    "http://www.bildiapp.com",
    "https://new.bildiapp.com",
    "https://vaad-ai.co.il",
    "http://vaad-ai.co.il",
    "https://www.vaad-ai.co.il",
    "http://www.vaad-ai.co.il",
    "https://localhost:3000",
    "http://localhost:3000",
    "https://localhost:3001", // vaad-admin (npm start)
    "http://localhost:3001",
    "https://localhost:5000",
    "http://localhost:5000"
};

app.Use(async (context, next) =>
{
    var origin = context.Request.Headers["Origin"].ToString();

    if (!string.IsNullOrEmpty(origin) && allowedOrigins.Contains(origin))
    {
        context.Response.Headers["Access-Control-Allow-Origin"] = origin;
        context.Response.Headers["Access-Control-Allow-Methods"] = "GET, POST, PUT, DELETE, OPTIONS, PATCH";
        // X-Dashboard-Token: public external dashboard; X-Visitor-Id: anonymous site-visit tracking (SiteAnalytics)
        context.Response.Headers["Access-Control-Allow-Headers"] = "Content-Type, Authorization, Accept, X-Dashboard-Token, X-Visitor-Id";
        context.Response.Headers["Access-Control-Allow-Credentials"] = "true";
        context.Response.Headers["Vary"] = "Origin";
    }

    // Handle preflight immediately — no auth check needed
    if (context.Request.Method == "OPTIONS")
    {
        context.Response.StatusCode = 200;
        await context.Response.CompleteAsync();
        return;
    }

    await next();
});

// Server-Timing header on API responses (Middleware/ServerTiming.cs)
Vaad_Api.Middleware.ServerTimingExtensions.UseServerTiming(app, app.Environment.IsDevelopment());

// ✅ SIMPLIFIED: Middleware pipeline
app.UseHttpsRedirection();
app.UseDefaultFiles();
app.UseStaticFiles();
app.UseRouting();
app.UseRateLimiter();

if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI();
}

// ✅ SIMPLIFIED: Download request logging middleware
app.Use(async (context, next) =>
{
    if (context.Request.Path.StartsWithSegments("/api/payment/download"))
    {
        Console.WriteLine($"🔍 Download request: {context.Request.Method} {context.Request.Path}");
        Console.WriteLine($"   URL length: {context.Request.GetDisplayUrl().Length}");
        Console.WriteLine($"   Token length: {context.Request.RouteValues["encryptedToken"]?.ToString()?.Length ?? 0}");
    }

    await next();

    if (context.Request.Path.StartsWithSegments("/api/payment/download"))
    {
        Console.WriteLine($"📤 Download response: {context.Response.StatusCode}");
    }
});

// ✅ SIMPLIFIED: Authentication setup
app.UseAuthentication();
app.UseAuthorization();

// View-only users may not add, edit or delete (Middleware/ViewOnlyMiddleware.cs)
app.UseMiddleware<Vaad_Api.Middleware.ViewOnlyMiddleware>();

// Hard paywall: locked buildings (subscription not paid) get 402 on their data (Middleware/BuildingAccessMiddleware.cs)
app.UseBuildingAccessControl();

// ✅ REMOVED: Complex custom routing that was interfering
// Just let the controller handle it normally

// ✅ KEPT: Your test endpoints for development
if (app.Environment.IsDevelopment())
{
    app.MapGet("/test-download/{token}", (string token) =>
    {
        return Results.Ok(new
        {
            success = true,
            message = "Token received successfully",
            tokenLength = token.Length,
            tokenPreview = token.Length > 50 ? token.Substring(0, 50) + "..." : token,
            timestamp = DateTime.UtcNow
        });
    }).AllowAnonymous();

    app.MapGet("/test-limits", () =>
    {
        return Results.Ok(new
        {
            maxRequestLineSize = 16384,
            maxRequestHeadersTotalSize = 65536,
            serverInfo = "Kestrel configured for long URLs",
            timestamp = DateTime.UtcNow
        });
    }).AllowAnonymous();
}

// ✅ CRITICAL: Map controllers BEFORE fallback
app.MapControllers();

// SPA Fallback - This must be LAST
app.MapFallbackToFile("index.html");

// ✅ UPDATED: Startup message
Console.WriteLine("🚀 Server configured for Option 2:");
Console.WriteLine($"   📏 Max URL length: 16384 characters");
Console.WriteLine($"   🔗 Download endpoint: /api/payment/download/{{token}}");
Console.WriteLine($"   🌍 CORS: Allowing all origins for downloads");
Console.WriteLine($"   ✅ Ready for short URLs with Option 2");

app.Run();