// hooks/useIdleLogout.js - automatic logout after inactivity (mounted in AdminShell). Same file as vaad-app/src/hooks/useIdleLogout.js.
// The admin app shares the origin and the token with vaad-app, so the same keys keep both apps in step.
//
// After IDLE_MS without activity a blocking warning opens with a WARN_MS countdown; at 00:00 the user is logged out.
// Tabs are kept in sync through localStorage:
//   - LAST_ACTIVITY_KEY: time of the last activity in any tab. Every tab derives its state from it on each tick,
//     so activity in one tab resets the timer in all of them (and a laptop waking from sleep logs out at once).
//   - LOGOUT_KEY: written on logout (idle or manual); the other tabs log out too.
// Activity is throttled; while the warning is open, activity does not count - only "הישאר מחובר" does.
import { useCallback, useEffect, useRef, useState } from 'react';

export const IDLE_MS = 10 * 60 * 1000;
export const WARN_MS = 60 * 1000;
export const LAST_ACTIVITY_KEY = 'bildi.lastActivity';
export const LOGOUT_KEY = 'bildi.logout';

const ACTIVITY_EVENTS = ['mousemove', 'mousedown', 'keydown', 'scroll', 'touchstart', 'wheel'];
const LOCAL_THROTTLE_MS = 1000; // update the in-memory time at most once a second
const SHARED_THROTTLE_MS = 5000; // write to localStorage (and wake the other tabs) at most every 5 seconds
const TICK_MS = 1000;

// Keys of the tenant portal session (kept apart from the vaad / admin session)
export const TENANT_KEYS = { activityKey: 'bildi.tenant.lastActivity', logoutKey: 'bildi.tenant.logout' };

const readShared = (key) => {
  const v = Number(localStorage.getItem(key));
  return Number.isFinite(v) ? v : 0;
};

const writeShared = (key, time) => {
  try { localStorage.setItem(key, String(time)); } catch { /* storage full / blocked */ }
};

// Tell the other tabs that this session ended. reason: 'idle' | 'manual'
export const broadcastLogout = (reason = 'manual', logoutKey = LOGOUT_KEY) => {
  try {
    localStorage.setItem(logoutKey, JSON.stringify({ reason, at: Date.now() }));
  } catch { /* ignore */ }
};

/**
 * @param {object}   opts
 * @param {boolean}  opts.enabled       only while a user is signed in
 * @param {(reason: 'idle' | 'manual' | 'other-tab-idle' | 'other-tab') => void} opts.onLogout
 * @param {() => Promise<any>} [opts.onStayActive] e.g. refresh the session token on the server
 * @param {string}   [opts.activityKey] / [opts.logoutKey] localStorage keys (TENANT_KEYS for the tenant portal)
 * @returns {{ warning: boolean, secondsLeft: number, stay: () => void, logoutNow: () => void }}
 */
export default function useIdleLogout({
  enabled, onLogout, onStayActive, idleMs = IDLE_MS, warnMs = WARN_MS,
  activityKey = LAST_ACTIVITY_KEY, logoutKey = LOGOUT_KEY,
}) {
  const [warning, setWarning] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(Math.ceil(warnMs / 1000));

  const lastActivity = useRef(Date.now());
  const lastSharedWrite = useRef(0);
  const warningRef = useRef(false);
  const doneRef = useRef(false);
  const onLogoutRef = useRef(onLogout);
  const onStayRef = useRef(onStayActive);
  onLogoutRef.current = onLogout;
  onStayRef.current = onStayActive;

  const finish = useCallback((reason, { broadcast }) => {
    if (doneRef.current) return;
    doneRef.current = true;
    warningRef.current = false;
    setWarning(false);
    if (broadcast) broadcastLogout(reason === 'idle' ? 'idle' : 'manual', logoutKey);
    onLogoutRef.current?.(reason);
  }, [logoutKey]);

  const markActive = useCallback((force = false) => {
    const now = Date.now();
    if (!force && now - lastActivity.current < LOCAL_THROTTLE_MS) return;
    lastActivity.current = now;
    if (force || now - lastSharedWrite.current >= SHARED_THROTTLE_MS) {
      lastSharedWrite.current = now;
      writeShared(activityKey, now);
    }
  }, [activityKey]);

  useEffect(() => {
    if (!enabled) return undefined;
    doneRef.current = false;
    warningRef.current = false;
    setWarning(false);

    // A session that was idle in another tab (or before a reload) keeps its time; a fresh one starts now
    const shared = readShared(activityKey);
    if (!shared || Date.now() - shared >= idleMs + warnMs) markActive(true);
    else lastActivity.current = shared;

    const onActivity = () => {
      if (!warningRef.current) markActive(false);
    };

    const tick = () => {
      if (doneRef.current) return;
      const last = Math.max(lastActivity.current, readShared(activityKey));
      lastActivity.current = last;
      const idle = Date.now() - last;
      if (idle >= idleMs + warnMs) {
        finish('idle', { broadcast: true });
      } else if (idle >= idleMs) {
        if (!warningRef.current) {
          warningRef.current = true;
          setWarning(true);
        }
        setSecondsLeft(Math.max(0, Math.ceil((idleMs + warnMs - idle) / 1000)));
      } else if (warningRef.current) {
        // "הישאר מחובר" in another tab
        warningRef.current = false;
        setWarning(false);
      }
    };

    const onStorage = (e) => {
      if (e.key === logoutKey && e.newValue) {
        let reason = 'manual';
        try { reason = JSON.parse(e.newValue).reason || 'manual'; } catch { /* ignore */ }
        finish(reason === 'idle' ? 'other-tab-idle' : 'other-tab', { broadcast: false });
      } else if (e.key === activityKey) {
        tick();
      }
    };

    // A tab coming back to the foreground checks at once (timers are throttled in background tabs)
    const onVisible = () => { if (document.visibilityState === 'visible') tick(); };

    ACTIVITY_EVENTS.forEach((ev) => window.addEventListener(ev, onActivity, { passive: true, capture: true }));
    window.addEventListener('storage', onStorage);
    document.addEventListener('visibilitychange', onVisible);
    const timer = setInterval(tick, TICK_MS);
    tick();

    return () => {
      ACTIVITY_EVENTS.forEach((ev) => window.removeEventListener(ev, onActivity, { capture: true }));
      window.removeEventListener('storage', onStorage);
      document.removeEventListener('visibilitychange', onVisible);
      clearInterval(timer);
    };
  }, [enabled, idleMs, warnMs, markActive, finish, activityKey, logoutKey]);

  const stay = useCallback(() => {
    warningRef.current = false;
    setWarning(false);
    setSecondsLeft(Math.ceil(warnMs / 1000));
    markActive(true); // resets this tab and, through localStorage, the others
    Promise.resolve(onStayRef.current?.()).catch(() => { /* the next request handles an expired token */ });
  }, [markActive, warnMs]);

  const logoutNow = useCallback(() => finish('manual', { broadcast: true }), [finish]);

  return { warning, secondsLeft, totalSeconds: Math.ceil(warnMs / 1000), stay, logoutNow };
}
