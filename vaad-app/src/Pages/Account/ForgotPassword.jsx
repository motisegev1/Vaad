// ForgotPassword.jsx - עם EmailVerification כמו Registry
import React, { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import AuthShell, { AuthIcon, AuthFieldIcon, AuthNotice, AuthHero, AuthPrimaryButton, AuthPasswordToggle, authInputClass } from '../../components/auth/AuthShell';
import { forgotPassword, verifyResetCode, resetPassword, resendVerificationCode } from '../../Fetch/fetchUser';
import EmailVerification from './EmailVerification'; // Import the verification component
import Spinner from '../../components/ui/Spinner';

const ForgotPassword = () => {
    const [email, setEmail] = useState('');
    const [resetCode, setResetCode] = useState('');
    const [newPassword, setNewPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [showNewPassword, setShowNewPassword] = useState(false);
    const [loading, setLoading] = useState(false);
    const [resending, setResending] = useState(false);
    const [message, setMessage] = useState('');
    const [error, setError] = useState('');
    const [step, setStep] = useState('email'); // 'email', 'code', 'password'
    const [showVerificationHelp, setShowVerificationHelp] = useState(false);

    // Email verification states - like Registry.jsx
    const [verificationStep, setVerificationStep] = useState('form'); // 'form', 'verification'
    const [pendingEmail, setPendingEmail] = useState('');

    const navigate = useNavigate();
    const location = useLocation();

    // Get email from navigation state if it exists
    useEffect(() => {
        if (location.state && location.state.email) {
            setEmail(location.state.email);
        }
        
        // Handle success message from email verification
        if (location.state && location.state.message) {
            setMessage(location.state.message);
            setShowVerificationHelp(false);
        }
    }, [location.state]);

    const validateEmail = (email) => {
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        return emailRegex.test(email);
    };

    // Clear messages when step changes
    useEffect(() => {
        if (verificationStep === 'form') {
            setMessage('');
            setError('');
            setShowVerificationHelp(false);
        }
    }, [step, verificationStep]);

    // Step 1: Send reset code to email
    const handleForgotPassword = async (e) => {
        e.preventDefault();
        setMessage('');
        setError('');
        setShowVerificationHelp(false);

        if (!email.trim()) {
            setError('נדרש להזין כתובת מייל');
            return;
        }

        if (!validateEmail(email)) {
            setError('נא להזין כתובת מייל תקינה');
            return;
        }

        setLoading(true);

        try {
            const response = await forgotPassword(email.trim());
            
            setMessage('קוד איפוס נשלח לכתובת המייל שלך');
            setStep('code');
        } catch (error) {
            
            const errorMessage = error.message || 'שגיאה בשליחת קוד האיפוס';
            
            // Check for email verification errors
            if (errorMessage.includes('אנא אמת את כתובת המייל') || 
                errorMessage.includes('אמת את כתובת המייל') || 
                errorMessage.includes('לפני איפוס הסיסמה') ||
                errorMessage.includes('verify') || 
                errorMessage.includes('verification')) {
                setError('כתובת המייל טרם אומתה. אנא אמת את כתובת המייל שלך קודם על ידי לחיצה על הקישור שנשלח אליך במייל הרישום.');
                setShowVerificationHelp(true);
            } else {
                setError(errorMessage);
            }
        } finally {
            setLoading(false);
        }
    };

    // Step 2: Verify reset code
    const handleVerifyCode = async (e) => {
        e.preventDefault();
        setMessage('');
        setError('');

        if (!resetCode.trim()) {
            setError('נדרש להזין קוד אימות');
            return;
        }

        if (resetCode.trim().length !== 6) {
            setError('קוד האימות חייב להכיל 6 ספרות');
            return;
        }

        setLoading(true);

        try {
            const response = await verifyResetCode(email.trim(), resetCode.trim());
            
            setMessage('קוד האימות תקין');
            setStep('password');
        } catch (error) {
            setError(error.message || 'קוד אימות שגוי. אנא נסה שוב.');
        } finally {
            setLoading(false);
        }
    };

    // Step 3: Reset password
    const handleResetPassword = async (e) => {
        e.preventDefault();
        setMessage('');
        setError('');

        if (!newPassword.trim()) {
            setError('נדרש להזין סיסמה חדשה');
            return;
        }

        if (newPassword.length < 6) {
            setError('הסיסמה חייבת להכיל לפחות 6 תווים');
            return;
        }

        if (newPassword !== confirmPassword) {
            setError('הסיסמאות אינן תואמות');
            return;
        }

        setLoading(true);

        try {
            const response = await resetPassword(email.trim(), resetCode.trim(), newPassword);
            
            setMessage('הסיסמה שונתה בהצלחה!');
            
            // Redirect to login after 2 seconds
            setTimeout(() => {
                navigate('/', { 
                    state: { view: 'login',
                        message: 'הסיסמה שונתה בהצלחה! אנא התחבר עם הסיסמה החדשה.' 
                    } 
                });
            }, 2000);
        } catch (error) {
            setError(error.message || 'שגיאה בשינוי הסיסמה. אנא נסה שוב.');
        } finally {
            setLoading(false);
        }
    };

    // Resend verification email - UPDATED LIKE REGISTRY
    const handleResendVerification = async () => {
        setMessage('');
        setError('');
        setLoading(true);

        try {
            
            // Instead of using resendVerificationCode, we'll call a specific endpoint
            // for email verification from forgot password
            const response = await fetch(`${process.env.REACT_APP_API_URL || 'https://localhost:7204'}/api/auth/resend-email-verification-for-reset`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({ email: email.trim() }),
            });

            if (!response.ok) {
                const errorData = await response.json();
                throw new Error(errorData.message || 'שגיאה בשליחת קוד האימות');
            }
            
            // Store pending verification info and move to verification step
            setPendingEmail(email.trim());
            setVerificationStep('verification');
        } catch (error) {
            setError(error.message || 'שגיאה בשליחת קוד האימות. אנא נסה שוב.');
        } finally {
            setLoading(false);
        }
    };

    // Handle email verification completion - like Registry.jsx
    const handleVerificationComplete = (result) => {
        // Navigate to login page with success message
        navigate('/', {
            state: { view: 'login',
                message: 'כתובת המייל אומתה בהצלחה! כעת תוכל לאפס את הסיסמה. אנא התחבר למערכת.'
            }
        });
    };

    // Handle back from email verification - like Registry.jsx
    const handleBackToForm = () => {
        setVerificationStep('form');
        setPendingEmail('');
    };

    // Resend reset code
    const handleResendCode = async () => {
        setMessage('');
        setError('');
        setLoading(true);
        setResending(true);

        try {
            const response = await forgotPassword(email.trim());
            setMessage('קוד איפוס חדש נשלח לכתובת המייל שלך');
        } catch (error) {
            setError(error.message || 'שגיאה בשליחת קוד חדש. אנא נסה שוב.');
        } finally {
            setLoading(false);
            setResending(false);
        }
    };

    // Go back to previous step
    const handleGoBack = () => {
        setMessage('');
        setError('');
        setShowVerificationHelp(false);
        
        if (step === 'code') {
            setStep('email');
            setResetCode('');
        } else if (step === 'password') {
            setStep('code');
            setNewPassword('');
            setConfirmPassword('');
        }
    };

    const getStepTitle = () => {
        switch (step) {
            case 'email': return 'איפוס סיסמה';
            case 'code': return 'הזן קוד אימות';
            case 'password': return 'סיסמה חדשה';
            default: return 'איפוס סיסמה';
        }
    };

    // Show verification component if in verification step - like Registry.jsx
    if (verificationStep === 'verification') {
        return (
            <EmailVerification
                email={pendingEmail}
                onVerificationComplete={handleVerificationComplete}
                onBack={handleBackToForm}
                fromForgotPassword={true}
            />
        );
    }

    const goToLogin = () => navigate('/', { state: { view: 'login' } });
    const stepIndex = { email: 0, code: 1, password: 2 }[step] ?? 0;
    const heroIcon = { email: 'lock_reset', code: 'pin', password: 'password' }[step] || 'lock_reset';
    const heroText = {
        email: 'הזן את כתובת הדואר האלקטרוני שאיתה נרשמת, ונשלח אליך קוד מאובטח להגדרת סיסמה חדשה.',
        code: 'הזן את קוד האימות בן 6 הספרות שנשלח לכתובת:',
        password: 'בחר סיסמה חדשה לחשבון שלך.',
    }[step];
    const confirmMismatch = !!confirmPassword && newPassword !== confirmPassword;

    // Design: Stitch vaad_28 (desktop) / vaad_29 (mobile)
    return (
        <AuthShell
            chip="שחזור גישה"
            mobileSubtitle="שחזור סיסמה"
            topAction={{ label: 'חזרה למסך הכניסה', mobileLabel: 'חזרה לכניסה', onClick: goToLogin }}
            onBrandClick={() => navigate('/')}
            showcase={{
                chip: 'שחזור חשבון מאובטח',
                title: 'חזרה מהירה לניהול הבניין שלך.',
                text: 'שכחת את הסיסמה? תוך דקה תוכל להגדיר סיסמה חדשה ולחזור לעקוב אחרי תשלומים, הוצאות וקריאות דיירים.',
                features: [
                    { icon: 'timer', label: 'קוד תקף ל-30 דק׳' },
                    { icon: 'encrypted', label: 'הצפנה מלאה' },
                    { icon: 'support_agent', label: 'תמיכה זמינה' },
                ],
            }}
        >
            <div className="flex flex-col gap-gutter-md">
                {/* Step indicator */}
                <ol className="flex items-center gap-gutter-sm" aria-label="שלבי איפוס הסיסמה">
                    {['מייל', 'קוד אימות', 'סיסמה חדשה'].map((label, i) => (
                        <li key={label} className="flex items-center gap-gutter-sm" aria-current={i === stepIndex ? 'step' : undefined}>
                            <span className={`inline-flex items-center gap-gutter-xs px-gutter-sm py-0.5 rounded-full font-label text-label-sm border ${i === stepIndex ? 'bg-light-primary text-light-on-primary border-light-primary' : i < stepIndex ? 'bg-light-primary-soft text-light-on-primary-soft border-light-primary/30' : 'bg-light-surface-container-lowest text-light-on-surface-variant border-light-outline-variant'}`}>
                                {i < stepIndex ? <AuthIcon name="check" className="!text-[14px]" /> : <span className="font-mono tabular-nums">{i + 1}</span>}
                                {label}
                            </span>
                            {i < 2 && <span className="w-4 h-px bg-light-outline-variant" aria-hidden="true" />}
                        </li>
                    ))}
                </ol>
                <AuthHero icon={heroIcon} title={getStepTitle() === 'איפוס סיסמה' ? 'איפוס סיסמה לחשבון' : getStepTitle()} text={heroText} />
                {step !== 'email' && (
                    <div className="flex items-center justify-between gap-gutter-sm px-gutter-md py-gutter-sm rounded-md bg-light-surface-container-low border border-light-outline-variant">
                        <div className="flex items-center gap-gutter-sm min-w-0">
                            <AuthIcon name="mail" className="text-light-primary shrink-0" />
                            <span className="font-mono text-mono-md text-light-on-surface truncate" dir="ltr">{email}</span>
                        </div>
                        {step === 'code' && (
                            <button type="button" onClick={handleGoBack} disabled={loading} className="font-label text-label-md text-light-primary hover:underline shrink-0 disabled:opacity-50">שנה כתובת</button>
                        )}
                    </div>
                )}
            </div>

            <div className="flex flex-col gap-gutter-lg">
                {error && <AuthNotice tone="error" icon="error">{error}</AuthNotice>}
                {message && <AuthNotice tone="success" icon="check_circle" title={message} />}

                {showVerificationHelp && (
                    <AuthNotice tone="warning" icon="mark_email_unread" title="נדרש אימות כתובת מייל">
                        <p>כדי לאפס את הסיסמה, עליך קודם לאמת את כתובת המייל שלך.</p>
                        <div className="mt-gutter-sm flex flex-wrap gap-gutter-sm">
                            <button type="button" onClick={handleResendVerification} disabled={loading} aria-busy={loading || undefined} className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded bg-light-primary text-light-on-primary font-label text-label-md disabled:opacity-60 [&[aria-busy=true]:disabled]:opacity-90 [&[aria-busy=true]:disabled]:cursor-wait">
                                {loading ? <Spinner size="sm" tone="onPrimary" decorative /> : <AuthIcon name="refresh" className="!text-[16px]" />}
                                {loading ? 'שולח...' : 'שלח קוד אימות חדש'}
                            </button>
                            <button type="button" onClick={() => navigate('/', { state: { view: 'registry' } })} disabled={loading} className="inline-flex items-center px-gutter-md py-gutter-xs rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-label text-label-md">
                                מעבר לדף הרשמה
                            </button>
                        </div>
                        <p className="mt-gutter-sm font-label text-label-md">כתובת המייל: <span dir="ltr" className="font-mono">{email}</span></p>
                    </AuthNotice>
                )}

                {step === 'email' && (
                    <form onSubmit={handleForgotPassword} className="flex flex-col gap-gutter-lg" noValidate>
                        <div className="flex flex-col gap-gutter-xs">
                            <label htmlFor="reset-email" className="font-label text-label-lg text-light-on-surface">דואר אלקטרוני</label>
                            <div className="relative">
                                <AuthFieldIcon name="mail" />
                                <input type="email" id="reset-email" dir="ltr" className={`${authInputClass(!!error, { mono: true })} text-left`} placeholder="name@example.com" value={email} onChange={(e) => setEmail(e.target.value)} disabled={loading} autoComplete="email" required />
                            </div>
                        </div>
                        <AuthPrimaryButton icon="send" loading={loading} loadingText="שולח..." disabled={loading}>
                            שלח קוד לאיפוס סיסמה
                        </AuthPrimaryButton>
                        <AuthNotice tone="info" icon="verified_user">
                            מטעמי אבטחה, אם הכתובת קיימת במערכת תקבל מייל איפוס תוך מספר שניות.
                        </AuthNotice>
                    </form>
                )}

                {step === 'code' && (
                    <form onSubmit={handleVerifyCode} className="flex flex-col gap-gutter-lg" noValidate>
                        {!message && !error && (
                            <AuthNotice tone="success" icon="mark_email_unread" title="קוד איפוס נשלח בהצלחה">
                                בדוק את תיבת המייל שלך (וגם את תיקיית הספאם). הקוד תקף ל-30 הדקות הקרובות.
                            </AuthNotice>
                        )}
                        <div className="flex flex-col gap-gutter-xs">
                            <label htmlFor="reset-code" className="font-label text-label-lg text-light-on-surface">קוד אימות</label>
                            <input
                                type="text"
                                id="reset-code"
                                dir="ltr"
                                inputMode="numeric"
                                autoComplete="one-time-code"
                                className={`${authInputClass(!!error, { icon: false, mono: true })} h-14 text-center text-headline-md tracking-[0.5em] tabular-nums`}
                                placeholder="••••••"
                                value={resetCode}
                                onChange={(e) => setResetCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                                disabled={loading}
                                maxLength="6"
                                required
                            />
                        </div>
                        <AuthPrimaryButton icon="check_circle" loading={loading && !resending} loadingText="מאמת קוד..." disabled={loading || resetCode.length !== 6}>
                            אמת קוד
                        </AuthPrimaryButton>
                        <div className="flex items-center justify-between gap-gutter-sm">
                            <button type="button" onClick={handleResendCode} disabled={loading} aria-busy={resending || undefined} className="inline-flex items-center gap-gutter-xs font-label text-label-md text-light-primary hover:underline disabled:opacity-60 [&[aria-busy=true]:disabled]:opacity-90 [&[aria-busy=true]:disabled]:cursor-wait">
                                {resending ? <Spinner size="sm" decorative /> : <AuthIcon name="refresh" className="!text-[16px]" />}
                                {resending ? 'שולח קוד...' : 'שלח קוד חדש'}
                            </button>
                            <button type="button" onClick={handleGoBack} disabled={loading} className="inline-flex items-center gap-gutter-xs font-label text-label-md text-light-on-surface-variant hover:text-light-on-surface">
                                <AuthIcon name="arrow_forward" className="!text-[16px]" />
                                חזור לשלב הקודם
                            </button>
                        </div>
                    </form>
                )}

                {step === 'password' && (
                    <form onSubmit={handleResetPassword} className="flex flex-col gap-gutter-lg" noValidate>
                        <div className="flex flex-col gap-gutter-xs">
                            <label htmlFor="newPassword" className="font-label text-label-lg text-light-on-surface">סיסמה חדשה</label>
                            <div className="relative">
                                <AuthFieldIcon name="lock" />
                                <input type={showNewPassword ? 'text' : 'password'} id="newPassword" dir="ltr" className={`${authInputClass(false, { toggle: true, mono: true })} text-left`} placeholder="••••••••" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} disabled={loading} autoComplete="new-password" required />
                                <AuthPasswordToggle shown={showNewPassword} onToggle={() => setShowNewPassword(v => !v)} />
                            </div>
                            <span className="font-label text-label-sm text-light-on-surface-variant">לפחות 6 תווים</span>
                        </div>
                        <div className="flex flex-col gap-gutter-xs">
                            <label htmlFor="confirmPassword" className="font-label text-label-lg text-light-on-surface">אימות סיסמה</label>
                            <div className="relative">
                                <AuthFieldIcon name="lock" />
                                <input type={showNewPassword ? 'text' : 'password'} id="confirmPassword" dir="ltr" className={`${authInputClass(confirmMismatch, { mono: true })} text-left`} placeholder="••••••••" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} disabled={loading} autoComplete="new-password" required aria-invalid={confirmMismatch} />
                            </div>
                            {confirmMismatch && (
                                <span className="flex items-center gap-gutter-xs font-label text-label-md text-light-error"><AuthIcon name="error" className="!text-[16px]" />הסיסמאות אינן תואמות</span>
                            )}
                        </div>
                        <AuthPrimaryButton icon="key" loading={loading} loadingText="משנה סיסמה..." disabled={loading}>
                            שנה סיסמה
                        </AuthPrimaryButton>
                        <button type="button" onClick={handleGoBack} disabled={loading} className="inline-flex items-center justify-center gap-gutter-xs font-label text-label-md text-light-on-surface-variant hover:text-light-on-surface">
                            <AuthIcon name="arrow_forward" className="!text-[16px]" />
                            חזור לשלב הקודם
                        </button>
                    </form>
                )}

                <div className="text-center pt-gutter-xs">
                    <button type="button" onClick={goToLogin} className="inline-flex items-center gap-gutter-xs font-label text-label-lg text-light-primary hover:underline">
                        <AuthIcon name="arrow_forward" />
                        <span>חזרה למסך הכניסה</span>
                    </button>
                </div>
            </div>
        </AuthShell>
    );
};

export default ForgotPassword;
