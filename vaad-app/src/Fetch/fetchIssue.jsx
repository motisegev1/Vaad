import React from "react";
import { authenticatedFetchWithRefresh, enhancedTokenManager } from '../utils/enhancedTokenManager';

// API functions for task management
const API_URL = process.env.REACT_APP_API_URL || 'https://localhost:7204';

/**
 * Add a new task
 * @param {Object} issueData - Task data
 * @returns {Promise<Object>} - API response
 */
export const addIssue = async (issueData) => {
  try {
    const response = await fetch(`${API_URL}/api/Issue/AddIssue`, {
      method: 'POST',
         headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(issueData),
    });

    // Check if response is successful
    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`שגיאת שרת: ${response.status}`);
    }

    // Check if response is JSON
    const contentType = response.headers.get('content-type');
    if (!contentType || !contentType.includes('application/json')) {
      const responseText = await response.text();
      throw new Error('השרת החזיר תשובה לא תקינה');
    }

    return await response.json();
  } catch (error) {
    throw error;
  }
};

// ---- In-app help requests (signed in) ----

const readIssueJson = async (response, fallback) => {
  let data = null;
  try { data = await response.json(); } catch { /* empty body */ }
  if (!response.ok) throw new Error((data && data.message) || fallback);
  return data;
};

// { contact: { fullName, email, phone }, buildings: [{ buildingId, name }], issues: [{ id, subject, categoryName, status, statusName, createdAt }] }
export const getMyIssues = async () =>
  readIssueJson(await authenticatedFetchWithRefresh(`${API_URL}/api/Issue/my`), 'שגיאה בטעינת הפניות');

// Multipart (fields + optional attachment), so no JSON Content-Type: the browser sets the boundary.
// Returns { issueId, email, emailSent, message }
export const addSupportIssue = async ({ fullName, email, phone, subject, text, category, urgency, buildingId, attachment }) => {
  const token = await enhancedTokenManager.validateAndRefreshToken();
  if (!token) throw new Error('יש להתחבר מחדש למערכת');
  const body = new FormData();
  body.append('fullName', fullName || '');
  body.append('email', email || '');
  body.append('phone', phone || '');
  body.append('subject', subject || '');
  body.append('text', text || '');
  body.append('category', category || '');
  body.append('urgency', urgency || 'normal');
  if (buildingId) body.append('buildingId', String(buildingId));
  if (attachment) body.append('attachment', attachment);
  const response = await fetch(`${API_URL}/api/Issue/support`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body,
  });
  return readIssueJson(response, 'שליחת הפנייה נכשלה');
};
