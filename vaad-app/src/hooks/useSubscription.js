// Enhanced useSubscriptionMonitoring hook for App.js
import { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { getBuildingSubscription } from '../Fetch/fetchSubscription';

const useEnhancedSubscriptionMonitoring = (userData, onLogout, options = {}) => {
  const {
    checkInterval = 5, // minutes
    warningDays = 3,   // show warning when X days remaining
    criticalDays = 1,  // show critical warning when X days remaining
    autoNavigateToPayment = true,
    showNotifications = true
  } = options;

  const navigate = useNavigate();
  const location = useLocation();

  const [subscriptionStatus, setSubscriptionStatus] = useState(null);
  const [lastCheck, setLastCheck] = useState(null);
  const [isChecking, setIsChecking] = useState(false);
  const [warningShown, setWarningShown] = useState(new Set());

  const checkingRef = useRef(false);
  const intervalRef = useRef(null);

  // Enhanced calculate status with trial and payment logic
  const calculateStatus = useCallback((subscription) => {
    if (!subscription) {
      return {
        isExpired: false,
        daysRemaining: null,
        status: 'unknown',
        severity: 'info',
        message: 'מידע על המנוי לא זמין'
      };
    }

    const currentDate = new Date();
    let isExpired = false;
    let daysRemaining = 0;
    let status = 'active';
    let severity = 'success';
    let message = '';

    // Check TrialEndDate
    let trialExpired = false;
    let trialDaysRemaining = 0;
    if (subscription.trialEndDate) {
      const trialEndDate = new Date(subscription.trialEndDate);

      // Check if trialEndDate is DateTime.MinValue
      const isMinValue = trialEndDate.getFullYear() <= 1970 || isNaN(trialEndDate.getTime());

      if (!isMinValue) {
        const trialTimeDiff = trialEndDate.getTime() - currentDate.getTime();
        trialDaysRemaining = Math.ceil(trialTimeDiff / (1000 * 60 * 60 * 24));
        trialExpired = currentDate > trialEndDate;
      }
    }

    // Check NextPaymentDue
    let paymentExpired = false;
    let paymentDaysRemaining = 0;
    if (subscription.nextPaymentDue) {
      const nextPaymentDue = new Date(subscription.nextPaymentDue);

      // Add grace period of 7 days for payments
      const gracePeriod = 7 * 24 * 60 * 60 * 1000;
      const paymentDueWithGrace = new Date(nextPaymentDue.getTime() + gracePeriod);

      const paymentTimeDiff = paymentDueWithGrace.getTime() - currentDate.getTime();
      paymentDaysRemaining = Math.ceil(paymentTimeDiff / (1000 * 60 * 60 * 24));
      paymentExpired = currentDate > paymentDueWithGrace;
    }

    // Enhanced logic to determine final status
    if (subscription.trialEndDate && new Date(subscription.trialEndDate).getFullYear() > 1970) {
      // Trial period exists and is not MinValue
      if (trialExpired && paymentExpired) {
        // Both expired
        isExpired = true;
        status = 'expired';
        severity = 'error';
        message = 'תקופת הניסיון והתשלום הסתיימו';
        daysRemaining = 0;
      } else if (!trialExpired) {
        // Trial is still active
        isExpired = false;
        daysRemaining = trialDaysRemaining;

        if (trialDaysRemaining <= criticalDays) {
          status = 'critical';
          severity = 'error';
          message = `תקופת הניסיון מסתיימת בעוד ${trialDaysRemaining} ימים!`;
        } else if (trialDaysRemaining <= warningDays) {
          status = 'warning';
          severity = 'warning';
          message = `תקופת הניסיון מסתיימת בעוד ${trialDaysRemaining} ימים`;
        } else {
          status = 'active';
          severity = 'success';
          message = `תקופת הניסיון פעילה (${trialDaysRemaining} ימים נותרו)`;
        }
      } else if (trialExpired && !paymentExpired) {
        // Trial expired but payment period still active
        isExpired = false;
        daysRemaining = paymentDaysRemaining;

        if (paymentDaysRemaining <= criticalDays) {
          status = 'critical';
          severity = 'error';
          message = `תשלום נדרש בעוד ${paymentDaysRemaining} ימים!`;
        } else if (paymentDaysRemaining <= warningDays) {
          status = 'warning';
          severity = 'warning';
          message = `תשלום נדרש בעוד ${paymentDaysRemaining} ימים`;
        } else {
          status = 'active';
          severity = 'success';
          message = `מנוי פעיל (${paymentDaysRemaining} ימים עד תשלום הבא)`;
        }
      }
    } else {
      // No trial or trial is MinValue - only check payment
      isExpired = paymentExpired;
      daysRemaining = paymentDaysRemaining;

      if (paymentExpired) {
        status = 'expired';
        severity = 'error';
        message = 'תקופת התשלום הסתיימה';
      } else if (paymentDaysRemaining <= criticalDays) {
        status = 'critical';
        severity = 'error';
        message = `תשלום נדרש בעוד ${paymentDaysRemaining} ימים!`;
      } else if (paymentDaysRemaining <= warningDays) {
        status = 'warning';
        severity = 'warning';
        message = `תשלום נדרש בעוד ${paymentDaysRemaining} ימים`;
      } else {
        status = 'active';
        severity = 'success';
        message = `מנוי פעיל (${paymentDaysRemaining} ימים עד תשלום הבא)`;
      }
    }

    return {
      isExpired,
      daysRemaining,
      status,
      severity,
      message,
      details: {
        trialExpired,
        paymentExpired,
        trialDaysRemaining,
        paymentDaysRemaining
      }
    };
  }, [criticalDays, warningDays]);

  // Show browser notification
  const showBrowserNotification = useCallback((title, message, options = {}) => {
    if (!showNotifications) return;

    if ('Notification' in window && Notification.permission === 'granted') {
      new Notification(title, {
        body: message,
        icon: '/favicon.ico',
        tag: 'subscription-warning',
        ...options
      });
    } else if ('Notification' in window && Notification.permission !== 'denied') {
      Notification.requestPermission().then(permission => {
        if (permission === 'granted') {
          new Notification(title, {
            body: message,
            icon: '/favicon.ico',
            tag: 'subscription-warning',
            ...options
          });
        }
      });
    }
  }, [showNotifications]);

  // Handle subscription status change
  const handleStatusChange = useCallback((status, subscription) => {
    const currentPath = location.pathname;
    const isInPaymentFlow = currentPath.includes('subscription-payment') ||
      currentPath.includes('payment');


    // Handle expired subscription
    if (status.isExpired) {

      if (isInPaymentFlow) {
        return;
      }

      if (autoNavigateToPayment) {
        navigate('/app/subscription-payment', {
          state: {
            buildingId: userData.buildingId,
            reason: 'subscription_expired',
            returnTo: currentPath,
            userProfile: userData,
            subscriptionDetails: status.details
          }
        });
      } else {
        localStorage.setItem('subscriptionExpiredLogout', 'true');
        onLogout();
      }
      return;
    }

    // Handle warnings
    const warningKey = `${status.status}-${status.daysRemaining}`;

    if (!warningShown.has(warningKey)) {
      if (status.status === 'critical') {
        showBrowserNotification(
          'תקופה קריטית!',
          status.message + ' יש לבחור תוכנית תשלום עכשיו.',
          { requireInteraction: true }
        );
        setWarningShown(prev => new Set([...prev, warningKey]));
      } else if (status.status === 'warning') {
        showBrowserNotification(
          'תזכורת תשלום',
          status.message + ' מומלץ לבחור תוכנית תשלום.',
          { requireInteraction: false }
        );
        setWarningShown(prev => new Set([...prev, warningKey]));
      }
    }
  }, [location.pathname, userData?.buildingId, navigate, autoNavigateToPayment, onLogout, showBrowserNotification, warningShown]);

  // Main subscription check function (rest remains the same...)
  const checkSubscription = useCallback(async (force = false) => {
    if (!userData?.buildingId) {
      return;
    }

    if (checkingRef.current && !force) {
      return;
    }

    checkingRef.current = true;
    setIsChecking(true);

    try {

      const apiResponse = await getBuildingSubscription(userData.buildingId);
      const currentTime = new Date();

      if (!apiResponse) {
        setSubscriptionStatus({
          isExpired: false,
          subscription: null,
          status: 'unknown',
          lastChecked: currentTime,
          error: 'No subscription data'
        });
        setLastCheck(currentTime);
        return;
      }

      // Handle wrapped response structure
      let subscriptionData;
      if (apiResponse.success && apiResponse.data) {
        subscriptionData = apiResponse.data;
      } else if (apiResponse.trialEndDate || apiResponse.nextPaymentDue) {
        subscriptionData = apiResponse;
      } else {
        return;
      }

      // Calculate status using enhanced logic
      const status = calculateStatus(subscriptionData);

      const fullStatus = {
        ...status,
        subscription: subscriptionData,
        lastChecked: currentTime,
        buildingId: userData.buildingId
      };

      setSubscriptionStatus(fullStatus);
      setLastCheck(currentTime);

      // Handle status changes
      handleStatusChange(status, subscriptionData);


    } catch (error) {

      setSubscriptionStatus(prev => ({
        ...prev,
        error: error.message,
        lastChecked: new Date()
      }));
    } finally {
      checkingRef.current = false;
      setIsChecking(false);
    }
  }, [userData?.buildingId, calculateStatus, handleStatusChange]);

  // Rest of the hook remains the same...
  const refreshSubscription = useCallback(() => {
    checkSubscription(true);
  }, [checkSubscription]);

  const startMonitoring = useCallback(() => {

    if (intervalRef.current) {
      clearInterval(intervalRef.current);
    }

    checkSubscription(true);

    intervalRef.current = setInterval(() => {
      checkSubscription();
    }, checkInterval * 60 * 1000);

  }, [checkInterval, checkSubscription]);

  const stopMonitoring = useCallback(() => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
  }, []);

  // Effects remain the same...
  useEffect(() => {
    if (userData?.buildingId) {
      startMonitoring();
    } else {
      stopMonitoring();
    }

    return () => {
      stopMonitoring();
    };
  }, [userData?.buildingId, startMonitoring, stopMonitoring]);

  useEffect(() => {
    if (subscriptionStatus?.status === 'active') {
      setWarningShown(new Set());
    }
  }, [subscriptionStatus?.status]);

  // Return enhanced API
  return {
    subscriptionStatus,
    lastCheck,
    isChecking,

    checkSubscription: refreshSubscription,
    startMonitoring,
    stopMonitoring,

    isExpired: subscriptionStatus?.isExpired || false,
    daysRemaining: subscriptionStatus?.daysRemaining || 0,
    status: subscriptionStatus?.status || 'unknown',
    severity: subscriptionStatus?.severity || 'info',
    message: subscriptionStatus?.message || '',

    needsAttention: () => {
      const status = subscriptionStatus?.status;
      return status && ['expired', 'critical', 'warning'].includes(status);
    },

    canNavigateToPayment: () => {
      return userData?.buildingId && !location.pathname.includes('payment');
    },

    navigateToPayment: () => {
      if (userData?.buildingId) {
        navigate('/app/subscription-payment', {
          state: {
            buildingId: userData.buildingId,
            reason: 'manual_payment',
            returnTo: location.pathname,
            userProfile: userData,
            subscriptionDetails: subscriptionStatus?.details
          }
        });
      }
    }
  };
};

export default useEnhancedSubscriptionMonitoring;