import React, { useState, useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { verifyEmail, resendVerificationCode, resendVerificationForReset, completeRegistration } from '../../Fetch/fetchUser';
import AuthShell, { AuthIcon, AuthNotice, AuthHero, AuthPrimaryButton, SpamSteps, authInputClass } from '../../components/auth/AuthShell';
import Spinner from '../../components/ui/Spinner';
import OtpInput, { formatCountdown, isFullOtp, useSecondsUntil } from '../../components/ui/OtpInput';
import { apiError } from '../../utils/apiError';
import { isValidEmail } from '../../utils/formValidation';
import { verificationResend } from '../../utils/verificationResend';

const errorText = (error, fallback) => error.message === 'NETWORK_ERROR' || error.name === 'TypeError'
    ? 'אין חיבור לשרת. בדוק את החיבור לאינטרנט ונסה שוב.'
    : error.message || fallback;

export default function EmailVerification({ 
    email: propEmail, 
    onVerificationComplete, 
    onBack, 
    setCurrentPage,
    onChangeEmail, // async (newEmail): sends the e-mail to another address. Without it "עדכן" goes back to the form
    fromForgotPassword: propFromForgotPassword = false  // הוספתי prop חדש
}) {
    const [code, setCode] = useState('');
    const [codeAttempt, setCodeAttempt] = useState(0); // a new attempt starts over at the first box
    const [error, setError] = useState('');
    const [success, setSuccess] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const [isResending, setIsResending] = useState(false);
    const [isCompleting, setIsCompleting] = useState(false);
    // The code was accepted (it is single-use) but the account was not created yet: a retry only repeats that part
    const [codeAccepted, setCodeAccepted] = useState(false);
    
    const navigate = useNavigate();
    const location = useLocation();

    // The address the parent holds comes first: it changes when the user corrects it here
    const email = propEmail || location.state?.email;
    const fromForgotPassword = location.state?.fromForgotPassword || propFromForgotPassword;  // שימוש גם ב-prop
    const returnTo = location.state?.returnTo;

    // The wait starts with the first e-mail, which was sent before this screen opened
    const [resendAt, setResendAt] = useState(() => verificationResend.read(email));
    useEffect(() => { setResendAt(verificationResend.read(email)); }, [email]);
    const resendIn = useSecondsUntil(resendAt);
    const sending = useRef(false); // a double click arrives before the button is rendered disabled

    // Correcting the address in place: null when not editing
    const [newEmail, setNewEmail] = useState(null);
    const [emailError, setEmailError] = useState('');

    const clearCode = () => {
        setCode('');
        setCodeAttempt(n => n + 1);
    };

    // Typing or pasting the last digit verifies, without a click
    const changeCode = (value) => {
        setCode(value);
        setError('');
        if (isFullOtp(value) && value !== code) handleVerification(value);
    };

    const finishRegistration = async () => {
        setIsCompleting(true);
        setError('');
        try {
            const result = await completeRegistration(email);
            setSuccess('ההרשמה הושלמה בהצלחה! מעביר אותך לדף ההתחברות...');

            setTimeout(() => {
                if (onVerificationComplete) {
                    onVerificationComplete(result);
                } else {
                    localStorage.removeItem('pendingVerification');
                    goToLogin();
                }
            }, 2000);
        } catch (error) {
            setError(errorText(error, 'שגיאה בהשלמת ההרשמה. אנא נסה שוב.'));
            setIsCompleting(false); // on success the button stays busy until the redirect
        }
    };

    const handleVerification = async (verificationCode = null) => {
        if (codeAccepted) {
            await finishRegistration();
            return;
        }

        const codeToVerify = verificationCode || code;

        if (!isFullOtp(codeToVerify)) {
            setError('אנא הזן קוד בן 6 ספרות');
            return;
        }

        setIsLoading(true);
        setError('');

        try {
            // If coming from forgot password, use special email verification endpoint
            if (fromForgotPassword) {
                
                // Use special endpoint for email verification from forgot password
                const response = await fetch(`${process.env.REACT_APP_API_URL || 'https://localhost:7204'}/api/auth/verify-email-for-reset`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                    },
                    body: JSON.stringify({
                        email: email,
                        code: codeToVerify
                    }),
                });

                if (!response.ok) throw await apiError(response, 'אימות נכשל. אנא נסה שוב.');

                setSuccess('האימות הושלם בהצלחה!');
                
                setTimeout(() => {
                    if (onVerificationComplete) {
                        // Use the provided callback function
                        onVerificationComplete();
                    } else if (returnTo === 'forgot-password') {
                        // Go back to forgot password with success message
                        navigate('/forgot-password', {
                            state: { 
                                email: email,
                                message: 'כתובת המייל אומתה בהצלחה! כעת תוכל לאפס את הסיסמה.'
                            }
                        });
                    } else {
                        // Fallback - go back to forgot password
                        navigate('/forgot-password', {
                            state: { 
                                email: email,
                                message: 'כתובת המייל אומתה בהצלחה! כעת תוכל לאפס את הסיסמה.'
                            }
                        });
                    }
                }, 2000);
            } else {
                // Normal email verification - use regular verifyEmail
                const verificationResult = await verifyEmail(email, codeToVerify);
                
                // A new registration still has to be completed (nothing exists before that). The server knows which it is.
                if (verificationResult.pendingRegistration) {
                    setCodeAccepted(true);
                    await finishRegistration();
                } else {
                    // This is an existing user just verifying email - skip complete registration
                    setSuccess('האימות הושלם בהצלחה! מעביר אותך לדף ההתחברות...');
                    localStorage.setItem('registrationSuccess', 'כתובת המייל אומתה בהצלחה!');
                    
                    // Clear the pending verification data
                    localStorage.removeItem('pendingVerification');
                    
                    setTimeout(() => {
                        if (onVerificationComplete) {
                            onVerificationComplete(verificationResult);
                        } else {
                            setCurrentPage ? setCurrentPage('login') : navigate('/login');
                        }
                    }, 2000);
                }
            }

        } catch (error) {
            setError(errorText(error, 'אימות נכשל. אנא נסה שוב.'));
            clearCode();
        } finally {
            setIsLoading(false);
        }
    };

    const handleResendCode = async () => {
        if (sending.current || resendIn > 0) return;
        sending.current = true;
        setIsResending(true);
        setError('');
        setSuccess('');

        try {
            const data = await (fromForgotPassword ? resendVerificationForReset : resendVerificationCode)(email);
            setResendAt(verificationResend.save(email, data.resendSeconds));
            setSuccess(data.message);
            if (data.sent !== false) { // false: too early, the last code is still the good one
                setCodeAccepted(false);
                clearCode();
            }
        } catch (error) {
            setError(errorText(error, 'שגיאה בשליחת מייל חדש'));
        } finally {
            sending.current = false;
            setIsResending(false);
        }
    };

    const startEmailEdit = () => {
        if (!onChangeEmail) {
            handleGoBack();
            return;
        }
        setNewEmail(email);
        setEmailError('');
    };

    const saveEmail = async (e) => {
        e.preventDefault();
        if (sending.current) return;
        const next = newEmail.trim();
        if (!isValidEmail(next)) {
            setEmailError('יש להזין כתובת מייל תקינה');
            return;
        }
        if (next.toLowerCase() === email.toLowerCase()) {
            setNewEmail(null);
            return;
        }
        sending.current = true;
        setIsResending(true);
        setEmailError('');
        try {
            await onChangeEmail(next);
            setNewEmail(null);
            setCodeAccepted(false);
            clearCode();
            setError('');
            setSuccess('הכתובת עודכנה, ומייל אימות חדש נשלח אליה.');
        } catch (error) {
            setEmailError(errorText(error, 'עדכון הכתובת נכשל. אנא נסה שוב.'));
        } finally {
            sending.current = false;
            setIsResending(false);
        }
    };

    const handleGoBack = () => {
        if (fromForgotPassword && onBack) {
            // Use provided onBack function for ForgotPassword
            onBack();
        } else if (fromForgotPassword) {
            // Fallback for ForgotPassword - go back to forgot password
            navigate('/forgot-password', {
                state: { email: email }
            });
        } else if (onBack) {
            // Use provided onBack function
            onBack();
        } else {
            // Default navigation
            navigate(-1);
        }
    };

    const busy = isLoading || isCompleting;
    const codeIncomplete = !isFullOtp(code);

    const goToLogin = () => {
        if (setCurrentPage) setCurrentPage('login');
        else navigate('/', { state: { view: 'login' } });
    };

    const shellProps = fromForgotPassword
        ? {
            chip: 'שחזור גישה • אימות מייל',
            mobileSubtitle: 'אימות מייל',
            showcase: {
                chip: 'שחזור חשבון מאובטח',
                title: 'חזרה מהירה לניהול הבניין שלך.',
                text: 'לפני איפוס הסיסמה נוודא שכתובת המייל שייכת לך — כדי שרק בעלי הרשאה יגיעו לנתוני הבניין.',
                features: [
                    { icon: 'timer', label: 'קוד תקף ל-15 דק׳' },
                    { icon: 'encrypted', label: 'הצפנה מלאה' },
                    { icon: 'support_agent', label: 'תמיכה זמינה' },
                ],
            },
        }
        : {
            chip: 'שלב 2 מתוך 2 • אימות מייל',
            mobileSubtitle: 'אימות מייל',
            showcase: {
                chip: 'אבטחת חשבון דו-שלבית',
                title: 'כמעט שם — הבניין שלך מוכן לניהול.',
                text: 'אימות כתובת המייל מבטיח שרק חברי הוועד המורשים יוכלו לגשת לנתוני הדיירים, קבלות התשלום ודוחות הבנק.',
                features: [
                    { icon: 'lock', label: 'גישה מאובטחת' },
                    { icon: 'notifications_active', label: 'התראות בזמן אמת' },
                    { icon: 'bolt', label: 'כניסה מיידית' },
                ],
            },
        };

    // Show error if no email is provided
    if (!email) {
        return (
            <AuthShell {...shellProps} topAction={{ label: 'חזרה למסך הכניסה', mobileLabel: 'חזרה לכניסה', onClick: goToLogin }}>
                <AuthHero icon="mail_lock" title="אימות כתובת מייל" />
                <AuthNotice tone="error" icon="error">כתובת מייל לא נמצאה. אנא חזור לדף הקודם.</AuthNotice>
                <button type="button" onClick={goToLogin} className="w-full py-gutter-md px-gutter-xl rounded bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container">
                    חזרה לדף ההתחברות
                </button>
            </AuthShell>
        );
    }

    return (
        <AuthShell {...shellProps} topAction={{ label: 'חזרה למסך הכניסה', mobileLabel: 'חזרה לכניסה', onClick: goToLogin }}>
            <div className="flex flex-col gap-gutter-md">
                <AuthHero
                    icon="mark_email_read"
                    title={fromForgotPassword ? 'אימות כתובת מייל לאיפוס סיסמה' : 'בדקו את תיבת המייל שלכם'}
                    text="שלחנו מייל אימות עם קוד בן 6 ספרות לכתובת:"
                />
                {newEmail === null ? (
                    <div className="flex flex-wrap items-center justify-between gap-x-gutter-md gap-y-gutter-xs px-gutter-md py-gutter-sm rounded-md bg-light-surface-container-low border border-light-outline-variant">
                        <div className="flex items-center gap-gutter-sm min-w-0">
                            <AuthIcon name="mail" className="text-light-primary shrink-0" />
                            <span className="font-mono text-mono-md text-light-on-surface break-all" dir="ltr">{email}</span>
                        </div>
                        <button type="button" onClick={startEmailEdit} disabled={busy || isResending} className="min-h-[32px] font-body text-body-md text-light-on-surface-variant shrink-0 disabled:opacity-50">
                            טעות במייל? <span className="font-label text-label-lg text-light-primary underline underline-offset-2">עדכן</span>
                        </button>
                    </div>
                ) : (
                    <form onSubmit={saveEmail} noValidate className="flex flex-col gap-gutter-sm p-gutter-md rounded-md bg-light-surface-container-low border border-light-primary">
                        <label htmlFor="new-email" className="font-label text-label-lg text-light-on-surface">כתובת המייל הנכונה</label>
                        <input
                            type="email"
                            id="new-email"
                            dir="ltr"
                            inputMode="email"
                            autoComplete="email"
                            maxLength={255}
                            autoFocus
                            value={newEmail}
                            onChange={(e) => { setNewEmail(e.target.value); setEmailError(''); }}
                            onKeyDown={(e) => { if (e.key === 'Escape') setNewEmail(null); }}
                            disabled={isResending}
                            aria-invalid={!!emailError}
                            aria-describedby={emailError ? 'new-email-error' : undefined}
                            className={`${authInputClass(!!emailError, { icon: false })} text-left`}
                        />
                        {emailError && <p id="new-email-error" role="alert" className="font-label text-label-md text-light-error">{emailError}</p>}
                        <div className="flex items-center gap-gutter-sm">
                            <button type="submit" disabled={isResending} aria-busy={isResending || undefined} className="min-h-[40px] px-gutter-lg rounded bg-light-primary text-light-on-primary font-label text-label-lg inline-flex items-center gap-gutter-sm hover:bg-light-primary-container disabled:opacity-90 disabled:cursor-wait">
                                {isResending && <Spinner size="sm" tone="onPrimary" decorative />}
                                {isResending ? 'שולח...' : 'עדכן ושלח'}
                            </button>
                            <button type="button" onClick={() => setNewEmail(null)} disabled={isResending} className="min-h-[40px] px-gutter-md rounded font-label text-label-lg text-light-on-surface-variant hover:bg-light-surface-container">
                                ביטול
                            </button>
                        </div>
                    </form>
                )}
            </div>

            <form
                noValidate
                className="flex flex-col gap-gutter-lg"
                onSubmit={(e) => { e.preventDefault(); if (!busy && (codeAccepted || !codeIncomplete)) handleVerification(); }}
            >
                <div className="flex flex-col gap-gutter-sm">
                    <label htmlFor="verification-code" className="font-label text-label-lg text-light-on-surface">הזינו את הקוד מהמייל</label>
                    <OtpInput key={codeAttempt} id="verification-code" value={code} onChange={changeCode} disabled={busy || codeAccepted} invalid={!!error} describedBy="verification-code-help" autoFocus={newEmail === null} />
                    <p id="verification-code-help" className="font-body text-body-md text-light-on-surface-variant">
                        הקוד תקף ל-15 דקות, ואפשר להדביק אותו ישירות מהמייל.
                        {fromForgotPassword && ' לאחר האימות תוכל לאפס את הסיסמה.'}
                    </p>
                </div>

                {error && <AuthNotice tone="error" icon="error">{error}</AuthNotice>}
                {success && <AuthNotice tone="success" icon="verified" title={success} />}

                <AuthPrimaryButton
                    icon="check_circle"
                    loading={busy}
                    loadingText={isCompleting && !fromForgotPassword ? 'משלים רישום...' : 'מאמת קוד...'}
                    disabled={busy || (codeIncomplete && !codeAccepted)}
                >
                    {codeAccepted ? 'השלם את ההרשמה' : fromForgotPassword ? 'אמת והמשך' : 'אמת והמשך למערכת'}
                </AuthPrimaryButton>
            </form>

            <SpamSteps />

            <button
                type="button"
                onClick={handleResendCode}
                disabled={resendIn > 0 || isResending || busy || newEmail !== null}
                aria-busy={isResending || undefined}
                className="w-full min-h-[44px] px-gutter-lg rounded border border-light-primary bg-light-surface-container-lowest text-light-primary font-label text-label-lg inline-flex items-center justify-center gap-gutter-sm hover:bg-light-primary-soft disabled:border-light-outline-variant disabled:bg-light-surface-container-low disabled:text-light-on-surface-variant [&[aria-busy=true]:disabled]:cursor-wait"
            >
                {isResending ? <Spinner size="sm" decorative /> : <AuthIcon name={resendIn > 0 ? 'schedule' : 'refresh'} />}
                <span>{isResending ? 'שולח...' : 'שלחו לי מייל אימות חדש'}</span>
                {resendIn > 0 && !isResending && <span dir="ltr" className="font-mono tabular-nums">{formatCountdown(resendIn)}</span>}
            </button>
        </AuthShell>
    );
}
