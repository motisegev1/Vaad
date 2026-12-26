// Typing rules of the HH:MM field (components/ui/TimeInput.jsx)

export const isTime = (value) => /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

/** What is wrong with a time the user left or tries to save ('' when nothing is). */
export const timeProblem = (value) => {
  if (isTime(value)) return '';
  return value ? 'השעה לא הושלמה. יש להזין 4 ספרות, לדוגמה 19:30.' : 'יש להזין שעה.';
};

const digitsOf = (text) => text.replace(/\D/g, '');

// How many of the digits, from the start, can begin a real time
const validLength = (digits) => {
  let n = 0;
  while (n < Math.min(digits.length, 4)) {
    const allowed = [/[0-2]/, digits[0] === '2' ? /[0-3]/ : /\d/, /[0-5]/, /\d/][n];
    if (!allowed.test(digits[n])) break;
    n += 1;
  }
  return n;
};

/**
 * The field after an edit. An insertion that makes an impossible time is blocked as a whole: `current` stays.
 * Deleting always works, and keeps only what can still begin a time (19:30 without the 1 cannot stay 9:30).
 */
export const applyTimeEdit = (current, raw, caret, deleting) => {
  let digits = digitsOf(raw);
  const valid = validLength(digits);
  if (!deleting && (valid < digits.length || /[^\d:]/.test(raw))) {
    return { value: current, caret: Math.max(0, caret - Math.max(0, raw.length - current.length)) };
  }
  digits = digits.slice(0, valid);
  // The colon comes right after the second digit; when deleting it is not put back, or it could never be deleted
  const colon = digits.length > 2 || (digits.length === 2 && !deleting);
  const value = colon ? `${digits.slice(0, 2)}:${digits.slice(2)}` : digits;
  const before = Math.min(digitsOf(raw.slice(0, caret)).length, digits.length);
  return { value, caret: before + (colon && (before > 2 || (before === 2 && !deleting)) ? 1 : 0) };
};

/** Digits of pasted text; "9:30" becomes 0930, and seconds ("19:30:00") are dropped. */
export const pastedTime = (text) => {
  const time = text.match(/(\d{1,2}):(\d{2})/);
  return time ? time[1].padStart(2, '0') + time[2] : digitsOf(text);
};
