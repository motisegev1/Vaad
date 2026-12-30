// Shared form checks, run before every save so a bad value never reaches the server.
//
//   const { isValid, errors, firstError } = validateFields(formData, {
//     fullName: { label: 'שם מלא', required: true, maxLength: 100 },
//     email:    { label: 'דואר אלקטרוני', type: 'email' },
//     amount:   { label: 'סכום', type: 'number', required: true, moreThan: 0, max: MAX_AMOUNT },
//     floor:    { label: 'קומה', type: 'int', min: -10, max: 200 },
//   });
//   if (!isValid) { setErrors(errors); toast.error('יש לתקן את הפרטים', firstError); return; }
//
// Send numbers with toInt / toNumber: they give null for an empty or non-numeric value (never NaN or '').

export const MAX_AMOUNT = 10000000;

export const isBlank = (value) => value === null || value === undefined || String(value).trim() === '';

/** Strict: '12' -> 12, '12.5' -> 12.5; '', 'abc', '12abc', '1,200' -> null. */
export const toNumber = (value) => {
  if (isBlank(value)) return null;
  const text = String(value).trim();
  if (!/^[+-]?(\d+(\.\d*)?|\.\d+)$/.test(text)) return null;
  const n = Number(text);
  return Number.isFinite(n) ? n : null;
};

/** Strict whole number that fits a server int; '12.0' -> 12, '12.5' -> null. */
export const toInt = (value) => {
  const n = toNumber(value);
  return n !== null && Number.isInteger(n) && Math.abs(n) <= 2147483647 ? n : null;
};

export const isValidEmail = (value) => /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(String(value ?? '').trim());

/** Israeli phone: 9-10 digits with a leading 0, or the same with a 972 prefix. Dashes and spaces are fine, letters are not. */
export const isValidPhone = (value) => {
  const text = String(value ?? '').trim();
  if (!/^[\d\s()+.-]+$/.test(text)) return false;
  let digits = text.replace(/\D/g, '');
  if (digits.startsWith('972')) digits = `0${digits.slice(3).replace(/^0/, '')}`;
  return /^0\d{8,9}$/.test(digits);
};

/** A real calendar date with a sane year (a half-typed year such as 0002 or 20266 is rejected). */
export const isValidDate = (value) => {
  if (isBlank(value)) return false;
  const date = value instanceof Date ? value : new Date(value);
  const year = date.getFullYear();
  return !Number.isNaN(date.getTime()) && year >= 1900 && year <= 2100;
};

const checkField = (value, rule, data) => {
  const { label, required, type = 'text', min, max, maxMessage, moreThan, minLength, maxLength, validate } = rule;

  if (isBlank(value)) return required ? `שדה חובה — יש למלא ${label}` : null;

  if (type === 'int' || type === 'number') {
    const n = type === 'int' ? toInt(value) : toNumber(value);
    if (n === null) return type === 'int' ? `${label}: יש להזין מספר שלם בלבד` : `${label}: יש להזין מספר בלבד`;
    if (moreThan !== undefined && n <= moreThan) return `${label}: יש להזין מספר גדול מ-${moreThan}`;
    if (min !== undefined && n < min) return `${label}: הערך המינימלי הוא ${min}`;
    if (max !== undefined && n > max) return maxMessage || `${label}: הערך המקסימלי הוא ${max.toLocaleString('he-IL')}`;
  }
  if (type === 'email' && !isValidEmail(value)) return `${label}: כתובת המייל אינה תקינה`;
  if (type === 'phone' && !isValidPhone(value)) return `${label}: מספר הטלפון אינו תקין (9-10 ספרות)`;
  if (type === 'date' && !isValidDate(value)) return `${label}: התאריך אינו תקין`;

  const length = String(value).trim().length;
  if (minLength !== undefined && length < minLength) return `${label}: יש להזין לפחות ${minLength} תווים`;
  if (maxLength !== undefined && length > maxLength) return `${label}: עד ${maxLength} תווים`;

  return validate ? validate(value, data) || null : null;
};

/** rules: { field: { label, required, type, min, max, moreThan, minLength, maxLength, validate(value, data) } } */
export const validateFields = (data, rules) => {
  const errors = {};
  Object.entries(rules).forEach(([field, rule]) => {
    const message = checkField(data?.[field], rule, data);
    if (message) errors[field] = message;
  });
  const messages = Object.values(errors);
  return { isValid: messages.length === 0, errors, firstError: messages[0] || '' };
};
