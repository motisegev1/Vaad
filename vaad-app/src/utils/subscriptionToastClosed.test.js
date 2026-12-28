import { subscriptionToastClosed } from './subscriptionToastClosed';
import { authStorage } from './authStorage';

beforeEach(() => sessionStorage.clear());

test('closing is remembered per building', () => {
  subscriptionToastClosed.add(3);
  expect(subscriptionToastClosed.has(3)).toBe(true);
  expect(subscriptionToastClosed.has(4)).toBe(false);
  subscriptionToastClosed.add(4);
  expect(subscriptionToastClosed.has(3)).toBe(true);
});

test('a new login or a logout shows it again', () => {
  subscriptionToastClosed.add(3);
  authStorage.start('t', true);
  expect(subscriptionToastClosed.has(3)).toBe(false);
});

test('a broken value counts as not closed', () => {
  sessionStorage.setItem('vaad_subscription_toast_closed', '{x');
  expect(subscriptionToastClosed.has(3)).toBe(false);
});
