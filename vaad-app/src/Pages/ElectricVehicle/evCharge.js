// The charge of one EV meter reading, as shown in the summary and as saved.
import { toInt, toNumber } from '../../utils/formValidation';

const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

/** (counter − previous) × price, less what was paid. Zeros until there is a reading; never negative for a lower reading. */
export const calculateCharge = ({ counter, previousCounter, powerConsumption, totalMoneyPaid }) => {
  const now = toNumber(counter);
  const difference = now === null ? 0 : round2(now - (toNumber(previousCounter) ?? 0));
  const consumption = Math.max(difference, 0);
  const total = round2(consumption * (toNumber(powerConsumption) ?? 0));
  return { consumption, total, balance: round2(total - (toNumber(totalMoneyPaid) ?? 0)), lowerReading: difference < 0 };
};

/** The tenant's newest record (of two on the same date, the one added last), or null. */
export const latestReading = (records, userId) =>
  (records || [])
    .filter((r) => String(r.userID) === String(userId))
    .sort((a, b) => String(b.date).localeCompare(String(a.date)) || b.id - a.id)[0] || null;

/** An apartment's parking field may hold several numbers: "12, 13" -> ['12', '13']; anything that is not a number is dropped. */
export const parkingNumbers = (value) =>
  [...new Set(String(value ?? '').split(',').map((p) => p.trim()).filter((p) => toInt(p) !== null && toInt(p) >= 0))];
