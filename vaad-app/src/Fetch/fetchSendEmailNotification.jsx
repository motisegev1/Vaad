import { authStorage } from '../utils/authStorage';
import React from "react";
import { apiError } from '../utils/apiError';

// API functions for task management
const API_URL = process.env.REACT_APP_API_URL || 'https://localhost:7204';


/**
 * Add a new task
 * @param {Object} userDetails - Task data
 * @returns {Promise<Object>} - API response
 */
export const sendPaymentReminderEmail = async (userDetails) => {
    try {
        const response = await fetch(`${API_URL}/api/Payment/send-payment-reminder`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${authStorage.getItem('token')}`
            },
            body: JSON.stringify({
                email: userDetails.email,
                tenantName: String(userDetails.name || 'דייר'),
                apartmentNumber: String(userDetails.apartmentNumber ?? ''), // text on the server: a JSON number is rejected
                buildingNumber: '', // Add if you have building number
                unpaidMonths: (userDetails.unpaidMonths || []).map(String),
                monthsUnpaidCount: userDetails.monthsUnpaidCount || 0,
                estimatedAmount: Number(userDetails.estimatedAmount) || 0 // the real debt; 0 = no fee was set, and the e-mail then shows no amount
            })
        });

        // One failed recipient must not stop the caller's loop over the others
        if (!response.ok) {
            return { success: false, message: (await apiError(response, 'שליחת התזכורת נכשלה')).message };
        }

        const result = await response.json();
        return result;
    } catch (error) {
        throw error;
    }
};

/**
 * Send bank transfer notification to management
 * @param {Object} transferDetails - Bank transfer details
 * @returns {Promise<Object>} - API response
 */
export const sendBankTransferNotification = async (transferDetails) => {
    try {
        const response = await fetch(`${API_URL}/api/Payment/notify-bank-transfer`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${authStorage.getItem('token')}`
            },
            body: JSON.stringify({
                tenantName: transferDetails.tenantName,
                tenantEmail: transferDetails.tenantEmail,
                apartmentNumber: transferDetails.apartmentNumber,
                 buildingNumber: transferDetails.apartmentNumber,
                // Send separate address components as expected by backend
                city: transferDetails.city || '',
                address: transferDetails.address || '',
                addressNumber: transferDetails.addressNumber || '',
                amount: transferDetails.amount,
                subscriptionDetails: transferDetails.subscriptionDetails || ''
            })
        });

        const result = await response.json();
        return result;
    } catch (error) {
        throw error;
    }
};