// Texts and small helpers shared by the vaad screen and the tenant portal.
// startsAt is Israel wall-clock time without a time zone ("2026-12-29T19:30:00"): it is read as text, never converted.

export const LOCATIONS = [
  { value: 'Lobby', label: 'לובי הבניין' },
  { value: 'Hybrid', label: 'חדר דיירים + זום' },
  { value: 'Zoom', label: 'פגישת זום בלבד' },
];
export const locationLabel = (mode) => LOCATIONS.find((l) => l.value === mode)?.label || '';

export const AGENDA_KINDS = [
  { value: 'Vote', label: 'הצבעה' },
  { value: 'Discussion', label: 'דיון' },
  { value: 'Info', label: 'לידיעה' },
];
export const kindLabel = (kind) => AGENDA_KINDS.find((k) => k.value === kind)?.label || '';

export const CHOICES = [
  { value: 'For', label: 'בעד', icon: 'thumb_up' },
  { value: 'Against', label: 'נגד', icon: 'thumb_down' },
  { value: 'Abstain', label: 'נמנע/ת', icon: 'remove_circle_outline' },
];
export const choiceLabel = (choice) => CHOICES.find((c) => c.value === choice)?.label || '';

export const votesText = (v) => `${v.for} בעד / ${v.against} נגד / ${v.abstain} נמנעים`;

export const meetingDate = (startsAt) => {
  const [y, m, d] = startsAt.slice(0, 10).split('-');
  return `${d}.${m}.${y}`;
};
export const meetingTime = (startsAt) => startsAt.slice(11, 16);
export const meetingDay = (startsAt) => {
  const [y, m, d] = startsAt.slice(0, 10).split('-').map(Number);
  return new Intl.DateTimeFormat('he-IL', { weekday: 'long' }).format(new Date(y, m - 1, d));
};

export const agendaMinutes = (agenda) => agenda.reduce((sum, item) => sum + (item.minutes || 0), 0);

export const apartmentsText = (n) => (n === 1 ? 'דירה אחת' : `${n} דירות`);

// In local work the link opens the local site: the live one may not have this version yet
const SITE = process.env.NODE_ENV === 'development' ? window.location.origin : 'https://vaad-ai.co.il';
export const PORTAL_LINK = `${SITE}/#/tenant/meetings`;

const whatsAppDetails = (meeting) => [
  `*${meeting.title}*`,
  `מועד: ${meetingDay(meeting.startsAt)}, ${meetingDate(meeting.startsAt)} בשעה ${meetingTime(meeting.startsAt)}`,
  `מיקום: ${locationLabel(meeting.locationMode)}`,
  meeting.zoomUrl && `קישור לזום: ${meeting.zoomUrl}`,
];
export const inviteMessage = (meeting) => [
  'שלום לכולם, ועד הבית מזמין אתכם לאסיפת דיירים.',
  ...whatsAppDetails(meeting),
  '',
  'לאישור הגעה, הצבעה וייפוי כוח:',
  PORTAL_LINK,
].filter((line) => line != null).join('\n');
export const reminderMessage = (meeting) => [
  'תזכורת: אסיפת הדיירים מתקרבת, ועדיין חסרים אישורי הגעה.',
  ...whatsAppDetails(meeting),
  '',
  'אפשר לאשר הגעה או לחתום על ייפוי כוח כאן:',
  PORTAL_LINK,
].filter((line) => line != null).join('\n');

const icsText = (s) => String(s || '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1');
const icsStamp = (d) => {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}T${p(d.getHours())}${p(d.getMinutes())}00`;
};

/** Calendar file for one meeting. An hour long unless the agenda says otherwise. */
export const meetingIcs = (meeting, address) => {
  const [y, m, d] = meeting.startsAt.slice(0, 10).split('-').map(Number);
  const [hh, mm] = meetingTime(meeting.startsAt).split(':').map(Number);
  const end = new Date(y, m - 1, d, hh, mm + (agendaMinutes(meeting.agenda) || 60));
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Vaad AI//Meetings//HE', 'BEGIN:VEVENT',
    `UID:meeting-${meeting.id}@vaad-ai.co.il`,
    `DTSTAMP:${icsStamp(new Date())}`,
    // Local time without a zone: shown at the same hour the vaad typed
    `DTSTART:${icsStamp(new Date(y, m - 1, d, hh, mm))}`,
    `DTEND:${icsStamp(end)}`,
    `SUMMARY:${icsText(meeting.title)}`,
    `LOCATION:${icsText([locationLabel(meeting.locationMode), address].filter(Boolean).join(', '))}`,
    ...(meeting.zoomUrl ? [`DESCRIPTION:${icsText(`קישור לזום: ${meeting.zoomUrl}`)}`, `URL:${meeting.zoomUrl}`] : []),
    'END:VEVENT', 'END:VCALENDAR',
  ].join('\r\n');
};

export const downloadIcs = (meeting, address) => {
  const url = URL.createObjectURL(new Blob([meetingIcs(meeting, address)], { type: 'text/calendar;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = 'meeting.ics';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
};
