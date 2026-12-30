// Updated Login.jsx with Remember Me functionality
import React, { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { loginUser, loginWithCode, resendLoginCode, resendVerificationCode } from '../../Fetch/fetchUser';
import { getBuildingSubscription } from '../../Fetch/fetchSubscription';
import { enhancedTokenManager } from '../../utils/enhancedTokenManager'; // Updated import
import { debugStorage } from '../../utils/debugStorage'; // Debug utility
import { useLanguage } from '../../contexts/LanguageContext';
import { useTranslation } from '../../translations/translations';
import { useApiWithErrorHandling } from '../../hooks/useApiWithErrorHandling';
import { addTenantEmail, loginTenant, loginTenantWithCode, resendTenantLoginCode } from '../../Fetch/fetchTenant';
import { pendingLogin } from '../../utils/pendingLogin';
import { verificationResend } from '../../utils/verificationResend';
import { lastBuilding } from '../../utils/lastBuilding';
import { tenantSession } from '../../utils/tenantSession';
import { isValidIsraeliId } from '../../utils/israeliId';
import { AuthBackdrop } from '../../components/auth/AuthShell';
import BrandIcon from '../../components/ui/BrandIcon';
import Spinner from '../../components/ui/Spinner';
import OtpInput, { formatCountdown, isFullOtp, useSecondsUntil } from '../../components/ui/OtpInput';

export default function Login({
    setIsLoggedIn,
    setUserData,
    onLoginSuccess,
    setCurrentPage,
    showBackButton = true,
    onBack
}) {
    const { language } = useLanguage();
    const { t } = useTranslation(language);
    const { executeWithErrorHandling } = useApiWithErrorHandling();
    
    const [formData, setFormData] = useState({
        email: '',
        password: '',
        rememberMe: true // checked by default; the user can clear it
    });
    const [error, setError] = useState('');
    const [success, setSuccess] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const [showResendVerification, setShowResendVerification] = useState(false);
    const [resendEmail, setResendEmail] = useState('');
    const [isResending, setIsResending] = useState(false);
    const [resendSuccess, setResendSuccess] = useState('');
    const [showPassword, setShowPassword] = useState(false);

    // Subscription-related state
    const [subscriptionExpired, setSubscriptionExpired] = useState(false);
    const [expiredBuildingId] = useState(null);

    const navigate = useNavigate();
    const location = useLocation();

    // Second login step, for vaad and tenants alike: the code sent by e-mail. `pending` is the login waiting for it.
    // Opened from the e-mail's link the code is already filled and one click signs in
    // (not automatic: mail scanners open links too and would use up the code).
    const [linkCode] = useState(location.state?.loginCode || null);
    const [pending, setPending] = useState(() => linkCode
        ? pendingLogin.read(linkCode.tenant ? 'tenant' : 'vaad')
        : pendingLogin.readForInstalledApp());
    // The link opened where this login did not start. Usual on iPhone: links always open in the browser, which shares
    // no storage with the installed app. Show the code, to copy and enter in the app.
    const [codeToCopy, setCodeToCopy] = useState(() => (linkCode && !pending ? linkCode.code : null));
    const [copied, setCopied] = useState(false);
    const [loginCode, setLoginCode] = useState(linkCode?.code || '');
    const [codeAttempt, setCodeAttempt] = useState(0); // a new attempt starts over at the first box
    const resendIn = useSecondsUntil(pending?.resendAt);
    // A tenant with no e-mail on the account types one in: { challenge, message, email }
    const [addEmail, setAddEmail] = useState(null);

    // The e-mail's link opens a new tab; once signed in there, this one stops asking for the code
    useEffect(() => {
        if (!pending || pending.done) return undefined;
        return pendingLogin.onDoneElsewhere(pending, () => {
            setPending({ ...pending, done: true });
            setAddEmail(null);
            setLoginCode('');
            setError('');
            setSuccess('');
        });
    }, [pending]);

    useEffect(() => {
        // Check for verification messages from URL or location state
        const queryParams = new URLSearchParams(location.search);
        const verified = queryParams.get('verified');
        const message = queryParams.get('message');
        const errorMsg = queryParams.get('error');

        const state = location.state || {};

        const registrationSuccess = localStorage.getItem('registrationSuccess');
        if (registrationSuccess) {
            setSuccess(registrationSuccess);
            localStorage.removeItem('registrationSuccess');
        } else if (verified === 'true' || state.verificationStatus === 'success') {
            setSuccess(message || state.message || t('loginSuccessMessage'));
        } else if (state.message) {
            setSuccess(state.message);
        } else if (errorMsg || state.verificationStatus === 'error') {
            setError(errorMsg || state.message || t('loginFailedMessage'));
        }

        const pendingVerification = localStorage.getItem('pendingVerification');
        if (pendingVerification) {
            try {
                const { email } = JSON.parse(pendingVerification);
                if (email) {
                    setResendEmail(email);
                    setFormData(prev => ({ ...prev, email }));
                }
            } catch (e) {
            }
        }

        // Check if user had "remember me" enabled previously
        const wasRemembered = enhancedTokenManager.isRememberMeEnabled();
        if (wasRemembered) {
            setFormData(prev => ({ ...prev, rememberMe: true }));
            
            // Try to get the email from stored user data
            const storedUser = enhancedTokenManager.getUserData();
            if (storedUser?.email) {
                setFormData(prev => ({ ...prev, email: storedUser.email }));
            }
        }

        if (pending) setFormData(prev => ({ ...prev, rememberMe: pending.rememberMe }));
        if (linkCode) {
            if (pending) setSuccess('הקוד מהמייל כבר מלא. נשאר ללחוץ על הכפתור.');
            // Used once: a refresh must not bring the old code back
            if (state.loginCode) navigate('/', { replace: true, state: { view: 'login' } });
        }

        if (state.message) {
            const timer = setTimeout(() => {
                setSuccess('');
            }, 10000);
            return () => clearTimeout(timer);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [location, linkCode, navigate]);

    const handleChange = (e) => {
        const { name, value, type, checked } = e.target;
        setFormData(prevState => ({
            ...prevState,
            [name]: type === 'checkbox' ? checked : value
        }));

        if (error) {
            setError('');
        }
        if (subscriptionExpired) {
            setSubscriptionExpired(false);
        }
    };

    // Helper function to check permission for specific building
    const hasLoginPermissionInBuilding = (building) => {
        return building.isManager === "כן" || building.isVaad === "כן";
    };

    // Check subscription status using CORRECT logic
    const checkSubscriptionStatus = async (buildingId) => {
        try {

            const apiResponse = await executeWithErrorHandling(
                () => getBuildingSubscription(buildingId)
            );

            if (!apiResponse) {
                return { isExpired: false, subscription: null };
            }

            // Handle wrapped response structure: { success: true, data: {...} }
            let subscriptionData;
            if (apiResponse.success && apiResponse.data) {
                subscriptionData = apiResponse.data;
            } else if (apiResponse.trialEndDate || apiResponse.nextPaymentDue) {
                // Direct subscription data (fallback)
                subscriptionData = apiResponse;
            } else {
                return { isExpired: false, subscription: apiResponse };
            }

            // CORRECT LOGIC: Check subscription status
            const currentDate = new Date();
            let isExpired = false;
            let expirationReason = '';

            // Check TrialEndDate
            let trialExpired = false;
            if (subscriptionData.trialEndDate) {
                const trialEndDate = new Date(subscriptionData.trialEndDate);
                
                // Check if trialEndDate is DateTime.MinValue (1/1/0001 in JavaScript is 1/1/1970 or invalid)
                const isMinValue = trialEndDate.getFullYear() <= 1970 || isNaN(trialEndDate.getTime());
                
                if (!isMinValue) {
                    trialExpired = currentDate > trialEndDate;
                } else {
                }
            }

            // Check NextPaymentDue
            let paymentExpired = false;
            if (subscriptionData.nextPaymentDue) {
                const nextPaymentDue = new Date(subscriptionData.nextPaymentDue);
                paymentExpired = currentDate > nextPaymentDue;
                
            }

            // CORRECT DETERMINATION LOGIC: isExpired = true ONLY when BOTH trial AND payment expired
            if (subscriptionData.trialEndDate && new Date(subscriptionData.trialEndDate).getFullYear() > 1970) {
                // Trial period exists and is not MinValue
                if (trialExpired && paymentExpired) {
                    isExpired = true;
                    expirationReason = 'Both trial period and payment period expired';
                } else if (!trialExpired) {
                    isExpired = false;
                    expirationReason = 'Trial period still active';
                } else if (trialExpired && !paymentExpired) {
                    isExpired = false;
                    expirationReason = 'Trial expired but payment period still active';
                }
            } else {
                // No trial or trial is MinValue - only check payment
                isExpired = paymentExpired;
                expirationReason = paymentExpired ? 'Payment period expired' : 'Payment period active';
            }


            // The server's lock state (with the grace days) is the one the API enforces
            if (typeof subscriptionData.isLocked === 'boolean') {
                isExpired = subscriptionData.isLocked;
            }

            return {
                isExpired,
                subscription: subscriptionData,
                method: 'correct-trial-and-payment-check',
                buildingId: buildingId,
                details: {
                    trialExpired,
                    paymentExpired,
                    reason: expirationReason
                }
            };

        } catch (error) {
            // If we can't check subscription, assume expired for safety
            return { 
                isExpired: true, 
                subscription: null, 
                error: error.message, 
                buildingId: buildingId 
            };
        }
    };

    // Check all buildings using CORRECT logic
    const checkAllBuildingsSubscription = async (buildings) => {
        try {

            const subscriptionPromises = buildings.map(building =>
                checkSubscriptionStatus(building.buildingId)
                    .then(result => ({
                        building,
                        subscription: result
                    }))
                    .catch(error => ({
                        building,
                        subscription: { isExpired: true, error: error.message, buildingId: building.buildingId }
                    }))
            );

            const results = await Promise.all(subscriptionPromises);

            // CORRECT: Buildings are paid if subscription is NOT expired
            const paidBuildings = results.filter(result => !result.subscription.isExpired);
            const unpaidBuildings = results.filter(result => result.subscription.isExpired);


            return {
                paidBuildings,
                unpaidBuildings,
                allResults: results,
                hasAnyPaidBuilding: paidBuildings.length > 0
            };
        } catch (error) {
            return {
                paidBuildings: [],
                unpaidBuildings: buildings.map(building => ({ building, subscription: { isExpired: true, error: 'Check failed' } })),
                allResults: [],
                hasAnyPaidBuilding: false
            };
        }
    };

    const handleGoToPayment = () => {

        navigate('/app/subscription-payment', {
            state: {
                buildingId: expiredBuildingId,
                reason: 'trial_expired',
                returnTo: '/app/dashboard'
            }
        });
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setIsLoading(true);
        setError('');
        setSuccess('');
        setShowResendVerification(false);
        setSubscriptionExpired(false);

        if (!formData.email.trim()) {
            setError(t('emailRequired'));
            setIsLoading(false);
            return;
        }

        if (!formData.password.trim()) {
            setError(t('passwordRequired'));
            setIsLoading(false);
            return;
        }

        await signIn(() => loginUser(formData));
    };

    // authenticate: the password, answered with requiresCode, or the code, answered with the login itself
    const signIn = async (authenticate) => {
        try {

            // Step 1: Authenticate user
            const data = await executeWithErrorHandling(authenticate);

            if (data.requiresCode) {
                startCodeStep('vaad', data, formData.email.trim());
                return;
            }
            pendingLogin.clear();

            // Step 2: Store token with remember me preference using enhanced token manager
            enhancedTokenManager.setToken(data.token, formData.rememberMe, data.refreshToken);
            
            // Debug: Check storage immediately after setting
            debugStorage.checkAllStorage();

            // Step 3: Check buildings and permissions
            const buildings = data.user.buildings || [];

            if (buildings.length === 0) {
                setError(t('userNotAssociatedWithBuilding'));
                setIsLoading(false);
                return;
            }

            const authorizedBuildings = buildings.filter(hasLoginPermissionInBuilding);

            if (authorizedBuildings.length === 0) {
                setError(t('noPermissionsToAccess'));
                setIsLoading(false);
                return;
            }

            // The building this user last worked in on this device, if they may still enter it
            const savedBuilding = authorizedBuildings.find(b => b.buildingId === lastBuilding.read(data.user.userId));

            // Step 4: Check the subscription of the saved building; only without one that is paid, of ALL buildings
            let subscriptionResults = savedBuilding ? await checkAllBuildingsSubscription([savedBuilding]) : null;
            if (!subscriptionResults?.hasAnyPaidBuilding) subscriptionResults = await checkAllBuildingsSubscription(authorizedBuildings);

            // Store subscription info for later use in Layout
            localStorage.setItem('buildingSubscriptions', JSON.stringify(subscriptionResults.allResults));

            // No paid building: sign in anyway - the app shows only the lock screen (hard paywall) for the
            // building until its payment is approved (App.js LayoutWrapper + the API's 402)
            if (!subscriptionResults.hasAnyPaidBuilding) {
                completeLogin(data.user, savedBuilding || authorizedBuildings[0]);
                return;
            }

            // Step 5: Complete login with the saved building (the only one checked), or the first paid one
            completeLogin(data.user, subscriptionResults.paidBuildings[0].building);

        } catch (error) {
            enhancedTokenManager.clearAuth(); // Clear all auth data on failure

            // Don't handle network errors here - they're handled by the popup
            if (error.message !== 'NETWORK_ERROR') {
                if (error.requiresVerification) {
                    setError(error.message);
                    setShowResendVerification(true);
                    setResendEmail(formData.email);

                    localStorage.setItem('pendingVerification', JSON.stringify({
                        email: formData.email,
                        timestamp: Date.now()
                    }));
                } else {
                    if (error.restart) endCodeStep();
                    else if (pending) clearCode();
                    const errorMessage = error.message || t('loginFailed');
                    setError(errorMessage);

                    if (errorMessage.includes('שגויים') || errorMessage.includes('שגוי')) {
                        setFormData(prev => ({ ...prev, password: '' }));
                    }
                }
            }
        } finally {
            setIsLoading(false);
        }
    };

    const startCodeStep = (kind, data, label) => {
        setPending(pendingLogin.save(kind, { challenge: data.challenge, label, rememberMe: formData.rememberMe, resendSeconds: data.resendSeconds }));
        setLoginCode('');
        setSuccess(data.message);
        setFormData(prev => ({ ...prev, password: '' }));
    };

    const clearCode = () => {
        setLoginCode('');
        setCodeAttempt(n => n + 1);
    };

    // Vaad: back to the login form, where the address is typed. A tenant's address is on the account; only one
    // that was typed here a moment ago (addEmail) can be corrected.
    const canChangeEmail = pending?.kind === 'vaad' || !!addEmail;
    const changeEmail = () => {
        const typed = addEmail;
        const label = pending.label;
        endCodeStep();
        if (typed) setAddEmail(typed);
        else setFormData(prev => ({ ...prev, email: prev.email || label }));
    };

    // Back to the first step
    const endCodeStep = () => {
        setAddEmail(null);
        pendingLogin.clear();
        setPending(null);
        setLoginCode('');
        setSuccess('');
        setError('');
    };

    const copyCode = async () => {
        setError('');
        try {
            await navigator.clipboard.writeText(codeToCopy);
            setCopied(true);
        } catch {
            setError('ההעתקה לא הצליחה. אפשר לזכור את הקוד ולהקליד אותו באפליקציה.');
        }
    };

    const resendCode = async () => {
        setError('');
        setSuccess('');
        setIsLoading(true);
        try {
            const data = await executeWithErrorHandling(() => (mode === 'tenant' ? resendTenantLoginCode : resendLoginCode)(pending.challenge));
            setLoginCode('');
            setSuccess(data.message);
            setPending(pendingLogin.resent(pending, data.resendSeconds));
        } catch (err) {
            if (err.restart) endCodeStep();
            if (err.message !== 'NETWORK_ERROR') setError(err.message);
        } finally {
            setIsLoading(false);
        }
    };

    // Typing or pasting the last digit signs in, without a click
    const changeCode = (code) => {
        setLoginCode(code);
        setError('');
        if (isFullOtp(code) && code !== loginCode) submitCode(code);
    };

    const submitCode = async (code) => {
        setError('');
        setSuccess('');
        if (!isFullOtp(code)) {
            setError('יש להזין קוד בן 6 ספרות.');
            return;
        }
        setIsLoading(true);
        if (mode === 'tenant') await signInTenant(() => loginTenantWithCode(pending.challenge, code));
        else await signIn(() => loginWithCode(pending.challenge, code));
    };

    const completeLogin = (user, selectedBuildingData) => {
        pendingLogin.announceDone(pending);

        const userData = {
            userId: user.userId,
            name: user.fullName,
            email: user.email,
            buildingId: selectedBuildingData.buildingId,
            buildingIds: user.buildings.map(b => b.buildingId),
            ismanager: selectedBuildingData.isManager,
            isvaad: selectedBuildingData.isVaad,
            istenant: selectedBuildingData.isTenant,
            currentBuilding: selectedBuildingData,
            profilePicture: user.profilePicture,
            profileImagePath: user.profileImagePath
        };

        // A vaad session replaces any tenant session in this browser
        tenantSession.clear();

        // Kept with the token (setToken above got the "remember me" choice)
        enhancedTokenManager.setUserData(userData);
        
        // Debug: Check storage after setting user data
        debugStorage.checkAllStorage();

        localStorage.removeItem('pendingVerification');
        localStorage.removeItem('tempUser');

        setIsLoggedIn(true);
        setUserData(userData);

        if (onLoginSuccess) {
            onLoginSuccess(user.fullName, user.email);
        }

        navigate('/app/dashboard');
    };

    const handleResendVerification = async () => {
        if (!resendEmail) {
            setError(t('emailNotAvailable'));
            return;
        }

        setIsResending(true);
        setError('');
        setResendSuccess('');

        try {
            const data = await executeWithErrorHandling(
                () => resendVerificationCode(resendEmail)
            );
            verificationResend.save(resendEmail, data.resendSeconds);
            setResendSuccess(data.message);
            setShowResendVerification(false);
            
            // Auto-navigate to verification page after successful email send
            setTimeout(() => {
                handleGoToVerification();
            }, 1500); // Give user time to see the success message
            
        } catch (error) {
            if (error.message !== 'NETWORK_ERROR') {
                setError(error.message || t('errorSendingVerificationCode'));
            }
        } finally {
            setIsResending(false);
        }
    };

    const handleGoToVerification = () => {
        // Store the email for verification page
        if (resendEmail) {
            localStorage.setItem('pendingVerification', JSON.stringify({ 
                email: resendEmail,
                fromLogin: true 
            }));
        }
        
        if (setCurrentPage) {
            // If we're in a single-page context (like LandingPage)
            setCurrentPage('verification');
        } else {
            // Navigate to register page which will show verification component
            navigate('/register', { 
                state: { 
                    showVerification: true, 
                    email: resendEmail 
                } 
            });
        }
    };

    const handleBackClick = () => {
        if (onBack) {
            onBack();
        } else if (setCurrentPage) {
            setCurrentPage('main');
        } else {
            navigate('/');
        }
    };

    const handleRegisterClick = (e) => {
        e.preventDefault();
        if (setCurrentPage) {
            setCurrentPage('registry');
        } else {
            navigate('/register');
        }
    };

    const handleForgotPasswordClick = (e) => {
        e.preventDefault();
        navigate('/forgot-password', {
            state: {
                email: formData.email || ''
            }
        });
    };

    // ---------------- Tenant (דייר) login ----------------
    const [mode, setMode] = useState(linkCode?.tenant || pending?.kind === 'tenant' || (!linkCode && !pending && (location.state?.tenantLogin || tenantSession.hasReturnPath())) ? 'tenant' : 'vaad'); // 'vaad' | 'tenant'
    const [tenantForm, setTenantForm] = useState(() => ({ phone: location.state?.tenantLogin?.phone || tenantSession.getRememberedPhone(), nationalId: '' }));
    const [tenantErrors, setTenantErrors] = useState({});

    const switchMode = (next) => {
        if (next === mode || isLoading) return;
        setMode(next);
        setError('');
        setSuccess('');
        setTenantErrors({});
        endCodeStep();
        setSubscriptionExpired(false);
        setShowResendVerification(false);
    };

    const handleTenantChange = (e) => {
        const { name, value } = e.target;
        const clean = name === 'nationalId'
            ? value.replace(/\D/g, '').slice(0, 9)
            : value.replace(/[^\d-]/g, '').slice(0, 12);
        setTenantForm(prev => ({ ...prev, [name]: clean }));
        if (tenantErrors[name]) setTenantErrors(prev => ({ ...prev, [name]: '' }));
        if (error) setError('');
    };

    const handleTenantSubmit = async (e) => {
        e.preventDefault();
        setError('');
        setSuccess('');

        const phoneDigits = tenantForm.phone.replace(/\D/g, '');
        const errs = {};
        if (!/^05\d{8}$/.test(phoneDigits)) errs.phone = 'יש להזין מספר נייד תקין (10 ספרות, מתחיל ב-05)';
        if (!isValidIsraeliId(tenantForm.nationalId)) errs.nationalId = 'מספר תעודת הזהות אינו תקין';
        setTenantErrors(errs);
        if (Object.keys(errs).length) return;

        setIsLoading(true);
        tenantSession.rememberPhone(phoneDigits, formData.rememberMe);
        await signInTenant(() => loginTenant({ phone: phoneDigits, nationalId: tenantForm.nationalId }));
    };

    const handleAddEmail = async (e) => {
        e.preventDefault();
        const email = addEmail.email.trim();
        if (!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email)) { // same rule as the server (InputRules.IsEmail)
            setError('יש להזין כתובת אימייל תקינה.');
            return;
        }
        setError('');
        setIsLoading(true);
        await signInTenant(() => addTenantEmail(addEmail.challenge, email));
    };

    const signInTenant = async (authenticate) => {
        try {
            const data = await authenticate();
            if (data.requiresEmail) {
                setAddEmail({ challenge: data.challenge, message: data.message, email: '' });
                return;
            }
            if (data.requiresCode) {
                startCodeStep('tenant', data, data.emailHint);
                return;
            }
            pendingLogin.clear();
            // A tenant session must never sit next to a vaad session in the same browser
            enhancedTokenManager.clearAuth();
            tenantSession.save(data.token, data.user, formData.rememberMe);
            pendingLogin.announceDone(pending);
            setTenantForm({ phone: '', nationalId: '' });
            navigate(tenantSession.takeReturnPath() || '/tenant', { replace: true });
        } catch (err) {
            if (err.restart) endCodeStep();
            else if (pending && err.message !== 'NETWORK_ERROR') clearCode();
            setTenantForm(prev => ({ ...prev, nationalId: '' }));
            setError(err.message === 'NETWORK_ERROR'
                ? 'אין חיבור לשרת. בדקו את החיבור לאינטרנט ונסו שוב.'
                : err.message);
        } finally {
            setIsLoading(false);
        }
    };

    const codeStep = !!pending && !pending.done; // the two-step verification screen
    const secondStep = codeStep || !!addEmail || !!codeToCopy;

    const inputClass = (hasError, padLeft = 'pl-3') =>
        `w-full pr-10 ${padLeft} py-3 rounded border bg-light-surface-container-lowest font-body text-body-md text-light-on-surface text-left placeholder:text-light-on-surface-variant focus:shadow-none focus:border-light-primary focus-visible:ring-2 focus-visible:ring-light-primary/30 disabled:opacity-60 ${hasError ? 'border-light-error' : 'border-light-outline-variant'}`;

    const Icon = ({ name, className = '' }) => (
        <span className={`material-symbols-outlined text-[18px] ${className}`} aria-hidden="true">{name}</span>
    );

    const FieldIcon = ({ name }) => (
        <Icon name={name} className="text-light-on-surface-variant absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
    );

    const Notice = ({ tone, icon, children }) => {
        const tones = {
            error: 'bg-light-error-container text-light-on-error-container border-light-error/30',
            success: 'bg-light-positive-soft text-light-on-positive-soft border-light-positive/20',
            warning: 'bg-[#FEF3C7] text-[#92400E] border-[#FCD34D]',
        };
        return (
            <div role={tone === 'error' ? 'alert' : 'status'} className={`flex items-start gap-2 px-3 py-2.5 rounded border font-body text-body-md ${tones[tone]}`}>
                <Icon name={icon} className="mt-0.5 shrink-0" />
                <div className="min-w-0 flex-1">{children}</div>
            </div>
        );
    };

    const tabClass = (active) =>
        `py-2 px-3 rounded font-label text-label-lg inline-flex items-center justify-center gap-1.5 transition-colors duration-150 ${active ? 'bg-light-primary text-light-on-primary' : 'text-light-on-surface-variant hover:text-light-on-surface'}`;

    const features = [
        { icon: 'account_balance_wallet', title: 'גבייה ושקיפות', text: 'מעקב תשלומים, יתרת קופה ודוחות בזמן אמת' },
        { icon: 'receipt_long', title: 'קבלות אוטומטיות', text: 'הפקה ושליחה ישירה לדיירים ב-WhatsApp ובמייל' },
        { icon: 'task_alt', title: 'משימות ותחזוקה', text: 'ניהול תקלות, ספקים ועדכונים שוטפים בבניין' },
    ];

    const brand = (light = false) => (
        <div className="flex items-center gap-3">
            <BrandIcon size={40} />
            <div className="flex flex-col">
                <span className={`font-headline text-title-lg ${light ? 'text-light-on-primary' : 'text-light-on-surface'}`}>וועד AI</span>
                <span className={`font-label text-label-md ${light ? 'text-light-inverse-on-surface' : 'text-light-on-surface-variant'}`}>ניהול ועד בית חכם</span>
            </div>
        </div>
    );

    return (
        <div className="tw min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-light-surface text-light-on-surface font-body" dir="rtl">
            {/* Mobile hero (design: vaad_8) */}
            <header className="lg:hidden relative overflow-hidden bg-light-inverse-surface px-5 pt-5 pb-10">
                <div className="absolute inset-0 opacity-[0.07] pointer-events-none" style={{ backgroundImage: 'linear-gradient(#fff 1px, transparent 1px), linear-gradient(90deg, #fff 1px, transparent 1px)', backgroundSize: '28px 28px' }} aria-hidden="true" />
                <div className="relative flex items-center justify-between">
                    {brand(true)}
                    {showBackButton && (
                        <button type="button" onClick={handleBackClick} disabled={isLoading} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-light-surface-container-lowest/10 text-light-on-primary font-label text-label-md border border-white/20">
                            <Icon name="arrow_forward" className="!text-[16px]" />
                            דף הבית
                        </button>
                    )}
                </div>
                <div className="relative mt-8">
                    <h1 className="font-display text-headline-lg text-light-on-primary">הבניין שלך, בשליטה מלאה.</h1>
                    <p className="mt-2 text-body-md text-light-inverse-on-surface">גבייה, קבלות ותקלות במקום אחד נקי וברור.</p>
                </div>
            </header>

            {/* Sign-in panel */}
            <main className="lg:col-span-5 min-w-0 bg-light-surface-container-lowest flex flex-col justify-between px-5 lg:px-8 py-6 lg:py-8 lg:border-l border-light-outline-variant -mt-5 lg:mt-0 rounded-t-xl lg:rounded-none relative">
                <div className="hidden lg:flex items-center justify-between">
                    {brand(false)}
                    {showBackButton && (
                        <button type="button" onClick={handleBackClick} disabled={isLoading} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-light-primary-soft text-light-on-primary-soft font-label text-label-md hover:bg-light-surface-container-high">
                            <Icon name="arrow_forward" className="!text-[16px]" />
                            חזרה לדף הבית
                        </button>
                    )}
                </div>

                <section className="w-full max-w-md mx-auto py-4 lg:py-8 flex flex-col gap-6">
                    <div className="flex flex-col gap-2">
                        <h2 className="font-headline text-headline-md lg:text-headline-lg text-light-on-surface">
                            {codeToCopy ? 'קוד האימות שלך' : codeStep ? 'אימות דו־שלבי' : addEmail ? 'הוספת כתובת אימייל' : (
                                <>
                                    <span className="hidden lg:inline">ברוכים הבאים לוועד AI</span>
                                    <span className="lg:hidden">כניסה למערכת</span>
                                </>
                            )}
                        </h2>
                        <p className="text-body-md lg:text-body-lg text-light-on-surface-variant">
                            {codeToCopy ? 'התחלת להיכנס מהאפליקציה או מדפדפן אחר? העתיקו את הקוד, חזרו לשם והדביקו אותו.' : codeStep ? (
                                <>
                                    {mode === 'vaad' ? 'הסיסמה אומתה.' : 'הטלפון ותעודת הזהות אומתו.'} להשלמת הכניסה, הזינו את הקוד בן 6 הספרות ששלחנו למייל.
                                </>
                            ) : addEmail
                                ? 'הטלפון ותעודת הזהות אומתו. חסרה רק כתובת אימייל, שאליה יישלח קוד האימות.'
                                : mode === 'vaad'
                                ? 'התחברו כדי לנהל תשלומים, הוצאות ומשימות בבניין בשקיפות מלאה.'
                                : 'דיירים מתחברים עם מספר הנייד ותעודת הזהות שנמסרו לוועד הבית.'}
                        </p>
                    </div>

                    {/* Role switch */}
                    {!secondStep && <div role="tablist" aria-label="סוג התחברות" className="grid grid-cols-2 gap-1 p-1 rounded-md bg-light-surface-container border border-light-outline-variant">
                        <button type="button" role="tab" id="tab-vaad" aria-controls="login-panel" aria-selected={mode === 'vaad'} onClick={() => switchMode('vaad')} className={tabClass(mode === 'vaad')}>
                            <Icon name="admin_panel_settings" />
                            <span>וועד</span>
                        </button>
                        <button type="button" role="tab" id="tab-tenant" aria-controls="login-panel" aria-selected={mode === 'tenant'} onClick={() => switchMode('tenant')} className={tabClass(mode === 'tenant')}>
                            <Icon name="person" />
                            <span>דייר</span>
                        </button>
                    </div>}

                    <div id="login-panel" {...(!secondStep && { role: 'tabpanel', 'aria-labelledby': mode === 'vaad' ? 'tab-vaad' : 'tab-tenant' })} className="flex flex-col gap-4">
                        {subscriptionExpired && mode === 'vaad' && (
                            <Notice tone="warning" icon="credit_card">
                                <p className="font-label text-label-lg">{t('trialExpiredMessageShort')}</p>
                                <p className="mt-0.5">{t('choosePaymentPlan')}</p>
                                <button type="button" onClick={handleGoToPayment} disabled={isLoading} className="mt-2 inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-light-primary text-light-on-primary font-label text-label-md">
                                    <Icon name="credit_card" className="!text-[16px]" />
                                    {t('goToPayment')}
                                </button>
                            </Notice>
                        )}
                        {error && !subscriptionExpired && !secondStep && <Notice tone="error" icon="error">{error}</Notice>}
                        {success && !codeStep && <Notice tone="success" icon="check_circle">{success}</Notice>}
                        {resendSuccess && <Notice tone="success" icon="check_circle">{resendSuccess}</Notice>}
                        {showResendVerification && mode === 'vaad' && (
                            <Notice tone="warning" icon="mark_email_unread">
                                <p className="font-label text-label-lg">{t('emailVerificationRequired2')}</p>
                                <p className="mt-0.5">{t('emailVerificationRequired')}</p>
                                <div className="mt-2 flex flex-wrap gap-2">
                                    <button type="button" onClick={handleResendVerification} disabled={isResending} aria-busy={isResending || undefined} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-light-primary text-light-on-primary font-label text-label-md disabled:opacity-90 disabled:cursor-wait">
                                        {isResending ? <Spinner size="sm" tone="onPrimary" decorative /> : <Icon name="refresh" className="!text-[16px]" />}
                                        {isResending ? 'שולח...' : 'שלח קוד אימות חדש'}
                                    </button>
                                    <button type="button" onClick={handleGoToVerification} disabled={isResending} className="inline-flex items-center px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface-container-lowest font-label text-label-md">
                                        מעבר לדף אימות
                                    </button>
                                </div>
                                <p className="mt-2 text-label-md" dir="auto">כתובת המייל: <span dir="ltr">{resendEmail}</span></p>
                            </Notice>
                        )}

                        {codeToCopy ? (
                            <div className="flex flex-col gap-5">
                                <p dir="ltr" className="py-4 rounded-md border border-light-primary bg-light-primary-soft text-center font-mono text-headline-lg tracking-[0.3em] text-light-on-surface tabular-nums select-all">{codeToCopy}</p>
                                <button type="button" onClick={copyCode} className="w-full py-3 px-6 rounded bg-light-primary text-light-on-primary font-label text-label-lg inline-flex items-center justify-center gap-2 hover:bg-light-primary-container transition-colors duration-150">
                                    <Icon name={copied ? 'check' : 'content_copy'} />
                                    <span>{copied ? 'הקוד הועתק' : 'העתקת הקוד'}</span>
                                </button>
                                {error && <p role="alert" className="text-label-md text-light-error">{error}</p>}
                                <div role="status">
                                    {copied && <Notice tone="success" icon="check_circle">עכשיו פתחו את האפליקציה מהאייקון במסך הבית והדביקו את הקוד בתיבות.</Notice>}
                                </div>
                                <p className="text-label-md text-light-on-surface-variant">הקוד תקף ל-5 דקות מרגע השליחה ולכניסה אחת. אין להעביר אותו לאף אחד.</p>
                                <button type="button" onClick={() => { setCodeToCopy(null); setError(''); }} className="self-start font-label text-label-md text-light-primary hover:underline">
                                    כניסה מחדש בדפדפן הזה
                                </button>
                            </div>
                        ) : pending?.done ? (
                            <div className="flex flex-col gap-4">
                                <Notice tone="success" icon="check_circle">
                                    <p className="font-label text-label-lg">נכנסת למערכת בטאב אחר</p>
                                    <p className="mt-0.5">אפשר להמשיך שם ולסגור את הטאב הזה.</p>
                                </Notice>
                                <button type="button" onClick={endCodeStep} className="self-start font-label text-label-md text-light-primary hover:underline">
                                    כניסה מחדש בטאב הזה
                                </button>
                            </div>
                        ) : pending ? (
                            <form onSubmit={(e) => { e.preventDefault(); submitCode(loginCode); }} className="flex flex-col gap-5" noValidate>
                                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 py-2 rounded-md bg-light-surface-container-low border border-light-outline-variant">
                                    <span className="inline-flex items-center gap-2 min-w-0">
                                        <Icon name="mail" className="text-light-primary shrink-0" />
                                        <span dir="ltr" className="font-mono text-mono-md text-light-on-surface break-all">{pending.label}</span>
                                    </span>
                                    {canChangeEmail
                                        ? (
                                            <button type="button" onClick={changeEmail} disabled={isLoading} className="min-h-[32px] font-label text-label-lg text-light-primary hover:underline disabled:opacity-50">
                                                החלפת מייל
                                            </button>
                                        )
                                        : <span className="text-label-md text-light-on-surface-variant">לשינוי הכתובת פנו לוועד הבית</span>}
                                </div>
                                <div className="flex flex-col gap-2">
                                    <OtpInput key={codeAttempt} id="login-code" value={loginCode} onChange={changeCode} disabled={isLoading} invalid={!!error} describedBy="login-code-feedback login-code-help" autoFocus />
                                    <p id="login-code-feedback" role={error ? 'alert' : 'status'} className={`min-h-[20px] flex items-center gap-1 font-label text-label-md ${error ? 'text-light-error' : 'text-light-primary'}`}>
                                        {(error || success) && <Icon name={error ? 'error' : 'check_circle'} className="!text-[16px] shrink-0" />}
                                        <span>{error || success}</span>
                                    </p>
                                    <div id="login-code-help" className="flex items-start gap-2 px-3 py-2.5 rounded border border-amber-300 bg-amber-50 text-body-md text-amber-900">
                                        <Icon name="mark_email_unread" className="mt-0.5 shrink-0" />
                                        <p className="min-w-0"><span className="font-label text-label-lg">הקוד לא הגיע?</span> בדקו בתיקיית הספאם / Junk. הקוד תקף ל-5 דקות.</p>
                                    </div>
                                </div>

                                <label className="inline-flex items-center gap-2 cursor-pointer select-none w-fit">
                                    <input type="checkbox" name="rememberMe" checked={formData.rememberMe} onChange={handleChange} disabled={isLoading} className="w-4 h-4 accent-[#4F46E5]" />
                                    <span className="text-body-md">זכור אותי במכשיר זה</span>
                                </label>

                                <button type="submit" disabled={isLoading} aria-busy={isLoading || undefined} className="w-full py-3 px-6 rounded bg-light-primary text-light-on-primary font-label text-label-lg inline-flex items-center justify-center gap-2 hover:bg-light-primary-container transition-colors duration-150 disabled:opacity-90 disabled:cursor-wait">
                                    {isLoading && <Spinner size="sm" tone="onPrimary" decorative />}
                                    <span>{isLoading ? 'רק רגע...' : 'אימות וכניסה'}</span>
                                    {!isLoading && <Icon name="arrow_back" />}
                                </button>

                                <div className="flex items-center justify-between gap-2 flex-wrap font-label text-label-md">
                                    <button type="button" onClick={endCodeStep} disabled={isLoading} className="text-light-primary hover:underline">
                                        חזרה למסך הכניסה
                                    </button>
                                    <button type="button" onClick={resendCode} disabled={isLoading || resendIn > 0} className="text-light-primary hover:underline disabled:text-light-on-surface-variant disabled:no-underline tabular-nums">
                                        {resendIn > 0 ? `שליחה חוזרת בעוד ${formatCountdown(resendIn)}` : 'שליחה חוזרת של הקוד'}
                                    </button>
                                </div>
                            </form>
                        ) : addEmail ? (
                            <form onSubmit={handleAddEmail} className="flex flex-col gap-5" noValidate>
                                <Notice tone="warning" icon="mail">
                                    <p className="font-label text-label-lg">{addEmail.message}</p>
                                    <p className="mt-0.5">אפשר להזין כאן כתובת, או לפנות לוועד הבית שיוסיף אותה.</p>
                                </Notice>
                                <div className="flex flex-col gap-1.5">
                                    <label htmlFor="tenant-email" className="font-label text-label-lg text-light-on-surface">כתובת אימייל</label>
                                    <div className="relative">
                                        <FieldIcon name="mail" />
                                        <input type="email" id="tenant-email" name="email" dir="ltr" inputMode="email" autoComplete="email" maxLength={255} className={inputClass(!!error)} placeholder="name@example.com" value={addEmail.email} onChange={(e) => { const { value } = e.target; setAddEmail(prev => ({ ...prev, email: value })); setError(''); }} disabled={isLoading} aria-invalid={!!error} aria-describedby={error ? 'tenant-email-error' : 'tenant-email-help'} autoFocus required />
                                    </div>
                                    {error
                                        ? <p id="tenant-email-error" role="alert" className="text-label-md text-light-error">{error}</p>
                                        : <p id="tenant-email-help" className="text-label-md text-light-on-surface-variant">הכתובת תישמר בחשבון אחרי הזנת הקוד שיישלח אליה, ותשמש גם לכניסות הבאות.</p>}
                                </div>
                                <button type="submit" disabled={isLoading} aria-busy={isLoading || undefined} className="w-full py-3 px-6 rounded bg-light-primary text-light-on-primary font-label text-label-lg inline-flex items-center justify-center gap-2 hover:bg-light-primary-container transition-colors duration-150 disabled:opacity-90 disabled:cursor-wait">
                                    {isLoading && <Spinner size="sm" tone="onPrimary" decorative />}
                                    <span>{isLoading ? 'רק רגע...' : 'שמור ושלח קוד'}</span>
                                    {!isLoading && <Icon name="arrow_back" />}
                                </button>
                                <button type="button" onClick={endCodeStep} disabled={isLoading} className="self-start font-label text-label-md text-light-primary hover:underline">
                                    חזרה למסך הכניסה
                                </button>
                            </form>
                        ) : mode === 'vaad' ? (
                            <form onSubmit={handleSubmit} className="flex flex-col gap-5" noValidate>
                                <div className="flex flex-col gap-1.5">
                                    <label htmlFor="email" className="font-label text-label-lg text-light-on-surface">דואר אלקטרוני</label>
                                    <div className="relative">
                                        <FieldIcon name="mail" />
                                        <input type="email" id="email" name="email" dir="ltr" className={inputClass(false)} placeholder="name@example.com" value={formData.email} onChange={handleChange} disabled={isLoading} autoComplete="email" required />
                                    </div>
                                </div>

                                <div className="flex flex-col gap-1.5">
                                    <div className="flex items-center justify-between">
                                        <label htmlFor="password" className="font-label text-label-lg text-light-on-surface">סיסמה</label>
                                        <button type="button" onClick={handleForgotPasswordClick} disabled={isLoading} className="font-label text-label-md text-light-primary hover:underline">
                                            שכחת סיסמה?
                                        </button>
                                    </div>
                                    <div className="relative">
                                        <FieldIcon name="lock" />
                                        <input type={showPassword ? 'text' : 'password'} id="password" name="password" dir="ltr" className={`${inputClass(false, 'pl-12')} font-mono`} placeholder="••••••••" value={formData.password} onChange={handleChange} disabled={isLoading} autoComplete="current-password" required />
                                        <button type="button" onClick={() => setShowPassword(v => !v)} disabled={isLoading} aria-label={showPassword ? 'הסתר סיסמה' : 'הצג סיסמה'} aria-pressed={showPassword} className="absolute left-2 top-1/2 -translate-y-1/2 inline-flex items-center justify-center w-8 h-8 rounded text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-primary">
                                            <Icon name={showPassword ? 'visibility_off' : 'visibility'} />
                                        </button>
                                    </div>
                                </div>

                                <label className="inline-flex items-center gap-2 cursor-pointer select-none w-fit">
                                    <input type="checkbox" id="rememberMe" name="rememberMe" checked={formData.rememberMe} onChange={handleChange} disabled={isLoading} className="w-4 h-4 accent-[#4F46E5]" />
                                    <span className="text-body-md">זכור אותי במכשיר זה</span>
                                </label>

                                <p id="login-code-note" className="flex items-start gap-2 px-3 py-2.5 rounded border border-light-primary/20 bg-light-primary-soft text-light-on-primary-soft text-body-md">
                                    <Icon name="mark_email_read" className="mt-0.5 shrink-0" />
                                    <span>לאחר הזנת האימייל והסיסמה יישלח לאימייל שלך קוד אימות בן 6 ספרות.</span>
                                </p>

                                <button type="submit" aria-describedby="login-code-note" disabled={isLoading} aria-busy={isLoading || undefined} className="w-full py-3 px-6 rounded bg-light-primary text-light-on-primary font-label text-label-lg inline-flex items-center justify-center gap-2 hover:bg-light-primary-container transition-colors duration-150 disabled:opacity-70 disabled:cursor-wait [&[aria-busy=true]:disabled]:opacity-90">
                                    {isLoading ? (
                                        <>
                                            <Spinner size="sm" tone="onPrimary" decorative />
                                            <span>{t('loggingIn')}</span>
                                        </>
                                    ) : (
                                        <>
                                            <span>המשך לאימות קוד במייל</span>
                                            <Icon name="arrow_back" />
                                        </>
                                    )}
                                </button>
                            </form>
                        ) : (
                            <form onSubmit={handleTenantSubmit} className="flex flex-col gap-5" noValidate autoComplete="off">
                                <div className="flex flex-col gap-1.5">
                                    <label htmlFor="tenant-phone" className="font-label text-label-lg text-light-on-surface">מספר טלפון נייד</label>
                                    <div className="relative">
                                        <FieldIcon name="phone_iphone" />
                                        <input type="tel" id="tenant-phone" name="phone" required dir="ltr" inputMode="tel" autoComplete="tel" className={`${inputClass(!!tenantErrors.phone)} font-mono tabular-nums`} placeholder="050-0000000" value={tenantForm.phone} onChange={handleTenantChange} disabled={isLoading} aria-invalid={!!tenantErrors.phone} aria-describedby={tenantErrors.phone ? 'tenant-phone-error' : undefined} />
                                    </div>
                                    {tenantErrors.phone && <p id="tenant-phone-error" className="text-label-md text-light-error">{tenantErrors.phone}</p>}
                                </div>

                                <div className="flex flex-col gap-1.5">
                                    <label htmlFor="tenant-id" className="font-label text-label-lg text-light-on-surface">תעודת זהות</label>
                                    <div className="relative">
                                        <FieldIcon name="badge" />
                                        <input type="text" id="tenant-id" name="nationalId" required data-required-message="שדה חובה — יש להזין תעודת זהות" dir="ltr" inputMode="numeric" autoComplete="off" maxLength={9} className={`${inputClass(!!tenantErrors.nationalId)} font-mono tabular-nums`} placeholder="012345678" value={tenantForm.nationalId} onChange={handleTenantChange} disabled={isLoading} aria-invalid={!!tenantErrors.nationalId} aria-describedby={tenantErrors.nationalId ? 'tenant-id-error' : 'tenant-id-help'} />
                                    </div>
                                    {tenantErrors.nationalId
                                        ? <p id="tenant-id-error" className="text-label-md text-light-error">{tenantErrors.nationalId}</p>
                                        : <p id="tenant-id-help" className="text-label-md text-light-on-surface-variant">נבדקת מול השרת בלבד ואינה נשמרת במכשיר.</p>}
                                </div>

                                <label className="inline-flex items-center gap-2 cursor-pointer select-none w-fit">
                                    <input type="checkbox" name="rememberMe" checked={formData.rememberMe} onChange={handleChange} disabled={isLoading} className="w-4 h-4 accent-[#4F46E5]" />
                                    <span className="text-body-md">זכור אותי במכשיר זה</span>
                                </label>

                                <p id="tenant-code-note" className="flex items-start gap-2 px-3 py-2.5 rounded border border-light-primary/20 bg-light-primary-soft text-light-on-primary-soft text-body-md">
                                    <Icon name="mark_email_read" className="mt-0.5 shrink-0" />
                                    <span>לפני הכניסה המערכת בודקת אם קיימת כתובת אימייל בחשבון שלך, כדי לשלוח אליה קוד אימות בן 6 ספרות.</span>
                                </p>

                                <button type="submit" aria-describedby="tenant-code-note" disabled={isLoading} aria-busy={isLoading || undefined} className="w-full py-3 px-6 rounded bg-light-primary text-light-on-primary font-label text-label-lg inline-flex items-center justify-center gap-2 hover:bg-light-primary-container transition-colors duration-150 disabled:opacity-70 disabled:cursor-wait [&[aria-busy=true]:disabled]:opacity-90">
                                    {isLoading ? (
                                        <>
                                            <Spinner size="sm" tone="onPrimary" decorative />
                                            <span>מאמת פרטים...</span>
                                        </>
                                    ) : (
                                        <>
                                            <span>כניסה לפורטל הדיירים</span>
                                            <Icon name="arrow_back" />
                                        </>
                                    )}
                                </button>
                            </form>
                        )}
                    </div>

                    {!secondStep && <div className="pt-4 border-t border-light-outline-variant flex items-center justify-center gap-1.5 flex-wrap text-center">
                        {mode === 'vaad' ? (
                            <>
                                <span className="text-body-md text-light-on-surface-variant">אין לך עדיין חשבון ועד?</span>
                                <button type="button" onClick={handleRegisterClick} disabled={isLoading} className="font-label text-label-lg text-light-primary hover:underline">
                                    הצטרפות והרשמה
                                </button>
                            </>
                        ) : (
                            <span className="text-body-md text-light-on-surface-variant">אין לך גישה? פנו לוועד הבית כדי לעדכן את הפרטים שלכם.</span>
                        )}
                    </div>}
                </section>

                <footer className="flex items-center justify-between gap-3 text-light-on-surface-variant pt-4 border-t border-light-outline-variant text-label-md">
                    <span>© {new Date().getFullYear()} וועד AI — ניהול ועד בית</span>
                    <span className="inline-flex items-center gap-1 text-light-primary">
                        <Icon name="lock" className="!text-[14px]" />
                        חיבור מאובטח
                    </span>
                </footer>
            </main>

            {/* Desktop showcase (design: vaad_7) */}
            <aside className="hidden lg:flex lg:col-span-7 min-w-0 lg:sticky lg:top-0 lg:h-screen self-start relative bg-light-inverse-surface overflow-hidden flex-col justify-between p-8" aria-hidden="true">
                <AuthBackdrop />
                <div className="relative flex items-center justify-between">
                    <div className="px-4 py-2 rounded-full bg-light-surface-container-lowest text-light-on-surface inline-flex items-center gap-2 border border-light-outline-variant">
                        <Icon name="domain" className="text-light-primary" />
                        <span className="font-label text-label-md">פלטפורמה לניהול ועדי בתים • ריבוי בניינים</span>
                    </div>
                    <div className="px-3 py-1 rounded-full bg-light-primary text-light-on-primary inline-flex items-center gap-1">
                        <Icon name="verified_user" className="!text-[16px]" />
                        <span className="font-label text-label-md">מאובטח ושקוף</span>
                    </div>
                </div>

                <div className="relative max-w-xl flex flex-col gap-6 my-auto py-8">
                    <h2 className="font-display text-display-lg text-light-on-primary">הבניין שלך, בשליטה מלאה.</h2>
                    <p className="text-body-lg text-light-inverse-on-surface">
                        מעקב גבייה בזמן אמת, הפקת קבלות אוטומטית בוואטסאפ ובמייל, וניהול הוצאות ותקלות מול הדיירים — הכל בממשק אחד נקי וברור.
                    </p>
                    <div className="grid grid-cols-3 gap-4 pt-2">
                        {features.map(f => (
                            <div key={f.title} className="p-4 rounded-md bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-1">
                                <Icon name={f.icon} className="!text-[22px] text-light-primary" />
                                <span className="font-headline text-title-md text-light-on-surface">{f.title}</span>
                                <span className="text-body-md text-light-on-surface-variant">{f.text}</span>
                            </div>
                        ))}
                    </div>
                </div>

                <div className="relative p-4 rounded-md bg-light-surface-container-lowest border border-light-outline-variant flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-full bg-light-primary-soft text-light-on-primary-soft flex items-center justify-center shrink-0">
                            <Icon name="admin_panel_settings" className="!text-[20px]" />
                        </div>
                        <div className="flex flex-col">
                            <span className="font-label text-label-lg text-light-on-surface">גישה מאובטחת לפי בניין ותפקיד</span>
                            <span className="text-body-md text-light-on-surface-variant">מנהלי ועד ודיירים מתחברים ישירות לבניין שלהם</span>
                        </div>
                    </div>
                    <span className="px-3 py-1 rounded-full bg-light-primary-soft text-light-on-primary-soft font-label text-label-md shrink-0">הפרדת הרשאות מלאה</span>
                </div>
            </aside>
        </div>
    );
}
