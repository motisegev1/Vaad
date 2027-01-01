// components/Layout/Layout.jsx - FIXED SUBSCRIPTION LOGIC
import { authStorage } from '../../utils/authStorage';
import React, { useState, useEffect, useRef, useCallback, useLayoutEffect } from 'react';
import { Outlet, useNavigate, useLocation } from 'react-router-dom';
import { useLanguage } from '../../contexts/LanguageContext';
import { useTranslation } from '../../translations/translations';
import {
    Users, CreditCard, CheckSquare,
    Bell, Settings, Home, HelpCircle,
    MessageSquare, Shield, Info,
    Zap, BarChart3, Landmark, Receipt
} from 'lucide-react';
import BrandIcon from '../../components/ui/BrandIcon';
import Spinner from '../../components/ui/Spinner';
import SubscriptionPill, { daysText, showRenewalReminder, subscriptionPillStatus, TRIAL_WARNING_DAYS } from './SubscriptionPill';
import SubscriptionToast from './SubscriptionToast';
import { BuildingsErrorNotice, NoAccessNotice } from './BuildingsNotice';
import BuildingSwitcher from './BuildingSwitcher';
import InstallMenuItem from '../../pwa/InstallMenuItem';
import { fetchAllBuildings, getUserBuildings } from '../../Fetch/fetchBuilding';
import { buildingToOpen, lastBuilding } from '../../utils/lastBuilding';
import { getBuildingSubscription } from '../../Fetch/fetchSubscription';
import { getProfilePictureAsBlob } from '../../Fetch/fetchUploadImage';
import { hasUnreadMessages, markMessagesAsRead } from '../../Fetch/fetchVaadsMessages';
import { getOpenServiceCallCount } from '../../Fetch/fetchServiceCalls';
import NotificationBell from '../../components/alerts/NotificationBell';

// Frame of every page. Table-first pages (components/ui/TablePage) take exactly the height of <main>, so only the table body
// scrolls and the pagination footer stays visible; the dashboard does the same, on desktop only.
const PAGE_WRAPPER = [
    'box-border max-w-[1400px] mx-auto min-h-[calc(100vh-80px)] p-gutter-md min-[481px]:p-gutter-lg min-[769px]:p-gutter-xl animate-page-enter',
    '[&:has(>[data-table-page])]:h-full [&:has(>[data-table-page])]:min-h-0 [&:has(>[data-table-page])]:flex [&:has(>[data-table-page])]:flex-col',
    'lg:[&:has(>[data-fill-desktop])]:h-full lg:[&:has(>[data-fill-desktop])]:min-h-0 lg:[&:has(>[data-fill-desktop])]:flex lg:[&:has(>[data-fill-desktop])]:flex-col',
].join(' ');

// ---- Navigation structure for the 2026 shell (grouping and icons only; items come from getFilteredMenuItems) ----
const NAV_GROUPS = [
    { label: 'ראשי', ids: ['dashboard', 'reports'] },
    { label: 'כספים', ids: ['payments', 'one-time-payments', 'expenses', 'bank-status'] },
    { label: 'בניין ודיירים', ids: ['users', 'electric-vehicle', 'management-company', 'managers', 'meetings', 'personal-information'] },
    { label: 'תפעול', ids: ['tasks', 'messages', 'service-calls', 'notifications', 'history', 'issue'] },
];
const NAV_SYMBOLS = {
    dashboard: 'dashboard',
    reports: 'bar_chart',
    payments: 'payments',
    'one-time-payments': 'request_quote',
    expenses: 'receipt_long',
    'bank-status': 'account_balance',
    users: 'group',
    meetings: 'groups',
    'electric-vehicle': 'ev_station',
    'management-company': 'shield_person',
    managers: 'manage_accounts',
    tasks: 'checklist',
    'service-calls': 'handyman',
    messages: 'campaign',
    notifications: 'notifications',
    'personal-information': 'lock',
    issue: 'support_agent',
    history: 'history',
    settings: 'settings',
};
const BOTTOM_NAV_IDS = ['dashboard', 'payments', 'users', 'tasks'];
const BOTTOM_NAV_LABELS = { payments: 'תשלומים' };

const bottomTab = (active) => `min-w-0 flex flex-col items-center justify-center gap-[2px] font-label text-label-sm focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white/70 ${active ? 'text-white' : 'text-on-chrome'}`;
const bottomTabIcon = (active) => `h-7 w-12 inline-flex items-center justify-center rounded-full transition-colors duration-state-change ${active ? 'bg-light-primary' : ''}`;

// 🔥 FIXED SUBSCRIPTION LOGIC: isExpired = true ONLY when BOTH trial AND payment expired
const calculateCorrectSubscriptionStatus = (subscriptionData) => {
    if (!subscriptionData) {
        return { isExpired: false, daysRemaining: 0, reason: 'No subscription data' };
    }

    const currentDate = new Date();
    let isExpired = false;
    let daysRemaining = 0;
    let expirationReason = '';

    // Check TrialEndDate
    let trialActive = false;
    let trialDaysRemaining = 0;
    if (subscriptionData.trialEndDate) {
        const trialEndDate = new Date(subscriptionData.trialEndDate);

        // Check if trialEndDate is DateTime.MinValue
        const isMinValue = trialEndDate.getFullYear() <= 1970 || isNaN(trialEndDate.getTime());

        if (!isMinValue) {
            const trialTimeDiff = trialEndDate.getTime() - currentDate.getTime();
            trialDaysRemaining = Math.ceil(trialTimeDiff / (1000 * 60 * 60 * 24));
            trialActive = currentDate <= trialEndDate; // Trial is active if not expired
        }
    }

    // Check NextPaymentDue
    let paymentActive = false;
    let paymentDaysRemaining = 0;
    if (subscriptionData.nextPaymentDue) {
        const nextPaymentDue = new Date(subscriptionData.nextPaymentDue);
        const paymentTimeDiff = nextPaymentDue.getTime() - currentDate.getTime();
        paymentDaysRemaining = Math.ceil(paymentTimeDiff / (1000 * 60 * 60 * 24));
        paymentActive = currentDate <= nextPaymentDue; // Payment is active if not expired
    }

    // 🔥 CORRECT LOGIC: Building is active if EITHER trial OR payment is active
    // Only expired when BOTH are expired/inactive
    if (trialActive || paymentActive) {
        // At least one is active - subscription is ACTIVE
        isExpired = false;
        // Use the days remaining from whichever is active
        if (trialActive && paymentActive) {
            // Both active - use the one with more days
            daysRemaining = Math.max(trialDaysRemaining, paymentDaysRemaining);
            expirationReason = 'Both trial and payment periods active';
        } else if (trialActive) {
            daysRemaining = trialDaysRemaining;
            expirationReason = 'Trial period active';
        } else {
            daysRemaining = paymentDaysRemaining;
            expirationReason = 'Payment period active';
        }
    } else {
        // Both expired - subscription is EXPIRED
        isExpired = true;
        daysRemaining = 0;
        expirationReason = 'Both trial and payment periods expired';
    }

    // For backward compatibility, add expired flags based on active flags
    const trialExpired = !trialActive;
    const paymentExpired = !paymentActive;

    return {
        isExpired,
        daysRemaining,
        trialEndDate: subscriptionData.trialEndDate,
        nextPaymentDue: subscriptionData.nextPaymentDue,
        reason: expirationReason,
        details: {
            trialActive,
            paymentActive,
            trialExpired,
            paymentExpired,
            trialDaysRemaining,
            paymentDaysRemaining
        }
    };
};

// Header pill + side-menu badge for the selected building: always shown (trial / active / late), from the same
// calculation as the "דורש תשלום" badge in the building picker (calculateCorrectSubscriptionStatus).
const findSubscriptionEntry = (buildingSubscriptions, buildingId) =>
    buildingSubscriptions.find(s => s.building?.buildingID === buildingId || s.building?.buildingId === buildingId);

const pillStatusFor = (entry) => subscriptionPillStatus(entry?.subscription?.correctedStatus);

// Helper function to get consistent building address display
const getBuildingDisplayAddress = (building) => {
    const addressParts = [];
    if (building.address) addressParts.push(building.address);
    if (building.addressNumber) addressParts.push(building.addressNumber);
    if (building.city) addressParts.push(building.city);

    return addressParts.length > 0 ? addressParts.join(' ') : (building.buildingName || 'כתובת לא זמינה');
};

// System admin: full roles in every building
const ADMIN_ROLES = { isVaad: 'כן', isManager: 'כן', isTenant: 'לא' };

// The subscription status is read building by building, only when the list is opened: at most for this many buildings
const MAX_STATUS_REQUESTS = 60;

const Layout = ({ userData, onLogout }) => {
    const { language } = useLanguage();
    const { t } = useTranslation(language);
    const location = useLocation();
    const navigate = useNavigate();
    const [sidebarOpen, setSidebarOpen] = useState(window.innerWidth > 1024);
    const [isMobile, setIsMobile] = useState(window.innerWidth <= 1024);

    // Subscription-related state
    const [buildingSubscriptions, setBuildingSubscriptions] = useState([]);
    const [isLoadingSubscriptions, setIsLoadingSubscriptions] = useState(false);

    // Building-related state
    const [availableBuildings, setAvailableBuildings] = useState([]);
    const [selectedBuildingId, setSelectedBuildingId] = useState(null);
    const [openServiceCalls, setOpenServiceCalls] = useState(0);

    // Sidebar badge: open service calls of the selected building (refreshed on navigation)
    useEffect(() => {
        let cancelled = false;
        if (!selectedBuildingId) { setOpenServiceCalls(0); return undefined; }
        getOpenServiceCallCount(selectedBuildingId).then(n => { if (!cancelled) setOpenServiceCalls(n); });
        return () => { cancelled = true; };
    }, [selectedBuildingId, location.pathname]);
    const [isBuildingsLoading, setIsBuildingsLoading] = useState(false);
    const [hasNoAccess, setHasNoAccess] = useState(false);
    const [buildingsError, setBuildingsError] = useState(null); // null | 'failed' (can try again) | 'expired' (must log in again)
    // Building list under the header pill: null | 'open' | 'first' (opened by itself: no building is saved on this device)
    const [buildingSwitcher, setBuildingSwitcher] = useState(null);
    // Changes when another building is picked: the open page starts again with the new building's data
    const [pageKey, setPageKey] = useState(0);

    // Cross-building notification state
    const [hasNewMessages, setHasNewMessages] = useState(false);
    const [currentUserId, setCurrentUserId] = useState(null);
    
    // Sub-menu state
    const [expandedMenus, setExpandedMenus] = useState(new Set());


    // Profile picture state with simplified caching
    const [userProfilePicture, setUserProfilePicture] = useState(null);
    const [isLoadingProfilePic, setIsLoadingProfilePic] = useState(false);
    const [profilePictureLoaded, setProfilePictureLoaded] = useState(false);

    // Countdown state for noAccessWarning
    const [countdownValue, setCountdownValue] = useState(null);


    // Load building subscription data using AdminDashboard API for consistency
    const loadBuildingSubscriptions = async (buildings) => {
        try {
            setIsLoadingSubscriptions(true);

            // Only the user's own buildings (the admin-only dashboard endpoint is not available to clients)
            const buildingStatuses = await Promise.all(buildings.map(async (b) => {
                const buildingId = Number(b.buildingID ?? b.buildingId);
                let sub = null;
                let unavailable = false;
                try {
                    const res = await getBuildingSubscription(buildingId);
                    sub = res?.data || null;
                } catch (err) {
                    // 404 = the building has no subscription row ("Unknown", needs payment).
                    // Network error / server down / 5xx = status unknown: never show "נדרש תשלום" for that.
                    if (err?.status !== 404) unavailable = true;
                }
                return {
                    buildingId,
                    unavailable,
                    address: b.address,
                    city: b.city,
                    addressNumber: b.addressNumber ?? '',
                    trialStartDate: sub?.trialStartDate,
                    trialEndDate: sub?.trialEndDate,
                    nextPaymentDue: sub?.nextPaymentDue,
                    subscriptionStatus: sub?.status || 'Unknown'
                };
            }));

            if (buildingStatuses.length > 0) {
                const subscriptionResults = buildingStatuses.map(buildingStatus => {
                    // Status could not be read: keep the last known one, else show nothing (no pill, not "needs payment")
                    if (buildingStatus.unavailable) {
                        const previous = buildingSubscriptions.find(s => s.building?.buildingID === buildingStatus.buildingId);
                        if (previous) return previous;
                        return {
                            building: {
                                buildingId: buildingStatus.buildingId,
                                buildingID: buildingStatus.buildingId,
                                address: buildingStatus.address,
                                city: buildingStatus.city,
                                addressNumber: String(buildingStatus.addressNumber ?? '')
                            },
                            subscription: { subscription: null, isExpired: false, correctedStatus: null, unavailable: true }
                        };
                    }
                    const subscriptionData = {
                        trialStartDate: buildingStatus.trialStartDate,
                        trialEndDate: buildingStatus.trialEndDate,
                        nextPaymentDue: buildingStatus.nextPaymentDue,
                        subscriptionStatus: buildingStatus.subscriptionStatus || "Unknown"
                    };

                    // Calculate correct status using our existing logic
                    const correctedStatus = calculateCorrectSubscriptionStatus(subscriptionData);

                    return {
                        building: { 
                            buildingId: buildingStatus.buildingId,
                            buildingID: buildingStatus.buildingId,
                            address: buildingStatus.address,
                            city: buildingStatus.city,
                            addressNumber: String(buildingStatus.addressNumber ?? '')
                        },
                        subscription: {
                            subscription: subscriptionData, // Nested structure expected by isBuildingExpired
                            isExpired: correctedStatus.isExpired,
                            correctedStatus: correctedStatus
                        }
                    };
                });

                const loadedIds = new Set(subscriptionResults.map(r => r.building.buildingID));
                setBuildingSubscriptions(prev => {
                    const next = [...prev.filter(s => !loadedIds.has(s.building?.buildingID)), ...subscriptionResults];
                    // Store in localStorage for future use
                    localStorage.setItem('buildingSubscriptions', JSON.stringify(next));
                    return next;
                });
                return subscriptionResults;
            }
        } catch (error) {
            console.error('Error loading building subscriptions:', error);
        } finally {
            setIsLoadingSubscriptions(false);
        }
    };

    // Handle responsive behavior
    useEffect(() => {
        const handleResize = () => {
            const mobile = window.innerWidth <= 1024;
            setIsMobile(mobile);
            setSidebarOpen(!mobile);
        };

        window.addEventListener('resize', handleResize);
        return () => window.removeEventListener('resize', handleResize);
    }, []);

    // On load and after a switch: the subscription of the open building only
    useEffect(() => {
        const building = availableBuildings.find(b => b.buildingID === selectedBuildingId);
        if (building) loadBuildingSubscriptions([building]);
    }, [availableBuildings, selectedBuildingId]);

    // The status dots in the list: the other buildings are read when the list is first opened
    useEffect(() => {
        if (!buildingSwitcher) return;
        const missing = availableBuildings.filter(b => !findSubscriptionEntry(buildingSubscriptions, b.buildingID));
        if (missing.length) loadBuildingSubscriptions(missing.slice(0, MAX_STATUS_REQUESTS));
    }, [buildingSwitcher]);

    // Countdown timer for noAccessWarning
    useEffect(() => {
        if (hasNoAccess) {
            // Start countdown from 5
            setCountdownValue(5);
            
            const countdownInterval = setInterval(() => {
                setCountdownValue(prev => {
                    if (prev === null || prev <= 1) {
                        // Time's up - trigger logout
                        clearInterval(countdownInterval);
                        handleLogout();
                        return null;
                    }
                    return prev - 1;
                });
            }, 1000); // Update every second

            return () => clearInterval(countdownInterval);
        } else {
            setCountdownValue(null);
        }
    }, [hasNoAccess]);


    // Load current user data
    useEffect(() => {
        const loadUserData = () => {
            try {
                const userData = JSON.parse(authStorage.getItem('user'));
                if (userData) {
                    setCurrentUserId(userData.userId);
                }
            } catch (error) {
            }
        };

        loadUserData();
    }, []);

    // Check for unread messages across ALL buildings when user changes
    useEffect(() => {
        if (currentUserId) {
            checkUnreadMessages();

            // Set up more frequent polling for better real-time experience (every 5 seconds)
            const interval = setInterval(checkUnreadMessages, 5000);
            return () => clearInterval(interval);
        }
    }, [currentUserId]);

    // Function to check unread messages from ALL buildings (not building-specific)
    const checkUnreadMessages = async () => {
        if (!currentUserId) return;

        try {
            // Use the new boolean API
            const result = await hasUnreadMessages(currentUserId);
            setHasNewMessages(result.hasUnread || false);
        } catch (error) {
            // Gracefully handle errors - don't show notification if API fails
            setHasNewMessages(false);
        }
    };

    // Handle notification click - mark messages as read and navigate
    const handleNotificationClick = async () => {
        if (!currentUserId) return;

        try {
            // DON'T mark messages as read immediately - let VaadsMessages handle it
            // so the user can see the highlighting first

            // Dispatch event to VaadsMessages to preserve notification state
            window.dispatchEvent(new CustomEvent('notificationNavigationToVaads', {
                detail: {
                    userId: currentUserId,
                    preserveNotificationState: true,
                    fromNotificationClick: true
                }
            }));

            // Set flag in sessionStorage so VaadsMessages knows this was from notification
            sessionStorage.setItem('isFromNotificationNavigation', 'true');

            // Navigate to VaadsMessages page
            navigate('/app/vaads-messages');
            if (isMobile) {
                setSidebarOpen(false);
            }

            // Update local state immediately for better UX
            setHasNewMessages(false);

        } catch (error) {
            // Still navigate even if there's an error
            navigate('/app/vaads-messages');
            if (isMobile) {
                setSidebarOpen(false);
            }
        }
    };

    // Listen for real-time message events across buildings
    useEffect(() => {
        const handleNewMessage = () => {
            // When a new message is created anywhere, refresh notifications immediately
            if (currentUserId) {
                checkUnreadMessages();
            }
        };

        const handleMessageAnswered = (event) => {
            // When someone answers a message, refresh notifications for other users
            const { answerUserId } = event.detail;

            if (currentUserId && answerUserId !== currentUserId) {
                // Only refresh if this is not the user who sent the answer
                checkUnreadMessages();
            }
        };

        const handleMessageRead = () => {
            // When user reads messages, update notification state immediately
            setHasNewMessages(false);
        };

        const handleMessageAnswersUpdated = () => {
            // When answers are updated in real-time, check for notifications
            if (currentUserId) {
                checkUnreadMessages();
            }
        };

        // Listen for all global message events
        window.addEventListener('vaadsMessageCreated', handleNewMessage);
        window.addEventListener('vaadsMessageAnswered', handleMessageAnswered);
        window.addEventListener('vaadsMessagesRead', handleMessageRead);
        window.addEventListener('messageAnswersUpdated', handleMessageAnswersUpdated);

        return () => {
            window.removeEventListener('vaadsMessageCreated', handleNewMessage);
            window.removeEventListener('vaadsMessageAnswered', handleMessageAnswered);
            window.removeEventListener('vaadsMessagesRead', handleMessageRead);
            window.removeEventListener('messageAnswersUpdated', handleMessageAnswersUpdated);
        };
    }, [currentUserId]);

    // Load user profile picture with simple effective caching
    const loadUserProfilePicture = async (forceReload = false) => {
        // Check if already loaded and cached
        if (profilePictureLoaded && !forceReload) {
            return;
        }

        // If already loading, don't start another load
        if (isLoadingProfilePic && !forceReload) {
            return;
        }

        try {
            // First check sessionStorage cache
            if (!forceReload) {
                const cachedPicture = sessionStorage.getItem('userProfilePicture');
                const cachedLoaded = sessionStorage.getItem('profilePictureLoaded');
                
                if (cachedLoaded === 'true') {
                    setUserProfilePicture(cachedPicture || null);
                    setProfilePictureLoaded(true);
                    return;
                }
            }

            // Use userData prop if available, otherwise try localStorage
            let user = userData;
            if (!user) {
                const storedUser = authStorage.getItem('user');
                if (!storedUser) {
                    setUserProfilePicture(null);
                    setProfilePictureLoaded(true);
                    sessionStorage.setItem('profilePictureLoaded', 'true');
                    sessionStorage.removeItem('userProfilePicture');
                    return;
                }
                user = JSON.parse(storedUser);
            }

            setIsLoadingProfilePic(true);

            let profilePictureUrl = null;

            if (user.profileImagePath) {
                try {
                    const blobUrl = await getProfilePictureAsBlob(user.profileImagePath);
                    profilePictureUrl = blobUrl;
                } catch (error) {
                    if (user.profilePicture) {
                        profilePictureUrl = user.profilePicture;
                    } else {
                        profilePictureUrl = null;
                    }
                }
            } else if (user.profilePicture) {
                profilePictureUrl = user.profilePicture;
            } else {
                profilePictureUrl = null;
            }

            // Update state
            setUserProfilePicture(profilePictureUrl);
            setProfilePictureLoaded(true);

            // Cache for next navigation
            sessionStorage.setItem('profilePictureLoaded', 'true');
            if (profilePictureUrl) {
                sessionStorage.setItem('userProfilePicture', profilePictureUrl);
            } else {
                sessionStorage.removeItem('userProfilePicture');
            }

        } catch (error) {
            setUserProfilePicture(null);
            setProfilePictureLoaded(true);
            sessionStorage.setItem('profilePictureLoaded', 'true');
            sessionStorage.removeItem('userProfilePicture');
        } finally {
            setIsLoadingProfilePic(false);
        }
    };

    // Load profile picture on mount and when userData changes
    useEffect(() => {
        loadUserProfilePicture();
    }, [userData]); // Add userData as dependency

    // Listen for profile picture updates
    useEffect(() => {
        const handleProfilePictureUpdate = (event) => {
            if (event.detail?.profilePictureUpdated) {
                // Clear sessionStorage cache
                sessionStorage.removeItem('userProfilePicture');
                sessionStorage.removeItem('profilePictureLoaded');
                // Reset state
                setProfilePictureLoaded(false);
                setUserProfilePicture(null);
                // Force reload
                loadUserProfilePicture(true);
            }
        };

        window.addEventListener('profilePictureUpdated', handleProfilePictureUpdate);

        return () => {
            window.removeEventListener('profilePictureUpdated', handleProfilePictureUpdate);
        };
    }, []);

    // Listen for building added events to refresh the building list
    useEffect(() => {
        const handleBuildingAdded = (event) => {
            // Refresh the building list when a new building is added
            loadUserBuildings();
        };

        window.addEventListener('buildingAdded', handleBuildingAdded);

        return () => {
            window.removeEventListener('buildingAdded', handleBuildingAdded);
        };
    }, []);

    // Cleanup blob URLs when component unmounts or profile picture changes
    useEffect(() => {
        return () => {
            if (userProfilePicture && userProfilePicture.startsWith('blob:')) {
                URL.revokeObjectURL(userProfilePicture);
            }
        };
    }, [userProfilePicture]);

    // Function to load user buildings
    const loadUserBuildings = async () => {
        setIsBuildingsLoading(true);
        setHasNoAccess(false);

        try {
            const storedUser = authStorage.getItem('user');
            if (storedUser) {
                const user = JSON.parse(storedUser);
                const userId = user.userId;

                const admin = isAdmin();
                const buildings = admin
                    ? (await fetchAllBuildings()).map(b => ({ ...b, userRoles: ADMIN_ROLES })) // works in any building
                    : await getUserBuildings(userId);

                if (!buildings || buildings.length === 0) {
                    setBuildingsError(null);
                    setHasNoAccess(true);
                    setAvailableBuildings([]);
                    setSelectedBuildingId(null);

                    const updatedUser = {
                        ...user,
                        buildingId: null,
                        buildingIds: [],
                        selectedBuildingInfo: null
                    };
                    authStorage.setItem('user', JSON.stringify(updatedUser));
                    return;
                }

                setAvailableBuildings(buildings);
                setBuildingsError(null);

                const { building, needsChoice } = buildingToOpen(buildings, {
                    saved: lastBuilding.read(userId),
                    fromLogin: user.buildingId,
                    isAdmin: admin
                });
                setSelectedBuildingId(building.buildingID);
                updateLocalStorageBuilding(building, buildings);
                // The page was already opened with the building of the login
                // After a failed load the page behind the notice has failed too: load it again
                if (building.buildingID !== user.buildingId || buildingsError) setPageKey(k => k + 1);
                if (needsChoice) setBuildingSwitcher('first');
                else if (buildings.length === 1) lastBuilding.save(userId, building.buildingID);
            }
        } catch (error) {
            // Only the server can say there is no permission (403). Anything else is a failure, not a reason to log out.
            if (error?.status === 403) {
                setBuildingsError(null);
                setAvailableBuildings([]);
                setHasNoAccess(true);
            } else {
                setBuildingsError(error?.status === 401 ? 'expired' : 'failed');
            }
        } finally {
            setIsBuildingsLoading(false);
        }
    };

    // Function to update localStorage when building changes
    const updateLocalStorageBuilding = (selectedBuilding, providedAvailableBuildings = null) => {
        try {
            const storedUser = authStorage.getItem('user');
            if (storedUser) {
                const user = JSON.parse(storedUser);

                // Use consistent address display logic
                const displayAddress = getBuildingDisplayAddress(selectedBuilding);

                // Use provided buildings or fall back to state value
                const buildingsToUse = providedAvailableBuildings || availableBuildings;

                const updatedUser = {
                    ...user,
                    buildingId: selectedBuilding.buildingID,
                    // Safe check: only map if buildingsToUse is an array
                    buildingIds: Array.isArray(buildingsToUse) ? buildingsToUse.map(b => b.buildingID) : [],
                    selectedBuildingInfo: {
                        address: selectedBuilding.address,
                        city: selectedBuilding.city,
                        addressNumber: selectedBuilding.addressNumber,
                        numApartments: selectedBuilding.numApartments,
                        numFloors: selectedBuilding.numFloors,
                        // Add consistent display address
                        displayAddress: displayAddress
                    },
                    // Read by the reports, meetings and tasks pages
                    currentBuilding: {
                        ...(user.currentBuilding?.buildingId === selectedBuilding.buildingID ? user.currentBuilding : null),
                        buildingId: selectedBuilding.buildingID,
                        buildingName: [selectedBuilding.address, selectedBuilding.addressNumber].filter(Boolean).join(' '),
                        ...selectedBuilding.userRoles
                    },
                    userRoles: selectedBuilding.userRoles || null
                };

                authStorage.setItem('user', JSON.stringify(updatedUser));

                window.dispatchEvent(new CustomEvent('buildingChanged'));
            }
        } catch (error) {
        }
    };


    // Subscription of one of the user's buildings has expired (trial and payment both over)
    const buildingNeedsPayment = async (building) => {
        const entry = findSubscriptionEntry(buildingSubscriptions, building.buildingID) || (await loadBuildingSubscriptions([building]))?.[0];
        return entry?.subscription?.isExpired === true;
    };

    const buildingStatus = (building) => {
        const status = findSubscriptionEntry(buildingSubscriptions, building.buildingID)?.subscription?.correctedStatus;
        return status ? (status.isExpired ? 'late' : 'ok') : null;
    };

    // Closed without choosing (also on the first login): stay in the building that is open, and remember it
    const closeBuildingSwitcher = useCallback(() => {
        if (buildingSwitcher === 'first') lastBuilding.save(currentUserId, selectedBuildingId);
        setBuildingSwitcher(null);
    }, [buildingSwitcher, currentUserId, selectedBuildingId]);

    // A building was picked in the list under the header pill
    const handleBuildingPick = async (building) => {
        setBuildingSwitcher(null);
        if (building.buildingID === selectedBuildingId) {
            lastBuilding.save(currentUserId, building.buildingID);
            return;
        }
        // The server blocks the data of a building with an expired subscription, except for a system admin
        if (!isAdmin() && await buildingNeedsPayment(building)) {
            const displayAddress = getBuildingDisplayAddress(building);
            localStorage.setItem('buildingNeedPay', JSON.stringify({
                address: building.address || '',
                addressNumber: building.addressNumber || '',
                city: building.city || '',
                displayAddress
            }));
            navigate('/subscription-payment', {
                state: { buildingId: building.buildingID, reason: 'building_expired', returnTo: '/app/dashboard', buildingName: displayAddress }
            });
            return;
        }
        localStorage.removeItem('buildingNeedPay');
        lastBuilding.save(currentUserId, building.buildingID);
        setSelectedBuildingId(building.buildingID);
        updateLocalStorageBuilding(building, availableBuildings);
        setPageKey(k => k + 1);
        // Stay on the same page, except pages of one record or payment of the previous building
        if (location.pathname.startsWith('/app/electric-vehicle/')) navigate('/app/electric-vehicle');
        else if (location.pathname === '/app/subscription-payment') navigate('/app/dashboard');
    };

    // Load buildings on mount
    useEffect(() => {
        loadUserBuildings();
    }, []);

    // System admin: the token carries isAdmin="true" (set by the API from Admin:Emails).
    // The admin system itself is a separate app at /admin/ (vaad-admin).
    const isAdmin = () => {
        try {
            const token = authStorage.getItem('token');
            return JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).isAdmin === 'true';
        } catch {
            return false;
        }
    };

    // Menu items for authenticated users
    const getFilteredMenuItems = () => {
        const baseMenuItems = [
            {
                id: 'dashboard',
                label: t('dashboard'),
                icon: <Home size={20} />,
                path: '/app/dashboard',
                color: '#3b82f6',
                requiresAccess: false
            },
            {
                id: 'reports',
                label: 'דוחות מתקדמים',
                icon: <BarChart3 size={20} />,
                path: '/app/reports',
                color: '#8b5cf6',
                requiresAccess: false
            },
            {
                id: 'users',
                label: t('users'),
                icon: <Users size={20} />,
                path: '/app/users',
                color: '#10b981',
                requiresAccess: true
            },
            {
                id: 'managers',
                label: 'משתמשים',
                icon: <Shield size={20} />,
                path: '/app/managers',
                color: '#ec4899',
                requiresAccess: true
            },
            {
                id: 'payments',
                label: t('payments'),
                icon: <span style={{fontSize: '28px'}}>₪</span>,
                path: '/app/payments',
                color: '#f59e0b',
                requiresAccess: true
            },
            {
                id: 'one-time-payments',
                label: 'תשלומים חד־פעמיים',
                icon: <Receipt size={20} />,
                path: '/app/one-time-payments',
                color: '#d97706',
                requiresAccess: true
            },
            {
                id: 'management-company',
                label: t('managementCompany'),
                icon: <Shield size={20} />,
                path: '/app/management-company',
                color: '#7c3aed',
                requiresAccess: true
            },
            {
                id: 'messages',
                label: t('messages'),
                icon: <MessageSquare size={20} />,
                path: '/app/messages',
                color: '#8b5cf6',
                requiresAccess: true
            },
            {
                id: 'expenses',
                label: t('expenses'),
                icon: <CreditCard size={20} />,
                path: '/app/expenses',
                color: '#ef4444',
                requiresAccess: true
            },
            {
                id: 'electric-vehicle',
                label: 'רכבים חשמליים',
                icon: <Zap size={20} />,
                path: '/app/electric-vehicle',
                color: '#eab308',
                requiresAccess: true
            },
            {
                id: 'bank-status',
                label: 'סטטוס בנק',
                icon: <Landmark size={20} />,
                path: '/app/bank-status',
                color: '#0891b2',
                requiresAccess: true
            },
            {
                id: 'tasks',
                label: t('tasks'),
                icon: <CheckSquare size={20} />,
                path: '/app/tasks',
                color: '#8b5cf6',
                requiresAccess: true
            },
            {
                id: 'meetings',
                label: 'ישיבות ועד',
                icon: null,
                path: '/app/meetings',
                color: '#059669',
                requiresAccess: true
            },
            {
                id: 'service-calls',
                label: 'קריאות שירות',
                icon: null,
                path: '/app/service-calls',
                color: '#059669',
                requiresAccess: true
            },
            {
                id: 'personal-information',
                label: t('personalInfo'),
                icon: <Info size={20} />,
                path: '/app/personal-information',
                color: '#06b6d4',
                requiresAccess: true // vaad / managers only (server enforces it too)
            },
            {
                id: 'notifications',
                label: t('notifications'),
                icon: <Bell size={20} />,
                path: '/app/notifications',
                color: '#f97316',
                requiresAccess: true
            },
            {
                id: 'history',
                label: 'היסטוריית שינויים',
                icon: null,
                path: '/app/history',
                color: '#64748b',
                requiresAccess: true
            },
            {
                id: 'issue',
                label: t('openTicket'),
                icon: <HelpCircle size={20} />,
                path: '/app/issue',
                color: '#e11d48',
                requiresAccess: false
            },
            {
                id: 'settings',
                label: t('settings'),
                icon: <Settings size={20} />,
                path: '/app/settings',
                color: '#64748b',
                requiresAccess: false
            },
        ];

        if (hasNoAccess) {
            return baseMenuItems.filter(item => !item.requiresAccess);
        }

        return baseMenuItems;
    };

    const menuItems = getFilteredMenuItems();

    const handleMenuItemClick = (item) => {
        if (item.hasSubMenu) {
            // Simple toggle behavior for sub-menu
            const newExpanded = new Set(expandedMenus);
            if (newExpanded.has(item.id)) {
                newExpanded.delete(item.id);
            } else {
                newExpanded.add(item.id);
            }
            setExpandedMenus(newExpanded);
        } else {
            // Navigate to path
            navigate(item.path || item);
            if (isMobile) {
                setSidebarOpen(false);
            }
        }
    };

    // Account menu (avatar in the top bar): profile, logout; on mobile also the building & system settings
    const [profileMenuOpen, setProfileMenuOpen] = useState(false);
    const profileMenuRef = useRef(null);
    useEffect(() => {
        if (!profileMenuOpen) return undefined;
        const onPointer = (e) => { if (!profileMenuRef.current?.contains(e.target)) setProfileMenuOpen(false); };
        const onKey = (e) => { if (e.key === 'Escape') setProfileMenuOpen(false); };
        document.addEventListener('mousedown', onPointer);
        document.addEventListener('touchstart', onPointer);
        document.addEventListener('keydown', onKey);
        return () => {
            document.removeEventListener('mousedown', onPointer);
            document.removeEventListener('touchstart', onPointer);
            document.removeEventListener('keydown', onKey);
        };
    }, [profileMenuOpen]);
    // A short screen scrolls the menu: keep the current page's item in view
    const navRef = useRef(null);
    useEffect(() => {
        const item = navRef.current?.querySelector('[aria-current="page"]');
        if (!item) return;
        const list = navRef.current.parentElement;
        const below = item.getBoundingClientRect().bottom - list.getBoundingClientRect().bottom;
        const above = item.getBoundingClientRect().top - list.getBoundingClientRect().top;
        if (below > 0) list.scrollTo({ top: list.scrollTop + below + 12, behavior: 'instant' });
        else if (above < 0) list.scrollTo({ top: list.scrollTop + above - 12, behavior: 'instant' });
    }, [location.pathname, isMobile, sidebarOpen, selectedBuildingId]); // the subscription row appears with the building and shortens the list

    const handleUserProfileClick = () => {
        navigate('/app/profile');
        if (isMobile) {
            setSidebarOpen(false);
        }
    };

    const handleLogout = () => {
        try {

            // Clear specific localStorage items
            localStorage.removeItem('buildingNeedPay');
            localStorage.removeItem('buildingSubscriptions');

            // Clear profile picture cache
            sessionStorage.removeItem('userProfilePicture');
            sessionStorage.removeItem('profilePictureLoaded');

            // Call the parent logout function
            onLogout();

            // Don't call navigate here - let the parent App.js handle navigation
            // This prevents race conditions between state updates and navigation

        } catch (error) {
            // Only navigate here if there's an error
            navigate('/');
        }
    };

    // ---- 2026 shell redesign (Stitch vaad_1 / vaad_2) ----
    // Settings are in the top bar (desktop) or the account menu (mobile), not in the main navigation
    const navItems = menuItems.filter(item => item.id !== 'settings');
    const groupedNav = NAV_GROUPS.map(group => ({
        ...group,
        items: group.ids.map(id => navItems.find(item => item.id === id)).filter(Boolean),
    }));
    const ungrouped = navItems.filter(item => !NAV_GROUPS.some(g => g.ids.includes(item.id)));
    if (ungrouped.length) groupedNav[groupedNav.length - 1].items.push(...ungrouped);
    const bottomNavItems = BOTTOM_NAV_IDS.map(id => menuItems.find(item => item.id === id)).filter(Boolean);
    const isActive = (item) => location.pathname === item.path;
    const roleLabel = hasNoAccess ? t('tenant') : t('buildingManager');
    const initials = (userData?.name || '').trim().split(/\s+/).map(w => w[0]).slice(0, 2).join('');

    const navIcon = (item, filled = false) => (
        <span
            className="material-symbols-outlined text-[20px]"
            style={filled ? { fontVariationSettings: "'FILL' 1" } : undefined}
            aria-hidden="true"
        >
            {NAV_SYMBOLS[item.id] || 'chevron_left'}
        </span>
    );

    const brand = (
        <button type="button" onClick={() => handleMenuItemClick({ path: '/app/dashboard' })} className="flex items-center gap-gutter-sm px-gutter-sm py-gutter-xs text-right">
            <BrandIcon size={isMobile ? 32 : 38} />
            <span className="flex flex-col">
                <span className="font-title text-title-md text-white leading-tight">וועד AI</span>
                <span className="font-label text-label-md text-chrome-muted">ניהול ועד בית</span>
            </span>
        </button>
    );

    const navList = (
        <nav ref={navRef} aria-label="ניווט ראשי" className="flex flex-col gap-2.5">
            {groupedNav.filter(g => g.items.length).map(group => (
                <div key={group.label} className="flex flex-col">
                    <span className="px-gutter-sm font-label text-label-md text-chrome-muted">{group.label}</span>
                    {group.items.map(item => (
                        <button
                            key={item.id}
                            type="button"
                            onClick={() => handleMenuItemClick(item)}
                            aria-current={isActive(item) ? 'page' : undefined}
                            className={`w-full flex items-center gap-gutter-md px-gutter-md py-1.5 rounded-lg font-label text-label-lg text-right transition-colors duration-state-change focus-visible:ring-2 focus-visible:ring-white/70 ${
                                isActive(item)
                                    ? 'bg-light-primary text-white'
                                    : 'text-on-chrome hover:bg-chrome-hover hover:text-white'
                            }`}
                        >
                            {navIcon(item)}
                            <span className="flex-1">{item.label}</span>
                            {item.id === 'service-calls' && openServiceCalls > 0 && (
                                <span className={`min-w-[20px] h-5 px-1.5 rounded-full font-mono text-label-sm tabular-nums inline-flex items-center justify-center ${isActive(item) ? 'bg-light-on-primary text-light-primary' : 'bg-light-error text-light-on-error'}`} aria-label={`${openServiceCalls} קריאות פתוחות`}>
                                    {openServiceCalls}
                                </span>
                            )}
                        </button>
                    ))}
                </div>
            ))}
        </nav>
    );

    // Subscription of the selected building (header pill + side menu) and the way to its payment page
    const selectedSubscription = selectedBuildingId ? pillStatusFor(findSubscriptionEntry(buildingSubscriptions, selectedBuildingId)) : null;
    const goToSubscriptionPayment = () => {
        if (!selectedBuildingId) return;
        if (isMobile) setSidebarOpen(false);
        const selectedBuilding = availableBuildings.find(b => b.buildingID === selectedBuildingId);
        if (selectedBuilding) {
            localStorage.setItem('buildingNeedPay', JSON.stringify({
                address: selectedBuilding.address || '',
                addressNumber: selectedBuilding.addressNumber || '',
                city: selectedBuilding.city || '',
                displayAddress: getBuildingDisplayAddress(selectedBuilding)
            }));
        }
        navigate('/subscription-payment', {
            state: {
                buildingId: selectedBuildingId,
                reason: selectedSubscription?.kind === 'late' ? 'payment_overdue' : undefined,
                returnTo: location.pathname,
                buildingName: selectedBuilding ? getBuildingDisplayAddress(selectedBuilding) : 'בניין'
            }
        });
    };

    // Side menu: "מנוי ותשלום" above logout, always there so the vaad can pay / renew ahead at any time
    const trialDaysLeft = selectedSubscription?.kind === 'trial' ? selectedSubscription.days : null;
    const subscriptionMenuButton = selectedBuildingId && !hasNoAccess ? (
        <button
            type="button"
            onClick={goToSubscriptionPayment}
            aria-current={location.pathname.includes('subscription-payment') ? 'page' : undefined}
            className="w-full flex items-center gap-gutter-md px-gutter-md py-1.5 rounded-lg font-label text-label-lg text-right text-on-chrome hover:bg-chrome-hover hover:text-white transition-colors duration-state-change focus-visible:ring-2 focus-visible:ring-white/70"
        >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">workspace_premium</span>
            <span className="flex-1">מנוי ותשלום</span>
            {trialDaysLeft !== null && (
                <span
                    className={`h-5 px-2 rounded-full font-label text-label-sm tabular-nums inline-flex items-center whitespace-nowrap ${
                        trialDaysLeft < TRIAL_WARNING_DAYS ? 'bg-amber-100 text-amber-800' : 'bg-light-primary-soft text-light-on-primary-soft'
                    }`}
                    aria-label={trialDaysLeft === 0 ? 'תקופת הניסיון מסתיימת היום' : `תקופת ניסיון: נותרו ${daysText(trialDaysLeft)}`}
                >
                    {trialDaysLeft === 0 ? 'היום' : daysText(trialDaysLeft)}
                </span>
            )}
            {selectedSubscription?.kind === 'late' && (
                <span className="w-2 h-2 rounded-full bg-light-error shrink-0" aria-label="נדרש תשלום" />
            )}
        </button>
    ) : null;

    const avatar = (
        <span className="w-9 h-9 rounded-full overflow-hidden bg-light-positive text-white flex items-center justify-center font-headline text-label-lg shrink-0">
            {isLoadingProfilePic ? (
                <Spinner size="sm" decorative />
            ) : userProfilePicture ? (
                <img
                    src={userProfilePicture}
                    alt="תמונת פרופיל"
                    className="w-full h-full object-cover"
                    onError={() => setUserProfilePicture(null)}
                />
            ) : (
                <span>{initials || <span className="material-symbols-outlined text-[20px]" aria-hidden="true">person</span>}</span>
            )}
        </span>
    );

    const openSettings = () => handleMenuItemClick({ path: '/app/settings' });

    // Account menu: opens under the user in the top bar
    const profileMenu = profileMenuOpen && (
        <div role="menu" className="absolute z-50 left-0 top-full mt-gutter-xs w-60 p-gutter-xs rounded-md border border-light-outline-variant bg-light-surface-container-lowest shadow-lg flex flex-col dark:bg-dark-surface-container-lowest dark:border-dark-outline-variant">
            {[
                { key: 'profile', icon: 'person', label: 'הפרופיל שלי', onSelect: handleUserProfileClick },
                ...(isMobile ? [{ key: 'settings', icon: 'settings', label: 'הגדרות בניין ומערכת', onSelect: openSettings }] : []), // desktop: in the top bar
            ].map(item => (
                <button
                    key={item.key}
                    type="button"
                    role="menuitem"
                    onClick={() => { setProfileMenuOpen(false); item.onSelect(); }}
                    className="w-full flex items-center gap-gutter-sm px-gutter-md py-gutter-sm min-h-[40px] rounded text-right font-label text-label-lg text-light-on-surface hover:bg-light-surface-container-low dark:text-dark-on-surface dark:hover:bg-dark-surface-container-low"
                >
                    <span className="material-symbols-outlined text-[20px] text-light-primary dark:text-dark-primary" aria-hidden="true">{item.icon}</span>
                    {item.label}
                </button>
            ))}
            <div role="separator" className="my-gutter-xs border-t border-light-outline-variant dark:border-dark-outline-variant" />
            <button
                type="button"
                role="menuitem"
                onClick={() => { setProfileMenuOpen(false); handleLogout(); }}
                className="w-full flex items-center gap-gutter-sm px-gutter-md py-gutter-sm min-h-[40px] rounded text-right font-label text-label-lg text-light-error hover:bg-light-error-container dark:text-dark-error"
            >
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">logout</span>
                {t('logout')}
            </button>
        </div>
    );

    // Bottom of the mobile drawer: the user, with logout in the same row. Desktop: the user is in the top bar
    const userCard = (
        <div className="flex items-center gap-gutter-xs p-gutter-xs rounded-lg bg-chrome-hover">
            <button
                type="button"
                onClick={handleUserProfileClick}
                title="הפרופיל שלי"
                className="flex-1 min-w-0 flex items-center gap-gutter-sm p-gutter-xs rounded text-right hover:bg-white/5 focus-visible:ring-2 focus-visible:ring-white/70"
            >
                {avatar}
                <span className="flex-1 min-w-0 flex flex-col">
                    <span className="font-label text-label-lg text-white leading-tight truncate">{userData?.name || t('user')}</span>
                    <span className="font-label text-label-md text-chrome-muted leading-tight truncate">{roleLabel}</span>
                </span>
            </button>
            <button
                type="button"
                onClick={handleLogout}
                title={t('logout')}
                aria-label={t('logout')}
                className="w-9 h-9 shrink-0 inline-flex items-center justify-center rounded text-on-chrome hover:bg-light-error hover:text-white transition-colors duration-state-change focus-visible:ring-2 focus-visible:ring-white/70"
            >
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">logout</span>
            </button>
        </div>
    );

    // The user may only view this building: hides the controls marked data-edit (index.css); the API refuses changes anyway
    const viewOnly = availableBuildings.find(b => b.buildingID === selectedBuildingId)?.userRoles?.viewOnly === true;
    useLayoutEffect(() => {
        document.documentElement.toggleAttribute('data-view-only', viewOnly);
        return () => document.documentElement.removeAttribute('data-view-only');
    }, [viewOnly]);

    // Buttons of the top bar: dark on mobile, light on desktop
    const chromeButton = 'relative shrink-0 inline-flex items-center justify-center w-9 h-9 rounded text-on-chrome hover:bg-chrome-hover hover:text-white focus-visible:ring-2 focus-visible:ring-white/70';
    const iconButton = isMobile ? chromeButton : 'relative inline-flex items-center justify-center w-9 h-9 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-on-surface focus-visible:ring-2 focus-visible:ring-light-primary dark:bg-dark-surface-container-lowest dark:border-dark-outline-variant dark:text-dark-on-surface-variant';

    // The current building, and switching to another one
    const buildingPill = isBuildingsLoading || !selectedBuildingId ? (
        <span className={`truncate font-label text-label-lg ${isMobile ? 'text-on-chrome' : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'}`}>
            {isBuildingsLoading ? t('loadingBuildings') : hasNoAccess ? t('noPermissions') : ''}
        </span>
    ) : (
        <BuildingSwitcher
            buildings={availableBuildings}
            currentId={selectedBuildingId}
            statusOf={buildingStatus}
            open={!!buildingSwitcher}
            firstChoice={buildingSwitcher === 'first'}
            isMobile={isMobile}
            onOpen={() => setBuildingSwitcher('open')}
            onClose={closeBuildingSwitcher}
            onSelect={handleBuildingPick}
        />
    );

    return (
        <div dir="rtl" className="h-screen flex bg-light-surface overflow-hidden relative dark:bg-dark-surface">
            {/* No Access Warning Overlay */}
            {buildingsError && (
                <BuildingsErrorNotice expired={buildingsError === 'expired'} retrying={isBuildingsLoading} onRetry={loadUserBuildings} onLogout={handleLogout} />
            )}
            {hasNoAccess && <NoAccessNotice countdown={countdownValue} onLogout={handleLogout} />}

            {/* Desktop: persistent right sidebar */}
            {!isMobile && (
                <aside aria-label="תפריט צידי" className="tw w-64 shrink-0 flex flex-col bg-chrome font-body [color-scheme:dark]">
                    <div className="shrink-0 px-gutter-lg pt-gutter-md pb-gutter-sm">{brand}</div>
                    <div className="sidebar-scroll flex-1 min-h-0 overflow-y-auto px-gutter-lg pb-gutter-sm">{navList}</div>
                    {subscriptionMenuButton && (
                        <div className="shrink-0 px-gutter-md py-gutter-sm border-t border-chrome-border">{subscriptionMenuButton}</div>
                    )}
                </aside>
            )}

            {/* Mobile: slide-over drawer */}
            {isMobile && sidebarOpen && (
                <div role="dialog" aria-modal="true" aria-label="תפריט צידי" className="tw fixed inset-0 z-[1000] font-body">
                    <div className="absolute inset-0 bg-black/50" onClick={() => setSidebarOpen(false)} />
                    <aside className="absolute top-0 right-0 h-full w-72 max-w-[85vw] flex flex-col bg-chrome shadow-lg [color-scheme:dark]">
                        <div className="flex items-center justify-between gap-gutter-sm p-gutter-lg border-b border-chrome-border">
                            {brand}
                            <button type="button" className={iconButton} onClick={() => setSidebarOpen(false)} aria-label="סגור תפריט">
                                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">close</span>
                            </button>
                        </div>
                        <div className="sidebar-scroll flex-1 min-h-0 overflow-y-auto p-gutter-lg">{navList}</div>
                        <div className="shrink-0 p-gutter-md border-t border-chrome-border flex flex-col gap-gutter-sm">
                            <InstallMenuItem />
                            {subscriptionMenuButton}
                            {userCard}
                        </div>
                    </aside>
                </div>
            )}

            {/* Workspace column */}
            <div className="flex-1 min-w-0 flex flex-col">
                <header className={`tw sticky top-0 shrink-0 z-30 font-body ${isMobile ? 'bg-chrome' : 'bg-light-surface-container-lowest border-b border-light-outline-variant dark:bg-dark-surface-container-lowest dark:border-dark-outline-variant'}`}>
                    <div className={`h-16 flex items-center justify-between ${isMobile ? 'gap-gutter-sm px-gutter-md' : 'gap-gutter-md px-page-margin'}`}>
                        <div className={`flex items-center min-w-0 ${isMobile ? 'flex-1 gap-gutter-sm' : 'gap-gutter-md'}`}>
                            {isMobile ? (
                                <>
                                    <button type="button" className={iconButton} onClick={() => setSidebarOpen(true)} aria-label="פתח תפריט צידי">
                                        <span className="material-symbols-outlined text-[20px]" aria-hidden="true">menu</span>
                                    </button>
                                    <button type="button" onClick={() => handleMenuItemClick({ path: '/app/dashboard' })} className="shrink-0" aria-label="וועד AI - לוח בקרה">
                                        <BrandIcon size={32} />
                                    </button>
                                    <div className="flex-1 min-w-0 flex">{buildingPill}</div>
                                </>
                            ) : (
                                buildingPill
                            )}
                        </div>

                        <div className={`flex items-center shrink-0 ${isMobile ? 'gap-gutter-sm' : 'gap-gutter-md'}`}>
                            {/* Subscription ends within 14 days: reminder + renewal (mobile: a row of its own below; late: SubscriptionToast) */}
                            {!isMobile && <SubscriptionPill status={selectedSubscription} onGoToPayment={goToSubscriptionPayment} />}

                            {!isMobile && (
                                <button
                                    type="button"
                                    onClick={openSettings}
                                    title="הגדרות בניין ומערכת"
                                    aria-label="הגדרות בניין ומערכת"
                                    aria-current={location.pathname === '/app/settings' ? 'page' : undefined}
                                    className={`${iconButton} ${location.pathname === '/app/settings' ? '!border-light-primary !text-light-primary' : ''}`}
                                >
                                    <span className="material-symbols-outlined text-[20px]" aria-hidden="true">settings</span>
                                </button>
                            )}

                            {/* Notification bell: building alerts (insurance, checks, service calls) + new vaad messages */}
                            <NotificationBell
                                buildingId={selectedBuildingId}
                                isMobile={isMobile}
                                iconButtonClass={iconButton}
                                hasNewMessages={hasNewMessages}
                                onOpenMessages={handleNotificationClick}
                            />

                            {/* The user: account menu with the profile and logout. Desktop also shows the name and role */}
                            {(!isMobile || userData) && (
                                <div ref={profileMenuRef} className="relative">
                                    <button
                                        type="button"
                                        onClick={() => setProfileMenuOpen(o => !o)}
                                        aria-label={isMobile ? 'חשבון' : `חשבון: ${userData?.name || t('user')}`}
                                        aria-haspopup="menu"
                                        aria-expanded={profileMenuOpen}
                                        className={isMobile
                                            ? 'block rounded-full focus-visible:ring-2 focus-visible:ring-white/70'
                                            : 'flex items-center gap-gutter-sm p-gutter-xs rounded-lg text-right hover:bg-light-surface-container-low focus-visible:ring-2 focus-visible:ring-light-primary dark:hover:bg-dark-surface-container-low'}
                                    >
                                        {avatar}
                                        {!isMobile && (
                                            <>
                                                <span className="min-w-0 max-w-[160px] flex flex-col">
                                                    <span className="font-label text-label-lg text-light-on-surface leading-tight truncate dark:text-dark-on-surface">{userData?.name || t('user')}</span>
                                                    <span className="font-label text-label-md text-light-on-surface-variant leading-tight truncate dark:text-dark-on-surface-variant">{roleLabel}</span>
                                                </span>
                                                <span className={`material-symbols-outlined text-[18px] text-light-on-surface-variant transition-transform dark:text-dark-on-surface-variant ${profileMenuOpen ? 'rotate-180' : ''}`} aria-hidden="true">expand_more</span>
                                            </>
                                        )}
                                    </button>
                                    {profileMenu}
                                </div>
                            )}
                        </div>
                    </div>
                    {/* Mobile: only when the renewal reminder is due; the building pill is in the top row */}
                    {isMobile && showRenewalReminder(selectedSubscription) && (
                        <div className="px-gutter-md pb-gutter-sm flex">
                            <SubscriptionPill status={selectedSubscription} onGoToPayment={goToSubscriptionPayment} fullWidth />
                        </div>
                    )}
                </header>

                {/* Outside <main>, so pages that fill its height still fit the screen */}
                {viewOnly && (
                    <div role="status" className="tw shrink-0 flex items-center gap-gutter-sm px-gutter-lg py-gutter-sm bg-light-surface-container border-b border-light-outline-variant font-label text-label-md text-light-on-surface">
                        <span className="material-symbols-outlined text-[18px] leading-none" aria-hidden="true">visibility</span>
                        יש לך הרשאת צפייה בלבד בבניין זה
                    </div>
                )}

                {/* Page Content (legacy pages are not inside .tw, so the scoped reset does not touch them) */}
                <main className={`flex-1 overflow-y-auto relative bg-light-surface dark:bg-dark-surface ${isMobile ? 'pb-24' : ''}`}>
                    <div key={pageKey} className={PAGE_WRAPPER}>
                        <Outlet />
                    </div>
                </main>
            </div>

            {/* Late subscription. Not on the payment page itself: it would only cover the form it leads to */}
            {selectedSubscription?.kind === 'late' && !hasNoAccess && !location.pathname.includes('subscription-payment') && (
                <SubscriptionToast
                    key={`subscription-toast-${selectedBuildingId}`}
                    status={selectedSubscription}
                    buildingId={selectedBuildingId}
                    isMobile={isMobile}
                    onGoToPayment={goToSubscriptionPayment}
                />
            )}

            {/* Mobile: bottom navigation */}
            {isMobile && (
                <nav aria-label="ניווט תחתון" className="tw fixed bottom-0 inset-x-0 z-[900] h-16 grid bg-chrome border-t border-chrome-border font-body" style={{ gridTemplateColumns: `repeat(${bottomNavItems.length + 1}, minmax(0, 1fr))` }}>
                    {bottomNavItems.map(item => (
                        <button
                            key={item.id}
                            type="button"
                            onClick={() => handleMenuItemClick(item)}
                            aria-current={isActive(item) ? 'page' : undefined}
                            className={bottomTab(isActive(item))}
                        >
                            <span className={bottomTabIcon(isActive(item))}>{navIcon(item, isActive(item))}</span>
                            <span className="truncate max-w-full px-1">{BOTTOM_NAV_LABELS[item.id] || item.label}</span>
                        </button>
                    ))}
                    <button
                        type="button"
                        onClick={() => setSidebarOpen(true)}
                        className={bottomTab(!bottomNavItems.some(isActive))}
                    >
                        <span className={bottomTabIcon(!bottomNavItems.some(isActive))}><span className="material-symbols-outlined text-[20px]" aria-hidden="true">menu</span></span>
                        <span>עוד</span>
                    </button>
                </nav>
            )}
        </div>
    );
};

export default Layout;