// Pages/PersonalInformation/PersonalInformation.jsx - #/app/personal-information → "כספת מידע לבניין"
// Passwords, key locations, entry codes and operating procedures of the building, for the vaad / managers only
// (the server enforces it). Category pills + search, cards in 2 columns on desktop / 1 on mobile.
// A card shows a credentials box (show / hide / copy) only when the item has a user name or password.
// API: Fetch/fetchPersonalInformation (Category: access | security | network | procedures, UpdatedDate).
// Above the items: the fixed "ביטוח מבנה וצד ג׳" card (InsuranceCard). Navigating here with state { focus: 'insurance' }
// (bell / dashboard banner) scrolls to it and highlights it; { focus: 'insurance', edit: true } also opens its editor.
import { authStorage } from '../../utils/authStorage';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import InsuranceCard from './InsuranceCard';
import { Button, Dialog, EmptyState, Icon, SkeletonLoader, btnOutline, inputBase } from '../../components/ui/kit';
import { SegmentedPills, TableSearch, LazyListFooter, useLazyList } from '../../components/ui/TablePage';
import { confirmAction, toast } from '../../components/ui/feedback';
import {
  addPersonalInformation,
  deletePersonalInformation,
  getPersonalInformation,
  updatePersonalInformation,
} from '../../Fetch/fetchPersonalInformation';

export const VAULT_CATEGORIES = [
  { id: 'access', label: 'מפתחות וגישה', icon: 'key', tone: 'bg-amber-50 text-amber-800 border-amber-300' },
  { id: 'security', label: 'מצלמות ואבטחה', icon: 'videocam', tone: 'bg-sky-50 text-sky-800 border-sky-200' },
  { id: 'network', label: 'אינטרנט ותקשורת', icon: 'wifi', tone: 'bg-violet-50 text-violet-800 border-violet-200' },
  { id: 'procedures', label: 'נהלים וקודים', icon: 'menu_book', tone: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
];
const OTHER = { id: '', label: 'כללי', icon: 'info', tone: 'bg-light-surface-container-low text-light-on-surface-variant border-light-outline-variant' };
const categoryOf = (id) => VAULT_CATEGORIES.find((c) => c.id === id) || OTHER;

const EMPTY_FORM = { Id: null, Category: 'access', Subject: '', LongDetail: '', withCredentials: false, UserName: '', Password: '' };

const readUser = () => {
  try { return JSON.parse(authStorage.getItem('user') || 'null'); } catch { return null; }
};

const formatDate = (value) => {
  if (!value) return '';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) || d.getFullYear() <= 1970 ? '' : d.toLocaleDateString('he-IL');
};

// One item from the server, whatever the casing
const normalize = (x) => ({
  id: x.Id ?? x.id,
  category: x.Category ?? x.category ?? '',
  subject: x.Subject ?? x.subject ?? '',
  detail: x.LongDetail ?? x.longDetail ?? '',
  userName: x.UserName ?? x.userName ?? '',
  password: x.Password ?? x.password ?? '',
  createDate: x.CreateDate ?? x.createDate,
  updatedDate: x.UpdatedDate ?? x.updatedDate,
});

// Detail text → clean lines; list markers typed by the old editor ("1.", ".1", "•", "-") are dropped
const detailLines = (text) =>
  (text || '')
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*(?:\d+\s*[.)]|\.\s*\d+|[•·*-])\s*/, '').trim())
    .filter(Boolean);

async function copyText(label, value) {
  try {
    await navigator.clipboard.writeText(String(value));
    toast.success('הועתק', label);
  } catch {
    toast.error('ההעתקה נכשלה', 'אפשר לסמן את הטקסט ולהעתיק ידנית');
  }
}

function CredentialRow({ label, value, secret = false }) {
  const [shown, setShown] = useState(!secret);
  return (
    <div className="flex items-center gap-gutter-sm min-w-0">
      <span className="w-20 shrink-0 font-label text-label-md text-light-on-surface-variant">{label}</span>
      <span className="flex-1 min-w-0 font-mono text-[14px] truncate select-all" dir="ltr" aria-label={shown ? undefined : `${label} מוסתר`}>
        {shown ? value : '•'.repeat(Math.min(Math.max(value.length, 6), 12))}
      </span>
      {secret && (
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); setShown((s) => !s); }}
          aria-label={shown ? `הסתר ${label}` : `הצג ${label}`}
          aria-pressed={shown}
          className="shrink-0 w-8 h-8 rounded-full flex items-center justify-center text-light-on-surface-variant hover:bg-light-surface-container-high"
        >
          <Icon name={shown ? 'visibility_off' : 'visibility'} className="text-[18px]" />
        </button>
      )}
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); copyText(label, value); }}
        aria-label={`העתק ${label}`}
        className="shrink-0 inline-flex items-center gap-1 h-8 px-2.5 rounded-full border border-light-outline-variant bg-light-surface-container-lowest font-label text-label-sm text-light-on-surface-variant hover:bg-light-surface-container-low"
      >
        <Icon name="content_copy" className="text-[14px]" />
        העתק
      </button>
    </div>
  );
}

function VaultCard({ item, onEdit }) {
  const cat = categoryOf(item.category);
  const lines = detailLines(item.detail);
  const date = formatDate(item.updatedDate || item.createDate);
  const hasCredentials = !!(item.userName || item.password);
  return (
    <article className="min-w-0 flex flex-col gap-gutter-sm p-gutter-lg rounded-xl border border-light-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low dark:border-dark-outline-variant">
      <div className="flex items-center justify-between gap-gutter-sm">
        <span className={`inline-flex items-center gap-1 h-6 px-2.5 rounded-full border font-label text-label-sm ${cat.tone}`}>
          <Icon name={cat.icon} className="text-[14px]" />
          {cat.label}
        </span>
        <div className="flex items-center gap-1 text-light-on-surface-variant">
          {date && (
            <span className="font-label text-label-sm" title={item.updatedDate ? 'עודכן' : 'נוצר'}>
              {item.updatedDate ? 'עודכן' : 'נוצר'} {date}
            </span>
          )}
          <button data-edit
            type="button"
            onClick={() => onEdit(item)}
            aria-label={`עריכת ${item.subject}`}
            className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-light-surface-container-high"
          >
            <Icon name="edit" className="text-[18px]" />
          </button>
        </div>
      </div>

      <h2 className="font-title text-title-md break-words">{item.subject}</h2>

      {lines.length > 0 && (
        <ul className="flex flex-col gap-1">
          {lines.map((line, i) => (
            // eslint-disable-next-line react/no-array-index-key
            <li key={i} className="flex items-start gap-gutter-xs font-body text-body-md break-words">
              <span aria-hidden="true" className="mt-[9px] w-1.5 h-1.5 shrink-0 rounded-full bg-light-primary/60" />
              <span className="min-w-0">{line}</span>
            </li>
          ))}
        </ul>
      )}

      {hasCredentials && (
        <div className="mt-auto flex flex-col gap-gutter-xs p-gutter-sm rounded-md bg-light-surface-container-low border border-light-outline-variant">
          <span className="inline-flex items-center gap-1 font-label text-label-sm text-light-on-surface-variant">
            <Icon name="lock" className="text-[14px]" />
            פרטי גישה
          </span>
          {item.userName && <CredentialRow label="שם משתמש" value={item.userName} />}
          {item.password && <CredentialRow label="סיסמה / קוד" value={item.password} secret />}
        </div>
      )}
    </article>
  );
}

function VaultDialog({ initial, saving, onClose, onSave, onDelete }) {
  const [form, setForm] = useState(initial);
  const [errors, setErrors] = useState({});
  const [showPassword, setShowPassword] = useState(false);
  const isEdit = !!initial.Id;

  const set = (key) => (e) => {
    const value = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    setForm((f) => ({ ...f, [key]: value }));
    if (errors[key]) setErrors((x) => ({ ...x, [key]: undefined }));
  };

  const submit = (e) => {
    e.preventDefault();
    const found = {};
    if (!form.Subject.trim()) found.Subject = 'יש להזין נושא';
    else if (form.Subject.trim().length > 50) found.Subject = 'עד 50 תווים';
    if (!form.LongDetail.trim()) found.LongDetail = 'יש להזין פירוט, מיקום או הוראות הפעלה';
    if (form.withCredentials && !form.UserName.trim() && !form.Password) found.UserName = 'יש להזין שם משתמש או סיסמה, או לבטל את הסימון';
    setErrors(found);
    if (Object.keys(found).length) return;
    onSave(form);
  };

  const footer = (
    <div className="flex flex-wrap items-center gap-gutter-sm w-full">
      <Button data-edit type="submit" form="vault-form" icon="save" loading={saving} loadingText="שומר...">
        {isEdit ? 'שמירת שינויים' : 'הוספה לכספת'}
      </Button>
      <button type="button" className={btnOutline} onClick={onClose} disabled={saving}>ביטול</button>
      {isEdit && (
        <Button data-edit variant="danger" icon="delete" onClick={() => onDelete(form)} disabled={saving} className="ms-auto">מחיקה</Button>
      )}
    </div>
  );

  return (
    <Dialog
      title={isEdit ? 'עריכת מידע בכספת' : 'הוספת מידע לבניין'}
      subtitle="נשמר בכספת הבניין וזמין לחברי הוועד בלבד"
      icon="lock"
      onClose={onClose}
      closeDisabled={saving}
      size="sm:max-w-lg"
      footer={footer}
    >
      <form id="vault-form" onSubmit={submit} noValidate className="flex flex-col gap-gutter-md">
        <fieldset className="flex flex-col gap-gutter-xs">
          <legend className="font-label text-label-lg mb-gutter-xs">קטגוריה</legend>
          <div className="grid grid-cols-2 gap-gutter-xs">
            {VAULT_CATEGORIES.map((c) => {
              const active = form.Category === c.id;
              return (
                <label
                  key={c.id}
                  className={`flex items-center gap-gutter-xs h-11 px-gutter-sm rounded-md border cursor-pointer font-label text-label-md transition-colors ${
                    active ? 'border-light-primary bg-light-primary-soft text-light-on-primary-soft' : 'border-light-outline-variant hover:bg-light-surface-container-low'
                  }`}
                >
                  <input type="radio" name="vault-category" value={c.id} checked={active} onChange={set('Category')} className="sr-only" />
                  <Icon name={c.icon} className="text-[18px]" />
                  {c.label}
                </label>
              );
            })}
          </div>
        </fieldset>

        <div className="flex flex-col gap-gutter-xs">
          <label htmlFor="vault-subject" className="font-label text-label-lg">
            נושא / שם הפריט<span className="text-light-error" aria-hidden="true"> *</span>
          </label>
          <input
            id="vault-subject" type="text" maxLength={50} value={form.Subject} onChange={set('Subject')} disabled={saving} required data-required-message="שדה חובה — יש למלא נושא"
            placeholder="לדוגמה: ארון תקשורת בלובי"
            aria-invalid={!!errors.Subject} aria-describedby={errors.Subject ? 'vault-subject-error' : undefined}
            className={`${inputBase} ${errors.Subject ? 'border-light-error' : ''}`}
          />
          {errors.Subject && <span id="vault-subject-error" className="font-label text-label-md text-light-error">{errors.Subject}</span>}
        </div>

        <div className="flex flex-col gap-gutter-xs">
          <label htmlFor="vault-detail" className="font-label text-label-lg">
            פירוט, מיקום או הוראות הפעלה<span className="text-light-error" aria-hidden="true"> *</span>
          </label>
          <textarea
            id="vault-detail" rows={5} value={form.LongDetail} onChange={set('LongDetail')} disabled={saving} required data-required-message="שדה חובה — יש למלא פירוט, מיקום או הוראות הפעלה"
            placeholder={'לדוגמה:\nהמפתח לארון התקשורת נמצא בתיבת המפתחות בחדר האשפה, קוד 1234.\nכל שורה תוצג כפריט נפרד ברשימה.'}
            aria-invalid={!!errors.LongDetail} aria-describedby={errors.LongDetail ? 'vault-detail-error' : 'vault-detail-hint'}
            className={`${inputBase} h-auto py-gutter-sm leading-relaxed resize-y ${errors.LongDetail ? 'border-light-error' : ''}`}
          />
          {errors.LongDetail
            ? <span id="vault-detail-error" className="font-label text-label-md text-light-error">{errors.LongDetail}</span>
            : <span id="vault-detail-hint" className="font-label text-label-md text-light-on-surface-variant">כל שורה תוצג כפריט נפרד בכרטיס.</span>}
        </div>

        <label className="flex items-start gap-gutter-sm cursor-pointer p-gutter-sm rounded-md border border-light-outline-variant">
          <input
            type="checkbox" checked={form.withCredentials} onChange={set('withCredentials')} disabled={saving}
            className="mt-0.5 w-5 h-5 shrink-0 accent-[#4F46E5] cursor-pointer"
          />
          <span className="flex flex-col">
            <span className="font-label text-label-lg">הוסף שם משתמש וסיסמה</span>
            <span className="font-label text-label-md text-light-on-surface-variant">אופציונלי: למצלמות, ראוטר, אפליקציה</span>
          </span>
        </label>

        {form.withCredentials && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
            <div className="flex flex-col gap-gutter-xs">
              <label htmlFor="vault-user" className="font-label text-label-lg">שם משתמש</label>
              <input
                id="vault-user" type="text" dir="ltr" value={form.UserName} onChange={set('UserName')} disabled={saving}
                autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck="false"
                aria-invalid={!!errors.UserName}
                className={`${inputBase} text-right ${errors.UserName ? 'border-light-error' : ''}`}
              />
            </div>
            <div className="flex flex-col gap-gutter-xs">
              <label htmlFor="vault-pass" className="font-label text-label-lg">סיסמה / קוד</label>
              <div className="relative">
                <input
                  id="vault-pass" type={showPassword ? 'text' : 'password'} dir="ltr" value={form.Password} onChange={set('Password')} disabled={saving}
                  autoComplete="new-password" autoCapitalize="off" autoCorrect="off" spellCheck="false"
                  className={`${inputBase} text-right pl-10`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  aria-label={showPassword ? 'הסתר סיסמה' : 'הצג סיסמה'}
                  aria-pressed={showPassword}
                  className="absolute left-1 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full flex items-center justify-center text-light-on-surface-variant hover:bg-light-surface-container-high"
                >
                  <Icon name={showPassword ? 'visibility_off' : 'visibility'} className="text-[18px]" />
                </button>
              </div>
            </div>
            {errors.UserName && <span className="sm:col-span-2 font-label text-label-md text-light-error">{errors.UserName}</span>}
          </div>
        )}
      </form>
    </Dialog>
  );
}

export default function PersonalInformation() {
  const [buildingId, setBuildingId] = useState(() => readUser()?.buildingId || null);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [category, setCategory] = useState('all');
  const [search, setSearch] = useState('');
  const [dialog, setDialog] = useState(null); // form initial values
  const [saving, setSaving] = useState(false);
  const loadSeq = useRef(0);

  // Deep link to the insurance card (from the notification bell / dashboard banner)
  const location = useLocation();
  const navigate = useNavigate();
  const insuranceRef = useRef(null);
  const [insuranceFocus, setInsuranceFocus] = useState(null); // null | { edit: boolean }
  const [insuranceHighlight, setInsuranceHighlight] = useState(false);

  useEffect(() => {
    if (location.state?.focus !== 'insurance') return undefined;
    setInsuranceFocus({ edit: !!location.state.edit });
    setInsuranceHighlight(true);
    // Consume the state so a refresh / back does not jump again
    navigate(location.pathname, { replace: true, state: null });
    return undefined;
  }, [location.state, location.pathname, navigate]);

  useEffect(() => {
    if (!insuranceHighlight) return undefined;
    const scroll = setTimeout(() => {
      insuranceRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      insuranceRef.current?.focus({ preventScroll: true });
    }, 50);
    const unhighlight = setTimeout(() => setInsuranceHighlight(false), 2500);
    return () => { clearTimeout(scroll); clearTimeout(unhighlight); };
  }, [insuranceHighlight]);

  const onInsuranceEditorOpened = useCallback(() => setInsuranceFocus(null), []);

  const load = useCallback(async (id = buildingId) => {
    if (!id) { setLoading(false); setError('לא נבחר בניין'); return; }
    const seq = ++loadSeq.current;
    setLoading(true);
    setError('');
    try {
      const res = await getPersonalInformation(id);
      if (seq !== loadSeq.current) return;
      if (!res?.success) throw new Error(res?.message || 'שגיאה לא ידועה');
      setItems((res.personalInformation || []).map(normalize));
    } catch (err) {
      if (seq !== loadSeq.current) return;
      setError(err.status === 403 ? 'הכספת זמינה לחברי הוועד ולמנהלי הבניין בלבד.' : `לא הצלחנו לטעון את הכספת: ${err.message}`);
      setItems([]);
    } finally {
      if (seq === loadSeq.current) setLoading(false);
    }
  }, [buildingId]);

  useEffect(() => { load(buildingId); }, [buildingId, load]);

  useEffect(() => {
    const onChange = () => {
      const next = readUser()?.buildingId || null;
      setBuildingId((prev) => (prev === next ? prev : next));
    };
    window.addEventListener('buildingChanged', onChange);
    window.addEventListener('userDataChanged', onChange);
    return () => {
      window.removeEventListener('buildingChanged', onChange);
      window.removeEventListener('userDataChanged', onChange);
    };
  }, []);

  const counts = useMemo(() => {
    const c = { all: items.length };
    VAULT_CATEGORIES.forEach((cat) => { c[cat.id] = items.filter((i) => i.category === cat.id).length; });
    return c;
  }, [items]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((i) =>
      (category === 'all' || i.category === category) &&
      (!q || [i.subject, i.detail, i.userName, categoryOf(i.category).label].some((v) => (v || '').toLowerCase().includes(q))));
  }, [items, category, search]);

  const lazy = useLazyList(filtered, { step: 24, resetKeys: [category, search, items] });

  const openNew = () => setDialog({ ...EMPTY_FORM, Category: category !== 'all' ? category : 'access' });
  const openEdit = (item) => setDialog({
    Id: item.id,
    Category: item.category || 'procedures',
    Subject: item.subject,
    LongDetail: item.detail,
    withCredentials: !!(item.userName || item.password),
    UserName: item.userName,
    Password: item.password,
  });

  const save = async (form) => {
    const user = readUser();
    const payload = {
      Id: form.Id || undefined,
      Category: form.Category,
      Subject: form.Subject.trim(),
      LongDetail: form.LongDetail.trim(),
      UserName: form.withCredentials ? form.UserName.trim() : '',
      Password: form.withCredentials ? form.Password : '',
      BuildingID: buildingId,
      UserID: user?.userId,
    };
    setSaving(true);
    try {
      const res = form.Id ? await updatePersonalInformation(payload) : await addPersonalInformation(payload);
      if (!res?.success) throw new Error(res?.message || 'שגיאה לא ידועה');
      setDialog(null);
      toast.success(form.Id ? 'הפריט עודכן' : 'הפריט נוסף לכספת', payload.Subject);
      await load();
    } catch (err) {
      toast.error('השמירה נכשלה', err.message);
    } finally {
      setSaving(false);
    }
  };

  const remove = async (form) => {
    const ok = await confirmAction({
      title: 'מחיקת פריט מהכספת',
      message: `"${form.Subject}" יימחק מכספת הבניין.`,
      confirmLabel: 'מחק פריט',
    });
    if (!ok) return;
    setSaving(true);
    try {
      const res = await deletePersonalInformation({ Id: form.Id });
      if (!res?.success) throw new Error(res?.message || 'שגיאה לא ידועה');
      setDialog(null);
      toast.success('הפריט נמחק מהכספת');
      await load();
    } catch (err) {
      toast.error('המחיקה נכשלה', err.message);
    } finally {
      setSaving(false);
    }
  };

  const pills = [
    { value: 'all', label: 'הכל', count: counts.all },
    ...VAULT_CATEGORIES.map((c) => ({ value: c.id, label: c.label, count: counts[c.id] })),
  ];

  return (
    <div className="tw w-full min-w-0 flex flex-col gap-gutter-md sm:gap-gutter-lg font-body text-light-on-surface dark:text-dark-on-surface" dir="rtl">
      <header className="flex flex-col gap-gutter-md">
        <div className="flex items-start justify-between gap-gutter-md">
          <div className="flex flex-col gap-gutter-xs min-w-0">
            <h1 className="flex items-center gap-gutter-sm font-headline text-title-lg sm:text-headline-md">
              <Icon name="lock" className="text-[24px] sm:text-[26px] text-light-primary" />
              כספת מידע לבניין
            </h1>
            <p className="font-body text-body-md text-light-on-surface-variant">
              סיסמאות שמורות, מיקומי מפתחות, קודי כניסה ונהלי תפעול של הבניין — גישה מהירה לחברי הוועד בלבד
            </p>
          </div>
          <Button data-edit icon="add" onClick={openNew} disabled={!buildingId} className="shrink-0">
            <span className="hidden sm:inline">הוספת מידע</span>
            <span className="sm:hidden">הוספה</span>
          </Button>
        </div>
        <div className="flex flex-col md:flex-row md:items-center gap-gutter-sm">
          <TableSearch value={search} onChange={setSearch} placeholder="חיפוש בכספת..." className="md:w-72" />
          <div className="-mx-gutter-md px-gutter-md md:mx-0 md:px-0 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <SegmentedPills ariaLabel="קטגוריה" options={pills} value={category} onChange={setCategory} />
          </div>
        </div>
      </header>

      {buildingId && (
        <InsuranceCard
          key={buildingId}
          ref={insuranceRef}
          buildingId={buildingId}
          highlight={insuranceHighlight}
          openEditor={!!insuranceFocus?.edit}
          onEditorOpened={onInsuranceEditorOpened}
        />
      )}

      {loading ? (
        <SkeletonLoader label="טוען את כספת הבניין..." variant="cards" rows={4} />
      ) : error ? (
        <div role="alert" className="flex flex-col items-start gap-gutter-sm p-gutter-md rounded-md bg-light-error-container text-light-on-error-container font-label text-label-lg">
          <span className="inline-flex items-center gap-gutter-xs"><Icon name="error" className="text-[20px]" />{error}</span>
          <button type="button" className="underline font-label text-label-md" onClick={() => load()}>נסו שוב</button>
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState icon={items.length ? 'search_off' : 'lock'} text={items.length ? 'לא נמצאו פריטים תואמים' : 'הכספת ריקה. אפשר להוסיף מיקום מפתח, קוד כניסה או פרטי גישה למצלמות.'}>
          {!items.length && <Button data-edit icon="add" onClick={openNew}>הוספת מידע לבניין</Button>}
        </EmptyState>
      ) : (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-md items-stretch">
            {lazy.visibleItems.map((item) => <VaultCard key={item.id} item={item} onEdit={openEdit} />)}
          </div>
          <LazyListFooter {...lazy} />
        </>
      )}

      {dialog && (
        <VaultDialog initial={dialog} saving={saving} onClose={() => !saving && setDialog(null)} onSave={save} onDelete={remove} />
      )}
    </div>
  );
}
