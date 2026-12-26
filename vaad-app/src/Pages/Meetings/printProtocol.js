import { toast } from '../../components/ui/feedback';
import { locationLabel, meetingDate, meetingTime, votesText } from './meetingLabels';

const h = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const list = (title, items) => (items.length ? `<h2>${title}</h2><ol>${items.map((i) => `<li>${i}</li>`).join('')}</ol>` : '');

export const protocolHtml = (m, buildingName) => {
  const present = m.apartments.filter((a) => a.attendance && !a.proxy).map((a) => `דירה ${a.number}${a.attendance === 'Zoom' ? ' (זום)' : ''}`);
  const proxies = m.apartments.filter((a) => a.proxy);
  return `<!DOCTYPE html>
<html lang="he" dir="rtl"><head><meta charset="utf-8"><title>${h(`פרוטוקול ${m.title} ${meetingDate(m.startsAt)}`)}</title>
<style>
  @page { size: A4; margin: 16mm; }
  body { font-family: Assistant, Arial, sans-serif; color: #0f172a; font-size: 13px; line-height: 1.5; margin: 0; }
  h1 { font-size: 20px; margin: 0; } h2 { font-size: 15px; margin: 18px 0 4px; break-after: avoid; } p { margin: 2px 0; }
  .muted { color: #475569; } .text { white-space: pre-wrap; } li { break-inside: avoid; } ol { margin: 0; padding-inline-start: 20px; }
  .sign { margin-top: 48px; display: flex; gap: 48px; } .sign span { border-top: 1px solid #94a3b8; padding-top: 4px; width: 200px; }
</style></head><body>
  <h1>פרוטוקול אסיפת דיירים</h1>
  <p><strong>${h(m.title)}</strong></p>
  <p class="muted">${h([buildingName, `${meetingDate(m.startsAt)} בשעה ${meetingTime(m.startsAt)}`, locationLabel(m.locationMode)].filter(Boolean).join(' · '))}</p>
  <h2>נוכחות</h2>
  <p>${m.quorum.attended} מתוך ${m.quorum.total} דירות, כולל ${m.proxies} ייפויי כוח. מניין חוקי (${m.quorum.required} דירות) ${m.quorum.attended >= m.quorum.required ? 'הושג' : 'לא הושג'}.</p>
  ${present.length ? `<p>נכחו: ${h(present.join(', '))}</p>` : ''}
  ${proxies.length ? `<p>ייפויי כוח: ${h(proxies.map((a) => `דירה ${a.number} ל${a.proxy.holderName}`).join(', '))}</p>` : ''}
  ${list('סדר יום והצבעות', m.agenda.map((i) => `${h(i.title)}${i.kind === 'Vote' ? `<br><span class="muted">תוצאה: ${votesText(i.votes)}</span>` : ''}`))}
  ${m.mainDecision ? `<h2>החלטה מרכזית</h2><p>${h(m.mainDecision)}</p>` : ''}
  <h2>סיכום והחלטות</h2><p class="text">${h(m.summary || 'טרם נכתב סיכום.')}</p>
  ${list('משימות להמשך', m.decisions.map((d) => h(d.description)))}
  <div class="sign"><span>חתימת יו״ר האסיפה</span><span>תאריך</span></div>
</body></html>`;
};

/** Opens the protocol in its own window with the print dialog, where it can be saved as a PDF */
export const printProtocol = (meeting, buildingName) => {
  const w = window.open('', '_blank');
  if (!w) {
    toast.error('חלון הפרוטוקול נחסם על ידי הדפדפן', 'יש לאשר חלונות קופצים ולנסות שוב.');
    return;
  }
  w.document.write(protocolHtml(meeting, buildingName));
  w.document.close();
  w.focus();
  setTimeout(() => w.print(), 250);
};
