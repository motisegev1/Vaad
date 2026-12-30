// Pages/Issues/Issue.jsx - "פתיחת קריאת עזרה" (#/app/issue) and the landing-page contact form.
// Signed in (/app/...): the sender's name, email, phone and active building come from the user (api/Issue/my) and
// show as one compact line ("ערוך פרטי קשר" opens them for editing); type (4 buttons) + urgency, subject, a short
// description, an optional screenshot / file -> api/Issue/support (multipart). Side column (desktop) / cards below
// (mobile): the user's recent requests with their status (בטיפול / טופל).
// Guest (landing page): name, email, phone, subject, description -> the public api/Issue/AddIssue.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Button, Icon, btnOutline, inputBase } from '../../components/ui/kit';
import { toast } from '../../components/ui/feedback';
import { addIssue, addSupportIssue, getMyIssues } from '../../Fetch/fetchIssue';
import { enhancedTokenManager } from '../../utils/enhancedTokenManager';

const CATEGORIES = [
  { value: 'technical', label: 'תקלה טכנית', icon: 'build' },
  { value: 'billing', label: 'חיוב ומנוי', icon: 'credit_card' },
  { value: 'operational', label: 'שאלה תפעולית', icon: 'help' },
  { value: 'suggestion', label: 'הצעה לשיפור', icon: 'lightbulb' },
];

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const FILE_ACCEPT = '.jpg,.jpeg,.png,.gif,.webp,.pdf';
const emailOk = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test((v || '').trim());
const formatDate = (iso) => {
  const d = iso ? new Date(iso) : null;
  return d && !Number.isNaN(d.getTime()) ? d.toLocaleDateString('he-IL') : '';
};

const EMPTY_REQUEST = { subject: '', text: '', category: '', urgency: 'normal' };

function SideCard({ title, icon, children }) {
  return (
    <section className="rounded-lg border border-light-outline-variant bg-light-surface-container-lowest p-gutter-md flex flex-col gap-gutter-sm">
      <h2 className="flex items-center gap-gutter-xs font-title text-title-md">
        <Icon name={icon} className="text-[20px] text-light-primary" />
        {title}
      </h2>
      {children}
    </section>
  );
}

function RecentIssuesCard({ issues, loading, error, onRetry }) {
  return (
    <SideCard title="הפניות האחרונות שלך" icon="history">
      {loading ? (
        <div className="flex flex-col gap-gutter-xs" aria-busy="true">
          {[0, 1, 2].map((i) => <div key={i} className="h-12 rounded-md bg-light-surface-container-low animate-pulse" />)}
        </div>
      ) : error ? (
        <div className="flex flex-col items-start gap-gutter-xs font-label text-label-md text-light-error">
          {error}
          <button type="button" onClick={onRetry} className="underline">נסו שוב</button>
        </div>
      ) : !issues.length ? (
        <p className="font-body text-body-md text-light-on-surface-variant">עוד לא פתחת קריאות.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-light-outline-variant">
          {issues.map((it) => {
            const done = it.status === 'resolved';
            return (
              <li key={it.id} className="flex items-start justify-between gap-gutter-sm py-gutter-xs">
                <div className="flex flex-col min-w-0">
                  <span className="font-label text-label-lg truncate">{it.subject}</span>
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    #{it.id} · {formatDate(it.createdAt)}{it.categoryName ? ` · ${it.categoryName}` : ''}
                  </span>
                </div>
                <span className={`shrink-0 inline-flex items-center gap-1 h-6 px-2 rounded-full font-label text-label-sm ${
                  done ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-amber-50 text-amber-800 border border-amber-300'
                }`}>
                  <Icon name={done ? 'check_circle' : 'pending'} className="text-[14px]" />
                  {it.statusName || (done ? 'טופל' : 'בטיפול')}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </SideCard>
  );
}

function Field({ id, label, required, error, children, className = '' }) {
  return (
    <div className={`flex flex-col gap-1 min-w-0 ${className}`}>
      <label htmlFor={id} className="font-label text-label-lg text-light-on-surface">
        {label}{required && <span className="text-light-error" aria-hidden="true"> *</span>}
      </label>
      {children}
      {error && <span id={`${id}-error`} className="font-label text-label-md text-light-error">{error}</span>}
    </div>
  );
}

const Issue = () => {
  const location = useLocation();
  const inApp = location.pathname.startsWith('/app');
  const userData = useMemo(() => (inApp ? enhancedTokenManager.getUserData() : null), [inApp]);
  const activeBuildingId = Number(userData?.buildingId) || null;

  const [contact, setContact] = useState(() => ({
    fullName: userData?.name || userData?.fullName || '',
    email: userData?.email || '',
    phone: String(userData?.phone || ''),
  }));
  const [editingContact, setEditingContact] = useState(!inApp);
  const [buildingName, setBuildingName] = useState('');
  const [request, setRequest] = useState(EMPTY_REQUEST);
  const [file, setFile] = useState(null);
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState(null);
  const fileRef = useRef(null);

  const [issues, setIssues] = useState([]);
  const [issuesLoading, setIssuesLoading] = useState(inApp);
  const [issuesError, setIssuesError] = useState('');

  const loadMine = useCallback(async ({ fillContact = false } = {}) => {
    setIssuesLoading(true);
    try {
      const data = await getMyIssues();
      setIssues(data.issues || []);
      setIssuesError('');
      const b = (data.buildings || []).find((x) => x.buildingId === activeBuildingId) || (data.buildings || [])[0];
      if (b) setBuildingName(b.name);
      // Fill what the session didn't have (phone, server-side name / email); never over the user's edits
      if (fillContact && data.contact) {
        setContact((c) => ({
          fullName: c.fullName || data.contact.fullName || '',
          email: c.email || data.contact.email || '',
          phone: c.phone || data.contact.phone || '',
        }));
      }
    } catch (err) {
      setIssuesError(err.message || 'שגיאה בטעינת הפניות');
    } finally {
      setIssuesLoading(false);
    }
  }, [activeBuildingId]);

  useEffect(() => {
    if (inApp) loadMine({ fillContact: true });
  }, [inApp, loadMine]);

  const setContactField = (key) => (e) => {
    const value = e.target.value;
    setContact((c) => ({ ...c, [key]: value }));
    if (errors[key]) setErrors((x) => ({ ...x, [key]: undefined }));
  };
  const setRequestField = (key) => (e) => {
    const value = e.target.value;
    setRequest((r) => ({ ...r, [key]: value }));
    if (errors[key]) setErrors((x) => ({ ...x, [key]: undefined }));
  };
  const chooseCategory = (value) => {
    setRequest((r) => ({ ...r, category: value }));
    if (errors.category) setErrors((x) => ({ ...x, category: undefined }));
  };

  const pickFile = (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    if (f.size > MAX_FILE_BYTES) {
      toast.error('הקובץ גדול מדי', 'אפשר לצרף קובץ עד 5MB');
      return;
    }
    setFile(f);
  };

  const validate = () => {
    const found = {};
    // Lengths as in IssueController on the server
    if (contact.fullName.trim().length < 2) found.fullName = 'יש להזין שם מלא';
    else if (contact.fullName.trim().length > 100) found.fullName = 'שם מלא: עד 100 תווים';
    if (!emailOk(contact.email)) found.email = 'יש להזין אימייל תקין';
    else if (contact.email.trim().length > 200) found.email = 'אימייל: עד 200 תווים';
    const phone = contact.phone.trim();
    if (phone && (phone.replace(/\D/g, '').length < 9 || phone.length > 30)) found.phone = 'מספר טלפון לא תקין';
    if (inApp && !request.category) found.category = 'יש לבחור סוג פנייה';
    if (!request.subject.trim()) found.subject = 'שדה חובה — יש למלא נושא הפנייה';
    // Contact details hidden behind the compact line: open them so the error is visible
    if ((found.fullName || found.email || found.phone) && !editingContact) setEditingContact(true);
    setErrors(found);
    return Object.keys(found).length === 0;
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!validate()) return;
    setSubmitting(true);
    try {
      const payload = {
        fullName: contact.fullName.trim(),
        email: contact.email.trim(),
        phone: contact.phone.trim(),
        subject: request.subject.trim(),
        text: request.text.trim(),
      };
      const res = inApp
        ? await addSupportIssue({ ...payload, category: request.category, urgency: request.urgency, buildingId: activeBuildingId, attachment: file })
        : await addIssue(payload);
      setResult({ issueId: res.issueId, email: res.email || payload.email, emailSent: res.emailSent !== false });
      setRequest(EMPTY_REQUEST);
      setFile(null);
      setErrors({});
      if (inApp) loadMine();
    } catch (err) {
      toast.error('שליחת הפנייה נכשלה', err.message || 'בדקו את החיבור לאינטרנט ונסו שוב');
    } finally {
      setSubmitting(false);
    }
  };

  const contactSummary = [contact.fullName, contact.email, contact.phone].filter(Boolean);

  const formCard = (
    <section className="rounded-lg border border-light-outline-variant bg-light-surface-container-lowest p-gutter-md sm:p-gutter-lg flex flex-col gap-gutter-md min-w-0">
      <header className="flex flex-col gap-1">
        <h1 className="flex items-center gap-gutter-xs font-headline text-headline-md">
          <Icon name="support_agent" className="text-[26px] text-light-primary" />
          פתיחת קריאת עזרה
        </h1>
        <p className="font-body text-body-md text-light-on-surface-variant">ספרו לנו מה קרה ונחזור אליכם בהקדם.</p>
      </header>

      {result ? (
        <div role="status" className="flex flex-col items-center gap-gutter-md py-gutter-lg text-center">
          <span className="w-14 h-14 rounded-full flex items-center justify-center bg-light-primary-soft text-light-primary">
            <Icon name="check" className="text-[32px]" />
          </span>
          <div className="flex flex-col gap-gutter-xs">
            <span className="font-title text-title-lg">
              הקריאה נפתחה{result.issueId ? <> · מספר קריאה <span className="tabular-nums">#{result.issueId}</span></> : ''}
            </span>
            <span className="font-body text-body-md text-light-on-surface-variant">
              {result.emailSent
                ? <>אישור נשלח לכתובת <span dir="ltr" className="font-label">{result.email}</span>. נחזור אליך תוך 24–48 שעות.</>
                : 'הפנייה התקבלה ונחזור אליך תוך 24–48 שעות.'}
            </span>
          </div>
          <button type="button" className={btnOutline} onClick={() => setResult(null)}>
            <Icon name="add" />
            פתיחת קריאה נוספת
          </button>
        </div>
      ) : (
        <form onSubmit={submit} noValidate className="flex flex-col gap-gutter-md">
          {/* Sender: compact line (signed in) or the three fields */}
          {inApp && !editingContact ? (
            <div className="flex flex-wrap items-center justify-between gap-gutter-sm p-gutter-sm rounded-md bg-light-surface-container-low">
              <div className="flex items-center gap-gutter-sm min-w-0">
                <span className="w-9 h-9 shrink-0 rounded-full flex items-center justify-center bg-light-primary-soft text-light-on-primary-soft">
                  <Icon name="person" className="text-[20px]" />
                </span>
                <div className="flex flex-col min-w-0">
                  <span className="font-label text-label-lg truncate">
                    {contactSummary.length ? contactSummary.join(' · ') : 'פרטי הקשר שלך'}
                  </span>
                  {buildingName && (
                    <span className="inline-flex items-center gap-1 font-label text-label-sm text-light-on-surface-variant truncate">
                      <Icon name="apartment" className="text-[14px]" />
                      {buildingName}
                    </span>
                  )}
                </div>
              </div>
              <button type="button" onClick={() => setEditingContact(true)} className="inline-flex items-center gap-1 font-label text-label-md text-light-primary hover:underline">
                <Icon name="edit" className="text-[16px]" />
                ערוך פרטי קשר
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm">
              <Field id="is-name" label="שם מלא" required error={errors.fullName}>
                <input id="is-name" type="text" autoComplete="name" value={contact.fullName} onChange={setContactField('fullName')} disabled={submitting} required
                  aria-invalid={!!errors.fullName} aria-describedby={errors.fullName ? 'is-name-error' : undefined}
                  className={`${inputBase} ${errors.fullName ? 'border-light-error' : ''}`} />
              </Field>
              <Field id="is-email" label="אימייל" required error={errors.email}>
                <input id="is-email" type="email" inputMode="email" autoComplete="email" dir="ltr" value={contact.email} onChange={setContactField('email')} disabled={submitting} required
                  aria-invalid={!!errors.email} aria-describedby={errors.email ? 'is-email-error' : undefined}
                  className={`${inputBase} text-right ${errors.email ? 'border-light-error' : ''}`} placeholder="example@email.com" />
              </Field>
              <Field id="is-phone" label="טלפון" error={errors.phone}>
                <input id="is-phone" type="tel" inputMode="tel" autoComplete="tel" dir="ltr" value={contact.phone} onChange={setContactField('phone')} disabled={submitting}
                  aria-invalid={!!errors.phone} aria-describedby={errors.phone ? 'is-phone-error' : undefined}
                  className={`${inputBase} text-right ${errors.phone ? 'border-light-error' : ''}`} placeholder="050-1234567" />
              </Field>
            </div>
          )}

          {inApp && (
            <div className="flex flex-col gap-gutter-sm">
              <div className="flex flex-col gap-1">
                <span id="is-cat-label" className="font-label text-label-lg">סוג הפנייה<span className="text-light-error" aria-hidden="true"> *</span></span>
                <div role="radiogroup" aria-labelledby="is-cat-label" data-required-group="" data-required-message="שדה חובה — יש לבחור סוג פנייה" className="grid grid-cols-2 lg:grid-cols-4 gap-gutter-xs">
                  {CATEGORIES.map((c) => {
                    const active = request.category === c.value;
                    return (
                      <button
                        key={c.value}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => chooseCategory(c.value)}
                        disabled={submitting}
                        className={`inline-flex items-center justify-center gap-gutter-xs min-h-[44px] px-gutter-sm rounded-md border font-label text-label-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary/40 ${
                          active ? 'border-light-primary bg-light-primary text-white' : 'border-light-outline-variant bg-light-surface-container-lowest hover:bg-light-surface-container-low'
                        }`}
                      >
                        <Icon name={c.icon} className="text-[18px]" />
                        {c.label}
                      </button>
                    );
                  })}
                </div>
                {errors.category && <span className="font-label text-label-md text-light-error">{errors.category}</span>}
              </div>

              <div className="flex flex-wrap items-center gap-gutter-sm">
                <span id="is-urg-label" className="font-label text-label-lg">דחיפות</span>
                <div role="radiogroup" aria-labelledby="is-urg-label" className="inline-flex items-center gap-1 p-1 rounded-full bg-light-surface-container-low border border-light-outline-variant">
                  {[{ value: 'normal', label: 'רגילה' }, { value: 'urgent', label: 'דחופה' }].map((u) => {
                    const active = request.urgency === u.value;
                    const urgent = u.value === 'urgent';
                    return (
                      <button
                        key={u.value}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => setRequest((r) => ({ ...r, urgency: u.value }))}
                        disabled={submitting}
                        className={`inline-flex items-center gap-1 h-8 px-3 rounded-full font-label text-label-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary/40 ${
                          active
                            ? urgent ? 'bg-light-error text-white' : 'bg-light-surface-container-lowest text-light-on-primary-soft shadow-sm border border-light-outline-variant'
                            : 'text-light-on-surface-variant hover:text-light-on-surface'
                        }`}
                      >
                        {urgent && <Icon name="priority_high" className="text-[16px]" />}
                        {u.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          <Field id="is-subject" label="נושא הפנייה" required error={errors.subject}>
            <input id="is-subject" type="text" maxLength={200} value={request.subject} onChange={setRequestField('subject')} disabled={submitting} required
              aria-invalid={!!errors.subject} aria-describedby={errors.subject ? 'is-subject-error' : undefined}
              className={`${inputBase} ${errors.subject ? 'border-light-error' : ''}`} placeholder="תארו בקצרה את הבעיה או השאלה" />
          </Field>

          <Field id="is-text" label="פירוט הפנייה">
            <textarea id="is-text" rows={3} maxLength={2000} value={request.text} onChange={setRequestField('text')} disabled={submitting}
              className={`${inputBase} min-h-[84px] max-h-[160px] resize-y py-gutter-xs`} placeholder="מה ניסיתם לעשות, מה קרה, באיזה מסך..." />
          </Field>

          <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-gutter-sm">
            {inApp ? (
              <div className="flex items-center gap-gutter-xs min-w-0">
                <input ref={fileRef} type="file" accept={FILE_ACCEPT} onChange={pickFile} className="sr-only" tabIndex={-1} aria-hidden="true" />
                {file ? (
                  <span className="inline-flex items-center gap-1 max-w-full h-9 ps-3 pe-1 rounded-full border border-light-outline-variant bg-light-surface-container-low font-label text-label-md">
                    <Icon name={file.type === 'application/pdf' ? 'picture_as_pdf' : 'image'} className="text-[16px] text-light-primary" />
                    <span className="truncate max-w-[12rem]">{file.name}</span>
                    <button type="button" onClick={() => setFile(null)} aria-label="הסרת הקובץ" className="w-7 h-7 rounded-full inline-flex items-center justify-center hover:bg-light-surface-container">
                      <Icon name="close" className="text-[16px]" />
                    </button>
                  </span>
                ) : (
                  <button type="button" onClick={() => fileRef.current?.click()} disabled={submitting} className={`${btnOutline} h-10`}>
                    <Icon name="attach_file" />
                    צירוף צילום מסך / קובץ
                  </button>
                )}
              </div>
            ) : <span />}
            <Button type="submit" icon="send" loading={submitting} loadingText="שולח..." className="sm:min-w-[10rem]">
              שליחת הפנייה
            </Button>
          </div>
        </form>
      )}
    </section>
  );

  if (!inApp) {
    return <div className="tw w-full max-w-2xl mx-auto px-gutter-md py-gutter-lg font-body text-light-on-surface" dir="rtl">{formCard}</div>;
  }

  return (
    <div className="tw w-full max-w-6xl mx-auto px-gutter-md sm:px-gutter-lg py-gutter-md font-body text-light-on-surface" dir="rtl">
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_20rem] gap-gutter-md items-start">
        {formCard}
        <aside className="flex flex-col gap-gutter-md lg:sticky lg:top-gutter-md">
          <RecentIssuesCard issues={issues} loading={issuesLoading} error={issuesError} onRetry={() => loadMine()} />
        </aside>
      </div>
    </div>
  );
};

export default Issue;
