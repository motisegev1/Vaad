// routes/verification.js - Simple API route for sending verification codes
const express = require('express');
const rateLimit = require('express-rate-limit');
const { sendVerificationCode, testGmailConfig } = require('../simpleEmailService');
const router = express.Router();

// Rate limiting - max 3 emails per 5 minutes per IP
const emailLimiter = rateLimit({
  windowMs: 5 * 60 * 1000, // 5 minutes
  max: 3,
  message: {
    success: false,
    message: 'יותר מדי בקשות. נסה שוב בעוד 5 דקות.'
  }
});

/**
 * POST /api/send-verification-code
 * Send 6-digit verification code to user email
 * 
 * Request body:
 * {
 *   "email": "user@example.com",
 *   "userName": "שם המשתמש",
 *   "code": "123456" // optional - will generate if not provided
 * }
 */
router.post('/send-verification-code', emailLimiter, async (req, res) => {
  try {
    const { email, userName, code } = req.body;
    
    // Validate input
    if (!email || !userName) {
      return res.status(400).json({
        success: false,
        message: 'דואר אלקטרוני ושם משתמש נדרשים'
      });
    }
    
    // Validate email format
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return res.status(400).json({
        success: false,
        message: 'כתובת דואר אלקטרוני לא תקינה'
      });
    }
    
    // Send verification code
    const result = await sendVerificationCode(email, userName, code);
    
    if (result.success) {
      res.status(200).json({
        success: true,
        message: 'קוד האימות נשלח בהצלחה לכתובת הדואר שלך',
        code: result.code, // In production, you might not want to return this
        messageId: result.messageId
      });
    } else {
      res.status(500).json({
        success: false,
        message: 'שגיאה בשליחת קוד האימות. נסה שוב מאוחר יותר.',
        error: result.error
      });
    }
    
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'שגיאה בשרת. נסה שוב מאוחר יותר.'
    });
  }
});

/**
 * GET /api/test-gmail
 * Test Gmail configuration
 */
router.get('/test-gmail', async (req, res) => {
  try {
    const isWorking = await testGmailConfig();
    
    res.status(200).json({
      success: isWorking,
      message: isWorking ? 'Gmail configuration is working!' : 'Gmail configuration failed',
      timestamp: new Date().toISOString()
    });
    
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Error testing Gmail configuration',
      error: error.message
    });
  }
});

/**
 * POST /api/send-test-code
 * Send a test verification code (for development/testing)
 */
router.post('/send-test-code', async (req, res) => {
  try {
    // Only allow in development
    if (process.env.NODE_ENV === 'production') {
      return res.status(403).json({
        success: false,
        message: 'Not available in production'
      });
    }
    
    const testEmail = req.body.testEmail || 'test@example.com';
    const testName = req.body.testName || 'משתמש בדיקה';
    
    const result = await sendVerificationCode(testEmail, testName);
    
    res.status(200).json({
      success: result.success,
      message: result.success ? 'Test email sent successfully' : 'Failed to send test email',
      code: result.code,
      error: result.error
    });
    
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Error sending test email',
      error: error.message
    });
  }
});

module.exports = router;