import React, { useState } from 'react';
import BrandIcon from '../components/ui/BrandIcon';
import { Button, Icon, inputBase } from '../components/ui/kit';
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
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const session = await login(email.trim(), password);
      if (session.status !== 'admin') setError('המשתמש אינו מנהל מערכת.');
    } catch (err) {
      setError(err.message || 'ההתחברות נכשלה');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthCard>
      <form onSubmit={submit} className="flex flex-col gap-gutter-lg" noValidate>
        <p className="text-center text-light-on-surface-variant">כניסה למנהלי מערכת בלבד</p>
        {sessionMessage && !error && (
          <div role="status" className="flex items-start gap-gutter-xs p-gutter-md rounded-md bg-amber-50 text-amber-900 border border-amber-200 font-label text-label-lg">
            <Icon name="timer_off" />
            <span>{sessionMessage}</span>
          </div>
        )}
        <label className="flex flex-col gap-gutter-xs">
          <span className="font-label text-label-lg">אימייל</span>
          <input type="email" dir="ltr" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} className={`${inputBase} text-left`} />
        </label>
        <label className="flex flex-col gap-gutter-xs">
          <span className="font-label text-label-lg">סיסמה</span>
          <input type="password" dir="ltr" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} className={`${inputBase} text-left`} />
        </label>
        {error && (
          <div role="alert" className="flex items-start gap-gutter-xs p-gutter-md rounded-md bg-light-error-container text-light-on-error-container font-label text-label-lg">
            <Icon name="error" />
            <span>{error}</span>
          </div>
        )}
        <Button type="submit" icon="login" loading={busy} loadingText="מתחבר..." disabled={!email || !password} className="w-full">
          התחברות
        </Button>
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
