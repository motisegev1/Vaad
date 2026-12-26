import { inviteMessage, meetingDate, meetingIcs, meetingTime } from './meetingLabels';

const meeting = {
  id: 7, title: 'שיפוץ לובי, הצבעה', startsAt: '2026-12-29T19:30:00', locationMode: 'Hybrid', zoomUrl: 'https://zoom.us/j/1',
  agenda: [{ minutes: 15 }, { minutes: 40 }, { minutes: null }],
};

test('the time is shown exactly as the vaad typed it', () => {
  expect(meetingDate(meeting.startsAt)).toBe('29.12.2026');
  expect(meetingTime(meeting.startsAt)).toBe('19:30');
});

test('calendar file: local time, length from the agenda, escaped text', () => {
  const ics = meetingIcs(meeting, 'הרצל 10');
  expect(ics).toContain('DTSTART:20261229T193000\r\n');
  expect(ics).toContain('DTEND:20261229T202500\r\n');
  expect(ics).toContain('SUMMARY:שיפוץ לובי\\, הצבעה');
});

test('a meeting without an agenda lasts an hour, also over midnight', () => {
  expect(meetingIcs({ ...meeting, startsAt: '2026-12-31T23:30:00', agenda: [] })).toContain('DTEND:20270101T003000');
});

test('the WhatsApp invitation has the zoom link only when there is one', () => {
  expect(inviteMessage(meeting)).toContain('https://zoom.us/j/1');
  expect(inviteMessage({ ...meeting, zoomUrl: null })).not.toMatch(/זום: |null/);
});
