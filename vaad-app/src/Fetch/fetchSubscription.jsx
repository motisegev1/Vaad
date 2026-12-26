// Fetch/fetchSubscription.jsx
import { authStorage } from '../utils/authStorage';
import { apiError } from '../utils/apiError';

const API_BASE_URL = process.env.REACT_APP_API_URL || 'https://localhost:7204';

// Helper function to get headers with auth token
const getAuthHeaders = () => {
    const token = authStorage.getItem('token');
    return {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json'
    };
};

// Helper function to handle API responses
const handleResponse = async (response) => {
    if (!response.ok) {
        // error.status: callers tell "no subscription" (404) from "server unavailable"
        throw await apiError(response, 'הפעולה נכשלה. אנא נסה שוב.');
    }
    
    const contentType = response.headers.get('content-type');
    if (contentType && contentType.includes('application/json')) {
        return await response.json();
    }
    
    return null;
};

// Get building subscription status
export const getBuildingSubscription = async (buildingId) => {
    try {
        const response = await fetch(`${API_BASE_URL}/api/Subscription/building/${buildingId}`, {
            method: 'GET',
            headers: getAuthHeaders()
        });
        
        return await handleResponse(response);
    } catch (error) {
        throw error;
    }
};

// Check building access
export const checkBuildingAccess = async (buildingId) => {
    try {
        const response = await fetch(`${API_BASE_URL}/api/Subscription/check-access/${buildingId}`, {
            method: 'GET',
            headers: getAuthHeaders()
        });
        
        return await handleResponse(response);
    } catch (error) {
        throw error;
    }
};

// Get payment history (returns PaymentApps)
export const getPaymentHistory = async (buildingId) => {
    try {
        const response = await fetch(`${API_BASE_URL}/api/Subscription/payments/${buildingId}`, {
            method: 'GET',
            headers: getAuthHeaders()
        });
        
        return await handleResponse(response);
    } catch (error) {
        throw error;
    }
};

// Get building with subscription information
export const getBuildingWithSubscription = async (buildingId) => {
    try {
        const response = await fetch(`${API_BASE_URL}/api/Building/with-subscription/${buildingId}`, {
            method: 'GET',
            headers: getAuthHeaders()
        });
        
        return await handleResponse(response);
    } catch (error) {
        throw error;
    }
};

// Check building access through building controller
export const checkBuildingAccessDirect = async (buildingId) => {
    try {
        const response = await fetch(`${API_BASE_URL}/api/Building/check-access/${buildingId}`, {
            method: 'GET',
            headers: getAuthHeaders()
        });
        
        return await handleResponse(response);
    } catch (error) {
        throw error;
    }
};

// NEW: Process payment for subscription
export const processPayment = async (paymentRequest) => {
    try {
        
        // Validate payment request
        if (!paymentRequest.subscriptionId) {
            throw new Error('המנוי לא נמצא. יש לרענן את הדף.');
        }
        if (!paymentRequest.amount || paymentRequest.amount <= 0) {
            throw new Error('יש להזין סכום תקין');
        }
        if (!paymentRequest.paymentMethod) {
            throw new Error('יש לבחור אמצעי תשלום');
        }
        if (!paymentRequest.nextPaymentDue) {
            throw new Error('יש לבחור תאריך לתשלום הבא');
        }

        const response = await fetch(`${API_BASE_URL}/api/Subscription/payment`, {
            method: 'POST',
            headers: getAuthHeaders(),
            body: JSON.stringify({
                subscriptionId: paymentRequest.subscriptionId,
                amount: paymentRequest.amount,
                paymentMethod: paymentRequest.paymentMethod,
                nextPaymentDue: paymentRequest.nextPaymentDue
            })
        });
        
        const result = await handleResponse(response);
        
        return result;
    } catch (error) {
        throw error;
    }
};

// NEW: Create subscription for new building
export const createSubscription = async (buildingId) => {
    try {
        const response = await fetch(`${API_BASE_URL}/api/Subscription/create`, {
            method: 'POST',
            headers: getAuthHeaders(),
            body: JSON.stringify({
                buildingId: buildingId
            })
        });
        
        return await handleResponse(response);
    } catch (error) {
        throw error;
    }
};

// NEW: Update subscription status
export const updateSubscriptionStatus = async (subscriptionId, status) => {
    try {
        const response = await fetch(`${API_BASE_URL}/api/Subscription/update-status`, {
            method: 'PUT',
            headers: getAuthHeaders(),
            body: JSON.stringify({
                subscriptionId: subscriptionId,
                status: status
            })
        });
        
        return await handleResponse(response);
    } catch (error) {
        throw error;
    }
};

// NEW: Get all subscriptions for admin dashboard
export const getAllSubscriptions = async () => {
    try {
        const response = await fetch(`${API_BASE_URL}/api/Subscription/all`, {
            method: 'GET',
            headers: getAuthHeaders()
        });
        
        return await handleResponse(response);
    } catch (error) {
        throw error;
    }
};
// "שלח אישור העברה": reports a bank transfer for the Bildi subscription. The server prices it, e-mails a confirmation
// to the reporter and notifies the system admin. Works without login (the token is sent when there is one).
// months: ["2026-12", "2027-1", ...] - the server marks them "ממתין לאישור" until the admin confirms the transfer.
// Returns { adminNotified, userEmailSent, userEmailSkipped, amount, months, period, plan }.
// paymentMethod: bank_transfer (default) | bit | paybox - stored with the report and shown to the admin.
export const reportBankTransfer = async ({ buildingId, fullName, email, reference, months, paymentMethod = 'bank_transfer' }) => {
    const token = authStorage.getItem('token');
    const response = await fetch(`${API_BASE_URL}/api/Subscription/bank-transfer-report`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify({ buildingId, fullName, email, reference, months, paymentMethod })
    });
    if (!response.ok) throw await apiError(response, 'שליחת הדיווח נכשלה. נסו שוב.');
    let data = {}; // the report was saved even if the body cannot be read
    try { data = await response.json(); } catch { /* empty body */ }
    return data;
};

// Month grid for the payment page: { year, years: [2026, 2027], plan: {id,name,price}, months: [{month, status, selectable}] }
// status: paid | pending | unpaid | upcoming | trial | none. Anonymous (the page also opens after an expiry logout).
export const getSubscriptionMonths = async (buildingId, year) => {
    const token = authStorage.getItem('token');
    const response = await fetch(`${API_BASE_URL}/api/Subscription/building/${buildingId}/months${year ? `?year=${year}` : ''}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {}
    });
    let data = null;
    try { data = await response.json(); } catch { /* empty body */ }
    if (!response.ok) throw new Error((data && data.message) || 'טעינת חודשי המנוי נכשלה');
    return data;
};
