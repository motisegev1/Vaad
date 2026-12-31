import React, { useEffect, useRef, useState } from 'react';
import { Icon } from '../../components/ui/kit';
import { ils } from '../Payments/PaymentsView';
import { ALL_COLLECTIONS, NO_COLLECTION } from './oneTimeData';

const pill = 'max-w-full min-h-[36px] inline-flex items-center rounded-full border bg-light-surface-container-lowest font-label transition-colors hover:bg-light-surface-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary/40';
const scopePill = `${pill} px-gutter-md gap-gutter-sm border-light-primary text-label-lg text-light-on-surface`;
const editPill = `${pill} px-gutter-md gap-[6px] border-light-outline-variant text-label-md text-light-on-primary-soft whitespace-nowrap`;

const apartmentsText = (n) => (n === 1 ? 'דירה אחת' : `${n.toLocaleString('he-IL')} דירות`);
const paymentsText = (n) => (n === 1 ? 'תשלום אחד' : `${n.toLocaleString('he-IL')} תשלומים`);

/**
 * A pill that opens a menu. Item: { value, label, sub?, summary? } - summary: set apart at the end of the list.
 * value given: the items are a choice and the current one is marked.
 */
function PillMenu({ icon, iconClassName = '', ariaLabel, heading, items, value, onSelect, className, menuClassName = '', children }) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);
  const buttonRef = useRef(null);
  const menuRef = useRef(null);
  const isChoice = value !== undefined;

  useEffect(() => {
    if (!open) return undefined;
    (menuRef.current?.querySelector('[aria-checked="true"]') || menuRef.current?.querySelector('button'))?.focus();
    const onPointerDown = (e) => { if (!wrapRef.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('touchstart', onPointerDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('touchstart', onPointerDown);
    };
  }, [open]);

  const onKeyDown = (e) => {
    if (!open) return;
    if (e.key === 'Escape') { e.preventDefault(); setOpen(false); buttonRef.current?.focus(); return; }
    if (e.key === 'Tab') { setOpen(false); return; }
    const buttons = [...menuRef.current.querySelectorAll('button')];
    const at = buttons.indexOf(document.activeElement);
    const next = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: buttons.length - 1 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    buttons[(next + buttons.length) % buttons.length].focus();
  };

  return (
    <div ref={wrapRef} className="relative min-w-0" onKeyDown={onKeyDown}>
      <button ref={buttonRef} type="button" onClick={() => setOpen((v) => !v)} aria-haspopup="menu" aria-expanded={open} aria-label={ariaLabel} className={className}>
        <Icon name={icon} className={`shrink-0 ${iconClassName}`} />
        {children}
        <Icon name="expand_more" className={`shrink-0 !text-[18px] text-light-on-surface-variant transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div ref={menuRef} role="menu" aria-label={ariaLabel} data-ui-popover=""
          className={`absolute top-full mt-gutter-xs z-50 max-w-[calc(100vw-3.5rem)] max-h-80 overflow-y-auto py-[6px] rounded-md border border-light-outline-variant bg-light-surface-container-lowest shadow-lg flex flex-col ${menuClassName}`}>
          {heading && <div className="px-gutter-md py-gutter-xs font-label text-label-sm text-light-on-surface-variant">{heading}</div>}
          {items.map((item) => {
            const active = isChoice && item.value === value;
            return (
              <React.Fragment key={item.value}>
                {item.summary && items.length > 1 && <div role="separator" className="my-gutter-xs border-t border-light-outline-variant" />}
                <button type="button" role={isChoice ? 'menuitemradio' : 'menuitem'} aria-checked={isChoice ? active : undefined}
                  onClick={() => { setOpen(false); buttonRef.current?.focus(); onSelect(item.value); }}
                  className="shrink-0 w-full min-h-[40px] px-gutter-md py-gutter-sm flex items-center justify-between gap-gutter-sm text-right font-label hover:bg-light-surface-container-low focus-visible:outline-none focus-visible:bg-light-surface-container-low">
                  <span className="min-w-0 flex flex-col">
                    <span className={`break-words ${item.sub ? 'text-label-lg' : 'text-label-md'} ${item.summary ? 'text-light-on-primary-soft' : 'text-light-on-surface'}`}>{item.label}</span>
                    {item.sub && <span className="text-label-sm text-light-on-surface-variant tabular-nums">{item.sub}</span>}
                  </span>
                  {active && <Icon name="check" className="shrink-0 !text-[18px] text-light-primary" />}
                </button>
              </React.Fragment>
            );
          })}
        </div>
      )}
    </div>
  );
}

/**
 * Above the summary: which collection the whole screen shows (the numbers and the table), and the edit of a collection.
 *   scope - ALL_COLLECTIONS, NO_COLLECTION or a collection id; totals - collectionTotals(rows)
 *   untargetedRows - the payments recorded without a collection
 *   compact - phones: only the choice, as a text button under the title (the edit is in the "more actions" menu)
 */
export default function CollectionBar({ collections, totals, scope, untargetedRows, onScope, onEdit, compact = false }) {
  const current = collections.find((c) => c.id === scope);
  const totalOf = (id) => totals.get(id) || { target: 0, apartments: 0 };
  const edit = (id) => onEdit(collections.find((c) => c.id === id));

  const items = collections.map((c) => {
    const { target, apartments } = totalOf(c.id);
    return { value: c.id, label: c.title, sub: <>יעד <bdi>{ils(target)}</bdi> · {apartmentsText(apartments)}</> };
  });
  if (untargetedRows.length > 0) {
    const paid = untargetedRows.reduce((sum, row) => sum + row.paid, 0);
    const payments = untargetedRows.reduce((sum, row) => sum + row.payments.length, 0);
    items.push({ value: NO_COLLECTION, label: 'גביות ללא מטרה', sub: <>סה״כ <bdi>{ils(paid)}</bdi> · {paymentsText(payments)}</> });
  }
  items.push({ value: ALL_COLLECTIONS, label: 'כל הגביות יחד', sub: 'סיכום מצטבר של כל הפרויקטים', summary: true });

  const name = items.find((item) => item.value === scope).label;
  if (compact) {
    return (
      <PillMenu icon="layers" iconClassName="!text-[16px]" ariaLabel={`מציג נתונים עבור: ${name}`} value={scope} items={items} onSelect={onScope} menuClassName="right-0 w-72"
        className="max-w-full min-h-[28px] p-0 inline-flex items-center gap-gutter-xs rounded border-0 bg-transparent font-label text-label-md text-light-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary/40">
        <span className="min-w-0 truncate">{name}</span>
      </PillMenu>
    );
  }

  const meta = current ? <>(יעד <bdi>{ils(totalOf(current.id).target)}</bdi>)</> : scope === NO_COLLECTION ? '(ללא יעד)' : '(סיכום כולל)';

  return (
    <div className="shrink-0 px-gutter-md py-gutter-sm rounded-md border border-light-outline-variant bg-light-surface-container-low grid grid-cols-[minmax(0,1fr)_auto] sm:flex sm:items-center sm:justify-between gap-x-gutter-md gap-y-gutter-xs">
      <div className="contents sm:min-w-0 sm:flex sm:items-center sm:gap-gutter-sm">
        <span className="col-span-2 shrink-0 font-label text-label-md text-light-on-surface-variant">מציג נתונים עבור:</span>
        <PillMenu icon="layers" iconClassName="!text-[18px] text-light-primary" ariaLabel={`מציג נתונים עבור: ${name}`} value={scope} items={items} onSelect={onScope}
          menuClassName="right-0 w-72" className={scopePill}>
          <span className="min-w-0 sm:max-w-[18rem] truncate">{name}</span>
          <span className={`shrink-0 text-label-sm text-light-on-primary-soft tabular-nums ${current ? '' : 'hidden sm:inline'}`}>{meta}</span>
        </PillMenu>
      </div>
      {current ? (
        <button data-edit type="button" onClick={() => edit(current.id)} aria-label={`עריכת "${current.title}"`} className={editPill}>
          <Icon name="edit" className="shrink-0 !text-[16px]" />
          <span className="sm:hidden">עריכה</span>
          <span className="hidden sm:block max-w-[16rem] truncate">עריכת "{current.title}"</span>
        </button>
      ) : collections.length > 0 && (
        <div data-edit>
        <PillMenu icon="edit" iconClassName="!text-[16px]" ariaLabel="בחר גבייה לעריכה" heading="בחר גבייה לעריכה:" items={collections.map((c) => ({ value: c.id, label: c.title }))}
          onSelect={edit} menuClassName="left-0 w-56" className={editPill}>
          <span className="sm:hidden">עריכה</span>
          <span className="hidden sm:inline">בחר גבייה לעריכה</span>
        </PillMenu>
        </div>
      )}
    </div>
  );
}
