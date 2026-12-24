import React from "react";
import { apiError } from '../utils/apiError';

// fetchSendInvitations.js - API functions for sending event invitations

const API_URL = process.env.REACT_APP_API_URL || 'https://localhost:7204';

export const sendInvitations = async (buildingId, eventName, dateTime) => {
    try {
        const response = await fetch(`${API_URL}/api/Approvers/SendEventInvitations`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${localStorage.getItem('token')}` // Add if you use JWT tokens
            },
            body: JSON.stringify({
                BuildingId: String(buildingId ?? ''), // Convert to string and use PascalCase
                EventName: eventName,
                DateTime: dateTime
            })
        });

        if (!response.ok) {
            throw await apiError(response, 'שליחת ההזמנות נכשלה. אנא נסה שוב.');
        }

        // Check if the response is JSON
        const contentType = response.headers.get('Content-Type');
        if (!contentType || !contentType.includes('application/json')) {
            const text = await response.text();
            throw new Error('התקבלה תשובה לא תקינה מהשרת. אנא נסה שוב.');
        }

        return await response.json();
    } catch (err) {
        
        // Provide more specific error messages
        if (err.message.includes('404')) {
            throw new Error('השירות המבוקש אינו זמין כרגע. אנא נסה שוב.');
        } else if (err.message.includes('Failed to fetch')) {
            throw new Error('אין חיבור לשרת. יש לבדוק את החיבור לאינטרנט ולנסות שוב.');
        } else {
            throw err;
        }
    }
};