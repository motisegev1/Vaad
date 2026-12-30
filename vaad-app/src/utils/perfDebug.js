/*
 * Performance debug: prints to the console how long every API call took, and where the time went.
 *
 *   Turn on:   vaadDebug.on()    in the browser console, or open any page with ?debug=1   (stays on after a refresh)
 *   Turn off:  vaadDebug.off()   or ?debug=0
 *   Report:    vaadDebug.report()   all the calls since the page was opened, the slowest first
 *
 * Off (the default) nothing is wrapped and nothing is printed. Only the path, the times and the size are printed,
 * never the token, the body or the answer. The server / SQL / log times come from the Server-Timing header of the API.
 */
const KEY = 'vaad-perf-debug';
const API_URL = process.env.REACT_APP_API_URL || 'https://localhost:7204';

const calls = [];
const ms = (n) => Math.round(n);

const readSetting = () => {
  try { return localStorage.getItem(KEY) === '1'; } catch { return false; }
};
const saveSetting = (on) => {
  try { if (on) localStorage.setItem(KEY, '1'); else localStorage.removeItem(KEY); } catch { /* private mode: for this page only */ }
};

/** "app;dur=412.0, db;dur=35.2;desc=4, log;dur=310.5" -> { app: 412, db: 35.2, dbCount: 4, log: 310.5 } */
export const parseServerTiming = (header) => {
  const result = {};
  (header || '').split(',').forEach((part) => {
    const [name, ...fields] = part.trim().split(';');
    fields.forEach((field) => {
      const [key, value] = field.split('=');
      if (key === 'dur') result[name] = Number(value);
      if (key === 'desc' && name === 'db') result.dbCount = Number(value);
    });
  });
  return result;
};

// Ids stay (they tell the calls apart), long tokens do not
const pathOf = (url) => new URL(url, window.location.href).pathname.replace(/[^/]{40,}/g, '…');

/** Which part took most of the time, in words. */
export const causeOf = (call) => {
  if (call.server === undefined) return 'אין נתוני שרת (API ישן או שגיאת רשת)';
  const other = Math.max(0, call.server - (call.sql || 0) - (call.log || 0));
  const parts = [
    ['שאילתות SQL', call.sql || 0],
    ['כתיבת לוג בשרת', call.log || 0],
    ['קוד השרת', other],
    ['רשת / המתנה בתור', Math.max(0, call.wait - call.server)],
    ['הורדת התשובה', call.download || 0],
  ];
  const [name, time] = parts.reduce((max, part) => (part[1] > max[1] ? part : max));
  return `${name} (${ms(time)}ms)`;
};

const asTable = (list, from = 0) => list.map((c) => ({
  'קריאה': `${c.method} ${c.path}`,
  'סטטוס': c.status,
  'התחילה אחרי': ms(c.start - from),
  'סה״כ ms': c.total === undefined ? 'עוד רצה' : ms(c.total),
  'שרת': c.server === undefined ? '-' : ms(c.server),
  'מזה SQL': c.sql === undefined ? '-' : ms(c.sql),
  'מספר שאילתות': c.sqlCount ?? '-',
  'מזה לוג': c.log === undefined ? '-' : ms(c.log),
  'רשת והמתנה': c.server === undefined ? '-' : ms(Math.max(0, c.wait - c.server)),
  'הורדה': c.download === undefined ? '-' : ms(c.download),
  'KB': c.bytes === undefined ? '-' : Math.round(c.bytes / 102.4) / 10,
  'רוב הזמן': c.total === undefined ? '' : causeOf(c),
}));

const install = () => {
  if (window.fetch.isPerfDebug) return;
  const original = window.fetch;
  const wrapped = async (input, options) => {
    const url = typeof input === 'string' ? input : input?.url || String(input);
    if (!url.startsWith(API_URL)) return original.call(window, input, options);

    const call = { method: (options?.method || input?.method || 'GET').toUpperCase(), path: pathOf(url), start: performance.now() };
    calls.push(call);
    if (calls.length > 500) calls.shift();
    try {
      const response = await original.call(window, input, options);
      call.wait = performance.now() - call.start;
      call.status = response.status;
      const timing = parseServerTiming(response.headers.get('Server-Timing'));
      Object.assign(call, { server: timing.app, sql: timing.db, sqlCount: timing.dbCount, log: timing.log });
      // The page gets the original answer; the copy only measures the download
      response.clone().arrayBuffer().then((body) => { call.bytes = body.byteLength; }, () => {}).finally(() => {
        call.total = performance.now() - call.start;
        call.download = call.total - call.wait;
        // eslint-disable-next-line no-console
        console.log(`⏱ ${ms(call.total)}ms  ${call.method} ${call.path}  [${call.status}]  ${causeOf(call)}`);
      });
      return response;
    } catch (error) {
      call.wait = performance.now() - call.start;
      call.total = call.wait;
      call.status = 'נכשלה';
      // eslint-disable-next-line no-console
      console.log(`⏱ ${ms(call.total)}ms  ${call.method} ${call.path}  [נכשלה]`);
      throw error;
    }
  };
  wrapped.isPerfDebug = true;
  wrapped.original = original;
  window.fetch = wrapped;
};

const nothing = { step: () => {}, end: () => {} };

/**
 * Measures the load of one screen: const load = startLoad('דשבורד'); load.step('...'); load.end();
 * end() prints the steps, all the API calls of that time (also of other parts of the page) and the slowest one.
 */
export const startLoad = (name) => {
  if (!window.fetch.isPerfDebug) return nothing;
  const start = performance.now();
  const steps = [];
  let last = start;
  return {
    step: (label) => {
      const now = performance.now();
      steps.push({ 'שלב': label, 'ms': ms(now - last), 'מתחילת הטעינה': ms(now - start) });
      last = now;
    },
    // Waits a moment, so the last answers are counted too
    end: () => {
      const total = performance.now() - start;
      setTimeout(() => {
        const during = calls.filter((c) => c.start >= start - 5 && c.start <= start + total);
        const slowest = during.filter((c) => c.total !== undefined).sort((a, b) => b.total - a.total)[0];
        /* eslint-disable no-console */
        console.group(`📊 טעינת ${name}: ${ms(total)}ms  (התחילה ${ms(start)}ms אחרי פתיחת הדף, ${during.length} קריאות לשרת)`);
        console.table(steps);
        console.table(asTable(during, start));
        if (slowest) console.log(`הקריאה האיטית ביותר: ${slowest.path} – ${ms(slowest.total)}ms, רוב הזמן: ${causeOf(slowest)}`);
        console.groupEnd();
        /* eslint-enable no-console */
      }, 50);
    },
  };
};

const vaadDebug = {
  on: () => { saveSetting(true); install(); return 'מדידת הזמנים פועלת. יש לרענן את הדף (F5) כדי למדוד את הטעינה מההתחלה.'; },
  off: () => { saveSetting(false); if (window.fetch.isPerfDebug) window.fetch = window.fetch.original; return 'מדידת הזמנים כבויה.'; },
  // eslint-disable-next-line no-console
  report: () => { console.table(asTable([...calls].sort((a, b) => (b.total || 0) - (a.total || 0)))); return `${calls.length} קריאות`; },
};

export const setupPerfDebug = () => {
  window.vaadDebug = vaadDebug;
  const asked = /[?&]debug=([01])\b/.exec(window.location.href)?.[1]; // before or after the # of the route
  if (asked === '1') saveSetting(true);
  if (asked === '0') saveSetting(false);
  if (asked !== '0' && (asked === '1' || readSetting())) {
    install();
    // eslint-disable-next-line no-console
    console.log('⏱ מדידת הזמנים פועלת. לכיבוי: vaadDebug.off()   לסיכום: vaadDebug.report()');
  }
};
