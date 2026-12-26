import { useCallback, useEffect, useMemo, useReducer, useState } from 'react';

/*
 * "Add to home screen" logic, without any UI.
 *
 * The browser fires `beforeinstallprompt` once, shortly after the page loads - often before the
 * component with the install button mounts. So the event is captured here at module level, as soon
 * as this file is imported (src/index.js imports it first), and every hook instance reads it.
 */
let deferredPrompt = null;
let installedThisSession = false;
const subscribers = new Set();
const notify = () => subscribers.forEach((fn) => fn());

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault(); // keep the browser's own mini-infobar from showing; we show our button
    deferredPrompt = event;
    notify();
  });
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    installedThisSession = true;
    notify();
  });
}

const userAgent = () => (typeof navigator === 'undefined' ? '' : navigator.userAgent || '');

// iPhone / iPod / iPad, including iPadOS 13+ which reports itself as a Mac.
export const detectIOS = () =>
  /iPad|iPhone|iPod/.test(userAgent()) ||
  (typeof navigator !== 'undefined' && navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

const detectMobile = () => {
  if (typeof navigator === 'undefined') return false;
  if (navigator.userAgentData && typeof navigator.userAgentData.mobile === 'boolean' && navigator.userAgentData.mobile) return true;
  return /Android|iPhone|iPad|iPod|Mobile/i.test(userAgent()) || detectIOS();
};

const STANDALONE_QUERY = '(display-mode: standalone)';
/** Running as the installed app (opened from the home-screen icon), not in a browser tab. */
export const detectStandalone = () =>
  typeof window !== 'undefined' &&
  ((window.matchMedia && window.matchMedia(STANDALONE_QUERY).matches) || window.navigator.standalone === true);

/**
 * @returns {{
 *   isInstallable: boolean,   // mobile, not already running as an installed app, and installable now
 *   isIOS: boolean,
 *   showIOSModal: boolean,    // whether the iOS instructions dialog should be open
 *   setShowIOSModal: (open: boolean) => void,
 *   closeIOSModal: () => void,
 *   promptInstall: () => Promise<'accepted' | 'dismissed' | 'ios-instructions' | 'unavailable'>,
 * }}
 */
export function usePWAInstall() {
  const [, rerender] = useReducer((n) => n + 1, 0);
  const [isStandalone, setIsStandalone] = useState(detectStandalone);
  const [showIOSModal, setShowIOSModal] = useState(false);
  const isIOS = useMemo(detectIOS, []);
  const isMobile = useMemo(detectMobile, []);

  useEffect(() => {
    subscribers.add(rerender);
    const media = window.matchMedia ? window.matchMedia(STANDALONE_QUERY) : null;
    const onDisplayModeChange = () => setIsStandalone(detectStandalone());
    if (media && media.addEventListener) media.addEventListener('change', onDisplayModeChange);
    return () => {
      subscribers.delete(rerender);
      if (media && media.removeEventListener) media.removeEventListener('change', onDisplayModeChange);
    };
  }, []);

  // Android/Chrome: only once the browser has offered the install. iOS: always (manual steps).
  const isInstallable = isMobile && !isStandalone && !installedThisSession && (isIOS || deferredPrompt !== null);

  const promptInstall = useCallback(async () => {
    if (isIOS) {
      setShowIOSModal(true);
      return 'ios-instructions';
    }
    const event = deferredPrompt;
    if (!event) return 'unavailable';
    deferredPrompt = null; // a prompt event can be used only once
    notify();
    event.prompt();
    const { outcome } = await event.userChoice;
    return outcome;
  }, [isIOS]);

  const closeIOSModal = useCallback(() => setShowIOSModal(false), []);

  return { isInstallable, isIOS, showIOSModal, setShowIOSModal, closeIOSModal, promptInstall };
}

export default usePWAInstall;
