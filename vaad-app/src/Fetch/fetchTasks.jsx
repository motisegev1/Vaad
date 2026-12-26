import { authStorage } from '../utils/authStorage';
import React from "react";
import { dashboardReadHeaders } from '../utils/dashboardToken';
import { apiError } from '../utils/apiError';

// API functions for task management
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

/**
 * Add a new task
 * @param {Object} taskData - Task data
 * @returns {Promise<Object>} - API response
 */
export const addTask = async (taskData) => {
  try {
    const response = await fetch(`${API_URL}/api/Tasks/AddTask`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(taskData),
    });

    // Check if response is successful
    if (!response.ok) {
      throw await apiError(response);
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

/**
 * Update existing task
 * @param {Object} taskData - Task data with TasksID
 * @returns {Promise<Object>} - API response
 */
export const updateTask = async (taskData) => {
  try {
    const response = await fetch(`${API_URL}/api/Tasks/UpdateTask`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(taskData),
    });

    // Check if response is successful
    if (!response.ok) {
      throw await apiError(response);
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

/**
 * Delete task
 * @param {Object} taskData - Object containing TasksID
 * @returns {Promise<Object>} - API response
 */
export const deleteTask = async (taskData) => {
  try {
    const response = await fetch(`${API_URL}/api/Tasks/DeleteTask`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(taskData),
    });

    // Check if response is successful
    if (!response.ok) {
      throw await apiError(response);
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

/**
 * Get all tasks for a specific building
 * @param {number} buildingId - Building ID
 * @returns {Promise<Object>} - API response with tasks array
 */
export const getTasks = async (buildingId) => {
  try {
    if (!buildingId) {
      throw new Error('לא נבחר בניין');
    }

    const response = await fetch(`${API_URL}/api/Tasks/GetTasks/${buildingId}`, {
      method: 'GET',
      headers: dashboardReadHeaders(),
    });

    // Check if response is successful
    if (!response.ok) {
      throw await apiError(response);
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