import { authStorage } from '../utils/authStorage';
import React from "react";
import { apiError } from '../utils/apiError';

// fetchAnnouncement.js - API functions for announcement management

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
    throw await apiError(response);
  }

  // Parse successful response as JSON
  if (contentType && contentType.includes('application/json')) {
    return await response.json();
  } else {
    throw new Error('התקבלה תשובה לא תקינה מהשרת. אנא נסה שוב.');
  }
};

// GET - Fetch announcements by building ID
export const getListAnnouncementByBuildingId = async (buildingId) => {
  try {
    const response = await fetch(`${API_URL}/api/Announcement/GetAnnouncement?buildingId=${buildingId}`, {
      method: 'GET',
      headers: getAuthHeaders(),
    });

    const data = await handleResponse(response);
    return data;
  } catch (error) {
    throw error;
  }
};

// POST - Add new announcement
export const addAnnouncement = async (announcementData) => {
  try {
    const response = await fetch(`${API_URL}/api/Announcement/AddAnnouncement`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(announcementData)
    });

    const data = await handleResponse(response);
    return data;
  } catch (error) {
    throw error;
  }
};

// POST - Update existing announcement
export const updateAnnouncement = async (announcementData) => {
  try {
    const response = await fetch(`${API_URL}/api/Announcement/UpdateAnnouncement`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(announcementData)
    });

    const data = await handleResponse(response);
    return data;
  } catch (error) {
    throw error;
  }
};

// DELETE - Delete announcement by ID
export const deleteAnnouncement = async (announcementId, userId = null) => {
  try {
    const url = userId 
      ? `${API_URL}/api/Announcement/DeleteAnnouncement/${announcementId}?userId=${userId}`
      : `${API_URL}/api/Announcement/DeleteAnnouncement/${announcementId}`;
      
    const response = await fetch(url, {
      method: 'DELETE',
      headers: getAuthHeaders()
    });

    const data = await handleResponse(response);
    return data;
  } catch (error) {
    throw error;
  }
};

// Alternative POST delete method (if you prefer the POST approach)
export const deleteAnnouncementPost = async (announcementId, userId = null) => {
  try {
    const response = await fetch(`${API_URL}/api/Announcement/DeleteAnnouncement`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({
        announcementId: announcementId,
        userId: userId
      })
    });

    const data = await handleResponse(response);
    return data;
  } catch (error) {
    throw error;
  }
};