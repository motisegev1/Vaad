import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { authStorage } from '../../utils/authStorage';
import BrandIcon from '../../components/ui/BrandIcon';
import SearchableSelect from '../../components/ui/SearchableSelect';
import { Button, Icon, iconButton, inputBase, SheetHandle, Spinner } from '../../components/ui/kit';
import { toast } from '../../components/ui/feedback';
import { viewEmailContentInNewTab } from '../../Fetch/fetchUploadImage';
import { CHECK_NOTE, MONTH_NAMES, downloadReceiptsPdf, money, printReceipt, receiptLines, receiptOf } from './receiptDocument';

/*
 * The receipts of one apartment: summary, list, and a live preview of the chosen receipt.
 *   groups - the apartment's groups from the payments page, one for each year; initialYear - the year to open
 */

const FIRST_ROWS = 6;

export const readCommittee = () => {
  let user = {};
  try { user = JSON.parse(authStorage.getItem('user')) || {}; } catch { /* no address is shown */ }
  const b = user.selectedBuildingInfo || user.currentBuilding || {};
  return [[b.address, b.addressNumber].filter(Boolean).join(' '), b.city].filter(Boolean).join(', ') || b.buildingName || '';
};

/** A number, amount, date or code: read left to right, aligned to the right. */
const Num = ({ children, className = '' }) => (
  <span dir="ltr" className={`inline-block max-w-full text-right tabular-nums ${className}`}>{children}</span>
);

const SummaryItem = ({ label, children, className = '' }) => (
  <div className={`min-w-0 p-gutter-md lg:px-gutter-lg flex flex-col gap-[2px] border-light-outline-variant ${className}`}>
    <dt className="font-label text-label-md text-light-on-surface-variant">{label}</dt>
    <dd className="m-0 min-w-0 font-title text-title-md text-light-on-surface">{children}</dd>
  </div>
);

const StatusTag = ({ paidMonths }) => {
  const full = paidMonths >= 12;
  return (
    <span
      title={`שולמו ${paidMonths} מתוך 12 חודשי השנה`}
      className={`shrink-0 inline-flex items-center px-gutter-sm py-[2px] rounded border font-label text-label-md whitespace-nowrap ${
        full
          ? 'border-light-positive/30 bg-light-positive-soft text-light-on-positive-soft'
          : 'border-light-outline-variant bg-light-surface-container text-light-on-surface-variant'
      }`}
    >
      {full ? 'שולם במלואו' : <>חלקי ·&nbsp;<Num>{`${paidMonths}/12`}</Num></>}
    </span>
  );
};

const Preview = ({ receipt, committee, busy, onPrint, onDownload, onViewEmail }) => (
  <article aria-label={`קבלה ${receipt.id}`} className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest">
    <div className="p-gutter-lg flex items-start justify-between gap-gutter-md border-b border-light-outline-variant">
      <div className="min-w-0 flex items-center gap-gutter-sm">
        <BrandIcon size={36} />
        <div className="min-w-0">
          <div className="font-title text-title-md">ועד הבית</div>
          {committee && <div className="text-body-md text-light-on-surface-variant break-words">{committee}</div>}
        </div>
      </div>
      <div className="shrink-0 flex flex-col items-end">
        <span className="font-label text-label-md text-light-on-surface-variant">קבלה</span>
        <Num className="font-mono text-title-md">#{receipt.id}</Num>
      </div>
    </div>

    <dl className="m-0 px-gutter-lg py-gutter-sm">
      {receiptLines(receipt).map((line) => (
        <div key={line.label} className="py-gutter-xs grid grid-cols-[7rem_minmax(0,1fr)] gap-gutter-sm text-body-md">
          <dt className="text-light-on-surface-variant">{line.label}</dt>
          <dd className="m-0 font-semibold break-words whitespace-pre-line">{line.ltr ? <Num className="break-all">{line.value}</Num> : line.value}</dd>
        </div>
      ))}
    </dl>

    <div className="mx-gutter-lg py-gutter-md border-t border-light-outline-variant">
      <div className="mb-gutter-xs font-label text-label-md text-light-on-surface-variant">פירוט החיוב</div>
      <div className="flex items-baseline justify-between gap-gutter-md text-body-md font-semibold">
        <span className="min-w-0">{receipt.charge}</span>
        <Num className="shrink-0">{money(receipt.amount)}</Num>
      </div>
    </div>
    <div className="mx-gutter-lg py-gutter-md border-t border-light-primary flex items-center justify-between gap-gutter-md">
      <span className="font-title text-title-md">סה״כ שולם</span>
      <Num className="font-headline text-headline-md text-light-primary">{money(receipt.amount)}</Num>
    </div>
    {receipt.checkNotCleared && (
      <p className="m-0 mx-gutter-lg mb-gutter-md text-body-md text-light-tertiary">{CHECK_NOTE}</p>
    )}

    <div className="p-gutter-md grid grid-cols-2 gap-gutter-sm border-t border-light-outline-variant">
      <Button variant="outline" icon="print" loading={busy === 'print'} loadingText="מכין..." disabled={!!busy} onClick={onPrint}>הדפס</Button>
      <Button icon="download" loading={busy === `pdf-${receipt.id}`} loadingText="מכין..." disabled={!!busy} onClick={onDownload}>הורד PDF</Button>
      {receipt.emailFile && (
        <Button variant="outline" icon="mail" className="col-span-2" title="עותק שמור של מייל האישור" loading={busy === 'email'} loadingText="פותח..." disabled={!!busy} onClick={onViewEmail}>
          צפה במייל
        </Button>
      )}
    </div>
  </article>
);

export default function ReceiptsDialog({ groups, initialYear, onClose }) {
  const [year, setYear] = useState(initialYear);
  const [query, setQuery] = useState('');
  const [showAll, setShowAll] = useState(false);
  const [selectedId, setSelectedId] = useState(null);
  const [busy, setBusy] = useState(null); // 'all' | 'print' | 'email' | 'pdf-<id>'
  const [committee] = useState(readCommittee);
  const previewRef = useRef(null);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('[data-ui-popover]')) onClose();
    };
    document.addEventListener('keydown', onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [onClose]);

  const group = groups.find((g) => g.year === year) || groups[0];
  const receipts = useMemo(
    () => (group?.paymentDetails || []).map(receiptOf).sort((a, b) => b.month - a.month || b.id - a.id), // the latest month first
    [group],
  );
  if (!group) return null;

  const text = query.trim().replace(/^#/, '');
  const found = text ? receipts.filter((r) => String(r.id).includes(text) || (MONTH_NAMES[r.month - 1] || '').includes(text)) : receipts;
  const rows = text || showAll ? found : found.slice(0, FIRST_ROWS);
  const selected = receipts.find((r) => r.id === selectedId) || receipts[0];
  const paidMonths = new Set(receipts.filter((r) => !r.oneTime).map((r) => r.month)).size;
  const total = receipts.reduce((sum, r) => sum + r.amount, 0);
  const tenantName = group.tenantName || group.tenantEmail || '';
  const fileEnd = `דירה-${group.apartmentNumber}`;

  const run = async (key, action) => {
    setBusy(key);
    try {
      await action();
    } catch (error) {
      toast.error({ print: 'ההדפסה נכשלה', email: 'פתיחת המייל נכשלה' }[key] || 'הורדת הקבלה נכשלה', error?.message || 'אנא נסה שוב.');
    } finally {
      setBusy(null);
    }
  };
  const downloadOne = (r) => run(`pdf-${r.id}`, () => downloadReceiptsPdf([r], committee, `קבלה-${r.id}-${fileEnd}.pdf`));
  const downloadAll = () => run('all', () => downloadReceiptsPdf([...receipts].reverse(), committee, `קבלות-${group.year}-${fileEnd}.pdf`));

  const select = (id) => {
    setSelectedId(id);
    // On a small screen the preview is above the list
    if (!window.matchMedia('(min-width: 1024px)').matches) previewRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  const changeYear = (value) => {
    setYear(Number(value));
    setSelectedId(null);
    setShowAll(false);
    setQuery('');
  };

  const cell = 'px-gutter-xs sm:px-gutter-sm py-gutter-sm align-middle text-right';
  const headCell = `${cell} font-label text-label-md font-semibold text-light-on-surface-variant`;

  return createPortal(
    <div
      className="tw fixed inset-0 z-[1000] flex items-end sm:items-center justify-center bg-light-inverse-surface/50 sm:p-gutter-lg"
      dir="rtl"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="receipts-title"
        className="w-full sm:max-w-6xl h-[95dvh] rounded-t-lg sm:h-auto sm:max-h-[92vh] flex flex-col bg-light-surface-container-lowest sm:border border-light-outline-variant sm:rounded-lg overflow-hidden font-body text-light-on-surface"
      >
        <SheetHandle onClose={onClose} />
        <header className="shrink-0 px-gutter-md sm:px-gutter-xl py-gutter-md border-b border-light-outline-variant flex items-center justify-between gap-gutter-md">
          <div className="min-w-0 flex items-center gap-gutter-md">
            <div className="w-11 h-11 shrink-0 rounded-md border border-light-primary/20 bg-light-primary-soft text-light-on-primary-soft flex items-center justify-center">
              <Icon name="receipt_long" className="text-[22px]" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-gutter-sm gap-y-[2px]">
                <h2 id="receipts-title" className="m-0 font-headline text-title-lg">קבלות תשלום — דירה <bdi>{group.apartmentNumber}</bdi></h2>
                {paidMonths > 0 && <StatusTag paidMonths={paidMonths} />}
              </div>
              <p className="m-0 text-body-md text-light-on-surface-variant sm:truncate">
                {[tenantName, committee, `שנת ${group.year}`].filter(Boolean).map((part, i) => (
                  <React.Fragment key={part}>{i > 0 && ' • '}<bdi>{part}</bdi></React.Fragment>
                ))}
              </p>
            </div>
          </div>
          <div className="shrink-0 self-start sm:self-center flex items-center gap-gutter-sm">
            <Button variant="outline" icon="download" className="hidden sm:inline-flex" loading={busy === 'all'} loadingText="מכין PDF..." disabled={!!busy} onClick={downloadAll}>
              הורד הכל
            </Button>
            <button type="button" onClick={onClose} aria-label="סגור" title="סגור" className="w-10 h-10 shrink-0 inline-flex items-center justify-center rounded border border-light-outline-variant text-light-on-surface-variant hover:text-light-on-surface hover:bg-light-surface-container-low">
              <Icon name="close" className="text-[20px]" />
            </button>
          </div>
        </header>

        <div data-receipts-body className="flex-1 min-h-0 overflow-y-auto p-gutter-md sm:p-gutter-xl flex flex-col gap-gutter-lg">
          <dl className="m-0 shrink-0 grid grid-cols-2 lg:grid-cols-4 rounded-md border border-light-outline-variant">
            <SummaryItem label="דירה ודייר">
              <span className="block truncate" title={tenantName}><bdi>{group.apartmentNumber}</bdi>{tenantName && <> · <bdi>{tenantName}</bdi></>}</span>
            </SummaryItem>
            <SummaryItem label="שנת פעילות" className="border-r"><Num>{group.year}</Num></SummaryItem>
            <SummaryItem label="כמות קבלות" className="border-t lg:border-t-0 lg:border-r"><Num>{receipts.length}</Num></SummaryItem>
            <SummaryItem label="סה״כ שולם השנה" className="border-r border-t lg:border-t-0">
              <Num className="font-headline text-title-lg text-light-primary">{money(total)}</Num>
            </SummaryItem>
          </dl>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">
            <section aria-label="רשימת הקבלות" className="order-2 lg:order-1 lg:col-span-7 min-w-0 flex flex-col gap-gutter-md">
              <div className="grid grid-cols-[minmax(0,1fr)_7rem] gap-gutter-sm">
                <div className="relative">
                  <Icon name="search" className="absolute right-3 top-1/2 -translate-y-1/2 text-light-on-surface-variant pointer-events-none" />
                  <input
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="חיפוש לפי מספר קבלה או חודש"
                    aria-label="חיפוש לפי מספר קבלה או חודש"
                    className={`${inputBase} pr-10`}
                  />
                </div>
                <SearchableSelect
                  value={String(group.year)}
                  onChange={(e) => changeYear(e.target.value)}
                  aria-label="שנה"
                  options={groups.map((g) => g.year).sort((a, b) => b - a).map((y) => ({ value: String(y), label: String(y) }))}
                />
              </div>

              <div className="rounded-md border border-light-outline-variant overflow-hidden">
                <table className="w-full border-collapse text-body-md">
                  <thead className="bg-light-surface-container-low">
                    <tr>
                      <th scope="col" className={headCell}>מס׳ קבלה</th>
                      <th scope="col" className={headCell}>עבור חודש</th>
                      <th scope="col" className={headCell}>סכום</th>
                      <th scope="col" className={headCell}><span className="sr-only">פעולות</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => {
                      const active = r.id === selected?.id;
                      return (
                        <tr
                          key={r.id}
                          onClick={(e) => { if (!e.target.closest('button')) select(r.id); }}
                          aria-current={active || undefined}
                          className={`cursor-pointer border-t border-light-outline-variant transition-colors duration-state-change ${active ? 'bg-light-primary-soft' : 'hover:bg-light-surface-container-low'}`}
                        >
                          <td className={cell}><Num className="font-mono">#{r.id}</Num></td>
                          <td className={cell}>
                            <div className="font-semibold">{r.period}</div>
                            <div className="text-label-md text-light-on-surface-variant">
                              {r.oneTime && 'חד פעמי'}{r.oneTime && r.recordedOn && ' · '}
                              {r.recordedOn && <>נרשם <Num>{r.recordedOn}</Num></>}
                            </div>
                          </td>
                          <td className={`${cell} font-semibold whitespace-nowrap`}><Num>{money(r.amount)}</Num></td>
                          <td className={cell}>
                            <div className="flex items-center justify-end gap-gutter-xs">
                              <button
                                type="button"
                                onClick={() => select(r.id)}
                                aria-label={`צפה בקבלה ${r.id}`}
                                aria-pressed={active}
                                className={`${iconButton} bg-light-surface-container-lowest sm:w-auto sm:px-gutter-sm gap-gutter-xs font-label text-label-md`}
                              >
                                <Icon name="visibility" />
                                <span className="hidden sm:inline">צפה</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => downloadOne(r)}
                                disabled={!!busy}
                                aria-label={`הורד קבלה ${r.id}`}
                                title="הורד PDF"
                                className={`${iconButton} bg-light-surface-container-lowest`}
                              >
                                {busy === `pdf-${r.id}` ? <Spinner size="sm" decorative /> : <Icon name="download" />}
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {rows.length === 0 && (
                      <tr><td colSpan={4} className="p-gutter-xl text-center text-light-on-surface-variant">לא נמצאו קבלות לחיפוש הזה</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
              {!text && receipts.length > FIRST_ROWS && (
                <Button variant="outline" icon={showAll ? 'expand_less' : 'expand_more'} aria-expanded={showAll} onClick={() => setShowAll((v) => !v)}>
                  {showAll ? 'הצג פחות' : `הצג את כל ${receipts.length} הקבלות`}
                </Button>
              )}
            </section>

            <section ref={previewRef} aria-label="תצוגה מקדימה" className="order-1 lg:order-2 lg:col-span-5 min-w-0 lg:sticky lg:top-0">
              {selected && (
                <Preview
                  receipt={selected}
                  committee={committee}
                  busy={busy}
                  onPrint={() => run('print', () => printReceipt(selected, committee))}
                  onDownload={() => downloadOne(selected)}
                  onViewEmail={() => run('email', () => viewEmailContentInNewTab(selected.emailFile))}
                />
              )}
            </section>
          </div>
        </div>

        <footer className="sm:hidden shrink-0 p-gutter-md border-t border-light-outline-variant">
          <Button className="w-full min-h-[44px]" icon="download" loading={busy === 'all'} loadingText="מכין PDF..." disabled={!!busy} onClick={downloadAll}>
            {receipts.length === 1 ? 'הורד את הקבלה' : `הורד את כל ${receipts.length} הקבלות`}
          </Button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
