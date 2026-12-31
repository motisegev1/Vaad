// One way to turn a failed API response into a Hebrew message the user can act on.
//
//   if (!response.ok) throw await apiError(response, 'שגיאה בשמירת ההוצאה');
//
// The server answers validation failures with { success: false, message: '<Hebrew>', errors: { field: [..] } }.
// English / technical texts (stack traces, ProblemDetails titles) are never shown - the fallback is used instead.

const HEBREW = /[\u0590-\u05FF]/;

/** The current building is open to this user for viewing only (attribute set by Layout.jsx, rule in index.css). */
export const isViewOnly = () => document.documentElement.hasAttribute('data-view-only');
export const VIEW_ONLY_MESSAGE = 'ההרשאה שלך היא לצפייה בלבד. להוספה, עריכה או מחיקה יש לפנות למנהל הבניין.';

export const NETWORK_MESSAGE = 'אין חיבור לשרת. יש לבדוק את החיבור לאינטרנט ולנסות שוב.';

const byStatus = (status) => {
  if (status === 401) return 'פג תוקף החיבור. יש להתחבר מחדש למערכת.';
  if (status === 403) return 'אין לך הרשאה לבצע פעולה זו.';
  if (status === 404) return 'המידע המבוקש לא נמצא.';
  if (status === 413) return 'הקובץ גדול מדי.';
  if (status === 429) return 'יותר מדי ניסיונות. אנא נסה שוב בעוד כמה דקות.';
  return null;
};

const firstFieldError = (errors) => {
  if (!errors || typeof errors !== 'object') return null;
  return Object.values(errors).flat().find((m) => typeof m === 'string' && HEBREW.test(m)) || null;
};

/** Hebrew message from a response body (string, already read) and status. */
export const messageFromBody = (text, status, fallback = 'הפעולה נכשלה. אנא נסה שוב.') => {
  let data = text;
  try { data = text ? JSON.parse(text) : null; } catch { /* plain text body */ }

  const candidates = typeof data === 'string'
    ? [data]
    : [data?.message, typeof data?.error === 'string' ? data.error : null, firstFieldError(data?.errors), data?.title];
  const message = candidates.find((m) => typeof m === 'string' && m.length <= 500 && !m.trimStart().startsWith('<') && HEBREW.test(m));
  return message || byStatus(status) || fallback;
};

/** Reads a failed response (its body is consumed) and returns an Error with a Hebrew message, .status, .errors, .code and .body. */
export const apiError = async (response, fallback) => {
  let text = '';
  try { text = await response.text(); } catch { /* body already gone */ }
  const error = new Error(response.status === 403 && isViewOnly() ? VIEW_ONLY_MESSAGE : messageFromBody(text, response.status, fallback));
  error.status = response.status;
  try {
    const body = JSON.parse(text);
    error.errors = body?.errors;
    error.code = body?.code; // e.g. 'person_exists'
    error.body = body;
  } catch { /* not JSON */ }
  return error;
};
