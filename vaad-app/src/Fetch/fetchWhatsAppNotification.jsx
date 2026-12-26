// Fetch/fetchWhatsAppNotification.js
// Fixed to match C# controller property names

import { authStorage } from '../utils/authStorage';
import { enhancedTokenManager } from '../utils/enhancedTokenManager';
import { apiError } from '../utils/apiError';
import { toInt, toNumber } from '../utils/formValidation';

const API_URL = process.env.REACT_APP_API_URL || 'https://localhost:7204';

// The building the reminder is sent for: the caller's value, else the building the user works in now
const currentBuildingId = (buildingId) => {
  if (buildingId) return buildingId;
  try {
    return enhancedTokenManager.getUserData()?.buildingId || null;
  } catch {
    return null;
  }
};

// Helper function to get auth headers
const getAuthHeaders = () => {
  const token = authStorage.getItem('token');

  if (!token) {
    throw new Error('פג תוקף החיבור. יש להתחבר מחדש למערכת.');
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
            // The server takes text for these (a JSON number is rejected) and numbers for the amounts (NaN becomes null)
            TenantName: String(tenantData.tenantName || 'דייר'),
            Phone: String(tenantData.phone ?? ''),
            ApartmentNumber: String(tenantData.apartmentNumber ?? ''),
            BuildingNumber: String(tenantData.buildingNumber ?? ''),
            UnpaidMonths: (tenantData.unpaidMonths || []).map(String),
            MonthsUnpaidCount: toInt(tenantData.monthsUnpaidCount) ?? 0,
            EstimatedAmount: toNumber(tenantData.estimatedAmount) ?? 0,
            BuildingId: currentBuildingId(tenantData.buildingId) // server checks the caller manages it and the phone is a resident's
        };


        const response = await fetch(`${API_URL}/api/notifications/whatsapp/payment-reminder`, {
            method: 'POST',
            headers: getAuthHeaders(),
            body: JSON.stringify(requestBody)
        });


        // Check if response is successful
        if (!response.ok) {
            throw await apiError(response, 'שליחת הודעת ה-WhatsApp נכשלה');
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
                estimatedAmount: apartmentData.totalDebt || (apartmentData.vaadMonthly * apartmentData.monthsUnpaidCount),
                buildingId: apartmentData.buildingId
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
