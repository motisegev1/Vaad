import { causeOf, parseServerTiming } from './perfDebug';

test('the times of the server are read from the header', () => {
  expect(parseServerTiming('app;dur=412.0, db;dur=35.2;desc=4, log;dur=310.5')).toEqual({ app: 412, db: 35.2, dbCount: 4, log: 310.5 });
  expect(parseServerTiming(null)).toEqual({});
});

test('the largest part is named', () => {
  expect(causeOf({ wait: 430, server: 412, sql: 35, log: 310, download: 2 })).toBe('כתיבת לוג בשרת (310ms)');
  expect(causeOf({ wait: 900, server: 100, sql: 50, log: 0, download: 2 })).toBe('רשת / המתנה בתור (800ms)');
  expect(causeOf({ wait: 900 })).toContain('אין נתוני שרת');
});
