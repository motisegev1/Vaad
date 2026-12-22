// Anonymous visit tracking for the public site (landing page / registration), shown in the admin app's
// "ביקורים באתר" screen. Server side: Vaad_Api Controllers/SiteAnalyticsController.cs.
//
// Privacy: a random browser id in localStorage (no name / email / IP is sent by this file), the page and what was
// opened (registration, login, contact), how far the page was scrolled, the referring site and utm_* campaign
// parameters. Browsers with "Do Not Track" / Global Privacy Control send nothing. The browser id is linked to an
// account only when it registers or logs in (the X-Visitor-Id header on those requests: visitorHeaders()).

const API_URL = process.env.REACT_APP_API_URL || 'https://localhost:7204';
const VISITOR_KEY = 'bildi_vid';
const SESSION_KEY = 'bildi_sid';
const SESSION_TIMEOUT_MS = 30 * 60 * 1000;
const FLUSH_DELAY_MS = 3000;

let queue = [];
let flushTimer = null;
let listenersReady = false;
let firstBatchSent = false;

const uuid = () => {
  if (window.crypto?.randomUUID) return window.crypto.randomUUID();
  const b = window.crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
};

export const trackingDisabled = () =>
  navigator.doNotTrack === '1' || window.doNotTrack === '1' || navigator.globalPrivacyControl === true;

export const getVisitorId = () => {
  if (trackingDisabled()) return null;
  try {
    let id = localStorage.getItem(VISITOR_KEY);
    if (!id) {
      id = uuid();
      localStorage.setItem(VISITOR_KEY, id);
    }
    return id;
  } catch {
    return null; // storage blocked: no tracking
  }
};

// A session ends after 30 minutes without activity.
const getSessionId = () => {
  try {
    const now = Date.now();
    const saved = JSON.parse(sessionStorage.getItem(SESSION_KEY) || 'null');
    const id = saved && now - saved.at < SESSION_TIMEOUT_MS ? saved.id : uuid();
    sessionStorage.setItem(SESSION_KEY, JSON.stringify({ id, at: now }));
    return id;
  } catch {
    return null;
  }
};

/** Headers for the login / registration requests, so the server can link this browser to the account. */
export const visitorHeaders = () => {
  const id = getVisitorId();
  return id ? { 'X-Visitor-Id': id } : {};
};

const campaign = () => {
  // HashRouter: utm_* can be in the real query string or after the hash (#/?utm_source=...)
  const params = new URLSearchParams(window.location.search);
  const hashQuery = window.location.hash.split('?')[1];
  if (hashQuery) new URLSearchParams(hashQuery).forEach((v, k) => !params.has(k) && params.set(k, v));
  return {
    utmSource: params.get('utm_source') || undefined,
    utmMedium: params.get('utm_medium') || undefined,
    utmCampaign: params.get('utm_campaign') || undefined
  };
};

const externalReferrer = () => {
  try {
    if (!document.referrer) return undefined;
    return new URL(document.referrer).host === window.location.host ? undefined : document.referrer;
  } catch {
    return undefined;
  }
};

const flush = () => {
  clearTimeout(flushTimer);
  flushTimer = null;
  if (queue.length === 0) return;
  const visitorId = getVisitorId();
  if (!visitorId) {
    queue = [];
    return;
  }
  const payload = {
    visitorId,
    sessionId: getSessionId(),
    language: navigator.language,
    events: queue.splice(0, 30)
  };
  if (!firstBatchSent) {
    Object.assign(payload, { referrer: externalReferrer(), ...campaign() });
    firstBatchSent = true;
  }
  // text/plain: a "simple" cross-origin request (no CORS preflight), and sendBeacon still delivers it while the page closes
  const body = JSON.stringify(payload);
  const url = `${API_URL}/api/SiteAnalytics/track`;
  let sent = false;
  try {
    sent = navigator.sendBeacon?.(url, new Blob([body], { type: 'text/plain' })) === true;
  } catch {
    sent = false;
  }
  if (!sent) {
    fetch(url, { method: 'POST', body, keepalive: true, headers: { 'Content-Type': 'text/plain' } }).catch(() => {});
  }
  if (queue.length) flush();
};

const ensureListeners = () => {
  if (listenersReady) return;
  listenersReady = true;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flush();
  });
  window.addEventListener('pagehide', flush);
};

/**
 * Queues one event: 'pageview' | 'scroll' (value = percent) | 'register_open' | 'login_open' | 'contact_open'.
 * Sent in batches (a few seconds later, or when the page is hidden / closed).
 */
export const track = (type, { path, value } = {}) => {
  if (trackingDisabled()) return;
  ensureListeners();
  queue.push({ type, path: path || window.location.hash.replace(/^#/, '').split('?')[0] || '/', value });
  if (type === 'pageview' && !firstBatchSent) {
    flush(); // the first pageview goes out at once, so even a quick bounce is counted
    return;
  }
  if (!flushTimer) flushTimer = setTimeout(flush, FLUSH_DELAY_MS);
};

/**
 * Reports scroll depth (25 / 50 / 75 / 100 %) of the window once per mark. Returns the cleanup function.
 * Usage: useEffect(() => trackScrollDepth('/'), []);
 */
export const trackScrollDepth = (path) => {
  if (trackingDisabled()) return () => {};
  const reached = new Set();
  let ticking = false;
  const check = () => {
    ticking = false;
    const doc = document.documentElement;
    const scrollable = doc.scrollHeight - window.innerHeight;
    const percent = scrollable <= 0 ? 100 : Math.round((window.scrollY / scrollable) * 100);
    [25, 50, 75, 100].forEach((mark) => {
      if (percent >= mark - 2 && !reached.has(mark)) {
        reached.add(mark);
        track('scroll', { path, value: mark });
      }
    });
  };
  const onScroll = () => {
    if (!ticking) {
      ticking = true;
      window.requestAnimationFrame(check);
    }
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  return () => window.removeEventListener('scroll', onScroll);
};
