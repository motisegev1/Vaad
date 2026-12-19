import React, { useState, useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { verifyEmail, resendVerificationCode, completeRegistration } from '../../Fetch/fetchUser';
import AuthShell, { AuthIcon, AuthNotice, AuthHero, AuthPrimaryButton } from '../../components/auth/AuthShell';
import Spinner from '../../components/ui/Spinner';

export default function EmailVerification({ 
    email: propEmail, 
    onVerificationComplete, 
    onBack, 
    setCurrentPage,
    fromForgotPassword: propFromForgotPassword = false  // הוספתי prop חדש
}) {
    const [code, setCode] = useState(['', '', '', '', '', '']);
    const [error, setError] = useState('');
    const [success, setSuccess] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const [isResending, setIsResending] = useState(false);
    const [timeLeft, setTimeLeft] = useState(0);
    const [isCompleting, setIsCompleting] = useState(false);
    
    const inputRefs = useRef([]);
    const navigate = useNavigate();
    const location = useLocation();

    // Get email and other data from navigation state or props
    const email = location.state?.email || propEmail;
    const fromForgotPassword = location.state?.fromForgotPassword || propFromForgotPassword;  // שימוש גם ב-prop
    const returnTo = location.state?.returnTo;

    // Timer for resend button
    useEffect(() => {
        let timer;
        if (timeLeft > 0) {
            timer = setTimeout(() => setTimeLeft(timeLeft - 1), 1000);
        }
        return () => clearTimeout(timer);
    }, [timeLeft]);

    // Initialize refs
    useEffect(() => {
        inputRefs.current = inputRefs.current.slice(0, 6);
    }, []);

    const handleCodeChange = (index, value) => {
        // Only allow digits
        if (!/^\d*$/.test(value)) return;

        const newCode = [...code];
        newCode[index] = value;
        setCode(newCode);
        setError('');

        // Auto-focus next input
        if (value && index < 5) {
            inputRefs.current[index + 1]?.focus();
        }

        // Auto-submit when all 6 digits are entered
        if (newCode.every(digit => digit !== '') && newCode.join('').length === 6) {
            handleVerification(newCode.join(''));
        }
    };

    const handleKeyDown = (index, e) => {
        if (e.key === 'Backspace' && !code[index] && index > 0) {
            inputRefs.current[index - 1]?.focus();
        }
    };

    const handlePaste = (e) => {
        e.preventDefault();
        const pastedData = e.clipboardData.getData('text/plain');
        const digits = pastedData.replace(/\D/g, '').slice(0, 6);
        
        if (digits.length > 0) {
            const newCode = [...code];
            for (let i = 0; i < digits.length && i < 6; i++) {
                newCode[i] = digits[i];
            }
            setCode(newCode);
            
            // Focus appropriate input
            const nextEmptyIndex = newCode.findIndex(digit => digit === '');
            if (nextEmptyIndex !== -1) {
                inputRefs.current[nextEmptyIndex]?.focus();
            } else {
                inputRefs.current[5]?.focus();
                if (newCode.every(digit => digit !== '')) {
                    handleVerification(newCode.join(''));
                }
            }
        }
    };

    const handleVerification = async (verificationCode = null) => {
        const codeToVerify = verificationCode || code.join('');
        
        if (codeToVerify.length !== 6) {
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

                if (!response.ok) {
                    const errorData = await response.json();
                    throw new Error(errorData.message || 'אימות נכשל');
                }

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
                
                // Check if this is a new registration that needs completion
                // or an existing user just verifying their email
                const pendingVerificationData = localStorage.getItem('pendingVerification');
                let isNewRegistration = false;
                let fromLogin = false;
                
                try {
                    if (pendingVerificationData) {
                        const pendingData = JSON.parse(pendingVerificationData);
                        fromLogin = pendingData.fromLogin === true;
                        // If there's pending data and it's not from login, it's a new registration
                        isNewRegistration = !fromLogin;
                    } else {
                        // No pending data means it's an existing user
                        isNewRegistration = false;
                    }
                } catch {
                    isNewRegistration = false;
                }

                if (isNewRegistration) {
                    // This is a new registration - complete the registration
                    setIsCompleting(true);
                    try {
                        const result = await completeRegistration(email);
                        setSuccess('האימות הושלם בהצלחה! מעביר אותך לדף ההתחברות...');
                        
                        // Store success message and redirect to login
                        setTimeout(() => {
                            if (onVerificationComplete) {
                                onVerificationComplete(result);
                            } else {
                                setCurrentPage ? setCurrentPage('login') : navigate('/login');
                            }
                        }, 2000);
                    } catch (registrationError) {
                        console.warn('Complete registration failed, but verification succeeded. User might already exist.');
                        // Fall back to treating as existing user verification
                        setSuccess('האימות הושלם בהצלחה! מעביר אותך לדף ההתחברות...');
                        localStorage.setItem('registrationSuccess', 'כתובת המייל אומתה בהצלחה!');
                        
                        setTimeout(() => {
                            if (onVerificationComplete) {
                                onVerificationComplete(verificationResult);
                            } else {
                                setCurrentPage ? setCurrentPage('login') : navigate('/login');
                            }
                        }, 2000);
                    }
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
            setError(error.message || 'אימות נכשל. אנא נסה שוב.');
            setCode(['', '', '', '', '', '']);
            inputRefs.current[0]?.focus();
        } finally {
            setIsLoading(false);
            setIsCompleting(false);
        }
    };

    const handleResendCode = async () => {
        setIsResending(true);
        setError('');
        setSuccess('');

        try {
            await resendVerificationCode(email);
            setSuccess('קוד חדש נשלח לכתובת המייל שלך');
            setTimeLeft(60); // 60 seconds cooldown
            setCode(['', '', '', '', '', '']);
            inputRefs.current[0]?.focus();
        } catch (error) {
            setError(error.message || 'שגיאה בשליחת קוד חדש');
        } finally {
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

    const formatTime = (seconds) => {
        const mins = Math.floor(seconds / 60);
        const secs = seconds % 60;
        return `${mins}:${secs.toString().padStart(2, '0')}`;
    };

    const busy = isLoading || isCompleting;
    const codeIncomplete = code.some(digit => digit === '');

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
                    title={fromForgotPassword ? 'אימות כתובת מייל לאיפוס סיסמה' : 'אמת את כתובת המייל שלך'}
                    text="שלחנו קוד אימות בן 6 ספרות לכתובת:"
                />
                <div className="flex items-center justify-between gap-gutter-sm px-gutter-md py-gutter-sm rounded-md bg-light-surface-container-low border border-light-outline-variant">
                    <div className="flex items-center gap-gutter-sm min-w-0">
                        <AuthIcon name="mail" className="text-light-primary shrink-0" />
                        <span className="font-mono text-mono-md text-light-on-surface truncate" dir="ltr">{email}</span>
                    </div>
                    <button type="button" onClick={handleGoBack} disabled={busy} className="font-label text-label-md text-light-primary hover:underline shrink-0 disabled:opacity-50">
                        שנה כתובת
                    </button>
                </div>
            </div>

            <form
                className="flex flex-col gap-gutter-lg"
                onSubmit={(e) => { e.preventDefault(); if (!busy && !codeIncomplete) handleVerification(); }}
            >
                {/* 6-digit code */}
                <div className="flex flex-col gap-gutter-sm">
                    <label htmlFor="verification-code-0" className="font-label text-label-lg text-light-on-surface">הזן קוד בן 6 ספרות</label>
                    <div dir="ltr" className="grid grid-cols-6 gap-gutter-sm" role="group" aria-label="קוד אימות בן 6 ספרות">
                        {code.map((digit, index) => (
                            <input
                                key={index}
                                id={`verification-code-${index}`}
                                ref={el => inputRefs.current[index] = el}
                                type="text"
                                maxLength={1}
                                value={digit}
                                placeholder="•"
                                onChange={(e) => handleCodeChange(index, e.target.value)}
                                onKeyDown={(e) => handleKeyDown(index, e)}
                                onPaste={handlePaste}
                                disabled={busy}
                                autoComplete={index === 0 ? 'one-time-code' : 'off'}
                                inputMode="numeric"
                                aria-label={`ספרה ${index + 1}`}
                                aria-invalid={!!error}
                                className={`min-w-0 w-full h-14 text-center rounded-md border bg-light-surface-container-lowest font-mono text-headline-md text-light-on-surface tabular-nums placeholder:text-light-outline-variant focus:shadow-none focus:border-light-primary focus-visible:ring-2 focus-visible:ring-light-primary/30 disabled:opacity-60 ${error ? 'border-light-error' : digit ? 'border-light-primary' : 'border-light-outline-variant'}`}
                            />
                        ))}
                    </div>
                </div>

                {error && <AuthNotice tone="error" icon="error">{error}</AuthNotice>}
                {success && <AuthNotice tone="success" icon="verified" title={success} />}

                <AuthPrimaryButton
                    icon="check_circle"
                    loading={busy}
                    loadingText={isCompleting && !fromForgotPassword ? 'משלים רישום...' : 'מאמת קוד...'}
                    disabled={busy || codeIncomplete}
                >
                    {fromForgotPassword ? 'אמת והמשך' : 'אמת והמשך למערכת'}
                </AuthPrimaryButton>

                {/* Resend row */}
                <div className="flex items-center justify-between gap-gutter-sm pt-gutter-xs">
                    <button
                        type="button"
                        onClick={handleResendCode}
                        disabled={timeLeft > 0 || isResending || busy}
                        aria-busy={isResending || undefined}
                        className="inline-flex items-center gap-gutter-xs font-label text-label-md text-light-primary hover:underline disabled:text-light-on-surface-variant disabled:no-underline disabled:cursor-not-allowed [&[aria-busy=true]:disabled]:cursor-wait"
                    >
                        {isResending ? <Spinner size="sm" decorative /> : <AuthIcon name="refresh" className="!text-[16px]" />}
                        <span>{isResending ? 'שולח...' : 'שלח קוד חדש'}</span>
                    </button>
                    {timeLeft > 0 && (
                        <span className="font-mono text-label-md text-light-on-surface-variant tabular-nums" aria-live="polite">
                            ניתן לשלוח שוב בעוד {formatTime(timeLeft)}
                        </span>
                    )}
                </div>

                <AuthNotice tone="info" icon="info" title={<span className="text-light-on-surface font-label text-label-md">לא קיבלת את ההודעה?</span>}>
                    בדוק בתיקיית הספאם או קידומי המכירות. הקוד תקף ל-15 דקות, ואפשר להדביק אותו ישירות מהמייל.
                    {fromForgotPassword && ' לאחר האימות תוכל לאפס את הסיסמה.'}
                </AuthNotice>
            </form>
        </AuthShell>
    );
}
