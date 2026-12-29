import { verificationResend } from './verificationResend';

beforeEach(() => localStorage.clear());

test('the wait is a minute unless the server says otherwise', () => {
  const now = Date.now();
  expect(verificationResend.save('a@b.co')).toBeGreaterThanOrEqual(now + 60000);
  expect(verificationResend.save('a@b.co', 20)).toBeLessThan(now + 30000);
});

test('the wait belongs to one address', () => {
  const at = verificationResend.save('A@b.co', 60);
  expect(verificationResend.read(' a@B.co ')).toBe(at);
  expect(verificationResend.read('other@b.co')).toBe(0);
});

test('damaged storage does not block sending', () => {
  localStorage.setItem('verificationResend', '{');
  expect(verificationResend.read('a@b.co')).toBe(0);
});
