import { authStorage } from './authStorage';
// utils/tokenManager.js
export const tokenManager = {
  // Check if token exists
  getToken: () => {
    return authStorage.getItem('token');
  },

  // Check if token is expired
  isTokenExpired: (token) => {
    if (!token) return true;
    
    try {
      const payload = JSON.parse(atob(token.split('.')[1]));
      const currentTime = Date.now() / 1000;
      return payload.exp < currentTime;
    } catch (error) {
      return true;
    }
  },

  // Remove token and redirect to login
  handleExpiredToken: () => {
    authStorage.removeItem('token');
    authStorage.removeItem('user');
    window.location.href = '/';
  },

  // Check token before making requests
  validateToken: () => {
    const token = tokenManager.getToken();
    if (!token || tokenManager.isTokenExpired(token)) {
      tokenManager.handleExpiredToken();
      return false;
    }
    return true;
  }
};

// API interceptor for handling 401 responses
export const handleApiResponse = async (response) => {
  if (response.status === 401) {
    tokenManager.handleExpiredToken();
    throw new Error('פג תוקף החיבור. יש להתחבר מחדש למערכת.');
  }
  return response;
};

// Enhanced fetch wrapper with token validation
export const authenticatedFetch = async (url, options = {}) => {
  // Check token before making request
  if (!tokenManager.validateToken()) {
    throw new Error('פג תוקף החיבור. יש להתחבר מחדש למערכת.');
  }

  const token = tokenManager.getToken();
  const authOptions = {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`,
      ...options.headers,
    },
  };

  try {
    const response = await fetch(url, authOptions);
    
    // Handle expired token responses
    if (response.status === 401) {
      tokenManager.handleExpiredToken();
      throw new Error('פג תוקף החיבור. יש להתחבר מחדש למערכת.');
    }
    
    return response;
  } catch (error) {
    // Handle network errors
    if (error.message === 'Failed to fetch') {
    }
    throw error;
  }
};