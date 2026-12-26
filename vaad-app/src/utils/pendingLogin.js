/*
 * A login waiting for its second step, the code sent by e-mail. The server's `challenge` proves the first step (password,
 * or phone + ID) and works only with the code. Kept in localStorage so the e-mail's link, which opens a new tab, can go on.
 */
import { detectStandalone } from '../pwa/usePWAInstall';

const KEY = 'pendingLogin';
const DONE_KEY = 'pendingLoginDone';
const VALID_MS = 30 * 60 * 1000; // same as the server (LoginProof)

/** When the next code may be asked for; the server allows one a minute. */
export const resendTime = (seconds) => Date.now() + (seconds || 60) * 1000;

export const pendingLogin = {
  /** kind: 'vaad' | 'tenant'; label: the e-mail shown to the user */
  save(kind, { challenge, label, rememberMe, resendSeconds }) {
    const at = Date.now();
    const pending = { id: `${at}-${Math.random().toString(36).slice(2)}`, kind, challenge, label, rememberMe, at, resendAt: resendTime(resendSeconds) };
    localStorage.setItem(KEY, JSON.stringify(pending));
    return pending;
  },

  /** Another code went out: the same login, a new waiting time. */
  resent(pending, resendSeconds) {
    const updated = { ...pending, resendAt: resendTime(resendSeconds) };
    localStorage.setItem(KEY, JSON.stringify(updated));
    return updated;
  },

  read(kind) {
    try {
      const pending = JSON.parse(localStorage.getItem(KEY) || 'null');
      return pending?.kind === kind && Date.now() - pending.at < VALID_MS ? pending : null;
    } catch {
      return null;
    }
  },

  /**
   * The login to go on with when the installed app opens. The user leaves it to read the e-mail, and the phone may
   * close it meanwhile; without this it would open on the home page and the code would have nowhere to go.
   */
  readForInstalledApp() {
    return detectStandalone() ? this.read('vaad') || this.read('tenant') : null;
  },

  clear: () => localStorage.removeItem(KEY),

  /** Signed in: tells the other tabs still waiting for this login's code (the one it was started in). */
  announceDone(pending) {
    if (!pending) return;
    localStorage.setItem(DONE_KEY, pending.id);
    localStorage.removeItem(DONE_KEY);
  },

  /** Calls onDone when another tab finishes this login. Returns the function that stops listening. */
  onDoneElsewhere(pending, onDone) {
    const onStorage = (e) => { if (e.key === DONE_KEY && e.newValue === pending.id) onDone(); };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  },
};
