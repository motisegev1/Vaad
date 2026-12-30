import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { apiError } from '../../utils/apiError';
import { toInt } from '../../utils/formValidation';

/*
 * Floating chat widget for the landing page (before login).
 * No AI: quick replies + keyword matching over FAQ_ITEMS, and a lead form that goes to the existing email flow.
 */

const API_URL = process.env.REACT_APP_API_URL || 'https://localhost:7204';

// The site's existing "contact us" endpoint: saves the inquiry and emails the team + a confirmation to the sender.
// If you move the chat to a dedicated endpoint (e.g. POST /api/contact), change it here; the body also carries
// source / apartments / message / chatQuestions as separate fields for that.
const CONTACT_ENDPOINT = `${API_URL}/api/Issue/AddIssue`;
const TEXT_LIMIT = 2000; // Issue.Text column size on the server

export const FAQ_ITEMS = [
  {
    id: 'pricing',
    question: 'כמה זה עולה?',
    keywords: ['מחיר', 'עולה', 'עלות', 'תשלום', 'חינם', 'ניסיון', 'מבצע', 'חבילה'],
    answer: 'המערכת מתומחרת לפי גודל הבניין וכוללת 14 יום ניסיון חינם ללא התחייבות. תרצה שנשלח לך הצעת מחיר מסודרת למייל?',
  },
  {
    id: 'tenant-portal',
    question: 'מה הדיירים מקבלים?',
    keywords: ['דייר', 'דיירים', 'פורטל', 'אפליקציה', 'מובייל', 'אייפון', 'אנדרואיד'],
    answer: 'לכל דייר יש פורטל אישי מותאם למובייל — אפשר לצפות בתשלומים, ביתרה ובקבלות, לעקוב אחרי הוצאות הבניין ולפתוח קריאות שירות.',
  },
  {
    id: 'payments',
    question: 'איך גובים תשלומים?',
    keywords: ['אשראי', 'ביט', 'bit', 'קבלה', 'קבלות', 'גבייה', 'חוב', 'חייבים', 'וואטסאפ'],
    answer: 'הדיירים משלמים לוועד כרגיל (העברה בנקאית, אשראי, ביט, מזומן או צ׳ק), והוועד רושם את התשלום במערכת או מייבא מאקסל. כל תשלום שנרשם שולח לדייר קבלה במייל, ויש הפקת דוח חובות מסודר לשליחה בוואטסאפ.',
  },
  {
    id: 'expenses',
    question: 'הוצאות, בנק ודוחות',
    keywords: ['הוצאות', 'בנק', 'דוח', 'דוחות', 'שקיפות', 'חשבונית', 'ספק'],
    answer: 'כל הוצאה מתועדת עם חשבונית וקטגוריה, המערכת מציגה יתרת בנק עדכנית ודוחות חודשיים שקופים לכל הדיירים.',
  },
  {
    id: 'service-calls',
    question: 'תקלות וקריאות שירות',
    keywords: ['תקלה', 'תקלות', 'תחזוקה', 'משימה', 'שירות', 'מעלית', 'ניקיון'],
    answer: 'דיירים פותחים קריאת שירות עם תמונה מהפורטל, והוועד עוקב אחרי סטטוס הטיפול והספקים ממסך המשימות.',
  },
  {
    id: 'lobby-tv',
    question: 'מסך טלוויזיה ללובי',
    keywords: ['טלוויזיה', 'לובי', 'מסך', 'תצוגה', 'qr'],
    answer: 'יש לנו מסך לובי ייעודי לטלוויזיה שמציג הודעות ועד, מצב גבייה וקוד QR לסריקה ישירה לפורטל הדיירים.',
  },
  {
    id: 'ev',
    question: 'עמדות טעינה לרכב חשמלי',
    keywords: ['חשמלי', 'רכב', 'טעינה', 'ev', 'עמדה'],
    answer: 'המערכת כוללת מודול ייעודי לניהול עמדות טעינה וחיוב צריכת החשמל של דיירים עם רכב חשמלי.',
  },
  {
    id: 'management',
    question: 'חברת ניהול / כמה בניינים',
    keywords: ['חברת ניהול', 'בניינים', 'מספר בניינים', 'פרויקטים'],
    answer: 'המערכת מתאימה גם לוועד בית עצמאי וגם לחברות ניהול — עם מעבר מהיר בין בניינים והרשאות משתמשים.',
  },
  {
    id: 'migration',
    question: 'מעבר מאקסל / איך מתחילים?',
    keywords: ['אקסל', 'excel', 'יבוא', 'מעבר', 'התחלה', 'הרשמה', 'אבטחה'],
    answer: 'אפשר לייבא את רשימת הדיירים מאקסל תוך דקות ולהתחיל לעבוד מיד. כל המידע שמור ומגובה בצורה מאובטחת.',
  },
];

const WELCOME = 'היי! 👋 אני העוזר של וועד AI. אפשר לבחור שאלה מהירה או לכתוב לי כל שאלה על ניהול ועד הבית.';
const FALLBACK = 'שאלה מצוינת! כדי שנוכל לתת לך תשובה מדויקת, השאר כאן פרטים ונחזור אליך בהקדם';
const LEAD_CTA = 'השארו פרטים ונחזור אליכם';
const SUCCESS = 'הפנייה נשלחה למייל שלנו! נחזור אליך בהקדם.';

const normalize = (text) => String(text || '')
  .toLowerCase()
  .replace(/[֑-ׇ]/g, '') // niqqud / cantillation
  .replace(/[״"׳'`.,!?;:()\-–—/\\]/g, ' ')
  .replace(/\s+/g, ' ')
  .trim();

// Case-insensitive substring match; the item with the most keyword hits wins (first one on a tie).
export function findFaqAnswer(text) {
  const q = normalize(text);
  if (!q) return null;
  let best = null;
  let bestScore = 0;
  for (const item of FAQ_ITEMS) {
    const score = item.keywords.reduce((n, kw) => (q.includes(normalize(kw)) ? n + 1 : n), 0);
    if (score > bestScore) { best = item; bestScore = score; }
  }
  return best;
}

const ChatIcon = ({ size = 22 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H10l-4.2 3.5c-.5.4-1.3.1-1.3-.6V16.9A2.5 2.5 0 0 1 4 14.5v-9Z" fill="currentColor" />
    <path d="M8 8.5h8M8 11.5h5" stroke="#4F46E5" strokeWidth="1.6" strokeLinecap="round" />
  </svg>
);
const CloseIcon = ({ size = 20 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M6 6l12 12M18 6 6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
  </svg>
);
const SendIcon = ({ size = 18 }) => (
  // Points left: the "forward" direction in RTL
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M20.5 3.5 3.8 10.6c-.8.3-.8 1.5 0 1.8l6.3 2.4 2.4 6.3c.3.8 1.5.8 1.8 0L21.4 4.4c.2-.6-.3-1.1-.9-.9Z" fill="currentColor" transform="scale(-1 1) translate(-24 0)" />
  </svg>
);

const ChevronDownIcon = ({ size = 24 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="m6 9.5 6 6 6-6" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

// Panel open/close (kept in the DOM so the transition runs both ways) + message pop-in.
const CHAT_CSS = `
.chat-panel {
  transform-origin: bottom left;
  transition: opacity 260ms ease, transform 340ms cubic-bezier(0.34, 1.56, 0.64, 1);
  opacity: 1;
  transform: translateY(0) scale(1);
  pointer-events: auto;
}
.chat-panel.is-closed {
  opacity: 0;
  transform: translateY(18px) scale(0.9);
  pointer-events: none;
}
@keyframes msgPop {
  from { opacity: 0; transform: translateY(8px) scale(0.97); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}
.chat-pop { animation: msgPop 260ms cubic-bezier(0.16, 1, 0.3, 1) both; }
@media (prefers-reduced-motion: reduce) {
  .chat-panel { transition: opacity 150ms linear; transform: none !important; }
  .chat-pop { animation: none; }
}
`;

let idSeq = 0;
const nextId = () => `m${++idSeq}`;

const pill = 'inline-flex items-center px-3 py-1.5 rounded-full bg-white border border-[#C7D2FE] text-[#4338CA] text-[13px] leading-5 font-semibold hover:bg-[#ECFDF5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5]/40 transition-colors';
const fieldClass = 'w-full h-10 px-3 rounded-lg border border-[#E5E7EB] bg-white text-[14px] text-[#111827] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#4F46E5] focus:ring-2 focus:ring-[#4F46E5]/15 aria-[invalid=true]:border-[#BE123C]';

function LeadForm({ questions, onSent }) {
  const [values, setValues] = useState({ fullName: '', phone: '', apartments: '', email: '', message: '' });
  const [errors, setErrors] = useState({});
  const [sending, setSending] = useState(false);
  const [serverError, setServerError] = useState('');
  const firstRef = useRef(null);

  useEffect(() => { firstRef.current?.focus({ preventScroll: true }); }, []);

  const set = (name) => (e) => {
    setValues((v) => ({ ...v, [name]: e.target.value }));
    if (errors[name]) setErrors((er) => ({ ...er, [name]: '' }));
  };

  const validate = () => {
    const er = {};
    if (!values.fullName.trim()) er.fullName = 'נא למלא שם מלא';
    else if (values.fullName.trim().length > 100) er.fullName = 'שם מלא: עד 100 תווים';
    const digits = values.phone.replace(/\D/g, '');
    if (!digits) er.phone = 'נא למלא טלפון';
    else if (digits.length < 9 || digits.length > 12 || values.phone.trim().length > 30) er.phone = 'מספר טלפון לא תקין';
    if (!values.email.trim()) er.email = 'נא למלא אימייל';
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email.trim())) er.email = 'כתובת אימייל לא תקינה';
    else if (values.email.trim().length > 200) er.email = 'אימייל: עד 200 תווים';
    if (values.apartments && !(toInt(values.apartments) > 0)) er.apartments = 'מספר לא תקין';
    setErrors(er);
    return Object.keys(er).length === 0;
  };

  const submit = async (e) => {
    e.preventDefault();
    if (sending || !validate()) return;
    setSending(true);
    setServerError('');

    const apartments = toInt(values.apartments);
    const message = values.message.trim();
    const lines = [
      'פנייה מצ׳אט האתר (דף הנחיתה)',
      `מספר דירות בבניין: ${apartments || 'לא צוין'}`,
      '',
      'הודעה:',
      message || '—',
    ];
    if (questions.length) lines.push('', 'שאלות שנשאלו בצ׳אט:', ...questions.map((q) => `• ${q}`));
    let text = lines.join('\n');
    if (text.length > TEXT_LIMIT) text = `${text.slice(0, TEXT_LIMIT - 1)}…`;

    try {
      const res = await fetch(CONTACT_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          // fields the existing endpoint reads
          fullName: values.fullName.trim(),
          phone: values.phone.trim(),
          email: values.email.trim(),
          subject: `פנייה מהצ׳אט באתר${apartments ? ` — ${apartments} דירות` : ''}`,
          text,
          // structured copy for a dedicated endpoint
          source: 'landing-chat',
          apartments,
          message,
          chatQuestions: questions,
        }),
      });
      if (!res.ok) throw await apiError(res, 'השליחה נכשלה. אפשר לנסות שוב בעוד רגע.');
      onSent();
    } catch (err) {
      setServerError(err.status ? err.message : 'השליחה נכשלה. אפשר לנסות שוב בעוד רגע.');
      setSending(false);
    }
  };

  const Field = ({ name, label, required, children }) => (
    <label className="flex flex-col gap-1">
      <span className="text-[12px] font-semibold text-[#4B5563]">
        {label}{required && <span className="text-[#BE123C]"> *</span>}
      </span>
      {children}
      {errors[name] && <span id={`chat-${name}-error`} className="text-[12px] text-[#BE123C]">{errors[name]}</span>}
    </label>
  );
  const aria = (name) => ({ 'aria-invalid': errors[name] ? 'true' : 'false', 'aria-describedby': errors[name] ? `chat-${name}-error` : undefined });

  return (
    <form onSubmit={submit} noValidate className="rounded-xl bg-white border border-[#E5E7EB] p-3.5 flex flex-col gap-2.5 shadow-sm" aria-label="השארת פרטים">
      <p className="font-headline text-[14px] font-bold text-[#111827]">השארת פרטים</p>
      {Field({ name: 'fullName', label: 'שם מלא', required: true, children: (
        <input ref={firstRef} className={fieldClass} value={values.fullName} onChange={set('fullName')} autoComplete="name" {...aria('fullName')} />
      ) })}
      <div className="grid grid-cols-2 gap-2.5">
        {Field({ name: 'phone', label: 'טלפון', required: true, children: (
          <input className={fieldClass} type="tel" dir="ltr" inputMode="tel" value={values.phone} onChange={set('phone')} autoComplete="tel" {...aria('phone')} />
        ) })}
        {Field({ name: 'apartments', label: 'מספר דירות בבניין', children: (
          <input className={fieldClass} type="number" min="1" inputMode="numeric" value={values.apartments} onChange={set('apartments')} {...aria('apartments')} />
        ) })}
      </div>
      {Field({ name: 'email', label: 'אימייל לחזרה', required: true, children: (
        <input className={fieldClass} type="email" dir="ltr" value={values.email} onChange={set('email')} autoComplete="email" {...aria('email')} />
      ) })}
      {Field({ name: 'message', label: 'הודעה', children: (
        <textarea className={`${fieldClass} h-auto min-h-[64px] py-2 resize-none`} rows={2} value={values.message} onChange={set('message')} />
      ) })}
      {serverError && <p role="alert" className="text-[12px] text-[#9F1239] bg-[#FFF1F2] border border-[#FECDD3] rounded-lg px-2.5 py-1.5">{serverError}</p>}
      <button
        type="submit"
        disabled={sending}
        aria-busy={sending}
        className="h-10 rounded-lg bg-[#4F46E5] hover:bg-[#4338CA] text-white text-[14px] font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-90 disabled:cursor-wait focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5]/40 focus-visible:ring-offset-1"
      >
        {sending && <span className="w-4 h-4 rounded-full border-2 border-white/40 border-t-white animate-spin" aria-hidden="true" />}
        {sending ? 'שולח...' : 'שליחת פנייה'}
      </button>
    </form>
  );
}

export default function ChatWidget() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState(() => [{ id: nextId(), from: 'bot', text: WELCOME, kind: 'welcome' }]);
  const [input, setInput] = useState('');
  const [questions, setQuestions] = useState([]); // everything the visitor asked, sent with the lead
  const [formState, setFormState] = useState('closed'); // closed | open | sent
  const bodyRef = useRef(null);
  const inputRef = useRef(null);
  const launcherRef = useRef(null);

  const askedIds = useMemo(() => new Set(messages.filter((m) => m.faqId).map((m) => m.faqId)), [messages]);
  const remainingQuick = FAQ_ITEMS.filter((f) => !askedIds.has(f.id));

  const close = useCallback(() => {
    setOpen(false);
    launcherRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    const t = setTimeout(() => inputRef.current?.focus({ preventScroll: true }), 50);
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    return () => { clearTimeout(t); document.removeEventListener('keydown', onKey); };
  }, [open, close]);

  // Keep the newest message in view
  useEffect(() => {
    const el = bodyRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  }, [messages, formState, open]);

  const openForm = () => { if (formState !== 'sent') setFormState('open'); };

  const ask = (text, faq) => {
    const question = text.trim();
    if (!question) return;
    setQuestions((qs) => [...qs, question]);
    const match = faq || findFaqAnswer(question);
    const reply = match
      ? { id: nextId(), from: 'bot', text: match.answer, faqId: match.id, cta: true }
      : { id: nextId(), from: 'bot', text: FALLBACK };
    setMessages((ms) => [...ms, { id: nextId(), from: 'user', text: question }, reply]);
    if (!match) openForm();
  };

  const onSubmit = (e) => {
    e.preventDefault();
    ask(input);
    setInput('');
  };

  const lastBotId = [...messages].reverse().find((m) => m.from === 'bot')?.id;

  return (
    <div className="tw font-body" dir="rtl">
      <style>{CHAT_CSS}</style>

      {/* Chat panel: always mounted; closed = .is-closed (hidden, inert so nothing inside can be focused) */}
      <section
          role="dialog"
          aria-modal="false"
          aria-label="צ׳אט עם העוזר של וועד AI"
          aria-hidden={!open}
          inert={!open}
          className={`chat-panel ${open ? '' : 'is-closed'} fixed z-50 bottom-[5.25rem] left-4 right-4 sm:right-auto sm:left-6 sm:w-[380px] max-h-[min(560px,calc(100dvh-7rem))] flex flex-col rounded-2xl overflow-hidden bg-white border border-[#E5E7EB] shadow-[0_18px_48px_-12px_rgba(15,23,42,0.28)]`}
        >
          {/* Header */}
          <header className="shrink-0 bg-[#4F46E5] text-white px-4 py-3 flex items-center gap-3">
            <span className="w-9 h-9 rounded-full bg-white/15 flex items-center justify-center shrink-0"><ChatIcon size={20} /></span>
            <div className="min-w-0 flex-1">
              <p className="font-headline text-[15px] font-bold leading-5">העוזר של וועד AI</p>
              <p className="flex items-center gap-1.5 text-[12px] leading-4 text-[#E0E7FF]">
                <span className="w-2 h-2 rounded-full bg-[#6EE7B7] shrink-0" aria-hidden="true" />
                זמין לשאלות ותיאום הדגמה
              </p>
            </div>
            <button type="button" onClick={close} aria-label="סגירת הצ׳אט" className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70">
              <CloseIcon />
            </button>
          </header>

          {/* Conversation */}
          <div ref={bodyRef} className="flex-1 min-h-0 overflow-y-auto overscroll-contain bg-[#F9FAFB] px-3.5 py-4 flex flex-col gap-3" aria-live="polite">
            {messages.map((m) => (
              <div key={m.id} className={`chat-pop flex flex-col gap-2 ${m.from === 'user' ? 'items-end' : 'items-start'}`}>
                <p className={`max-w-[85%] px-3.5 py-2.5 text-[14px] leading-relaxed whitespace-pre-line ${m.from === 'user'
                  ? 'bg-[#4F46E5] text-white rounded-2xl rounded-bl-md'
                  : 'bg-white text-[#111827] border border-[#E5E7EB] rounded-2xl rounded-br-md'}`}
                >
                  {m.text}
                </p>
                {m.cta && m.id === lastBotId && formState === 'closed' && (
                  <button type="button" onClick={openForm} className="chat-pop inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#4F46E5] hover:bg-[#4338CA] text-white text-[13px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5]/40 focus-visible:ring-offset-1">
                    {LEAD_CTA}
                  </button>
                )}
              </div>
            ))}

            {formState === 'open' && <div className="chat-pop"><LeadForm questions={questions} onSent={() => setFormState('sent')} /></div>}
            {formState === 'sent' && (
              <div role="status" className="chat-pop rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] text-[#047857] px-3.5 py-3 text-[14px] font-semibold flex items-start gap-2">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="mt-0.5 shrink-0"><circle cx="12" cy="12" r="10" fill="#4F46E5" /><path d="m7.5 12.5 3 3 6-6.5" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
                {SUCCESS}
              </div>
            )}

            {/* Quick replies (only those not asked yet) */}
            {formState !== 'open' && remainingQuick.length > 0 && (
              <div className="chat-pop flex flex-wrap gap-1.5 pt-1" aria-label="שאלות מהירות">
                {remainingQuick.map((f) => (
                  <button key={f.id} type="button" className={pill} onClick={() => ask(f.question, f)}>{f.question}</button>
                ))}
              </div>
            )}
          </div>

          {/* Input */}
          <form onSubmit={onSubmit} noValidate className="shrink-0 border-t border-[#E5E7EB] bg-white p-2.5 flex items-center gap-2">
            <input
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="כתבו שאלה..."
              aria-label="כתבו שאלה"
              maxLength={300}
              className="flex-1 min-w-0 h-10 px-3.5 rounded-full border border-[#E5E7EB] bg-[#F9FAFB] text-[14px] text-[#111827] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#4F46E5] focus:ring-2 focus:ring-[#4F46E5]/15 focus:bg-white"
            />
            <button
              type="submit"
              disabled={!input.trim()}
              aria-label="שליחה"
              className="w-10 h-10 shrink-0 rounded-full bg-[#4F46E5] hover:bg-[#4338CA] text-white flex items-center justify-center disabled:bg-[#D1D5DB] disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5]/40 focus-visible:ring-offset-1"
            >
              <SendIcon />
            </button>
          </form>
        </section>

      {/* Launcher (bottom-left) */}
      <div className="fixed z-50 bottom-4 left-4 sm:bottom-6 sm:left-6 flex flex-row-reverse items-center gap-2.5">
        <button
          ref={launcherRef}
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-label={open ? 'סגירת הצ׳אט' : 'פתיחת צ׳אט'}
          aria-expanded={open}
          className="relative w-12 h-12 rounded-full bg-[#4F46E5] hover:bg-[#4338CA] text-white flex items-center justify-center shadow-[0_8px_20px_-6px_rgba(79, 70, 229,0.55)] hover:scale-105 active:scale-95 transition-all duration-200 motion-reduce:transform-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5]/40 focus-visible:ring-offset-2"
        >
          {/* Icon swap: chat <-> chevron down */}
          <span className={`absolute inset-0 flex items-center justify-center transition-all duration-200 ${open ? 'opacity-0 scale-75 -rotate-45' : 'opacity-100 scale-100 rotate-0'}`}>
            <ChatIcon size={24} />
          </span>
          <span className={`absolute inset-0 flex items-center justify-center transition-all duration-200 ${open ? 'opacity-100 scale-100 rotate-0' : 'opacity-0 scale-75 rotate-45'}`}>
            <ChevronDownIcon size={26} />
          </span>
        </button>
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-hidden={open}
          tabIndex={open ? -1 : 0}
          className={`px-3.5 py-2 rounded-full bg-white border border-[#E5E7EB] text-[13px] font-semibold text-[#111827] shadow-[0_6px_18px_-8px_rgba(15,23,42,0.3)] hover:border-[#A7F3D0] transition-all duration-200 ${open ? 'opacity-0 pointer-events-none translate-x-2' : 'opacity-100 translate-x-0'}`}
        >
          יש שאלה? דברו איתנו
        </button>
      </div>
    </div>
  );
}
