/**
 * Centralized error handler for network and API errors
 */

/**
 * Check if an error is a network error
 * @param {Error} error - The error to check
 * @returns {boolean} - True if it's a network error
 */
export const isNetworkError = (error) => {
  return (
    error.message === 'Failed to fetch' ||
    error.message === 'Network request failed' ||
    error.name === 'NetworkError' ||
    error.name === 'TypeError' ||
    error.message.includes('fetch') ||
    error.message.includes('network') ||
    error.message.includes('Network') ||
    !navigator.onLine
  );
};

/**
 * Handle errors and throw appropriate error types
 * @param {Error} error - The original error
 * @throws {Error} - Normalized error with appropriate message
 */
export const handleFetchError = (error) => {
  if (isNetworkError(error)) {
    throw new Error('NETWORK_ERROR');
  }
  throw error;
};

/**
 * Get user-friendly error message
 * @param {Error} error - The error
 * @returns {Object} - Object with title and message for display
 */
export const getErrorMessage = (error) => {
  if (error.message === 'NETWORK_ERROR' || isNetworkError(error)) {
    return {
      title: 'תקלה זמנית אובחנה',
      message: 'נבדק הנושא ויטופל בהקדם'
    };
  }
  
  // Handle other specific error types
  if (error.message.includes('401') || error.message.includes('Unauthorized')) {
    return {
      title: 'נדרשת הרשאה',
      message: 'יש להתחבר מחדש למערכת'
    };
  }
  
  if (error.message.includes('403') || error.message.includes('Forbidden')) {
    return {
      title: 'אין הרשאה',
      message: 'אין לך הרשאה לבצע פעולה זו'
    };
  }
  
  if (error.message.includes('404') || error.message.includes('Not Found')) {
    return {
      title: 'לא נמצא',
      message: 'המידע המבוקש לא נמצא במערכת'
    };
  }
  
  if (error.message.includes('500') || error.message.includes('Internal Server')) {
    return {
      title: 'שגיאת שרת',
      message: 'אירעה שגיאה בשרת, נא לנסות שוב מאוחר יותר'
    };
  }
  
  // Default error message
  return {
    title: 'שגיאה',
    message: error.message || 'אירעה שגיאה לא צפויה'
  };
};

/**
 * Wrapper for fetch with automatic error handling
 * @param {string} url - The URL to fetch
 * @param {Object} options - Fetch options
 * @returns {Promise<Response>} - The fetch response
 */
export const safeFetch = async (url, options = {}) => {
  try {
    const response = await fetch(url, options);
    return response;
  } catch (error) {
    handleFetchError(error);
  }
};