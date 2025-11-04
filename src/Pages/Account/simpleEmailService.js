// simpleEmailService.js - Simple Gmail API service for sending verification codes
const { google } = require('googleapis');
const nodemailer = require('nodemailer');
require('dotenv').config();

// Gmail configuration
const GMAIL_CONFIG = {
  user: 'vaadbite@gmail.com',
  clientId: process.env.GOOGLE_CLIENT_ID,
  clientSecret: process.env.GOOGLE_CLIENT_SECRET,
  refreshToken: process.env.GMAIL_REFRESH_TOKEN,
  redirectUri: 'urn:ietf:wg:oauth:2.0:oob'
};

// Create OAuth2 client
const oauth2Client = new google.auth.OAuth2(
  GMAIL_CONFIG.clientId,
  GMAIL_CONFIG.clientSecret,
  GMAIL_CONFIG.redirectUri
);

/**
 * Create Gmail transporter
 */
async function createGmailTransporter() {
  try {
    // Set credentials
    oauth2Client.setCredentials({ 
      refresh_token: GMAIL_CONFIG.refreshToken 
    });
    
    // Get access token
    const { token: accessToken } = await oauth2Client.getAccessToken();
    
    // Create transporter
    const transporter = nodemailer.createTransporter({
      service: 'gmail',
      auth: {
        type: 'OAuth2',
        user: GMAIL_CONFIG.user,
        clientId: GMAIL_CONFIG.clientId,
        clientSecret: GMAIL_CONFIG.clientSecret,
        refreshToken: GMAIL_CONFIG.refreshToken,
        accessToken: accessToken
      }
    });
    
    return transporter;
  } catch (error) {
    throw new Error('Failed to configure Gmail service');
  }
}

/**
 * Generate 6-digit verification code
 */
function generateVerificationCode() {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

/**
 * Create Hebrew email template for verification code
 */
function createEmailTemplate(userName, verificationCode) {
  return `
    <!DOCTYPE html>
    <html dir="rtl" lang="he">
    <head>
      <meta charset="UTF-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>קוד אימות - מערכת ניהול ועד בית</title>
    </head>
    <body style="margin: 0; padding: 0; background-color: #f5f5f5; font-family: Arial, sans-serif;">
      <div style="max-width: 600px; margin: 20px auto; background-color: white; border-radius: 10px; box-shadow: 0 2px 10px rgba(0,0,0,0.1);">
        
        <!-- Header -->
        <div style="background: linear-gradient(135deg, #4CAF50, #45a049); padding: 30px; border-radius: 10px 10px 0 0; text-align: center;">
          <h1 style="color: white; margin: 0; font-size: 24px;">🔐 קוד אימות</h1>
          <p style="color: rgba(255,255,255,0.9); margin: 10px 0 0 0; font-size: 16px;">מערכת ניהול ועד בית</p>
        </div>
        
        <!-- Content -->
        <div style="padding: 40px 30px;">
          <h2 style="color: #333; margin-top: 0; font-size: 20px;">שלום ${userName},</h2>
          
          <p style="color: #666; line-height: 1.6; margin-bottom: 30px; font-size: 16px;">
            קיבלנו בקשה לאימות החשבון שלך. אנא השתמש בקוד הבא כדי להשלים את תהליך האימות:
          </p>
          
          <!-- Verification Code Box -->
          <div style="background: linear-gradient(135deg, #f8f9fa, #e9ecef); border: 2px dashed #4CAF50; border-radius: 15px; padding: 30px; text-align: center; margin: 30px 0;">
            <p style="color: #666; margin: 0 0 15px 0; font-size: 14px; font-weight: bold;">קוד האימות שלך:</p>
            <div style="font-size: 36px; font-weight: bold; color: #4CAF50; letter-spacing: 8px; font-family: 'Courier New', monospace;">
              ${verificationCode}
            </div>
            <p style="color: #999; margin: 15px 0 0 0; font-size: 12px;">הקוד תקף למשך 10 דקות</p>
          </div>
          
          <!-- Instructions -->
          <div style="background-color: #fff3cd; border: 1px solid #ffeaa7; border-radius: 8px; padding: 20px; margin: 25px 0;">
            <h3 style="color: #856404; margin: 0 0 10px 0; font-size: 16px;">📋 הוראות:</h3>
            <ol style="color: #856404; margin: 0; padding-right: 20px; line-height: 1.6;">
              <li>חזור לאתר או לאפליקציה</li>
              <li>הזן את הקוד בשדה האימות</li>
              <li>לחץ על "אמת קוד"</li>
            </ol>
          </div>
          
          <!-- Security Notice -->
          <div style="background-color: #f8d7da; border: 1px solid #f5c6cb; border-radius: 8px; padding: 15px; margin: 25px 0;">
            <p style="color: #721c24; margin: 0; font-size: 14px;">
              ⚠️ <strong>חשוב:</strong> אל תשתף את הקוד הזה עם אף אחד. אם לא ביקשת קוד זה, אנא התעלם מהמייל.
            </p>
          </div>
        </div>
        
        <!-- Footer -->
        <div style="background-color: #f8f9fa; padding: 20px 30px; border-radius: 0 0 10px 10px; border-top: 1px solid #e9ecef; text-align: center;">
          <p style="color: #6c757d; margin: 0; font-size: 12px;">
            © 2025 מערכת ניהול ועד בית | כל הזכויות שמורות
          </p>
          <p style="color: #6c757d; margin: 5px 0 0 0; font-size: 11px;">
            המייל נשלח מ: vaadbite@gmail.com
          </p>
        </div>
      </div>
    </body>
    </html>
  `;
}

/**
 * Send verification code email
 * @param {string} userEmail - User's email address
 * @param {string} userName - User's name
 * @param {string} verificationCode - 6-digit code (optional, will generate if not provided)
 * @returns {Promise<{success: boolean, code: string, messageId?: string, error?: string}>}
 */
async function sendVerificationCode(userEmail, userName, verificationCode = null) {
  try {
    // Generate code if not provided
    const code = verificationCode || generateVerificationCode();
    
    
    // Create transporter
    const transporter = await createGmailTransporter();
    
    // Email options
    const mailOptions = {
      from: `"מערכת ניהול ועד בית" <${GMAIL_CONFIG.user}>`,
      to: userEmail,
      subject: `🔐 קוד האימות שלך: ${code}`,
      html: createEmailTemplate(userName, code),
      // Text version for compatibility
      text: `
שלום ${userName},

קוד האימות שלך הוא: ${code}

הקוד תקף למשך 10 דקות.
אנא הזן את הקוד באתר כדי להשלים את האימות.

אם לא ביקשת קוד זה, אנא התעלם מהמייל.

בברכה,
מערכת ניהול ועד בית
      `.trim()
    };
    
    // Send email
    const result = await transporter.sendMail(mailOptions);
    
    
    return {
      success: true,
      code: code,
      messageId: result.messageId
    };
    
  } catch (error) {
    return {
      success: false,
      error: error.message
    };
  }
}

/**
 * Test Gmail configuration
 */
async function testGmailConfig() {
  try {
    const transporter = await createGmailTransporter();
    return true;
  } catch (error) {
    return false;
  }
}

module.exports = {
  sendVerificationCode,
  generateVerificationCode,
  testGmailConfig
};