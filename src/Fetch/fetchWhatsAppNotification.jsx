// Fetch/fetchWhatsAppNotification.js
// Fixed to match C# controller property names

const API_URL = process.env.REACT_APP_API_URL || 'https://localhost:7204';

// Helper function to get auth headers
const getAuthHeaders = () => {
  const token = localStorage.getItem('token');

  if (!token) {
    throw new Error('No authentication token found');
  }

  return {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${token}`
  };
};

/**
 * Send WhatsApp payment reminder to a single tenant
 * @param {Object} tenantData - Data about the tenant and payment
 * @returns {Promise<Object>} - Result of the WhatsApp sending operation
 */
export const sendWhatsAppReminderSingle = async (tenantData) => {
    try {

        const requestBody = {
            Email: tenantData.email || '', // ✅ FIXED: PascalCase to match C# controller
            TenantName: tenantData.tenantName, // ✅ FIXED: PascalCase
            Phone: tenantData.phone, // ✅ FIXED: PascalCase
            ApartmentNumber: tenantData.apartmentNumber, // ✅ FIXED: PascalCase
            BuildingNumber: tenantData.buildingNumber || '', // ✅ FIXED: PascalCase
            UnpaidMonths: tenantData.unpaidMonths || [], // ✅ FIXED: PascalCase
            MonthsUnpaidCount: tenantData.monthsUnpaidCount, // ✅ FIXED: PascalCase
            EstimatedAmount: tenantData.estimatedAmount // ✅ FIXED: PascalCase
        };


        const response = await fetch(`${API_URL}/api/notifications/whatsapp/payment-reminder`, {
            method: 'POST',
            headers: getAuthHeaders(),
            body: JSON.stringify(requestBody)
        });


        // Check if response is successful
        if (!response.ok) {
            const errorText = await response.text();
            throw new Error(`שגיאת שרת: ${response.status} - ${errorText}`);
        }

        // Check if response is JSON
        const contentType = response.headers.get('content-type');
        if (!contentType || !contentType.includes('application/json')) {
            const responseText = await response.text();
            throw new Error('השרת החזיר תשובה לא תקינה');
        }

        const result = await response.json();
        
        return {
            success: true,
            data: result,
            message: 'WhatsApp reminder sent successfully'
        };
    } catch (err) {
        return {
            success: false,
            error: err.message,
            message: 'Failed to send WhatsApp reminder'
        };
    }
};

/**
 * Send WhatsApp reminders to multiple tenants in an apartment
 * @param {Object} apartmentData - Data about the apartment with multiple users
 * @returns {Promise<Object>} - Result of the WhatsApp sending operations
 */
export const sendWhatsAppReminder = async (apartmentData) => {
    try {

        const results = [];
        
        // Send WhatsApp to each user with a phone number
        for (const user of apartmentData.users.filter(u => u.phone)) {
            
            const tenantData = {
                email: user.email || '', // Include email even if empty
                tenantName: user.name,
                phone: user.phone,
                apartmentNumber: apartmentData.apartmentNumber,
                buildingNumber: apartmentData.buildingNumber || '', 
                unpaidMonths: apartmentData.unpaidMonths || [],
                monthsUnpaidCount: apartmentData.monthsUnpaidCount,
                estimatedAmount: apartmentData.totalDebt || (apartmentData.vaadMonthly * apartmentData.monthsUnpaidCount)
            };

            const result = await sendWhatsAppReminderSingle(tenantData);
            results.push({
                user: user.name,
                phone: user.phone,
                email: user.email,
                success: result.success,
                message: result.message,
                error: result.error,
                data: result.data
            });

            // Add small delay between messages to avoid rate limiting
            if (apartmentData.users.length > 1) {
                await new Promise(resolve => setTimeout(resolve, 1000));
            }
        }

        const successCount = results.filter(r => r.success).length;
        const totalCount = results.length;


        return {
            success: successCount > 0,
            data: {
                results: results,
                summary: {
                    total: totalCount,
                    successful: successCount,
                    failed: totalCount - successCount
                }
            },
            message: `WhatsApp reminders: ${successCount}/${totalCount} sent successfully`
        };
    } catch (err) {
        return {
            success: false,
            error: err.message,
            message: 'Failed to send WhatsApp reminders'
        };
    }
};

// Test configuration endpoint
export const testWhatsAppConfig = async () => {
    try {
        const response = await fetch(`${API_URL}/api/notifications/whatsapp/test-config`, {
            method: 'GET',
            headers: getAuthHeaders()
        });

        if (!response.ok) {
            throw new Error(`HTTP ${response.status}: Config test failed`);
        }

        const result = await response.json();
        return result;
    } catch (err) {
        return {
            success: false,
            error: err.message
        };
    }
};

// Get account info
export const getWhatsAppAccountInfo = async () => {
    try {
        const response = await fetch(`${API_URL}/api/notifications/whatsapp/account-info`, {
            method: 'GET',
            headers: getAuthHeaders()
        });

        if (!response.ok) {
            throw new Error(`HTTP ${response.status}: Account info failed`);
        }

        const result = await response.json();
        return result;
    } catch (err) {
        return {
            success: false,
            error: err.message
        };
    }
};

// Add this to your fetchWhatsAppNotification.jsx

/**
 * Get all phone numbers associated with your WhatsApp Business Account
 * @returns {Promise<Object>} - List of phone numbers and their IDs
 */
export const getWhatsAppPhoneNumbers = async () => {
    try {
        const accessToken = process.env.REACT_APP_META_ACCESS_TOKEN || 
                          'EACPMeOsB8EEBPHyhjO1jq9Dcuf7VsCythGqG26Ss2ijEK41vxAJZCmp378Oq0q2ui9S0ze5M9GSRDVKnRtcAgORmLZBRP3lzGtbvEI1klPw7YGVpIyghZBQNq3Qo5VwMSy1VhKOinonXeqmQtNmW58xM6FlGUwKb7HGnC9YTf8bNBfqWN7wcuqCfBg1imxCY8yAZByz6QkGTZBtbKQmRBFMeuWpWHVKk3qeYZBtE4ZD';
        
        const businessAccountId = '2241214809666836';
        const apiVersion = 'v21.0';


        const response = await fetch(
            `https://graph.facebook.com/${apiVersion}/${businessAccountId}/phone_numbers`,
            {
                method: 'GET',
                headers: {
                    'Authorization': `Bearer ${accessToken}`,
                    'Content-Type': 'application/json'
                }
            }
        );

        if (!response.ok) {
            const errorText = await response.text();
            throw new Error(`HTTP ${response.status}: ${errorText}`);
        }

        const result = await response.json();

        return {
            success: true,
            data: result,
            message: 'Phone numbers retrieved successfully'
        };
    } catch (error) {
        return {
            success: false,
            error: error.message,
            message: 'Failed to fetch phone numbers'
        };
    }
};

/**
 * Get details of a specific phone number
 * @param {string} phoneNumberId - The phone number ID to check
 * @returns {Promise<Object>} - Phone number details
 */
export const getPhoneNumberDetails = async (phoneNumberId) => {
    try {
        const accessToken = process.env.REACT_APP_META_ACCESS_TOKEN || 
                          'EACPMeOsB8EEBPHyhjO1jq9Dcuf7VsCythGqG26Ss2ijEK41vxAJZCmp378Oq0q2ui9S0ze5M9GSRDVKnRtcAgORmLZBRP3lzGtbvEI1klPw7YGVpIyghZBQNq3Qo5VwMSy1VhKOinonXeqmQtNmW58xM6FlGUwKb7HGnC9YTf8bNBfqWN7wcuqCfBg1imxCY8yAZByz6QkGTZBtbKQmRBFMeuWpWHVKk3qeYZBtE4ZD';
        
        const apiVersion = 'v21.0';


        const response = await fetch(
            `https://graph.facebook.com/${apiVersion}/${phoneNumberId}`,
            {
                method: 'GET',
                headers: {
                    'Authorization': `Bearer ${accessToken}`,
                    'Content-Type': 'application/json'
                }
            }
        );

        if (!response.ok) {
            const errorText = await response.text();
            throw new Error(`HTTP ${response.status}: ${errorText}`);
        }

        const result = await response.json();

        return {
            success: true,
            data: result,
            message: 'Phone number details retrieved successfully'
        };
    } catch (error) {
        return {
            success: false,
            error: error.message,
            message: 'Failed to fetch phone number details'
        };
    }
};

/**
 * Test access token permissions
 * @returns {Promise<Object>} - Token information
 */
export const testAccessTokenPermissions = async () => {
    try {
        const accessToken = process.env.REACT_APP_META_ACCESS_TOKEN || 
                          'EACPMeOsB8EEBPHyhjO1jq9Dcuf7VsCythGqG26Ss2ijEK41vxAJZCmp378Oq0q2ui9S0ze5M9GSRDVKnRtcAgORmLZBRP3lzGtbvEI1klPw7YGVpIyghZBQNq3Qo5VwMSy1VhKOinonXeqmQtNmW58xM6FlGUwKb7HGnC9YTf8bNBfqWN7wcuqCfBg1imxCY8yAZByz6QkGTZBtbKQmRBFMeuWpWHVKk3qeYZBtE4ZD';
        

        // Test 1: Get token info
        const tokenResponse = await fetch(
            `https://graph.facebook.com/v21.0/me?access_token=${accessToken}`,
            {
                method: 'GET',
                headers: {
                    'Content-Type': 'application/json'
                }
            }
        );

        if (!tokenResponse.ok) {
            const errorText = await tokenResponse.text();
            throw new Error(`Token test failed: ${errorText}`);
        }

        const tokenResult = await tokenResponse.json();

        // Test 2: Check token permissions
        const permissionsResponse = await fetch(
            `https://graph.facebook.com/v21.0/me/permissions?access_token=${accessToken}`,
            {
                method: 'GET',
                headers: {
                    'Content-Type': 'application/json'
                }
            }
        );

        let permissions = null;
        if (permissionsResponse.ok) {
            permissions = await permissionsResponse.json();
        }

        return {
            success: true,
            data: {
                tokenInfo: tokenResult,
                permissions: permissions
            },
            message: 'Access token is valid'
        };
    } catch (error) {
        return {
            success: false,
            error: error.message,
            message: 'Access token test failed'
        };
    }
};