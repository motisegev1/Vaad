// utils/subscriptionHelpers.js - Utility functions for subscription management

import { getBuildingSubscription } from '../Fetch/fetchSubscription';

/**
 * Check if a subscription is expired based on trial end date
 * @param {Object} subscriptionData - Subscription data from API
 * @returns {boolean} - Whether the subscription is expired
 */
export const isSubscriptionExpired = (subscriptionData) => {
    if (!subscriptionData?.trialEndDate) {
        return false; // No date means not expired
    }
    
    const trialEndDate = new Date(subscriptionData.trialEndDate);
    const currentDate = new Date();
    
    return currentDate > trialEndDate;
};

/**
 * Get subscription status for a single building
 * @param {number} buildingId - Building ID to check
 * @returns {Promise<Object>} - Subscription status object
 */
export const getBuildingSubscriptionStatus = async (buildingId) => {
    try {
        
        const apiResponse = await getBuildingSubscription(buildingId);
        
        if (!apiResponse) {
            return { 
                isExpired: false, 
                subscription: null, 
                buildingId,
                error: 'No response from API'
            };
        }

        // Handle wrapped response structure
        let subscriptionData;
        if (apiResponse.success && apiResponse.data) {
            subscriptionData = apiResponse.data;
        } else if (apiResponse.trialEndDate) {
            subscriptionData = apiResponse;
        } else {
            return { 
                isExpired: false, 
                subscription: apiResponse, 
                buildingId,
                error: 'Invalid response structure'
            };
        }

        const isExpired = isSubscriptionExpired(subscriptionData);
        
        
        return { 
            isExpired, 
            subscription: subscriptionData,
            buildingId,
            trialEndDate: subscriptionData.trialEndDate,
            status: subscriptionData.subscriptionStatus || 'unknown'
        };

    } catch (error) {
        return { 
            isExpired: true, 
            subscription: null, 
            error: error.message, 
            buildingId 
        };
    }
};

/**
 * Check subscription status for multiple buildings
 * @param {Array} buildings - Array of building objects with buildingId or buildingID
 * @returns {Promise<Object>} - Object with paid and unpaid buildings
 */
export const checkMultipleBuildingsSubscription = async (buildings) => {
    try {
        
        const subscriptionPromises = buildings.map(async (building) => {
            const buildingId = building.buildingId || building.buildingID;
            const status = await getBuildingSubscriptionStatus(buildingId);
            
            return {
                building: {
                    ...building,
                    buildingId: buildingId // Normalize the ID field
                },
                subscription: status
            };
        });

        const results = await Promise.all(subscriptionPromises);
        
        const paidBuildings = results.filter(result => !result.subscription.isExpired);
        const unpaidBuildings = results.filter(result => result.subscription.isExpired);
        
        
        return {
            paidBuildings,
            unpaidBuildings,
            allResults: results,
            hasAnyPaidBuilding: paidBuildings.length > 0,
            hasAnyUnpaidBuilding: unpaidBuildings.length > 0,
            allPaid: unpaidBuildings.length === 0,
            paymentStatus: unpaidBuildings.length === 0 ? 'all_paid' : 
                          paidBuildings.length === 0 ? 'all_unpaid' : 'mixed'
        };
    } catch (error) {
        return {
            paidBuildings: [],
            unpaidBuildings: buildings.map(building => ({ 
                building, 
                subscription: { isExpired: true, error: 'Check failed' } 
            })),
            allResults: [],
            hasAnyPaidBuilding: false,
            hasAnyUnpaidBuilding: true,
            allPaid: false,
            paymentStatus: 'error'
        };
    }
};

/**
 * Get cached subscription data from localStorage
 * @returns {Array} - Cached subscription results
 */
export const getCachedSubscriptions = () => {
    try {
        const cached = localStorage.getItem('buildingSubscriptions');
        return cached ? JSON.parse(cached) : [];
    } catch (error) {
        return [];
    }
};

/**
 * Cache subscription data to localStorage
 * @param {Array} subscriptions - Subscription results to cache
 */
export const cacheSubscriptions = (subscriptions) => {
    try {
        localStorage.setItem('buildingSubscriptions', JSON.stringify(subscriptions));
    } catch (error) {
    }
};

/**
 * Clear cached subscription data
 */
export const clearSubscriptionCache = () => {
    try {
        localStorage.removeItem('buildingSubscriptions');
    } catch (error) {
    }
};

/**
 * Find first paid building from a list
 * @param {Array} buildingResults - Results from checkMultipleBuildingsSubscription
 * @returns {Object|null} - First paid building or null
 */
export const findFirstPaidBuilding = (buildingResults) => {
    const paidBuilding = buildingResults.paidBuildings?.[0];
    return paidBuilding?.building || null;
};

/**
 * Check if user can access a specific building
 * @param {number} buildingId - Building ID to check
 * @param {Array} cachedSubscriptions - Cached subscription results
 * @returns {boolean} - Whether building is accessible (paid)
 */
export const canAccessBuilding = (buildingId, cachedSubscriptions = []) => {
    const buildingSubscription = cachedSubscriptions.find(
        s => s.building?.buildingId === buildingId || s.building?.buildingID === buildingId
    );
    
    return !buildingSubscription?.subscription?.isExpired;
};

/**
 * Get subscription display status for UI
 * @param {Object} subscription - Subscription object
 * @returns {Object} - Display status with text and color
 */
export const getSubscriptionDisplayStatus = (subscription) => {
    if (!subscription) {
        return {
            status: 'unknown',
            text: 'לא ידוע',
            color: '#6b7280',
            bgColor: '#f3f4f6'
        };
    }
    
    if (subscription.error) {
        return {
            status: 'error',
            text: 'שגיאה',
            color: '#dc2626',
            bgColor: '#fef2f2'
        };
    }
    
    if (subscription.isExpired) {
        return {
            status: 'expired',
            text: 'לא שולם',
            color: '#dc2626',
            bgColor: '#fef2f2'
        };
    }
    
    return {
        status: 'active',
        text: 'פעיל',
        color: '#059669',
        bgColor: '#f0fdf4'
    };
};

/**
 * Calculate days remaining until subscription expires
 * @param {Object} subscription - Subscription object
 * @returns {number|null} - Days remaining or null if no date
 */
export const getDaysRemaining = (subscription) => {
    if (!subscription?.trialEndDate) {
        return null;
    }
    
    const trialEndDate = new Date(subscription.trialEndDate);
    const currentDate = new Date();
    const diffTime = trialEndDate.getTime() - currentDate.getTime();
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    
    return diffDays;
};

/**
 * Format subscription expiry date for display
 * @param {Object} subscription - Subscription object
 * @returns {string} - Formatted date string
 */
export const formatExpiryDate = (subscription) => {
    if (!subscription?.trialEndDate) {
        return 'לא ידוע';
    }
    
    const date = new Date(subscription.trialEndDate);
    return date.toLocaleDateString('he-IL', {
        year: 'numeric',
        month: 'long',
        day: 'numeric'
    });
};