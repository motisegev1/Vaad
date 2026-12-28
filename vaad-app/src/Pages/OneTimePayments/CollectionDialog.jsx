import React, { useMemo, useState } from 'react';
import DatePicker from '../../components/ui/DatePicker';
import { SegmentedPills } from '../../components/ui/TablePage';
import { markField } from '../../components/ui/fieldErrors';
import { Button, Dialog, Icon, inputBase } from '../../components/ui/kit';
import { MAX_AMOUNT, toNumber } from '../../utils/formValidation';
import { ils } from '../Payments/PaymentsView';

export const Field = ({ label, htmlFor, required, hint, children, className = '' }) => (
  <div className={`min-w-0 flex flex-col gap-gutter-xs ${className}`}>
    <label htmlFor={htmlFor} className="font-label text-label-md text-light-on-surface">{label}{required && <span className="text-light-error"> *</span>}</label>
    {children}
    {hint && <span className="text-label-md text-light-on-surface-variant">{hint}</span>}
  </div>
);

export const FormError = ({ children }) => (children
  ? <div role="alert" className="px-gutter-md py-gutter-sm rounded bg-light-error-container text-light-on-error-container text-body-md">{children}</div>
  : null);

const byNumber = (a, b) => String(a.number).localeCompare(String(b.number), 'he', { numeric: true });
const apartmentsText = (n) => (n === 1 ? 'דירה אחת' : `${n.toLocaleString('he-IL')} דירות`);
const Num = ({ children }) => <span dir="ltr" className="inline-block tabular-nums">{children}</span>;

/**
 * A new one-time collection, or (collection given, with its rows as charges) the edit of one: its details, the amount and
 * the apartments. Only the list of apartments scrolls. onSave throws to keep the form open.
 */
export default function CollectionDialog({ collection, charges = [], apartments, onSave, onClose }) {
  const sorted = useMemo(() => [...apartments].sort(byNumber), [apartments]);
  const [form, setForm] = useState({
    title: collection?.title || '', dueDate: collection?.dueDate?.slice(0, 10) || '', description: collection?.description || '',
    amount: charges[0] ? String(charges[0].amount) : '', // the same for every apartment
  });
  const [before] = useState(() => new Set(charges.map((c) => c.apartmentId)));
  const [chosen, setChosen] = useState(() => (collection ? before : new Set(apartments.map((a) => a.apartmentID))));
  // The tab filters by what was chosen when it was opened, so an apartment does not jump away under the pointer
  const [tab, setTab] = useState({ key: 'all', chosen: null });
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const set = (key, value) => { setError(''); setForm((f) => ({ ...f, [key]: value })); };

  const paying = useMemo(() => new Set(charges.filter((c) => c.payments.length > 0).map((c) => c.apartmentId)), [charges]); // these can't be removed
  const mostPaid = Math.max(0, ...charges.map((c) => c.paid));
  const amount = toNumber(form.amount);
  const count = chosen.size;
  const allChosen = count >= sorted.length;
  const added = collection ? [...chosen].filter((id) => !before.has(id)) : [];
  const removed = collection ? [...before].filter((id) => !chosen.has(id)) : [];

  const query = search.trim().toLowerCase();
  const visible = sorted.filter((a) => (tab.key === 'all' || tab.chosen.has(a.apartmentID) === (tab.key === 'chosen'))
    && (!query || `דירה ${a.number} ${a.tenantName || ''}`.toLowerCase().includes(query)));

  const choose = (next) => { setError(''); setChosen(next); };
  const toggle = (id) => {
    const next = new Set(chosen);
    if (!next.delete(id)) next.add(id);
    choose(next);
  };
  const toggleAll = () => {
    const next = allChosen ? new Set(paying) : new Set(sorted.map((a) => a.apartmentID));
    choose(next);
    setTab((t) => ({ ...t, chosen: next }));
  };

  const submit = async (e) => {
    e.preventDefault();
    const { elements } = e.currentTarget;
    setError('');
    let wrongAmount = '';
    if (!(amount > 0)) wrongAmount = 'יש להזין סכום גדול מ-0';
    else if (amount > MAX_AMOUNT) wrongAmount = 'הסכום גדול מדי';
    else if (amount < mostPaid) wrongAmount = `דירה אחת כבר שילמה ${ils(mostPaid)}. אי אפשר לקבוע סכום נמוך יותר`;
    if (wrongAmount) { markField(elements['collection-amount'], wrongAmount); return; }
    if (count === 0) { setError(sorted.length ? 'יש לבחור לפחות דירה אחת' : 'אין דירות בבניין. יש להוסיף דירות לפני פתיחת גבייה'); return; }
    setSaving(true);
    try {
      await onSave({
        title: form.title.trim(),
        dueDate: form.dueDate,
        description: form.description.trim() || null,
        amount,
        ...(collection ? { addApartmentIds: added, removeApartmentIds: removed } : { apartmentIds: allChosen ? null : [...chosen] }),
      });
    } catch (err) {
      if (err.message.includes('כבר קיימת גבייה')) markField(elements['collection-title'], err.message);
      else setError(err.message);
      setSaving(false);
    }
  };

  const changes = [added.length > 0 && `להוספה: ${apartmentsText(added.length)}`, removed.length > 0 && `להסרה: ${apartmentsText(removed.length)}`].filter(Boolean).join(' • ');

  return (
    <Dialog
      title={collection ? 'עריכת גבייה חד־פעמית' : 'הוספת גבייה חד־פעמית'}
      icon="request_quote"
      size="sm:max-w-4xl"
      bodyClassName="p-gutter-lg flex flex-col"
      onClose={onClose}
      closeDisabled={saving}
      footer={(
        <>
          <div className="w-full sm:w-auto sm:flex-1 min-w-0 text-body-md text-light-on-surface-variant" aria-live="polite">
            {count > 0 && amount > 0 ? (
              <span>{apartmentsText(count)} × <Num>{ils(amount)}</Num> = יעד גבייה: <strong className="font-headline text-title-md text-light-on-surface"><Num>{ils(amount * count)}</Num></strong></span>
            ) : <span>{count === 0 ? 'לא נבחרו דירות' : 'יש להזין סכום לדירה'}</span>}
            {changes && <span className="block font-label text-label-md text-light-on-primary-soft">{changes}</span>}
          </div>
          <Button variant="outline" className="flex-1 sm:flex-none" disabled={saving} onClick={onClose}>ביטול</Button>
          <Button type="submit" form="collection-form" icon="check" className="flex-1 sm:flex-none whitespace-nowrap" loading={saving} loadingText="שומר...">{collection ? 'שמירת שינויים' : 'הוספת הגבייה'}</Button>
        </>
      )}
    >
      <form id="collection-form" noValidate onSubmit={submit} className="min-h-0 flex flex-col gap-gutter-md">
        <div className="shrink-0 grid grid-cols-2 sm:grid-cols-4 gap-gutter-md">
          <Field label="מטרת התשלום / פרויקט" htmlFor="collection-title" required className="col-span-2">
            <input id="collection-title" className={inputBase} maxLength={100} value={form.title} onChange={(e) => set('title', e.target.value)}
              placeholder="לדוגמה: זיפות גג" required data-required-message="שדה חובה — יש להזין את מטרת התשלום" />
          </Field>
          <Field label="סכום לדירה (₪)" htmlFor="collection-amount" required>
            <input id="collection-amount" type="number" inputMode="decimal" min="0" step="0.01" dir="ltr" className={`${inputBase} text-left tabular-nums`} value={form.amount}
              onChange={(e) => set('amount', e.target.value)} onWheel={(e) => e.target.blur()} placeholder="0.00" required data-required-message="שדה חובה — יש להזין סכום" />
          </Field>
          <Field label="תאריך יעד לתשלום" htmlFor="collection-due" required>
            <DatePicker id="collection-due" inputClassName="min-h-[40px]" min="2000-01-01" max="2100-12-31" value={form.dueDate} onValueChange={(v) => set('dueDate', v)} required requiredMessage="שדה חובה — יש לבחור תאריך יעד" />
          </Field>
          <Field label="תיאור" htmlFor="collection-description" className="col-span-2 sm:col-span-4">
            <input id="collection-description" className={inputBase} maxLength={500} value={form.description} onChange={(e) => set('description', e.target.value)} placeholder="לא חובה" />
          </Field>
        </div>

        <section aria-labelledby="collection-who" className="min-h-[13.5rem] flex flex-col gap-gutter-sm"
          onKeyDown={(e) => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') e.preventDefault(); /* Enter in the search or on a checkbox would save the form */ }}>
          <div className="shrink-0 flex items-center justify-between gap-gutter-sm">
            <h4 id="collection-who" className="m-0 font-title text-title-md">
              מי משלם <span className="font-label text-label-md text-light-on-surface-variant" aria-live="polite">· <Num>{count}</Num> מתוך <Num>{sorted.length}</Num> דירות</span>
            </h4>
            {sorted.length > 0 && (
              <button type="button" onClick={toggleAll} className="shrink-0 min-h-[32px] px-gutter-sm inline-flex items-center gap-gutter-xs rounded font-label text-label-md text-light-on-primary-soft hover:bg-light-primary-soft transition-colors">
                <Icon name={allChosen ? 'remove_done' : 'done_all'} /> {allChosen ? 'נקה בחירה' : 'סימון כל הדירות'}
              </button>
            )}
          </div>
          <div className="shrink-0 flex flex-wrap items-center gap-gutter-sm">
            <SegmentedPills ariaLabel="סינון דירות" value={tab.key} onChange={(key) => setTab({ key, chosen })}
              options={[{ value: 'all', label: 'הכל' }, { value: 'chosen', label: 'נבחרו' }, { value: 'other', label: 'לא נבחרו' }]} />
            <div className="relative flex-1 min-w-[8rem]">
              <Icon name="search" className="absolute right-3 top-1/2 -translate-y-1/2 text-light-on-surface-variant pointer-events-none" />
              <input type="search" className={`${inputBase} pr-10`} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="חיפוש דירה או דייר" aria-label="חיפוש דירה או דייר" />
            </div>
          </div>
          <ul data-apartments className={`list-none m-0 p-gutter-sm min-h-0 overflow-y-auto overscroll-contain rounded-md border border-light-outline-variant bg-light-surface-container-low grid content-start grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-gutter-sm ${
            sorted.length > 12 ? 'h-44 sm:h-56' /* the same height while searching */ : 'max-h-44 sm:max-h-56'}`}>
            {visible.map((a) => {
              const on = chosen.has(a.apartmentID);
              const locked = paying.has(a.apartmentID);
              return (
                <li key={a.apartmentID} className="min-w-0">
                  <label title={locked ? 'אי אפשר להסיר דירה שכבר נרשם לה תשלום' : a.tenantName || undefined}
                    className={`h-full min-h-[44px] px-gutter-sm py-[6px] flex items-center gap-gutter-sm rounded border transition-colors focus-within:ring-2 focus-within:ring-light-primary/40 ${
                      on ? 'border-light-primary bg-light-primary-soft' : 'border-light-outline-variant bg-light-surface-container-lowest'} ${locked ? 'cursor-not-allowed' : 'cursor-pointer hover:border-light-primary'}`}>
                    <input type="checkbox" className="w-4 h-4 shrink-0 accent-light-primary" disabled={locked} checked={on} onChange={() => toggle(a.apartmentID)} />
                    <span className="min-w-0 flex-1 flex flex-col">
                      <span className="font-label text-label-md">דירה {a.number}{locked && <span className="font-normal text-light-on-surface-variant"> · יש תשלום</span>}</span>
                      <span className="truncate text-label-sm text-light-on-surface-variant">{a.tenantName || 'ללא דייר'}</span>
                    </span>
                  </label>
                </li>
              );
            })}
            {visible.length === 0 && <li className="col-span-full py-gutter-lg text-center text-body-md text-light-on-surface-variant">{sorted.length ? 'לא נמצאו דירות' : 'אין דירות בבניין'}</li>}
          </ul>
        </section>
        <div className="shrink-0 empty:hidden"><FormError>{error}</FormError></div>
      </form>
    </Dialog>
  );
}
