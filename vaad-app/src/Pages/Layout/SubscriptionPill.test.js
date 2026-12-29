import { subscriptionPillStatus, showRenewalReminder, renewalText } from './SubscriptionPill';

const at = (y, m, d, h = 0) => new Date(y, m - 1, d, h);

const paid = (end) => subscriptionPillStatus({
  isExpired: false,
  nextPaymentDue: end.toISOString(),
  details: { trialActive: false, paymentActive: true, trialDaysRemaining: 0, paymentDaysRemaining: 1 },
});

describe('subscription renewal reminder', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(at(2027, 1, 10, 9));
  });
  afterEach(() => jest.useRealTimers());

  test.each([
    [at(2027, 1, 25, 15), 15, false],
    [at(2027, 1, 24, 15), 14, true],
    [at(2027, 1, 11, 8), 1, true],
    [at(2027, 1, 10, 15), 0, true],
  ])('ends %s: %i days left, shown: %s', (end, days, shown) => {
    const status = paid(end);
    expect(status.days).toBe(days);
    expect(showRenewalReminder(status)).toBe(shown);
  });

  test('an end at midnight does not count the day that starts then', () => {
    expect(paid(at(2027, 1, 11)).days).toBe(0);
    expect(paid(at(2027, 1, 12)).days).toBe(1);
  });

  test('a daylight saving change does not shift the count', () => {
    jest.setSystemTime(at(2027, 3, 20, 9));
    expect(paid(at(2027, 3, 30, 12)).days).toBe(10);
  });

  test('nothing for a late building or an unknown date', () => {
    const late = subscriptionPillStatus({ isExpired: true, nextPaymentDue: at(2027, 1, 5).toISOString() });
    expect(late.kind).toBe('late');
    expect(showRenewalReminder(late)).toBe(false);
    expect(showRenewalReminder(subscriptionPillStatus({ isExpired: false }))).toBe(false);
    expect(showRenewalReminder(null)).toBe(false);
  });

  test('text', () => {
    expect(renewalText(0)).toBe('המנוי מסתיים היום');
    expect(renewalText(1)).toBe('המנוי מסתיים בעוד יום אחד');
    expect(renewalText(14)).toBe('המנוי מסתיים בעוד 14 ימים');
  });
});
