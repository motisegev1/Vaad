import { dashboardReadHeaders } from '../utils/dashboardToken';
import { apiError } from '../utils/apiError';
// fetchEvent.jsx - API utility functions for Event management

// Base configuration
const API_URL = process.env.REACT_APP_API_URL || 'https://localhost:7204';

// Status mapping from Hebrew to English
const STATUS_MAPPING = {
    'ממתין': 'pending',
    'מאושר': 'confirmed',
    'מבוטל': 'cancelled',
    'הסתיים': 'completed'
};

// Reverse mapping from English to Hebrew
const REVERSE_STATUS_MAPPING = {
    'pending': 'ממתין',
    'confirmed': 'מאושר',
    'cancelled': 'מבוטל',
    'completed': 'הסתיים'
};

// Function to convert Hebrew status to English
const mapStatusToEnglish = (hebrewStatus) => {
    return STATUS_MAPPING[hebrewStatus] || hebrewStatus;
};

// Function to convert English status to Hebrew
const mapStatusToHebrew = (englishStatus) => {
    return REVERSE_STATUS_MAPPING[englishStatus] || englishStatus;
};

// Default headers for all requests with token authentication
const getHeaders = () => {
    const token = localStorage.getItem('token');
    if (!token) {
        throw new Error('פג תוקף החיבור. יש להתחבר מחדש למערכת.');
    }

    return {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        'Authorization': `Bearer ${token}`
    };
};

// Error handling utility
const handleApiError = async (response) => {
    if (!response.ok) {
        throw await apiError(response);
    }
    return response;
};

// Utility function to validate event data
const validateEventData = (eventData) => {
    const errors = [];

    if (!eventData.name || eventData.name.trim() === '') {
        errors.push('יש לבחור סוג אירוע');
    }

    if (!eventData.date || eventData.date.trim() === '') {
        errors.push('תאריך חובה');
    }

    if (!eventData.time || eventData.time.trim() === '') {
        errors.push('שעה חובה');
    }

    if (!eventData.location || eventData.location.trim() === '') {
        errors.push('מיקום חובה');
    }

    if (!eventData.createdBy || eventData.createdBy.trim() === '') {
        errors.push('יוצר האירוע חובה');
    }

    if (eventData.confirmUsersNumber < 0) {
        errors.push('מספר מאשרים לא יכול להיות שלילי');
    }

    // Check both Hebrew and English status values
    const validEnglishStatuses = ['pending', 'confirmed', 'cancelled', 'completed'];
    const validHebrewStatuses = ['ממתין', 'מאושר', 'מבוטל', 'הסתיים'];

    if (!validEnglishStatuses.includes(eventData.status) && !validHebrewStatuses.includes(eventData.status)) {
        errors.push('יש לבחור סטטוס: ממתין, מאושר, מבוטל או הסתיים');
    }

    if (errors.length > 0) {
        throw new Error(errors.join(', '));
    }
};

// Helper function to prepare event data for API (convert Hebrew to English)
const prepareEventDataForAPI = (eventData) => {
    return {
        ...eventData,
        status: mapStatusToEnglish(eventData.status)
    };
};

// Helper function to prepare event data for UI (convert English to Hebrew)
const prepareEventDataForUI = (eventData) => {
    if (Array.isArray(eventData)) {
        return eventData.map(event => ({
            ...event,
            status: mapStatusToHebrew(event.status)
        }));
    }
    return {
        ...eventData,
        status: mapStatusToHebrew(eventData.status)
    };
};

// GET: Fetch all events
export const listEvents = async (buildingId) => {
    try {

        const response = await fetch(`${API_URL}/api/Event/List/${buildingId}`, {
            method: 'GET',
            headers: dashboardReadHeaders(),
        });

        await handleApiError(response);
        const events = await response.json();

        // Convert English status to Hebrew for UI
        return prepareEventDataForUI(events);
    } catch (error) {
        throw error;
    }
};

// GET: Fetch a single event by ID
export const getEvent = async (eventId) => {
    try {
        if (!eventId) {
            throw new Error('האירוע לא נמצא. יש לרענן את הדף.');
        }

        const response = await fetch(`${API_URL}/api/Event/${eventId}`, {
            method: 'GET',
            headers: getHeaders(),
        });

        await handleApiError(response);
        const event = await response.json();

        // Convert English status to Hebrew for UI
        return prepareEventDataForUI(event);
    } catch (error) {
        throw error;
    }
};

// POST: Create a new event
export const createEvent = async (eventData) => {
    try {

        // Validate event data before sending
        validateEventData(eventData);

        // Prepare the data (exclude ID for creation and convert status to English)
        const { id, ...createData } = prepareEventDataForAPI(eventData);

        const response = await fetch(`${API_URL}/api/Event/Create`, {
            method: 'POST',
            headers: getHeaders(),
            body: JSON.stringify(createData),
        });

        await handleApiError(response);
        const createdEvent = await response.json();

        // Convert English status to Hebrew for UI
        return prepareEventDataForUI(createdEvent);
    } catch (error) {
        throw error;
    }
};

// POST: Edit an existing event
export const editEvent = async (eventId, eventData) => {
    try {
        if (!eventId) {
            throw new Error('האירוע לא נמצא. יש לרענן את הדף.');
        }


        // Validate event data before sending
        validateEventData(eventData);

        // Prepare the data (exclude ID from body since it's in the URL and convert status to English)
        const { id, ...updateData } = prepareEventDataForAPI(eventData);

        const response = await fetch(`${API_URL}/api/Event/Edit/${eventId}`, {
            method: 'POST',
            headers: getHeaders(),
            body: JSON.stringify(updateData),
        });

        await handleApiError(response);
        const updatedEvent = await response.json();

        // Convert English status to Hebrew for UI
        return prepareEventDataForUI(updatedEvent);
    } catch (error) {
        throw error;
    }
};

// POST: Delete an event
export const deleteEvent = async (eventId) => {
    try {
        if (!eventId) {
            throw new Error('האירוע לא נמצא. יש לרענן את הדף.');
        }

        const response = await fetch(`${API_URL}/api/Event/Delete/${eventId}`, {
            method: 'POST',
            headers: getHeaders(),
        });

        await handleApiError(response);
        const result = await response.json();

        return result;
    } catch (error) {
        throw error;
    }
};

// Alternative DELETE method (if your backend supports it)
export const deleteEventAlternative = async (eventId) => {
    try {
        if (!eventId) {
            throw new Error('האירוע לא נמצא. יש לרענן את הדף.');
        }


        const response = await fetch(`${API_URL}/${eventId}`, {
            method: 'DELETE',
            headers: getHeaders(),
        });

        await handleApiError(response);
        const result = await response.json();

        return result;
    } catch (error) {
        throw error;
    }
};

// Utility function to get authentication token (if using authentication)
const getAuthToken = () => {
    return localStorage.getItem('token') || '';
};

// Utility function to set authentication token
export const setAuthToken = (token) => {
    localStorage.setItem('token', token);
};

// Utility function to clear authentication token
export const clearAuthToken = () => {
    localStorage.removeItem('token');
};

// Advanced: Batch operations
export const batchDeleteEvents = async (eventIds) => {
    try {

        const deletePromises = eventIds.map(id => deleteEvent(id));
        const results = await Promise.allSettled(deletePromises);

        const successful = results.filter(result => result.status === 'fulfilled');
        const failed = results.filter(result => result.status === 'rejected');


        return {
            successful: successful.length,
            failed: failed.length,
            results: results
        };
    } catch (error) {
        throw error;
    }
};

// Advanced: Search and filter events
export const searchEvents = async (searchParams) => {
    try {

        const queryParams = new URLSearchParams();

        // Add search parameters (convert status to English if provided)
        if (searchParams.name) {
            queryParams.append('name', searchParams.name);
        }
        if (searchParams.status) {
            queryParams.append('status', mapStatusToEnglish(searchParams.status));
        }
        if (searchParams.date) {
            queryParams.append('date', searchParams.date);
        }
        if (searchParams.location) {
            queryParams.append('location', searchParams.location);
        }
        if (searchParams.createdBy) {
            queryParams.append('createdBy', searchParams.createdBy);
        }

        const response = await fetch(`${API_URL}/search?${queryParams.toString()}`, {
            method: 'GET',
            headers: getHeaders(),
        });

        await handleApiError(response);
        const events = await response.json();

        // Convert English status to Hebrew for UI
        return prepareEventDataForUI(events);
    } catch (error) {
        throw error;
    }
};