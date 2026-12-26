import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { loginUser, resendLoginCode } from '../api';
import { pendingLogin } from '../lib/pendingLogin';
import BrandIcon from '../components/ui/BrandIcon';
import { Button, Icon, inputBase } from '../components/ui/kit';
import OtpInput, { formatCountdown, isFullOtp, useSecondsUntil } from '../components/ui/OtpInput';
import { useAuth } from './AuthContext';

function AuthCard({ children }) {
  return (
    <main dir="rtl" className="min-h-full flex items-center justify-center p-gutter-lg bg-light-background">
      <div className="w-full max-w-sm flex flex-col gap-gutter-xl p-gutter-xl rounded-lg border border-light-outline-variant bg-light-surface-container-lowest shadow-sm">
        <div className="flex flex-col items-center gap-gutter-sm text-center">
          <BrandIcon size={48} />
          <h1 className="font-headline text-headline-md">וועד AI · ניהול מערכת</h1>
        </div>
        {children}
      </div>
    </main>
  );
}

export function LoginPage() {
  const { login, sessionMessage } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(true);
  const [pending, setPending] = useState(null); // the login waiting for its second step, the code sent by e-mail
  const [code, setCode] = useState('');
  const [codeAttempt, setCodeAttempt] = useState(0); // a new attempt starts over at the first box
  const [notice, setNotice] = useState('');
  const resendIn = useSecondsUntil(pending?.resendAt);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // The link in the login-code e-mail (#/login?code=..): fill the code in and take it out of the address bar.
  // Signing in still takes a click: mail scanners open links too and would use up the code.
  const { search } = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    const linkCode = (new URLSearchParams(search).get('code') || '').trim();
    if (!/^\d{6}$/.test(linkCode)) return;
    const saved = pendingLogin.read('admin');
    if (saved) {
      setPending(saved);
      setRemember(saved.rememberMe);
      setCode(linkCode);
      setError('');
      setNotice('הקוד מהמייל כבר מלא. נשאר ללחוץ על הכפתור.');
    } else {
      setError('הקישור מהמייל עובד רק בדפדפן שבו התחלת להיכנס. אפשר להקליד שם את הקוד, או להיכנס כאן מחדש.');
    }
    navigate('/', { replace: true });
  }, [search, navigate]);

  // The e-mail's link opens a new tab; once signed in there, this one stops asking for the code.
  // (With "remember me" the session is shared, and AuthContext opens the system in this tab too.)
  useEffect(() => {
    if (!pending || pending.done) return undefined;
    return pendingLogin.onDoneElsewhere(pending, () => {
      setPending({ ...pending, done: true });
      setCode('');
      setError('');
      setNotice('');
    });
  }, [pending]);

  // Back to the first step
  const restart = () => {
    pendingLogin.clear();
    setPending(null);
    setCode('');
    setError('');
    setNotice('');
  };

  const run = async (action) => {
    setError('');
    setNotice('');
    setBusy(true);
    try {
      await action();
    } catch (err) {
      if (err.data?.restart) restart();
      else if (pending && err.status) { // 0: no connection, the code is still good
        setCode('');
        setCodeAttempt((n) => n + 1);
      }
      setError(err.message || 'ההתחברות נכשלה');
    } finally {
      setBusy(false);
    }
  };

  const codeSent = (data) => {
    setCode('');
    setNotice(data.message);
  };

  const resend = () => run(async () => {
    const data = await resendLoginCode(pending.challenge);
    setPending(pendingLogin.resent(pending, data.resendSeconds));
    codeSent(data);
  });

  const submitCode = (fullCode) => run(async () => {
    await login({ challenge: pending.challenge, code: fullCode, remember });
    pendingLogin.clear();
    pendingLogin.announceDone(pending);
  });

  // Typing or pasting the last digit signs in, without a click
  const changeCode = (value) => {
    setCode(value);
    setError('');
    if (isFullOtp(value) && value !== code) submitCode(value);
  };

  const submit = (e) => {
    e.preventDefault();
    if (pending) {
      submitCode(code);
      return;
    }
    run(async () => {
      const data = await loginUser({ email: email.trim(), password });
      setPending(pendingLogin.save('admin', { challenge: data.challenge, label: email.trim(), rememberMe: remember, resendSeconds: data.resendSeconds }));
      setPassword('');
      codeSent(data);
    });
  };

  if (pending?.done) {
    return (
      <AuthCard>
        <div role="status" className="flex flex-col items-center gap-gutter-sm text-center">
          <Icon name="check_circle" className="text-[32px] text-light-primary" />
          <h2 className="font-title text-title-lg">נכנסת למערכת בטאב אחר</h2>
          <p className="text-light-on-surface-variant">אפשר להמשיך שם ולסגור את הטאב הזה.</p>
          <button type="button" onClick={restart} className="font-label text-label-md text-light-primary hover:underline">כניסה מחדש בטאב הזה</button>
        </div>
      </AuthCard>
    );
  }

  return (
    <AuthCard>
      <form onSubmit={submit} className="flex flex-col gap-gutter-lg" noValidate>
        {pending ? (
          <div className="flex flex-col gap-gutter-xs text-center">
            <h2 className="font-title text-title-lg">אימות דו־שלבי</h2>
            <p className="text-light-on-surface-variant">הסיסמה אומתה. להשלמת הכניסה, יש להזין את הקוד בן 6 הספרות ששלחנו למייל <span dir="ltr" className="break-all">{pending.label}</span></p>
          </div>
        ) : <p className="text-center text-light-on-surface-variant">כניסה למנהלי מערכת בלבד</p>}
        {sessionMessage && !error && !pending && (
          <div role="status" className="flex items-start gap-gutter-xs p-gutter-md rounded-md bg-amber-50 text-amber-900 border border-amber-200 font-label text-label-lg">
            <Icon name="timer_off" />
            <span>{sessionMessage}</span>
          </div>
        )}
        {!pending && <label className="flex flex-col gap-gutter-xs">
          <span className="font-label text-label-lg">אימייל</span>
          <input type="email" dir="ltr" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} className={`${inputBase} text-left`} />
        </label>}
        {!pending && <label className="flex flex-col gap-gutter-xs">
          <span className="font-label text-label-lg">סיסמה</span>
          <input type="password" dir="ltr" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} className={`${inputBase} text-left`} />
        </label>}
        {pending && (
          <div className="flex flex-col gap-gutter-xs">
            <OtpInput key={codeAttempt} id="login-code" value={code} onChange={changeCode} disabled={busy} invalid={!!error} describedBy="login-code-feedback login-code-help" autoFocus />
            <p id="login-code-feedback" role={error ? 'alert' : 'status'} className={`min-h-[20px] flex items-center gap-1 font-label text-label-md ${error ? 'text-light-error' : 'text-light-primary'}`}>
              {(error || notice) && <Icon name={error ? 'error' : 'check_circle'} className="text-[16px] shrink-0" />}
              <span>{error || notice}</span>
            </p>
            <span id="login-code-help" className="text-label-md text-light-on-surface-variant">הקוד תקף ל-5 דקות. לא הגיע? כדאי לבדוק גם בספאם.</span>
          </div>
        )}
        <label className="inline-flex items-center gap-gutter-sm cursor-pointer select-none w-fit">
          <input type="checkbox" name="rememberMe" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="w-4 h-4 accent-[#059669]" />
          <span>זכור אותי במכשיר זה</span>
        </label>
        {error && !pending && (
          <div role="alert" className="flex items-start gap-gutter-xs p-gutter-md rounded-md bg-light-error-container text-light-on-error-container font-label text-label-lg">
            <Icon name="error" />
            <span>{error}</span>
          </div>
        )}
        {!pending && (
          <p id="login-code-note" className="flex items-start gap-gutter-xs p-gutter-md rounded-md border border-light-primary/20 bg-light-primary-soft text-light-on-primary-soft text-body-md">
            <Icon name="mark_email_read" className="shrink-0" />
            <span>לאחר הזנת האימייל והסיסמה יישלח לאימייל שלך קוד אימות בן 6 ספרות.</span>
          </p>
        )}
        <Button type="submit" icon="login" loading={busy} loadingText="רק רגע..." disabled={pending ? !isFullOtp(code) : !email || !password} className="w-full">
          {pending ? 'אימות וכניסה' : 'המשך לאימות קוד במייל'}
        </Button>
        {pending && (
          <div className="flex items-center justify-between gap-gutter-sm flex-wrap font-label text-label-md text-light-primary">
            <button type="button" onClick={restart} disabled={busy} className="hover:underline">חזרה למסך הכניסה</button>
            <button type="button" onClick={resend} disabled={busy || resendIn > 0} className="hover:underline tabular-nums disabled:text-light-on-surface-variant disabled:no-underline">
              {resendIn > 0 ? `שליחה חוזרת בעוד ${formatCountdown(resendIn)}` : 'שליחה חוזרת של הקוד'}
            </button>
          </div>
        )}
      </form>
    </AuthCard>
  );
}

// Logged in, but the token has no admin claim (not an admin, or a token issued before admin login was added).
export function ForbiddenPage() {
  const { user, logout } = useAuth();
  return (
    <AuthCard>
      <div className="flex flex-col items-center gap-gutter-md text-center">
        <div className="w-12 h-12 rounded-md flex items-center justify-center bg-light-error-container text-light-on-error-container">
          <Icon name="lock" className="text-[26px]" />
        </div>
        <h2 className="font-title text-title-lg">אין הרשאה</h2>
        <p className="text-light-on-surface-variant">
          {user?.email ? <>המשתמש <span dir="ltr" className="font-mono text-mono-md">{user.email}</span> אינו מנהל מערכת.</> : 'המשתמש המחובר אינו מנהל מערכת.'}
          {' '}אם הרשאת הניהול נוספה לאחרונה, יש להתחבר מחדש.
        </p>
        <div className="w-full flex flex-col gap-gutter-sm">
          <Button icon="login" onClick={logout} className="w-full">התחברות מחדש</Button>
          <a href="/" className="inline-flex items-center justify-center gap-gutter-xs min-h-[40px] rounded border border-light-outline-variant font-label text-label-lg hover:bg-light-surface-container-low">
            <Icon name="arrow_forward" />
            חזרה לאפליקציה
          </a>
        </div>
      </div>
    </AuthCard>
  );
}
