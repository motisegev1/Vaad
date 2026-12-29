import { toInt, toNumber, isValidEmail, isValidPhone, isValidDate, validateFields } from './formValidation';
import { messageFromBody } from './apiError';

test('toNumber / toInt never return NaN or a partial number', () => {
  ['', '  ', null, undefined, 'abc', '12abc', '1,200', NaN, 'Infinity', '1e5'].forEach((v) => {
    expect(toNumber(v)).toBeNull();
    expect(toInt(v)).toBeNull();
  });
  expect(toNumber('12.5')).toBe(12.5);
  expect(toNumber(0)).toBe(0);
  expect(toInt('12.0')).toBe(12);
  expect(toInt('12.5')).toBeNull();
  expect(toInt('99999999999')).toBeNull();
});

test('email, phone and date', () => {
  expect(isValidEmail(' a@b.co ')).toBe(true);
  ['a@b', 'a b@c.co', 'a@b.co,c@d.co', ''].forEach((v) => expect(isValidEmail(v)).toBe(false));
  ['050-1234567', '0501234567', '03-1234567', '+972-50-1234567', '9720501234567'].forEach((v) => expect(isValidPhone(v)).toBe(true));
  ['', '123', '05012345678', '050-12345ab', '1501234567'].forEach((v) => expect(isValidPhone(v)).toBe(false));
  expect(isValidDate('2026-12-24')).toBe(true);
  ['', 'x', '0002-01-01', null].forEach((v) => expect(isValidDate(v)).toBe(false));
});

test('validateFields', () => {
  const rules = {
    name: { label: 'שם', required: true, maxLength: 3 },
    amount: { label: 'סכום', type: 'number', required: true, moreThan: 0 },
    floor: { label: 'קומה', type: 'int' },
  };
  expect(validateFields({ name: 'אבג', amount: '5', floor: '' }, rules).isValid).toBe(true);
  const bad = validateFields({ name: '  ', amount: 0, floor: 'שתיים' }, rules);
  expect(Object.keys(bad.errors)).toEqual(['name', 'amount', 'floor']);
  expect(bad.firstError).toContain('שם');
});

test('messageFromBody shows Hebrew only', () => {
  expect(messageFromBody('{"message":"סכום חובה"}', 400)).toBe('סכום חובה');
  expect(messageFromBody('{"title":"One or more validation errors occurred.","errors":{"A":["שדה חובה"]}}', 400)).toBe('שדה חובה');
  expect(messageFromBody('{"message":"Internal server error"}', 500, 'נכשל')).toBe('נכשל');
  expect(messageFromBody('<html>שגיאה</html>', 502, 'נכשל')).toBe('נכשל');
  expect(messageFromBody('', 403)).toContain('הרשאה');
});

test('maxMessage replaces the default text only above the maximum', () => {
  const rules = { apartments: { label: 'מספר דירות', type: 'int', required: true, min: 1, max: 100, maxMessage: 'גדול מדי' } };
  expect(validateFields({ apartments: '100' }, rules).isValid).toBe(true);
  expect(validateFields({ apartments: '101' }, rules).firstError).toBe('גדול מדי');
  expect(validateFields({ apartments: '0' }, rules).firstError).toBe('מספר דירות: הערך המינימלי הוא 1');
});
