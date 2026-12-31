import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Button, EmptyState, Icon, SkeletonLoader } from '../../components/ui/kit';
import {
  LazyListFooter, PaginationFooter, SegmentedPills, TableCard, TableEmptyRow, TablePage, TableFilterBar, TableHeader, ToolbarMenu, clickableRow, ScrollTable, table, useColumnSearch, useIsMdUp, useLazyList, useMediaQuery, usePagination,
} from '../../components/ui/TablePage';
import { CardAction, MobileAddButton, MobileFilters, MobileHeader, bareOnMobile } from '../../components/ui/MobileTable';
import { confirmAction, toast } from '../../components/ui/feedback';
import { addPaymentVaad, deletePaymentVaad, updatePaymentCheck } from '../../Fetch/fetchPayment';
import { oneTimeApi } from '../../Fetch/fetchOneTimePayments';
import { enhancedTokenManager } from '../../utils/enhancedTokenManager';
import { sendWhatsAppMessage } from '../../utils/whatsappUtils';
import { CheckStatusBadge, checkIdOf, ils } from '../Payments/PaymentsView';
import ReceiptsDialog, { readCommittee } from '../Payments/ReceiptsDialog';
import CollectionBar from './CollectionBar';
import CollectionDialog from './CollectionDialog';
import RecordPaymentDialog from './RecordPaymentDialog';
import RowDetailsDialog from './RowDetailsDialog';
import StatusTag from './StatusTag';
import { debtorsMessage, printDebtors } from './debtorsList';
import {
  ALL_COLLECTIONS, COLUMNS, NO_COLLECTION, balanceOf, displayDate, excelRows, inScope, isOverdue, matchesStatus, matchesText, methodsOf, pendingChecksOf, purposeOf, receiptGroups,
  collectionTotals, sortRows, statusOf, summaryOf, todayIso,
} from './oneTimeData';

const count = (n) => Number(n).toLocaleString('he-IL');

const Kpi = ({ label, value, sub, icon, tone = 'primary', valueTone = '', subTone = 'text-light-on-surface-variant', className = '' }) => (
  <div className={`min-w-0 p-gutter-md lg:px-gutter-lg rounded-md border border-light-outline-variant bg-light-surface-container-lowest flex items-center justify-between gap-gutter-sm ${className}`}>
    <div className="min-w-0 flex flex-col gap-[2px]">
      <span className="font-label text-label-md text-light-on-surface-variant">{label}</span>
      <span className={`font-headline text-headline-md tabular-nums ${valueTone}`}><bdi>{value}</bdi></span>
      <span className={`font-label text-label-sm tabular-nums ${subTone}`}>{sub}</span>
    </div>
    <span className={`hidden sm:inline-flex w-9 h-9 shrink-0 rounded-md items-center justify-center ${tone === 'error' ? 'bg-light-error-container text-light-error' : 'bg-light-surface-container text-light-primary'}`}>
      <Icon name={icon} className="!text-[20px]" />
    </span>
  </div>
);

/** scope - what the rows are: ALL_COLLECTIONS, NO_COLLECTION or a collection id */
function Summary({ rows, scope }) {
  const s = summaryOf(rows);
  const all = scope === ALL_COLLECTIONS;
  const onlyUntargeted = !s.target && s.untargeted > 0; // no target to measure against
  const target = <bdi>{ils(s.target)}</bdi>;
  let collectedSub = <>{s.percent}% מתוך יעד {all && 'כולל '}{target}</>;
  if (onlyUntargeted) collectedSub = 'נגבה בתשלומים ללא יעד';
  else if (!s.target) collectedSub = 'עוד לא הוגדר יעד';
  else if (s.untargeted > 0) collectedSub = <>מתוך יעד כולל {target} + <bdi>{ils(s.untargeted)}</bdi> ללא יעד</>; // no percent: a part of the sum has no target
  let paidSub = all ? 'שילמו את מלוא הסכום בכל הגביות' : 'שילמו את מלוא הסכום';
  if (onlyUntargeted) paidSub = 'כל החיובים שולמו';
  else if (!s.apartments) paidSub = 'אין דירות בגבייה';
  const owing = s.balance > 0;
  return (
    <section aria-label="סיכום הגבייה" className="shrink-0 grid grid-cols-2 lg:grid-cols-3 gap-gutter-sm lg:gap-gutter-md">
      <Kpi className="col-span-2 lg:col-span-1" icon="savings" label="סה״כ נגבה" value={ils(s.collected + s.untargeted)} sub={collectedSub} subTone="text-light-on-positive-soft" />
      <Kpi icon="apartment" label="דירות ששילמו" value={onlyUntargeted ? `${count(s.untargetedApartments)} / ${count(s.untargetedApartments)}` : `${count(s.paidApartments)} / ${count(s.apartments)}`} sub={paidSub} />
      <Kpi icon="pending_actions" label="יתרה פתוחה לגבייה" value={ils(s.balance)} tone={owing ? 'error' : 'primary'} valueTone={owing ? 'text-light-error' : ''} subTone={owing ? 'text-light-error' : undefined}
        sub={!owing ? 'אין יתרה פתוחה' : s.owingApartments === 1 ? 'דייר אחד טרם הסדיר' : `${count(s.owingApartments)} דיירים טרם הסדירו`} />
    </section>
  );
}

/** Phones: the same three numbers in one row */
function KpiStrip({ rows }) {
  const s = summaryOf(rows);
  const onlyUntargeted = !s.target && s.untargeted > 0;
  const [paid, of] = onlyUntargeted ? [s.untargetedApartments, s.untargetedApartments] : [s.paidApartments, s.apartments];
  return (
    <dl aria-label="סיכום הגבייה" className="shrink-0 m-0 py-gutter-sm grid grid-cols-3 rounded-md border border-light-outline-variant bg-light-surface-container-lowest">
      {[['סה״כ נגבה', ils(s.collected + s.untargeted), 'text-light-on-positive-soft'], ['שילמו', `${count(paid)} / ${count(of)}`, ''], ['יתרה פתוחה', ils(s.balance), s.balance > 0 ? 'text-light-error' : '']].map(([label, value, tone], i) => (
        <div key={label} className={`min-w-0 px-gutter-xs text-center ${i > 0 ? 'border-0 border-r border-solid border-light-outline-variant' : ''}`}>
          <dt className="font-label text-label-sm text-light-on-surface-variant">{label}</dt>
          <dd className={`m-0 truncate font-headline text-title-md tabular-nums ${tone}`}><bdi>{value}</bdi></dd>
        </div>
      ))}
    </dl>
  );
}

/** The second line of a card: what is open, or how and when it was paid */
function CardNote({ row, withPurpose }) {
  const lastDate = row.payments.map((p) => (p.date || '').slice(0, 10)).sort().pop();
  const parts = balanceOf(row) > 0
    ? [statusOf(row) === 'partial' && <>שולם <bdi>{ils(row.paid)}</bdi></>, row.dueDate ? `${isOverdue(row) ? 'באיחור' : 'יעד'}: ${displayDate(row.dueDate)}` : 'ללא תאריך יעד']
    : [methodsOf(row).join(', '), displayDate(lastDate)];
  if (pendingChecksOf(row) > 0) parts.unshift('צ׳ק לא נפרע');
  if (withPurpose) parts.push(purposeOf(row));
  return (
    <span className={`min-w-0 truncate font-label text-label-sm tabular-nums ${isOverdue(row) ? 'text-light-error' : 'text-light-on-surface-variant'}`}>
      {parts.filter(Boolean).map((part, i) => <React.Fragment key={i}>{i > 0 && ' • '}{part}</React.Fragment>)}
    </span>
  );
}

const DueDate = ({ row }) => (row.dueDate
  ? <span className={`tabular-nums whitespace-nowrap ${isOverdue(row) ? 'text-light-error' : ''}`}>{displayDate(row.dueDate)}{isOverdue(row) && ' • באיחור'}</span>
  : <span className="text-light-on-surface-variant">—</span>);

const Amount = ({ row }) => (
  <span className="flex flex-col">
    <bdi className="font-headline text-title-md tabular-nums whitespace-nowrap">{ils(row.amount)}</bdi>
    {statusOf(row) === 'partial' && <span className="text-label-md text-light-on-surface-variant whitespace-nowrap">שולם <bdi>{ils(row.paid)}</bdi></span>}
  </span>
);

const Method = ({ row }) => {
  const checks = pendingChecksOf(row);
  return (
    <span className="flex flex-wrap items-center gap-gutter-xs">
      {methodsOf(row).join(', ') || <span className="text-light-on-surface-variant">—</span>}
      {checks > 0 && <CheckStatusBadge cleared={false} />}
    </span>
  );
};

export default function OneTimePayments() {
  const location = useLocation();
  const [building, setBuilding] = useState(() => enhancedTokenManager.getUserData());
  const buildingId = building?.buildingId || null;

  const [data, setData] = useState(null); // { collections, rows, apartments }
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState(location.state?.pendingChecks ? 'pendingChecks' : 'all');
  const [chosenScope, setChosenScope] = useState(ALL_COLLECTIONS); // or NO_COLLECTION, or a collection id
  const [exporting, setExporting] = useState(false);
  const [dialog, setDialog] = useState(null); // { type: 'collection' | 'details' | 'record' | 'receipt', key?, collection? }
  const shownBuilding = useRef(buildingId);
  shownBuilding.current = buildingId;

  useEffect(() => {
    const onChange = () => setBuilding(enhancedTokenManager.getUserData());
    window.addEventListener('buildingChanged', onChange);
    window.addEventListener('userDataChanged', onChange);
    return () => {
      window.removeEventListener('buildingChanged', onChange);
      window.removeEventListener('userDataChanged', onChange);
    };
  }, []);

  // The bell opens the checks also when this screen is already open
  useEffect(() => { if (location.state?.pendingChecks) { setStatus('pendingChecks'); setChosenScope(ALL_COLLECTIONS); } }, [location.state, location.key]);

  const load = useCallback(async () => {
    if (!buildingId) return;
    try {
      const result = await oneTimeApi.list(buildingId);
      if (shownBuilding.current !== buildingId) return; // another building was chosen meanwhile
      setData({ ...result, rows: sortRows(result.rows) });
      setError('');
    } catch (err) {
      if (shownBuilding.current === buildingId) setError(err.message);
    }
  }, [buildingId]);

  const firstBuilding = useRef(buildingId);
  useEffect(() => {
    setData(null); setError(''); setDialog(null);
    if (firstBuilding.current !== buildingId) { setStatus('all'); setSearch(''); setChosenScope(ALL_COLLECTIONS); }
    firstBuilding.current = buildingId;
    load();
  }, [load, buildingId]);

  const rows = useMemo(() => data?.rows || [], [data]);
  const collections = data?.collections || [];
  // What was chosen may be gone (the collection was deleted, the last such payment was cancelled)
  const scopeExists = chosenScope === NO_COLLECTION ? rows.some((r) => inScope(r, NO_COLLECTION)) : collections.some((c) => c.id === chosenScope);
  const scope = scopeExists ? chosenScope : ALL_COLLECTIONS;
  const scopeRows = useMemo(() => rows.filter((r) => inScope(r, scope)), [rows, scope]);
  const totals = useMemo(() => collectionTotals(rows), [rows]);
  const filtered = useMemo(
    () => scopeRows.filter((row) => matchesStatus(row, status) && matchesText(row, search)),
    [scopeRows, status, search],
  );
  const columnSearch = useColumnSearch(filtered, COLUMNS);
  const shown = columnSearch.rows;
  const resetKeys = [scope, search, status, columnSearch.key];
  const pager = usePagination(shown, { resetKeys });
  const isWide = useMediaQuery('(min-width: 1024px)'); // the table with its buttons needs the width; cards below it
  const isPhone = !useIsMdUp();
  const lazy = useLazyList(shown, { resetKeys });

  const statusOptions = [
    { value: 'all', label: 'הכל' },
    { value: 'paid', label: 'שילמו' },
    { value: 'unpaid', label: 'טרם שילמו' },
  ];

  const row = dialog?.key && rows.find((r) => r.key === dialog.key);
  const rowCollection = row && collections.find((c) => c.id === row.collectionId);
  const close = () => setDialog(null);
  const open = (type, r) => setDialog({ type, key: r.key });

  const saveCollection = async (form) => {
    const editing = dialog.collection;
    const result = await (editing ? oneTimeApi.update(editing.id, form) : oneTimeApi.create({ ...form, buildingId }));
    close();
    toast.success(editing ? 'הגבייה עודכנה' : 'הגבייה נוספה');
    if (!editing) { setChosenScope(result?.data?.id ?? ALL_COLLECTIONS); setStatus('all'); setSearch(''); columnSearch.clear(); }
    await load();
  };

  const removeCollection = async (selected) => {
    if (!(await confirmAction({ title: 'מחיקת גבייה', message: `הגבייה "${selected.title}" וכל החיובים שלה יוסרו מהמסך.`, confirmLabel: 'מחיקה' }))) return;
    try {
      await oneTimeApi.remove(selected.id);
      close();
      toast.success('הגבייה נמחקה');
      await load();
    } catch (err) {
      toast.error('הגבייה לא נמחקה', err.message);
    }
  };

  const recordPayment = async (payment) => {
    const result = await addPaymentVaad({ ...payment, BuildingId: buildingId, BuildingNumber: '', CardLastFour: null });
    if (!result?.success) throw new Error(result?.message || 'התשלום לא נשמר. אנא נסה שוב.');
    if (payment.Checks) window.dispatchEvent(new Event('buildingAlertsChanged'));
    close();
    toast.success('התשלום נרשם', 'הקבלה מחכה בעמודת הקבלות.');
    await load();
  };

  const cancelPayment = async (payment) => {
    if (!(await confirmAction({ title: 'ביטול תשלום', message: `התשלום בסך ${ils(payment.amount)} והקבלה שלו יימחקו, והסכום יחזור ליתרה הפתוחה.`, confirmLabel: 'ביטול התשלום', cancelLabel: 'חזרה' }))) return;
    try {
      await deletePaymentVaad(payment.paymentID);
      window.dispatchEvent(new Event('buildingAlertsChanged'));
      toast.success('התשלום בוטל');
      await load();
    } catch {
      toast.error('התשלום לא בוטל', 'אנא נסה שוב.');
    }
  };

  const setCheckStatus = async (check, value) => {
    try {
      await updatePaymentCheck(checkIdOf(check), value);
      await load();
    } catch (err) {
      toast.error('הסטטוס לא עודכן', err.message);
    }
  };

  const exportExcel = async () => {
    setExporting(true);
    try {
      const XLSX = await import('xlsx');
      const book = XLSX.utils.book_new();
      const sheet = XLSX.utils.json_to_sheet(excelRows(shown));
      sheet['!cols'] = [22, 8, 26, 12, 12, 12, 12, 12, 18, 18, 14].map((wch) => ({ wch }));
      book.Workbook = { Views: [{ RTL: true }] };
      XLSX.utils.book_append_sheet(book, sheet, 'תשלומים חד-פעמיים');
      XLSX.writeFile(book, `תשלומים_חד_פעמיים_${todayIso()}.xlsx`);
    } catch {
      toast.error('הייצוא לאקסל נכשל', 'אנא נסה שוב.');
    } finally {
      setExporting(false);
    }
  };

  const debtors = shown.filter((r) => balanceOf(r) > 0);
  // One purpose in the list: it goes in the heading
  const purposes = new Set(debtors.map(purposeOf));
  const listInfo = { title: purposes.size === 1 ? [...purposes][0] : '', address: readCommittee() };
  const sendDebtors = (withPhones) => {
    if (!sendWhatsAppMessage(debtorsMessage(debtors, { ...listInfo, withPhones }), null)) toast.error('חלון WhatsApp נחסם על ידי הדפדפן', 'אנא אשר חלונות קופצים.');
  };
  const print = () => { if (!printDebtors(debtors, listInfo)) toast.error('חלון ההדפסה נחסם על ידי הדפדפן', 'אנא אשר חלונות קופצים.'); };

  if (!buildingId) return <div className="tw" dir="rtl"><EmptyState icon="apartment" text="יש לבחור בניין כדי לראות את התשלומים" /></div>;

  const loading = !data && !error;
  const hasFilters = !!search || status !== 'all' || columnSearch.active;
  const clearFilters = () => { setSearch(''); setStatus('all'); columnSearch.clear(); };
  const emptyText = hasFilters ? <>לא נמצאו תוצאות. <button type="button" className="font-label text-light-primary underline" onClick={clearFilters}>ניקוי הסינון</button></> : 'עוד אין תשלומים חד־פעמיים. לחיצה על "הוסף גבייה חד־פעמית" תפתח את הגבייה הראשונה';
  const rowLabel = (r) => `פרטים – ${[r.tenantName, `דירה ${r.apartmentNumber}`, purposeOf(r)].filter(Boolean).join(', ')}`;
  const editable = collections.find((c) => c.id === scope); // phones: the edit of the shown collection is in the menu
  const menuGroups = [
  [
    { key: 'wa', icon: 'chat', label: 'תזכורת לחייבים', onSelect: () => sendDebtors(false), disabled: debtors.length === 0 },
    { key: 'wa-phones', icon: 'contact_phone', label: 'רשימת חייבים עם טלפונים', onSelect: () => sendDebtors(true), disabled: debtors.length === 0 },
    { key: 'print', icon: 'print', label: 'הדפסת רשימת החייבים', onSelect: print, disabled: debtors.length === 0 },
  ],
  [{ key: 'export', icon: 'download', label: 'ייצוא לאקסל', onSelect: exportExcel, disabled: exporting || shown.length === 0 }],
];
  const searchBox = { value: search, onChange: setSearch, placeholder: 'חיפוש מהיר' };
  const checksChip = status === 'pendingChecks' && ( // only from the bell
    <button type="button" onClick={() => setStatus('all')} aria-label="הסרת הסינון: צ׳קים שלא נפרעו"
      className="self-start h-8 px-gutter-md inline-flex items-center gap-gutter-xs rounded-full bg-light-primary-soft text-light-on-primary-soft font-label text-label-md whitespace-nowrap">
      צ׳קים שלא נפרעו<Icon name="close" className="!text-[16px]" />
    </button>
  );
  const collectionBar = (compact) => (collections.length > 0 || rows.length > 0) && (
    <CollectionBar collections={collections} totals={totals} scope={scope} untargetedRows={rows.filter((r) => inScope(r, NO_COLLECTION))} compact={compact}
      onScope={setChosenScope} onEdit={(collection) => setDialog({ type: 'collection', collection })} />
  );
  const actionsOf = (r, className = '') => (
    <>
      {balanceOf(r) > 0 && <Button data-edit variant="outline" icon="payments" iconClassName="text-light-primary" className={`whitespace-nowrap ${className}`} onClick={() => open('record', r)}>תעד תשלום</Button>}
      {r.payments.length > 0 && <Button variant="outline" icon="receipt_long" className={`whitespace-nowrap ${className}`} onClick={() => open('receipt', r)}>צפייה בקבלה</Button>}
    </>
  );

  return (
    <TablePage>
      {isPhone ? (
        <>
          <MobileHeader
            title="תשלומים חד־פעמיים"
            count={data ? scopeRows.length : undefined}
            sub={data && collectionBar(true)}
            actions={(
              <>
                <ToolbarMenu compact busy={exporting}
                  groups={[editable && [{ key: 'edit', edit: true, icon: 'edit', label: 'עריכת הגבייה', onSelect: () => setDialog({ type: 'collection', collection: editable }) }], ...menuGroups]} />
                <MobileAddButton data-edit onClick={() => setDialog({ type: 'collection' })} disabled={!data} aria-label="הוסף גבייה חד־פעמית">גבייה</MobileAddButton>
              </>
            )}
          />
          {data && <KpiStrip rows={scopeRows} />}
          <MobileFilters search={{ ...searchBox, placeholder: 'חיפוש לפי שם דייר או מספר דירה...' }} columnSearch={columnSearch} ariaLabel="סינון לפי סטטוס" value={status} onChange={setStatus}
            tabs={statusOptions.map((o) => ({ ...o, count: data ? scopeRows.filter((r) => matchesStatus(r, o.value)).length : undefined }))}>
            {checksChip}
          </MobileFilters>
        </>
      ) : (
        <>
          <TableHeader
            title="תשלומים חד־פעמיים"
            count={data ? scopeRows.length : undefined}
            actions={(
              <>
                <ToolbarMenu busy={exporting} groups={menuGroups} />
                <Button data-edit icon="add" onClick={() => setDialog({ type: 'collection' })} disabled={!data} aria-label="הוסף גבייה חד־פעמית">הוסף גבייה חד־פעמית</Button>
              </>
            )}
          />
          {data && <>{collectionBar(false)}<Summary rows={scopeRows} scope={scope} /></>}
          <TableFilterBar search={searchBox} columnSearch={columnSearch}
            filters={<SegmentedPills ariaLabel="סינון לפי סטטוס" options={statusOptions} value={status} onChange={setStatus} />}>
            {checksChip}
          </TableFilterBar>
        </>
      )}

      <TableCard className={bareOnMobile} footer={isWide && <PaginationFooter {...pager} unit="חיובים" />}>
        {loading ? (
          <SkeletonLoader bare label="טוען תשלומים חד־פעמיים..." variant="table" columns={8} rows={8} />
        ) : error && !data ? (
          <div className="flex flex-col items-center gap-gutter-md py-section" role="alert">
            <span className="text-body-md text-light-error">{error}</span>
            <Button variant="outline" icon="refresh" onClick={() => { setError(''); load(); }}>נסה שוב</Button>
          </div>
        ) : (
          <>
            <ScrollTable className="hidden lg:flex">
              <thead className={table.thead}>
                <tr>{[...COLUMNS.map((c) => c.label), 'קבלות'].map((label) => <th key={label} scope="col" className={table.th}>{label}</th>)}</tr>
              </thead>
              <tbody className={table.tbody}>
                {shown.length === 0 && <TableEmptyRow colSpan={COLUMNS.length + 1}>{emptyText}</TableEmptyRow>}
                {pager.pageItems.map((r) => (
                  <tr key={r.key} {...clickableRow(() => open('details', r), rowLabel(r))} className={table.tr}>
                    <td className={`${table.td} font-label text-label-lg`}>{r.tenantName || <span className="text-light-on-surface-variant">ללא דייר</span>}</td>
                    <td className={`${table.td} tabular-nums`}>{r.apartmentNumber}</td>
                    <td className={`${table.td} break-words`}>{purposeOf(r)}</td>
                    <td className={table.td}><DueDate row={r} /></td>
                    <td className={table.td}><Amount row={r} /></td>
                    <td className={table.td}><StatusTag status={statusOf(r)} /></td>
                    <td className={table.td}><Method row={r} /></td>
                    <td className={table.td}><div className="flex flex-wrap gap-gutter-xs">{actionsOf(r)}</div></td>
                  </tr>
                ))}
              </tbody>
            </ScrollTable>

            <div className="lg:hidden grid grid-cols-1 md:grid-cols-2 gap-gutter-sm p-gutter-md max-md:p-0">
              {shown.length === 0 && <p className="md:col-span-2 py-section text-center text-body-md text-light-on-surface-variant">{emptyText}</p>}
              {lazy.visibleItems.map((r) => (
                <article key={r.key} {...clickableRow(() => open('details', r), rowLabel(r))}
                  className={`min-w-0 px-gutter-md py-gutter-sm rounded-md border bg-light-surface-container-lowest flex flex-col gap-gutter-xs cursor-pointer ${balanceOf(r) > 0 ? 'border-light-error/40' : 'border-light-outline-variant'}`}>
                  <div className="flex items-center justify-between gap-gutter-sm">
                    <span className="min-w-0 flex items-baseline gap-gutter-xs">
                      <span className="truncate font-title text-title-md">{r.tenantName || 'ללא דייר'}</span>
                      <span className="shrink-0 font-label text-label-sm text-light-on-surface-variant">• דירה {r.apartmentNumber}</span>
                    </span>
                    <span className="shrink-0 flex items-center gap-gutter-xs">
                      <bdi className="font-label text-label-lg tabular-nums">{ils(r.amount)}</bdi>
                      <StatusTag status={statusOf(r)} label={statusOf(r) === 'unpaid' ? 'טרם שילם' : undefined} />
                    </span>
                  </div>
                  <div className="min-h-[24px] flex items-center justify-between gap-gutter-sm">
                    <CardNote row={r} withPurpose={scope === ALL_COLLECTIONS && !!r.purpose} />
                    {balanceOf(r) > 0
                      ? <CardAction data-edit icon="payments" onClick={() => open('record', r)} label={`סמן כשולם – ${rowLabel(r)}`}>סמן כשולם</CardAction>
                      : r.payments.length > 0 && <CardAction icon="receipt_long" onClick={() => open('receipt', r)} label={`קבלה – ${rowLabel(r)}`}>קבלה</CardAction>}
                  </div>
                </article>
              ))}
              <LazyListFooter {...lazy} className="md:col-span-2" />
            </div>
          </>
        )}
      </TableCard>

      {dialog?.type === 'collection' && <CollectionDialog collection={dialog.collection} charges={dialog.collection && rows.filter((r) => r.collectionId === dialog.collection.id)} apartments={data?.apartments || []} onSave={saveCollection} onClose={close} />}
      {row && dialog.type === 'details' && (
        <RowDetailsDialog row={row} onEditCollection={rowCollection && (() => setDialog({ type: 'collection', collection: rowCollection }))}
          onRemoveCollection={rowCollection && (() => removeCollection(rowCollection))} onRecord={() => open('record', row)} onReceipt={() => open('receipt', row)} onCancelPayment={cancelPayment} onCheckStatus={setCheckStatus} onClose={close} />
      )}
      {row && dialog.type === 'record' && <RecordPaymentDialog row={row} onSave={recordPayment} onClose={close} />}
      {row && dialog.type === 'receipt' && <ReceiptsDialog groups={receiptGroups(row)} initialYear={receiptGroups(row)[0]?.year} onClose={close} />}
    </TablePage>
  );
}
