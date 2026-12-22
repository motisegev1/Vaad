// Controllers/GmailAuthController.cs
using Google.Apis.Auth.OAuth2;
using Google.Apis.Auth.OAuth2.Flows;
using Google.Apis.Auth.OAuth2.Responses;
using Google.Apis.Gmail.v1;
using Google.Apis.Util.Store;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

// Connects the system's Gmail sender account - system admins only. The OAuth callback is the one anonymous action
// (Google redirects the browser there); it accepts only the `state` this server issued in Authorize (one-time cookie).
[ApiController]
[Route("api/auth/gmail")]
[Authorize(Policy = "AdminOnly")]
public class GmailAuthController : ControllerBase
{
    private const string StateCookie = "gmail_oauth_state";
    private readonly IConfiguration _configuration;
    private readonly ILogger<GmailAuthController> _logger;
    private readonly IDataStore _dataStore;

    public GmailAuthController(IConfiguration configuration, ILogger<GmailAuthController> logger, IDataStore dataStore)
    {
        _configuration = configuration;
        _logger = logger;
        _dataStore = dataStore;
    }

    [HttpGet("authorize")]
    public async Task<IActionResult> Authorize()
    {
        try
        {
            var credentialsPath = _configuration["Gmail:CredentialsPath"];
            var redirectUri = _configuration["Gmail:RedirectUri"];

            if (string.IsNullOrEmpty(credentialsPath) || string.IsNullOrEmpty(redirectUri))
            {
                return BadRequest("Gmail configuration missing");
            }

            if (!System.IO.File.Exists(credentialsPath))
            {
                return BadRequest($"Credentials file not found: {credentialsPath}");
            }

            // Read OAuth2 web credentials
            var credentialsJson = await System.IO.File.ReadAllTextAsync(credentialsPath);
            var credentialsData = JsonSerializer.Deserialize<JsonElement>(credentialsJson);

            if (!credentialsData.TryGetProperty("web", out var webCredentials))
            {
                return BadRequest("Invalid OAuth2 web credentials format");
            }

            var clientId = webCredentials.GetProperty("client_id").GetString();
            var clientSecret = webCredentials.GetProperty("client_secret").GetString();

            if (string.IsNullOrEmpty(clientId) || string.IsNullOrEmpty(clientSecret))
            {
                return BadRequest("Missing client_id or client_secret");
            }

            // Create OAuth2 flow
            var flow = new GoogleAuthorizationCodeFlow(new GoogleAuthorizationCodeFlow.Initializer
            {
                ClientSecrets = new ClientSecrets
                {
                    ClientId = clientId,
                    ClientSecret = clientSecret
                },
                Scopes = new[] { GmailService.Scope.GmailSend },
                DataStore = _dataStore
            });

            // Create authorization URL, bound to this browser by a one-time random state (checked in the callback)
            var state = Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
            Response.Cookies.Append(StateCookie, state, new CookieOptions
            {
                HttpOnly = true,
                Secure = true,
                SameSite = SameSiteMode.Lax,
                Path = "/api/auth/gmail",
                MaxAge = TimeSpan.FromMinutes(10)
            });
            var authRequest = flow.CreateAuthorizationCodeRequest(redirectUri);
            authRequest.State = state;
            var authUrl = authRequest.Build().ToString();

            _logger.LogInformation("Gmail authorization URL created: {Url}", authUrl);

            // Redirect to Google authorization page
            return Redirect(authUrl);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to create Gmail authorization URL");
            return StatusCode(500, "Failed to create authorization URL");
        }
    }

    [AllowAnonymous] // Google redirects the browser here; protected by the state check below
    [HttpGet("callback")]
    public async Task<IActionResult> AuthorizationCallback([FromQuery] string? code = null, [FromQuery] string? error = null,
        [FromQuery] string? state = null)
    {
        try
        {
            // The state must be the one this server issued to this browser in Authorize (one use only)
            var expectedState = Request.Cookies[StateCookie];
            Response.Cookies.Delete(StateCookie, new CookieOptions { Path = "/api/auth/gmail", Secure = true, HttpOnly = true, SameSite = SameSiteMode.Lax });
            if (string.IsNullOrEmpty(state) || string.IsNullOrEmpty(expectedState) ||
                !CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(state), Encoding.UTF8.GetBytes(expectedState)))
            {
                _logger.LogWarning("Gmail authorization callback with a missing or invalid state");
                return BadRequest("בקשת הרשאה לא תקינה");
            }

            if (!string.IsNullOrEmpty(error))
            {
                _logger.LogWarning("Gmail authorization error: {Error}", error);
                return BadRequest($"Authorization error: {error}");
            }

            if (string.IsNullOrEmpty(code))
            {
                _logger.LogWarning("Authorization code is missing");
                return BadRequest("Authorization code is missing");
            }

            var credentialsPath = _configuration["Gmail:CredentialsPath"];
            var redirectUri = _configuration["Gmail:RedirectUri"];

            // Read OAuth2 web credentials
            var credentialsJson = await System.IO.File.ReadAllTextAsync(credentialsPath);
            var credentialsData = JsonSerializer.Deserialize<JsonElement>(credentialsJson);
            var webCredentials = credentialsData.GetProperty("web");

            var clientId = webCredentials.GetProperty("client_id").GetString();
            var clientSecret = webCredentials.GetProperty("client_secret").GetString();

            // Create OAuth2 flow
            var flow = new GoogleAuthorizationCodeFlow(new GoogleAuthorizationCodeFlow.Initializer
            {
                ClientSecrets = new ClientSecrets
                {
                    ClientId = clientId,
                    ClientSecret = clientSecret
                },
                Scopes = new[] { GmailService.Scope.GmailSend },
                DataStore = _dataStore
            });

            // Exchange authorization code for tokens
            var userId = "gmail-service-user";
            var tokenResponse = await flow.ExchangeCodeForTokenAsync(
                userId,
                code,
                redirectUri,
                CancellationToken.None);

            _logger.LogInformation("Successfully exchanged authorization code for tokens");

            // Test the service
            var credential = new UserCredential(flow, userId, tokenResponse);
            var service = new GmailService(new Google.Apis.Services.BaseClientService.Initializer()
            {
                HttpClientInitializer = credential,
                ApplicationName = _configuration["Gmail:ApplicationName"]
            });

            var profile = await service.Users.GetProfile("me").ExecuteAsync();

            _logger.LogInformation("Gmail authorization successful for: {Email}", profile.EmailAddress);

            return Ok(new
            {
                message = "Gmail authorization successful!",
                authorizedEmail = profile.EmailAddress,
                timestamp = DateTime.UtcNow
            });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Authorization callback failed");
            return StatusCode(500, "Authorization failed");
        }
    }

    [HttpGet("status")]
    public async Task<IActionResult> GetAuthorizationStatus()
    {
        try
        {
            var userId = "gmail-service-user";
            var tokenResponse = await _dataStore.GetAsync<TokenResponse>(userId);

            if (tokenResponse == null)
            {
                return Ok(new
                {
                    isAuthorized = false,
                    message = "Gmail service is not authorized. Please visit /api/auth/gmail/authorize",
                    authorizationUrl = "/api/auth/gmail/authorize"
                });
            }

            var isExpired = tokenResponse.IsExpired(Google.Apis.Util.SystemClock.Default);

            return Ok(new
            {
                isAuthorized = true,
                isExpired = isExpired,
                expiresAt = tokenResponse.IssuedUtc.AddSeconds(tokenResponse.ExpiresInSeconds ?? 3600),
                message = isExpired ? "Token is expired but can be refreshed" : "Gmail service is authorized and ready"
            });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to check Gmail authorization status");
            return StatusCode(500, "Failed to check authorization status");
        }
    }

    [HttpPost("revoke")]
    public async Task<IActionResult> RevokeAuthorization()
    {
        try
        {
            var userId = "gmail-service-user";
            await _dataStore.DeleteAsync<TokenResponse>(userId);

            _logger.LogInformation("Gmail authorization revoked");

            return Ok(new
            {
                message = "Gmail authorization has been revoked",
                timestamp = DateTime.UtcNow
            });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to revoke Gmail authorization");
            return StatusCode(500, "Failed to revoke authorization");
        }
    }
}