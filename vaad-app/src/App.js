// Complete App.js with Enhanced Token Manager for Remember Me functionality
import { authStorage } from './utils/authStorage';
import React, { useState, useEffect, createContext, useContext, useCallback } from 'react';
import { HashRouter as Router, Routes, Route, Navigate, useNavigate, useLocation } from 'react-router-dom';
import { setupAutoRefresh, enhancedTokenManager } from './utils/enhancedTokenManager'; // Enhanced token manager
import { DarkModeProvider } from './contexts/DarkModeContext';
import { LanguageProvider } from './contexts/LanguageContext';
import { ErrorProvider, useError } from './contexts/ErrorContext';
import NetworkErrorPopup from './components/NetworkErrorPopup';

// Import notification service
import { useVaadsNotifications } from './Pages/VaadsMessages/NotificationService';
import { markMessagesAsRead } from './Fetch/fetchVaadsMessages';

// Import subscription service
import { getBuildingSubscription } from './Fetch/fetchSubscription';

// Emails exempt from trial/subscription expiration checks
import { isTrialBypassUser } from './utils/trialBypass';

import { parseLoginCodeLink } from './utils/loginCodeLink';

// Import subscription warning component
import SubscriptionWarning from './Pages/Billing/SubscriptionWarning';

// Layout
import Layout from './Pages/Layout/Layout';

// Landing Page
import LandingPage from './Pages/LandingPage/LandingPage';

// Public pages
import Login from './Pages/Account/Login';
import Register from './Pages/Account/Registry';
import ForgotPassword from './Pages/Account/ForgotPassword';
import SubscriptionPayment from './Pages/Billing/SubscriptionPayment';
import SubscriptionLocked from './Pages/Billing/SubscriptionLocked';

// Protected pages
import Dashboard from './Pages/Home/Dashboard';
import UsersManagement from './Pages/Users/UsersManagement';
import ManagersManagement from './Pages/Managers/ManagersManagement';
import ManagementCompany from './Pages/ManagementCompany/ManagementCompany';
import Messages from './Pages/Message/Message';
import VaadsMessages from './Pages/VaadsMessages/VaadsMessages';
import TaskManagement from './Pages/Tasks/TaskManagement';
import Payment from './Pages/Payments/Payment';
import './styles/legacy-globals.css'; // global rules formerly in Expenses.module.css
import Expenses from './Pages/Expenses/Expenses';
import ElectricVehicle from './Pages/ElectricVehicle';
import BankStatus from './Pages/BankStatus/BankStatus';
import Notifications from './Pages/Notifications/Notifications';
import Announcement from './Pages/Announcement/Announcement';
import Settings from './Pages/Settings/Settings';
import Profile from './Pages/Profile/Profile';
import Issue from './Pages/Issues/Issue';
import Reports from './Pages/Report/Reports';
import ExtDashboard from './Pages/ExternalPage/ExtDashboard';
import ExternalTaskPage from './Pages/ExternalTaskPage/ExternalTaskPage';
import PersonalInformation from './Pages/PersonalInformation/PersonalInformation';
import AddBuilding from './Pages/Building/AddBuilding';
import Spinner, { SpinnerBlock } from './components/ui/Spinner';
import { FeedbackHost } from './components/ui/feedback';
import { RequiredFieldsGuard } from './components/ui/fieldErrors';
import useIdleLogout, { broadcastLogout } from './hooks/useIdleLogout';
import IdleLogoutDialog from './components/IdleLogoutDialog';
import { NETWORK_MESSAGE } from './utils/apiError';

// System admin: the token carries isAdmin="true" (set by the API from Admin:Emails)
const isAdminToken = () => {
  try {
    const token = authStorage.getItem('token');
    return JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).isAdmin === 'true';
  } catch {
    return false;
  }
};


// Full-screen bootstrap loader (session check, lazy route chunks outside the app shell).
const FullScreenLoader = () => (
  <div dir="rtl" className="min-h-screen w-full flex items-center justify-center bg-light-background dark:bg-dark-background">
    <Spinner />
  </div>
);

// Development-only preview of the shared UI components (dropped from production builds).
const TenantPortal = React.lazy(() => import('./Pages/Tenant/TenantPortal'));
const ServiceCalls = React.lazy(() => import('./Pages/ServiceCalls/ServiceCalls'));
const OneTimePayments = React.lazy(() => import('./Pages/OneTimePayments/OneTimePayments'));
const Meetings = React.lazy(() => import('./Pages/Meetings/Meetings'));
const ChangeHistory = React.lazy(() => import('./Pages/History/ChangeHistory'));
const UiPreview =
  process.env.NODE_ENV === 'development' ? React.lazy(() => import('./Pages/Dev/UiPreview')) : null;
const DashboardPreview =
  process.env.NODE_ENV === 'development' ? React.lazy(() => import('./Pages/Dev/DashboardPreview')) : null;
const NoAccessPreview =
  process.env.NODE_ENV === 'development' ? React.lazy(() => import('./Pages/Dev/NoAccessPreview')) : null;

// Hard paywall: the API answers 402 (code "subscription_locked") on the data of a building whose subscription is
// locked (Vaad_Api Middleware/BuildingAccessMiddleware.cs). Any such answer re-checks the subscription, which then
// swaps the app for the lock screen (see LayoutWrapper).
const SUBSCRIPTION_LOCKED_EVENT = 'subscriptionLocked';
if (typeof window !== 'undefined' && window.fetch && !window.__vaadPaywallFetch) {
  const nativeFetch = window.fetch.bind(window);
  window.fetch = async (...args) => {
    let response;
    try {
      response = await nativeFetch(...args);
    } catch (error) {
      // No connection: the browser's own text is English. Still a TypeError, as the callers check; an aborted request is passed on.
      throw error?.name === 'TypeError' ? new TypeError(NETWORK_MESSAGE) : error;
    }
    if (response.status === 402) window.dispatchEvent(new CustomEvent(SUBSCRIPTION_LOCKED_EVENT));
    return response;
  };
  window.__vaadPaywallFetch = true;
}

// Create Notification Context
const NotificationContext = createContext();

// Enhanced subscription monitoring hook with CORRECT logic
const useSubscriptionMonitoring = (userData) => {
  const [subscriptionStatus, setSubscriptionStatus] = useState(null);
  const [lastCheck, setLastCheck] = useState(null);
  const [showWarning, setShowWarning] = useState(false);
  const [warningMessage, setWarningMessage] = useState('');
  const [isNavigating, setIsNavigating] = useState(false);
  const [checked, setChecked] = useState(false); // first check done (the app waits for it, so locked data never flashes)
  const navigate = useNavigate();
  const location = useLocation();

  // Enhanced subscription check with CORRECT trial and payment logic
  const checkSubscription = useCallback(async (showNotifications = false) => {
    if (!userData?.buildingId || isNavigating) return;

    // Bypass trial/subscription expiration checks entirely for whitelisted emails,
    // and for system admins (they enter any building, including blocked ones, to help it)
    if (isTrialBypassUser(userData?.email) || isAdminToken()) {
      setSubscriptionStatus({ isExpired: false, subscription: null });
      setChecked(true);
      return;
    }

    try {

      const apiResponse = await getBuildingSubscription(userData.buildingId);

      if (!apiResponse) {
        setSubscriptionStatus({ isExpired: false, subscription: null });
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

      const currentDate = new Date();
      let isExpired = false;
      let expirationReason = '';
      let daysRemaining = 0;
      let warningType = 'info';

      // Check TrialEndDate
      let trialExpired = false;
      let trialDaysRemaining = 0;
      if (subscriptionData.trialEndDate) {
        const trialEndDate = new Date(subscriptionData.trialEndDate);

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
      if (subscriptionData.nextPaymentDue) {
        const nextPaymentDue = new Date(subscriptionData.nextPaymentDue);
        const paymentTimeDiff = nextPaymentDue.getTime() - currentDate.getTime();
        paymentDaysRemaining = Math.ceil(paymentTimeDiff / (1000 * 60 * 60 * 24));
        paymentExpired = currentDate > nextPaymentDue;
      }

      // CORRECT: Determine final status using CORRECT logic
      if (subscriptionData.trialEndDate && new Date(subscriptionData.trialEndDate).getFullYear() > 1970) {
        // Trial period exists and is not MinValue
        if (trialExpired && paymentExpired) {
          // ❌ BOTH trial AND payment expired - subscription is expired
          isExpired = true;
          expirationReason = 'Trial and payment periods expired';
          warningType = 'expired';
          daysRemaining = 0;
        } else if (!trialExpired) {
          // ✅ Trial is still active - subscription is active
          isExpired = false;
          daysRemaining = trialDaysRemaining;
          expirationReason = 'Trial period active';

          if (trialDaysRemaining <= 1) warningType = 'critical';
          else if (trialDaysRemaining <= 3) warningType = 'warning';
          else if (trialDaysRemaining <= 7) warningType = 'notice';
          else warningType = 'active';

        } else if (trialExpired && !paymentExpired) {
          // ✅ Trial expired but payment period still active - subscription is active
          isExpired = false;
          daysRemaining = paymentDaysRemaining;
          expirationReason = 'Payment period active (trial expired)';

          if (paymentDaysRemaining <= 1) warningType = 'critical';
          else if (paymentDaysRemaining <= 3) warningType = 'warning';
          else if (paymentDaysRemaining <= 7) warningType = 'notice';
          else warningType = 'active';
        }
      } else {
        // No trial or trial is MinValue - only check payment
        isExpired = paymentExpired;
        daysRemaining = paymentDaysRemaining;
        expirationReason = paymentExpired ? 'Payment period expired' : 'Payment period active';

        if (!paymentExpired) {
          if (paymentDaysRemaining <= 1) warningType = 'critical';
          else if (paymentDaysRemaining <= 3) warningType = 'warning';
          else if (paymentDaysRemaining <= 7) warningType = 'notice';
          else warningType = 'active';
        } else {
          warningType = 'expired';
        }
      }

      // The server's lock state (SubscriptionRules.IsLocked, with the grace days) is the one the API enforces
      if (typeof subscriptionData.isLocked === 'boolean') {
        isExpired = subscriptionData.isLocked;
        if (isExpired) warningType = 'expired';
      }

      const status = {
        isExpired,
        subscription: subscriptionData,
        lastChecked: currentDate,
        daysRemaining,
        expirationReason,
        warningType,
        details: {
          trialExpired,
          paymentExpired,
          trialDaysRemaining,
          paymentDaysRemaining
        }
      };

      setSubscriptionStatus(status);
      setLastCheck(currentDate);


      // Locked: LayoutWrapper shows the lock screen (no data pages, no navigation) until the payment is approved
      if (isExpired) {
        setShowWarning(false);
      } else if (showNotifications) {
        // Show warnings based on warning type
        if (warningType === 'critical') {
          setWarningMessage(`⚠️ ${expirationReason} - נותרו ${daysRemaining} ימים! יש לבחור תוכנית תשלום כדי להמשיך לגשת למערכת.`);
          setShowWarning(true);
        } else if (warningType === 'warning') {
          setWarningMessage(`⚠️ ${expirationReason} - נותרו ${daysRemaining} ימים. מומלץ בחירת תוכנית תשלום בהקדם.`);
          setShowWarning(true);
        } else if (warningType === 'notice') {
          setWarningMessage(`ℹ️ ${expirationReason} - נותרו ${daysRemaining} ימים. כדאי להתכונן לבחירת תוכנית תשלום.`);
          setShowWarning(true);
        }

        // Auto-hide warning for non-critical warnings
        if (warningType !== 'critical' && showWarning) {
          setTimeout(() => {
            setShowWarning(false);
          }, 15000);
        }
      }

    } catch (error) {
      // Could not check (network): keep the last known state; the API still blocks a locked building
      setSubscriptionStatus(prev => prev ? { ...prev, error: error.message } : null);
    } finally {
      setChecked(true);
    }
  }, [userData?.buildingId, userData?.email, isNavigating, showWarning]);

  // Manual function to go to payment
  const goToPayment = useCallback(() => {
    if (userData?.buildingId && !isNavigating) {
      setIsNavigating(true);
      navigate('/app/subscription-payment', {
        state: {
          buildingId: userData.buildingId,
          reason: 'manual_payment',
          returnTo: location.pathname,
          userProfile: userData
        }
      });
      setTimeout(() => setIsNavigating(false), 2000);
    }
  }, [userData, navigate, location.pathname, isNavigating]);

  // Dismiss warning
  const dismissWarning = useCallback(() => {
    setShowWarning(false);
  }, []);

  // Reset navigation flag when location changes successfully
  useEffect(() => {
    if (isNavigating) {
      const timer = setTimeout(() => {
        setIsNavigating(false);
      }, 1000);
      return () => clearTimeout(timer);
    }
  }, [location.pathname, isNavigating]);

  // Initial check and periodic monitoring
  useEffect(() => {
    if (userData?.buildingId && !isNavigating) {
      const initialTimeout = setTimeout(() => {
        checkSubscription(false);
      }, 0);

      const frequentInterval = setInterval(() => {
        if (!isNavigating) {
          checkSubscription(false);
        }
      }, 3 * 60 * 1000); // 3 minutes

      const notificationInterval = setInterval(() => {
        if (!isNavigating) {
          checkSubscription(true);
        }
      }, 15 * 60 * 1000); // 15 minutes

      return () => {
        clearTimeout(initialTimeout);
        clearInterval(frequentInterval);
        clearInterval(notificationInterval);
      };
    }
  }, [userData?.buildingId, checkSubscription, isNavigating]);

  // Check when user navigates
  useEffect(() => {
    if (userData?.buildingId && !location.pathname.includes('payment') && !isNavigating) {
      const timeout = setTimeout(() => {
        checkSubscription(false);
      }, 1500);

      return () => clearTimeout(timeout);
    }
  }, [location.pathname, checkSubscription, userData?.buildingId, isNavigating]);

  // The API refused a request with 402: re-check now (shows the lock screen)
  useEffect(() => {
    const onLocked = () => checkSubscription(false);
    window.addEventListener(SUBSCRIPTION_LOCKED_EVENT, onLocked);
    return () => window.removeEventListener(SUBSCRIPTION_LOCKED_EVENT, onLocked);
  }, [checkSubscription]);

  // While locked: re-check every minute, so access opens soon after the payment is approved
  const isLocked = !!subscriptionStatus?.isExpired;
  useEffect(() => {
    if (!isLocked) return undefined;
    const timer = setInterval(() => checkSubscription(false), 60 * 1000);
    return () => clearInterval(timer);
  }, [isLocked, checkSubscription]);

  // Check when user becomes active again
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (!document.hidden && userData?.buildingId && !isNavigating) {
        setTimeout(() => {
          if (!isNavigating) {
            checkSubscription(false);
          }
        }, 1000);
      }
    };

    const handleFocus = () => {
      if (userData?.buildingId && !isNavigating) {
        setTimeout(() => {
          if (!isNavigating) {
            checkSubscription(false);
          }
        }, 1000);
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('focus', handleFocus);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('focus', handleFocus);
    };
  }, [userData?.buildingId, checkSubscription, isNavigating]);

  return {
    subscriptionStatus,
    checked,
    isLocked,
    recheck: () => checkSubscription(false),
    lastCheck,
    showWarning,
    warningMessage,
    isNavigating,
    checkSubscription: () => !isNavigating && checkSubscription(true),
    goToPayment,
    dismissWarning
  };
};

// Notification Provider Component
const NotificationProvider = ({ children, userData, isAuthenticated }) => {
  const [globalNotifications, setGlobalNotifications] = useState({
    hasUnreadMessages: false,
    lastChecked: null
  });

  // Use the notification hook only for authenticated users
  const notificationData = useVaadsNotifications();

  useEffect(() => {
    if (isAuthenticated && userData?.userId && notificationData.hasUnread !== undefined) {
      setGlobalNotifications(prev => ({
        ...prev,
        hasUnreadMessages: notificationData.hasUnread,
        lastChecked: new Date()
      }));
    }
  }, [isAuthenticated, userData?.userId, notificationData.hasUnread]);

  // Function to manually refresh notifications
  const refreshNotifications = async () => {
    if (isAuthenticated && userData?.userId) {
      try {
        await notificationData.checkUnreadMessages();
      } catch (error) {
      }
    }
  };

  // Function to mark messages as read
  const markAsRead = async () => {
    if (isAuthenticated && userData?.userId) {
      try {
        await markMessagesAsRead(userData.userId);
        setGlobalNotifications(prev => ({
          ...prev,
          hasUnreadMessages: false,
          lastChecked: new Date()
        }));

        // Dispatch global event
        window.dispatchEvent(new CustomEvent('vaadsMessagesRead', {
          detail: { userId: userData.userId }
        }));
      } catch (error) {
      }
    }
  };

  const contextValue = {
    ...globalNotifications,
    refreshNotifications,
    markAsRead,
    isLoading: notificationData.loading
  };

  return (
    <NotificationContext.Provider value={contextValue}>
      {children}
    </NotificationContext.Provider>
  );
};

// Hook to use notifications
export const useNotifications = () => {
  const context = useContext(NotificationContext);
  if (!context) {
    return {
      hasUnreadMessages: false,
      refreshNotifications: () => { },
      markAsRead: () => { },
      isLoading: false
    };
  }
  return context;
};

// The admin system moved to its own app (vaad-admin), served at /admin/.
// Old links (#/admin, #/app/admin, #/app/admin-dashboard?tab=...) open the matching admin page there.
// Production: /admin/ (IIS child app). Local dev: REACT_APP_ADMIN_URL in .env.development (vaad-admin on port 3001).
const ADMIN_URL = process.env.REACT_APP_ADMIN_URL || '/admin/';

const ADMIN_TAB_PATHS = {
  dashboard: '/',
  buildings: '/buildings',
  suppliers: '/suppliers',
  users: '/users',
  'payment-history': '/payment-history',
  'billing-dashboard': '/billing',
  'payment-form': '/payment-form',
  'subscription-history': '/subscriptions',
};

const AdminRedirect = () => {
  const location = useLocation();
  useEffect(() => {
    const tab = new URLSearchParams(location.search).get('tab') || 'dashboard';
    window.location.replace(`${ADMIN_URL}#${ADMIN_TAB_PATHS[tab] || '/'}`);
  }, [location.search]);
  return <FullScreenLoader />;
};

// #/login -> the landing page's login view. The link in the login-code e-mail (#/login?code=..) also hands over
// the code; the redirect takes it out of the address bar.
const LoginRedirect = () => {
  const loginCode = parseLoginCodeLink(useLocation().search);
  return <Navigate to="/" replace state={{ view: 'login', ...(loginCode && { loginCode }) }} />;
};

// Enhanced Layout Wrapper with Notifications and CORRECT Subscription Monitoring
const LayoutWrapper = ({ userData, onLogout, onSessionEnd, children }) => {
  const notifications = useNotifications();

  // Auto-logout after 10 minutes without activity (60-second warning), synced across tabs
  const idle = useIdleLogout({
    enabled: true,
    onLogout: onSessionEnd,
    onStayActive: () => enhancedTokenManager.validateAndRefreshToken(),
  });

  // Monitor subscription status with CORRECT monitoring
  const subscriptionMonitoring = useSubscriptionMonitoring(userData);
  const navigate = useNavigate();
  const location = useLocation();
  const { isLocked, checked } = subscriptionMonitoring;

  // Locked: every app URL shows the lock screen at #/app/locked; once access is back, out of it to the dashboard
  useEffect(() => {
    if (isLocked && location.pathname !== '/app/locked') navigate('/app/locked', { replace: true });
    else if (!isLocked && checked && location.pathname === '/app/locked') navigate('/app/dashboard', { replace: true });
  }, [isLocked, checked, location.pathname, navigate]);

  if (userData?.buildingId && !checked) return <FullScreenLoader />;

  if (isLocked) {
    return (
      <>
        {idle.warning && (
          <IdleLogoutDialog
            secondsLeft={idle.secondsLeft}
            totalSeconds={idle.totalSeconds}
            onStay={idle.stay}
            onLogout={idle.logoutNow}
          />
        )}
        <SubscriptionLocked
          userData={userData}
          onLogout={onLogout}
          onCheckAccess={subscriptionMonitoring.recheck}
          subscription={subscriptionMonitoring.subscriptionStatus?.subscription}
        />
      </>
    );
  }

  return (
    <>
      {/* Global Subscription Warning - only show if not navigating */}
      {!subscriptionMonitoring.isNavigating && (
        <SubscriptionWarning
          subscriptionStatus={subscriptionMonitoring.subscriptionStatus}
          showWarning={subscriptionMonitoring.showWarning}
          warningMessage={subscriptionMonitoring.warningMessage}
          onGoToPayment={subscriptionMonitoring.goToPayment}
          onDismiss={subscriptionMonitoring.dismissWarning}
        />
      )}

      {idle.warning && (
        <IdleLogoutDialog
          secondsLeft={idle.secondsLeft}
          totalSeconds={idle.totalSeconds}
          onStay={idle.stay}
          onLogout={idle.logoutNow}
        />
      )}

      <Layout
        userData={userData}
        onLogout={onLogout}
        notifications={notifications}
        subscriptionStatus={subscriptionMonitoring.subscriptionStatus}
        subscriptionMonitoring={subscriptionMonitoring} // Pass full monitoring object
      >
        {children}
      </Layout>
    </>
  );
};

// Main App component that handles routing
function AppContent() {
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [userData, setUserData] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [subscriptionExpiredMessage, setSubscriptionExpiredMessage] = useState('');
  const navigate = useNavigate();
  const location = useLocation();
  const { networkError, hideNetworkError } = useError();

  useEffect(() => {

    // Setup auto-refresh for enhanced token manager
    const cleanupAutoRefresh = setupAutoRefresh();

    const checkAuthStatus = async () => {
      try {
        // 🔥 UPDATED: Use enhanced token manager methods instead of localStorage directly
        const token = enhancedTokenManager.getToken();
        const userData = enhancedTokenManager.getUserData();
        const rememberMe = enhancedTokenManager.isRememberMeEnabled();

        // Check if user was logged out due to expired subscription
        const subscriptionExpiredLogout = localStorage.getItem('subscriptionExpiredLogout');
        if (subscriptionExpiredLogout) {
          localStorage.setItem('subscriptionExpiredMessage', 'תקופת הניסיון הסתיימה. יש לבחור תוכנית תשלום כדי להמשיך.');
          localStorage.removeItem('subscriptionExpiredLogout');
        }


        if (token && !enhancedTokenManager.isTokenExpired(token) && userData) {

          // Store parsed user immediately to prevent race conditions
          setIsLoggedIn(true);
          setUserData(userData);

        } else {
          if (token && enhancedTokenManager.isTokenExpired(token)) {
            
            // Try to refresh token before clearing
            try {
              const newToken = await enhancedTokenManager.refreshToken();
              if (newToken) {
                const newUserData = enhancedTokenManager.getUserData();
                setIsLoggedIn(true);
                setUserData(newUserData);
              } else {
                enhancedTokenManager.clearAuth();
                setIsLoggedIn(false);
                setUserData(null);
              }
            } catch (refreshError) {
              enhancedTokenManager.clearAuth();
              setIsLoggedIn(false);
              setUserData(null);
            }
          } else {
            setIsLoggedIn(false);
            setUserData(null);
          }
        }
      } catch (error) {
        enhancedTokenManager.clearAuth();
        setIsLoggedIn(false);
        setUserData(null);
      } finally {
        setIsLoading(false);
      }
    };

    checkAuthStatus();

    // Cleanup auto-refresh on unmount
    return () => {
      if (cleanupAutoRefresh) {
        cleanupAutoRefresh();
      }
    };
  }, []);

  // Another building was chosen (Layout): the subscription monitoring has to follow it
  useEffect(() => {
    const onBuildingChanged = () => {
      const stored = enhancedTokenManager.getUserData();
      setUserData(prev => (prev && stored && stored.buildingId !== prev.buildingId ? stored : prev));
    };
    window.addEventListener('buildingChanged', onBuildingChanged);
    return () => window.removeEventListener('buildingChanged', onBuildingChanged);
  }, []);

  // 🔥 NEW: Listen for token expiration events
  useEffect(() => {
    const handleTokenExpired = (event) => {
      setIsLoggedIn(false);
      setUserData(null);
      navigate('/', { replace: true });
    };

    window.addEventListener('authTokenExpired', handleTokenExpired);
    return () => window.removeEventListener('authTokenExpired', handleTokenExpired);
  }, [navigate]);

  // Service worker registration lives in src/pwa/registerServiceWorker.js (called from src/index.js)

  // 🔥 UPDATED: Helper function to check if user is authenticated
  const isAuthenticated = () => {
    return enhancedTokenManager.validateSession() && isLoggedIn;
  };

  // Protected Route component
  const ProtectedRoute = ({ children }) => {
    if (isLoading) {
      return <FullScreenLoader />;
    }
    return isAuthenticated() ? children : <Navigate to="/" replace />;
  };

  // 🔥 UPDATED: Handle logout with proper navigation
  const handleLogout = () => {
    broadcastLogout('manual'); // the user's other open tabs log out too
    enhancedTokenManager.clearAuth();
    setIsLoggedIn(false);
    setUserData(null);
    navigate('/', { replace: true });
  };

  // Session ended by the idle timer (useIdleLogout) or by a logout in another tab: back to the login form with a note.
  // The hook already told the other tabs.
  const SESSION_END_MESSAGES = {
    idle: 'נותקת מהמערכת עקב חוסר פעילות של יותר מ־10 דקות. יש להתחבר מחדש.',
    'other-tab-idle': 'נותקת מהמערכת עקב חוסר פעילות של יותר מ־10 דקות. יש להתחבר מחדש.',
    'other-tab': 'התנתקת מהמערכת בחלון אחר.',
    manual: 'התנתקת מהמערכת.',
  };
  const handleSessionEnd = (reason) => {
    enhancedTokenManager.clearAuth();
    setIsLoggedIn(false);
    setUserData(null);
    // '/login' redirects to the landing page's login view; go there directly so the message survives
    navigate('/', { replace: true, state: { view: 'login', message: SESSION_END_MESSAGES[reason] || SESSION_END_MESSAGES.manual } });
  };

  // 🔥 UPDATED: Handle successful login
  const handleLoginSuccess = (user, email) => {
    const userData = enhancedTokenManager.getUserData();
    setIsLoggedIn(true);
    setUserData(userData || {
      name: user,
      email: email
    });
    localStorage.removeItem('subscriptionExpiredMessage'); // Clear any expired message
    navigate('/app/dashboard', { replace: true });
  };

  if (isLoading) {
    return <FullScreenLoader />;
  }

  return (
    <div className="App">
      {/* Network Error Popup */}
      <NetworkErrorPopup
        isVisible={networkError.isVisible}
        message={networkError.message}
        onClose={hideNetworkError}
      />
      
      {/* Wrap the entire app with NotificationProvider for authenticated users */}
      <NotificationProvider
        userData={userData}
        isAuthenticated={isAuthenticated()}
      >
        <Routes>
          {/* Landing page - ALWAYS accessible */}
          <Route
            path="/"
            element={
              <LandingPage
                setIsLoggedIn={setIsLoggedIn}
                setUserData={setUserData}
                onLoginSuccess={handleLoginSuccess}
                isAuthenticated={isAuthenticated()}
                userData={userData}
                subscriptionExpiredMessage={subscriptionExpiredMessage}
              />
            }
          />

          {/* Admin system: separate app at /admin/ (vaad-admin) */}
          <Route path="/admin/*" element={<AdminRedirect />} />

          {/* Individual public routes redirect to landing page */}
          <Route path="/login" element={<LoginRedirect />} />
          <Route path="/register" element={<Navigate to="/" replace state={{ view: 'registry' }} />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route
            path="/tenant/*"
            element={
              <React.Suspense fallback={<FullScreenLoader />}>
                <TenantPortal />
              </React.Suspense>
            }
          />
          {UiPreview && (
            <Route
              path="/dev/ui"
              element={
                <React.Suspense fallback={null}>
                  <UiPreview />
                </React.Suspense>
              }
            />
          )}
          {NoAccessPreview && (
            <Route
              path="/dev/no-access"
              element={
                <React.Suspense fallback={null}>
                  <NoAccessPreview />
                </React.Suspense>
              }
            />
          )}
          {DashboardPreview && (
            <Route
              path="/dev/dashboard"
              element={
                <React.Suspense fallback={null}>
                  <DashboardPreview />
                </React.Suspense>
              }
            />
          )}

          {/* External routes - NO AUTHENTICATION REQUIRED */}
          <Route path="/external-dashboard" element={<ExtDashboard />} />
          <Route path="subscription-payment" element={<SubscriptionPayment />} />

          {/* External task route at root level - NO AUTHENTICATION REQUIRED */}
          <Route
            path="/external-task/:taskId/:encryptedBuildingId"
            element={<ExternalTaskPage />}
          />

          {/* Protected routes with Layout and Notifications - these require authentication */}
          <Route
            path="/app"
            element={
              <ProtectedRoute>
                <LayoutWrapper userData={userData} onLogout={handleLogout} onSessionEnd={handleSessionEnd} />
              </ProtectedRoute>
            }
          >
            <Route index element={<Navigate to="/app/dashboard" replace />} />
            <Route path="dashboard" element={<Dashboard userData={userData} />} />
            <Route path="reports" element={<Reports />} />

            {/* Old admin links -> vaad-admin (/admin/) */}
            <Route path="admin" element={<AdminRedirect />} />
            <Route path="admin-dashboard" element={<AdminRedirect />} />

            <Route path="users" element={<UsersManagement />} />
            <Route path="managers" element={<ManagersManagement />} />
            <Route path="management-company" element={<ManagementCompany />} />
            <Route path="messages" element={<Messages />} />
            <Route path="vaads-messages" element={<VaadsMessages />} />
            <Route path="tasks" element={<TaskManagement />} />
            <Route
              path="meetings"
              element={
                <React.Suspense fallback={<SpinnerBlock label="טוען ישיבות..." />}>
                  <Meetings />
                </React.Suspense>
              }
            />
            <Route
              path="service-calls"
              element={
                <React.Suspense fallback={<SpinnerBlock label="טוען קריאות שירות..." />}>
                  <ServiceCalls />
                </React.Suspense>
              }
            />
            <Route
              path="history"
              element={
                <React.Suspense fallback={<SpinnerBlock label="טוען היסטוריית שינויים..." />}>
                  <ChangeHistory />
                </React.Suspense>
              }
            />
            <Route path="payments" element={<Payment />} />
            <Route
              path="one-time-payments"
              element={
                <React.Suspense fallback={<SpinnerBlock label="טוען תשלומים חד־פעמיים..." />}>
                  <OneTimePayments />
                </React.Suspense>
              }
            />
            <Route path="expenses" element={<Expenses />} />
            <Route path="electric-vehicle/*" element={<ElectricVehicle />} />
            <Route path="bank-status" element={<BankStatus />} />
            <Route path="notifications" element={<Notifications />} />
            <Route path="announcements" element={<Announcement />} />
            <Route path="issue" element={<Issue />} />
            <Route path="personal-information" element={<PersonalInformation />} />
            <Route path="settings" element={<Settings />} />
            <Route path="profile" element={<Profile userData={userData} />} />
            <Route path="add-building" element={<AddBuilding />} />
            <Route path="external" element={<ExtDashboard />} />
            <Route path="subscription-payment" element={<SubscriptionPayment />} />
            <Route path="locked" element={<Navigate to="/app/dashboard" replace />} />
          </Route>

          {/* Convenience redirects */}
          <Route
            path="/dashboard"
            element={
              <ProtectedRoute>
                <Navigate to="/app/dashboard" replace />
              </ProtectedRoute>
            }
          />

          {/* 404 route */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </NotificationProvider>
    </div>
  );
}

// Wrapper component that provides Router context
function App() {
  return (
    <LanguageProvider>
      <DarkModeProvider>
        <ErrorProvider>
          <Router>
            <AppContent />
          </Router>
          <FeedbackHost />
          <RequiredFieldsGuard />
        </ErrorProvider>
      </DarkModeProvider>
    </LanguageProvider>
  );
}

export default App;