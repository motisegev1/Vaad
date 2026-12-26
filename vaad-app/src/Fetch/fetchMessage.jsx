import { authStorage } from '../utils/authStorage';
import React from "react";
import { dashboardReadHeaders } from '../utils/dashboardToken';
import { apiError } from '../utils/apiError';

const API_URL = process.env.REACT_APP_API_URL || 'https://localhost:7204';

export const getMessages = async (buildingId) => {
    try {
        const response = await fetch(`${API_URL}/api/Message/GetMessages/${buildingId}`, {
            method: 'GET',
            headers: dashboardReadHeaders()
        });

        if (!response.ok) {
            throw await apiError(response);
        }

        return await response.json();
    } catch (err) {
        
        if (err.message.includes('404')) {
            throw new Error('השירות המבוקש אינו זמין כרגע. אנא נסה שוב.');
        } else if (err.message.includes('Failed to fetch')) {
            throw new Error('אין חיבור לשרת. יש לבדוק את החיבור לאינטרנט ולנסות שוב.');
        } else {
            throw err;
        }
    }
};

export const createMessage = async (messageData) => {
    try {
        const response = await fetch(`${API_URL}/api/Message`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${authStorage.getItem('token')}`
            },
            body: JSON.stringify(messageData)
        });

        if (!response.ok) {
            throw await apiError(response);
        }

        return await response.json();
    } catch (err) {
        throw err;
    }
};

export const updateMessage = async (messageId, messageData) => {
    try {
        const response = await fetch(`${API_URL}/api/Message/${messageId}`, {
            method: 'PUT',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${authStorage.getItem('token')}`
            },
            body: JSON.stringify(messageData)
        });

        if (!response.ok) {
            throw await apiError(response);
        }

        return await response.json();
    } catch (err) {
        throw err;
    }
};

export const deleteMessage = async (messageId) => {
    try {
        const response = await fetch(`${API_URL}/api/Message/${messageId}`, {
            method: 'DELETE',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${authStorage.getItem('token')}`
            }
        });

        if (!response.ok) {
            throw await apiError(response);
        }

        return await response.json();
    } catch (err) {
        throw err;
    }
};

// NEW: Send message via email to all building users
export const sendMessageEmails = async (buildingId, messageId) => {
    try {
        const response = await fetch(`${API_URL}/api/Message/SendMessageEmails`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${authStorage.getItem('token')}`
            },
            body: JSON.stringify({
                BuildingId: String(buildingId ?? ''),
                MessageId: messageId
            })
        });

        if (!response.ok) {
            throw await apiError(response);
        }

        // Check if the response is JSON
        const contentType = response.headers.get('Content-Type');
        if (!contentType || !contentType.includes('application/json')) {
            const text = await response.text();
            throw new Error('התקבלה תשובה לא תקינה מהשרת. אנא נסה שוב.');
        }

        return await response.json();
    } catch (err) {
        
        if (err.message.includes('404')) {
            throw new Error('השירות המבוקש אינו זמין כרגע. אנא נסה שוב.');
        } else if (err.message.includes('Failed to fetch')) {
            throw new Error('אין חיבור לשרת. יש לבדוק את החיבור לאינטרנט ולנסות שוב.');
        } else {
            throw err;
        }
    }
};