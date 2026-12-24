using System.Text;

namespace Vaad_Api.Services
{
    public interface IEmailService
    {
        Task<bool> SendVerificationEmailAsync(string toEmail, string verificationCode, string fullName);
        Task<bool> SendPasswordResetEmailAsync(string toEmail, string resetCode, string fullName);

        // One-time login code; loginUrl opens the login screen with the code filled in
        Task<bool> SendLoginCodeEmailAsync(string toEmail, string loginCode, string fullName, string loginUrl, int validMinutes);

        // Payment confirmation email
        Task<bool> SendPaymentConfirmationEmailAsync(string toEmail, string referenceNumber,
         string tenantName, decimal amount, string apartmentNumber, string buildingNumber,
         string paymentType, string paymentMethod, DateTime paymentDate,
         string additionalDetails, string cardLastFour, string monthsPaid, int paymentYear);

        // Payment reminder email
        Task<bool> SendPaymentReminderEmailAsync(string toEmail, string tenantName,
          string apartmentNumber, string buildingNumber, string[] unpaidMonths,
          int monthsUnpaidCount, decimal estimatedAmount);

        // NEW: Welcome email for new users
        // No password in the e-mail: residents log in with phone + national ID; staff (vaad / manager) set a password
        // through "שכחתי סיסמה" with their e-mail
        Task<bool> SendWelcomeEmailAsync(string toEmail, string fullName, string apartmentNumber,
          string buildingNumber, string relationshipType, bool isStaff,
          string buildingAddress);

        // NEW: Event invitation email
        Task<bool> SendEventInvitationEmailAsync(string toEmail, string recipientName,
          string userId, string eventName, string dateTime, string encryptedBuildingId,
          string baseUrl);

        Task<bool> SendAdminRegistrationNotificationAsync(string adminEmail, string newUserName,
    string newUserEmail, string buildingAddress, string userPhone);

        // NEW: Bank transfer notification email
        Task<bool> SendBankTransferNotificationEmailAsync(
     string tenantName,
     string tenantEmail,
     string apartmentNumber,
     string buildingNumber,
     string fullBuildingAddress,  // Add this parameter
     decimal amount,
     string subscriptionDetails,
     DateTime requestDate);

        // Generic email sending method
        Task<bool> SendEmailAsync(string toEmail, string subject, string htmlContent);
        Task<bool> SendEmailAsync(string toEmail, string subject, string htmlContent, string plainTextContent);
        Task<bool> SendMessageEmailAsync(string email, string v, string title, string body, DateTime cretae, string buildingAddress);
    }
}