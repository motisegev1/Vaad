import { authStorage } from '../utils/authStorage';
import React from "react";

// fetchNotifications.js - API functions for notification management

const API_URL = process.env.REACT_APP_API_URL || 'https://localhost:7204';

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

// Helper function to handle response parsing
const handleResponse = async (response) => {
  const contentType = response.headers.get('content-type');
  
  if (!response.ok) {
    let errorMessage;
    
    if (contentType && contentType.includes('application/json')) {
      try {
        const errorData = await response.json();
        errorMessage = errorData.message || errorData.error || 'הפעולה נכשלה';
      } catch (jsonError) {
        errorMessage = `Request failed with status ${response.status}`;
      }
    } else {
      try {
        const textResponse = await response.text();
        errorMessage = `Server error (${response.status}): ${textResponse.substring(0, 150)}...`;
      } catch (textError) {
        errorMessage = `Request failed with status ${response.status}`;
      }
    }
    
    throw new Error(errorMessage);
  }

  // Parse successful response as JSON
  if (contentType && contentType.includes('application/json')) {
    return await response.json();
  } else {
    throw new Error('התקבלה תשובה לא תקינה מהשרת. אנא נסה שוב.');
  }
};

// GET - Fetch notifications for a user
export const getNotificationsByUserId = async (userId) => {
  try {
    const response = await fetch(`${API_URL}/api/Notification/GetNotifications/${userId}`, {
      method: 'GET',
      headers: getAuthHeaders(),
    });

    const data = await handleResponse(response);
    return data;
  } catch (error) {
    throw error;
  }
};

// GET - Fetch notifications by building ID
export const getNotificationsByBuildingId = async (buildingId) => {
  try {
    const response = await fetch(`${API_URL}/api/Notification/GetNotificationsByBuilding/${buildingId}`, {
      method: 'GET',
      headers: getAuthHeaders(),
    });

    const data = await handleResponse(response);
    return data;
  } catch (error) {
    throw error;
  }
};

// POST - Add new notification
export const addNotification = async (notificationData) => {
  try {
    const response = await fetch(`${API_URL}/api/Notification/AddNotification`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(notificationData)
    });

    const data = await handleResponse(response);
    return data;
  } catch (error) {
    throw error;
  }
};

// POST - Update existing notification
export const updateNotification = async (notificationData) => {
  try {
    const response = await fetch(`${API_URL}/api/Notification/UpdateNotification`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(notificationData)
    });

    const data = await handleResponse(response);
    return data;
  } catch (error) {
    throw error;
  }
};

// POST - Mark notification as read
export const markNotificationAsRead = async (notificationId, userId) => {
  try {
    const response = await fetch(`${API_URL}/api/Notification/MarkAsRead`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({
        notificationId: notificationId,
        userId: userId
      })
    });

    const data = await handleResponse(response);
    return data;
  } catch (error) {
    throw error;
  }
};

// POST - Mark all notifications as read for a user
export const markAllNotificationsAsRead = async (userId) => {
  try {
    const response = await fetch(`${API_URL}/api/Notification/MarkAllAsRead`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({
        userId: userId
      })
    });

    const data = await handleResponse(response);
    return data;
  } catch (error) {
    throw error;
  }
};

// DELETE - Delete notification by ID
export const deleteNotification = async (notificationId) => {
  try {
    const response = await fetch(`${API_URL}/api/Notification/DeleteNotification/${notificationId}`, {
      method: 'DELETE',
      headers: getAuthHeaders()
    });

    const data = await handleResponse(response);
    return data;
  } catch (error) {
    throw error;
  }
};

// GET - Get unread notification count for user
export const getUnreadNotificationCount = async (userId) => {
  try {
    const response = await fetch(`${API_URL}/api/Notification/GetUnreadCount/${userId}`, {
      method: 'GET',
      headers: getAuthHeaders(),
    });

    const data = await handleResponse(response);
    return data;
  } catch (error) {
    throw error;
  }
};

// POST - Send notification to multiple users
export const sendNotificationToUsers = async (notificationData, userIds) => {
  try {
    const response = await fetch(`${API_URL}/api/Notification/SendToMultipleUsers`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({
        notification: notificationData,
        userIds: userIds
      })
    });

    const data = await handleResponse(response);
    return data;
  } catch (error) {
    throw error;
  }
};

// POST - Send notification to all users in a building
export const sendNotificationToBuilding = async (notificationData, buildingId) => {
  try {
    const response = await fetch(`${API_URL}/api/Notification/SendToBuilding`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({
        notification: notificationData,
        buildingId: buildingId
      })
    });

    const data = await handleResponse(response);
    return data;
  } catch (error) {
    throw error;
  }
};

// GET - Get notification types/categories
export const getNotificationTypes = async () => {
  try {
    const response = await fetch(`${API_URL}/api/Notification/GetTypes`, {
      method: 'GET',
      headers: getAuthHeaders(),
    });

    const data = await handleResponse(response);
    return data;
  } catch (error) {
    throw error;
  }
};