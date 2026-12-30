// Help requests ("פניות"): every request from the app's "פתיחת קריאת עזרה" screen and the landing-page contact form.
// List (newest first) with search + status / type filters; a request opens a dialog with the details, the contact
// links, the attachment, and the status buttons (חדשה / בטיפול / טופל). The vaad sees "בטיפול" until it is טופל.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Dialog, EmptyState, Icon, SkeletonLoader, btnOutline } from '../../components/ui/kit';
import {
  TablePage, TableToolbar, TableCard, table, clickableRow, TableEmptyRow, SegmentedPills,
  usePagination, PaginationFooter, useLazyList, LazyListFooter, ToolbarMenu, useColumnSearch,
} from '../../components/ui/TablePage';
import StatusPill from '../../components/StatusPill';
import { FormError } from '../../components/Field';
import { toast } from '../../components/ui/feedback';
import { formatDate, matches } from '../../lib/format';
import { getAdminIssues, openIssueAttachment, updateIssueStatus } from '../../api';

// Server IssueStatus: 1 Open, 2 InProgress, 3 Resolved, 4 Closed
const STATUS = {
  1: { label: 'חדשה', tone: 'info', icon: 'fiber_new' },
  2: { label: 'בטיפול', tone: 'warning', icon: 'pending' },
  3: { label: 'טופל', tone: 'success', icon: 'check_circle' },
  4: { label: 'סגורה', tone: 'neutral', icon: 'block' },
};
const isOpen = (s) => s === 1 || s === 2;

const CATEGORY_ICONS = { technical: 'build', billing: 'credit_card', operational: 'help', suggestion: 'lightbulb' };
const CATEGORY_OPTIONS = [
  { value: 'all', label: 'כל הסוגים' },
  { value: 'technical', label: 'תקלה טכנית' },
  { value: 'billing', label: 'חיוב ומנוי' },
  { value: 'operational', label: 'שאלה תפעולית' },
  { value: 'suggestion', label: 'הצעה לשיפור' },
  { value: 'public', label: 'מדף הנחיתה' },
];

const COLUMNS = ['#', 'תאריך', 'פונה', 'נושא', 'סוג', 'בניין', 'סטטוס'];
const dash = (v) => (v === null || v === undefined || v === '' ? '-' : v);
const timeOf = (iso) => {
  const d = iso ? new Date(iso) : null;
  return d && !Number.isNaN(d.getTime()) ? d.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' }) : '';
};
// "חיפוש בכל העמודות" drawer
const SEARCH_COLUMNS = [
  { key: 'id', label: 'מספר פנייה', value: (i) => i.id, exact: true },
  { key: 'date', label: 'תאריך', value: (i) => `${formatDate(i.createdAt)} ${timeOf(i.createdAt)}` },
  { key: 'name', label: 'שם הפונה', value: (i) => i.fullName },
  { key: 'email', label: 'אימייל', value: (i) => i.email },
  { key: 'phone', label: 'טלפון', value: (i) => i.phone },
  { key: 'subject', label: 'נושא', value: (i) => i.subject },
  { key: 'type', label: 'סוג', value: (i) => [i.categoryName || 'דף נחיתה', i.urgency === 'urgent' ? 'דחופה' : ''], type: 'chips' },
  { key: 'building', label: 'בניין', value: (i) => i.buildingName },
  { key: 'status', label: 'סטטוס', value: (i) => (STATUS[i.status] || STATUS[1]).label, type: 'chips' },
];
const waNumber = (phone) => {
  const digits = (phone || '').replace(/\D/g, '');
  if (/^05\d{8}$/.test(digits)) return `972${digits.slice(1)}`;
  return /^9725\d{8}$/.test(digits) ? digits : null;
};

function StatusChip({ status }) {
  const meta = STATUS[status] || STATUS[1];
  return <StatusPill tone={meta.tone} icon={meta.icon}>{meta.label}</StatusPill>;
}

function TypeChips({ issue }) {
  return (
    <div className="flex flex-wrap items-center gap-gutter-xs">
      {issue.categoryName ? (
        <StatusPill tone="neutral" icon={CATEGORY_ICONS[issue.category] || 'label'}>{issue.categoryName}</StatusPill>
      ) : (
        <StatusPill tone="neutral" icon="public">דף נחיתה</StatusPill>
      )}
      {issue.urgency === 'urgent' && <StatusPill tone="error" icon="priority_high">דחופה</StatusPill>}
    </div>
  );
}

export default function IssuesPage() {
  const [issues, setIssues] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('open');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [selectedId, setSelectedId] = useState(null);

  const reload = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setIssues(await getAdminIssues());
    } catch (err) {
      setError('שגיאה בטעינת הפניות: ' + (err.message || ''));
    } finally {
      setLoading(false);
      setLoaded(true);
    }
  }, []);

  useEffect(() => { reload(); }, [reload]);

  const counts = useMemo(() => ({
    open: issues.filter((i) => isOpen(i.status)).length,
    urgent: issues.filter((i) => isOpen(i.status) && i.urgency === 'urgent').length,
    done: issues.filter((i) => !isOpen(i.status)).length,
    all: issues.length,
  }), [issues]);

  const searched = useMemo(() => issues.filter((i) => {
    if (statusFilter === 'open' && !isOpen(i.status)) return false;
    if (statusFilter === 'urgent' && !(isOpen(i.status) && i.urgency === 'urgent')) return false;
    if (statusFilter === 'done' && isOpen(i.status)) return false;
    if (categoryFilter === 'public' && i.source !== 'public') return false;
    if (categoryFilter !== 'all' && categoryFilter !== 'public' && i.category !== categoryFilter) return false;
    return matches(search, `#${i.id}`, String(i.id), i.fullName, i.email, i.phone, i.subject, i.text, i.buildingName);
  }), [issues, statusFilter, categoryFilter, search]);

  const columnSearch = useColumnSearch(searched, SEARCH_COLUMNS);
  const filtered = columnSearch.rows;
  const resetKeys = [search, statusFilter, categoryFilter, columnSearch.key];
  const pager = usePagination(filtered, { resetKeys });
  const lazy = useLazyList(filtered, { resetKeys });
  const showSkeleton = loading && !loaded;
  const emptyText = search || columnSearch.active || categoryFilter !== 'all'
    ? 'לא נמצאו פניות התואמות את הסינון'
    : statusFilter === 'open' ? 'אין פניות פתוחות 🎉' : 'אין פניות';

  const selected = issues.find((i) => i.id === selectedId) || null;

  const changeStatus = async (issue, status) => {
    try {
      const res = await updateIssueStatus(issue.id, status);
      setIssues((list) => list.map((i) => (i.id === issue.id ? { ...i, status, updatedAt: new Date().toISOString() } : i)));
      // Marked "טופל": the server emails the requester (emailSent true / false; null when no email went out)
      const emailNote = res?.emailSent === true
        ? `נשלח מייל עדכון אל ${issue.email}`
        : res?.emailSent === false ? 'מייל העדכון לפונה לא נשלח' : undefined;
      if (res?.emailSent === false) toast.error(`פנייה #${issue.id} סומנה כ"${STATUS[status].label}"`, emailNote);
      else toast.success(`פנייה #${issue.id} סומנה כ"${STATUS[status].label}"`, emailNote);
    } catch (err) {
      toast.error('עדכון הסטטוס נכשל', err.message);
    }
  };

  return (
    <TablePage>
      <TableToolbar
        title="פניות"
        count={loaded ? filtered.length : undefined}
        search={{ value: search, onChange: setSearch, placeholder: 'חפש לפי שם, אימייל, נושא, בניין או #מספר' }}
        columnSearch={columnSearch}
        actions={
          <ToolbarMenu
            busy={loading && loaded}
            groups={[[{ key: 'refresh', icon: 'refresh', label: 'רענון רשימה', onSelect: reload, disabled: loading }]]}
          />
        }
        filters={
          <>
            <SegmentedPills
              ariaLabel="סטטוס"
              value={statusFilter}
              onChange={setStatusFilter}
              options={[
                { value: 'open', label: 'פתוחות', count: counts.open },
                { value: 'urgent', label: 'דחופות', count: counts.urgent },
                { value: 'done', label: 'טופלו', count: counts.done },
                { value: 'all', label: 'הכל', count: counts.all },
              ]}
            />
            <SegmentedPills ariaLabel="סוג פנייה" value={categoryFilter} onChange={setCategoryFilter} options={CATEGORY_OPTIONS} />
          </>
        }
      />

      <FormError>{error}</FormError>

      <TableCard footer={!showSkeleton && <PaginationFooter {...pager} unit="פניות" desktopOnly />}>
        {showSkeleton ? (
          <SkeletonLoader label="טוען פניות..." variant="table" columns={COLUMNS.length} rows={8} bare />
        ) : (
          <>
            <table className={`${table.table} hidden md:table`}>
              <thead className={table.thead}>
                <tr>{COLUMNS.map((h) => <th key={h} scope="col" className={table.th}>{h}</th>)}</tr>
              </thead>
              <tbody className={table.tbody}>
                {pager.pageItems.length === 0 ? (
                  <TableEmptyRow colSpan={COLUMNS.length}>{emptyText}</TableEmptyRow>
                ) : pager.pageItems.map((i) => (
                  <tr key={i.id} {...clickableRow(() => setSelectedId(i.id), `פנייה ${i.id}: ${i.subject}`)} className={table.tr}>
                    <td className={`${table.td} tabular-nums text-light-on-surface-variant`}>#{i.id}</td>
                    <td className={`${table.td} tabular-nums text-light-on-surface-variant whitespace-nowrap`}>
                      {formatDate(i.createdAt)} <span className="text-label-sm">{timeOf(i.createdAt)}</span>
                    </td>
                    <td className={table.td}>
                      <div className="flex flex-col min-w-0">
                        <span className="font-label text-label-lg truncate">{dash(i.fullName)}</span>
                        <span className="text-label-sm text-light-on-surface-variant truncate" dir="ltr">{i.email}</span>
                      </div>
                    </td>
                    <td className={`${table.td} max-w-[22rem]`}>
                      <span className="flex items-center gap-1 min-w-0">
                        {i.hasAttachment && <Icon name="attach_file" className="text-[16px] text-light-on-surface-variant shrink-0" />}
                        <span className="truncate">{i.subject}</span>
                      </span>
                    </td>
                    <td className={table.td}><TypeChips issue={i} /></td>
                    <td className={`${table.td} text-light-on-surface-variant max-w-[14rem] truncate`}>{dash(i.buildingName)}</td>
                    <td className={table.td}><StatusChip status={i.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="md:hidden flex flex-col gap-gutter-sm p-gutter-sm">
              {lazy.visibleItems.length === 0 ? (
                <EmptyState icon="support_agent" text={emptyText} />
              ) : (
                <>
                  {lazy.visibleItems.map((i) => (
                    <article
                      key={i.id}
                      {...clickableRow(() => setSelectedId(i.id), `פנייה ${i.id}: ${i.subject}`)}
                      className="flex flex-col gap-gutter-xs p-gutter-md rounded-lg border border-light-outline-variant bg-light-surface-container-lowest cursor-pointer hover:bg-light-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary/40"
                    >
                      <div className="flex items-start justify-between gap-gutter-sm">
                        <span className="font-title text-title-md min-w-0 truncate">{i.subject}</span>
                        <StatusChip status={i.status} />
                      </div>
                      <TypeChips issue={i} />
                      <div className="flex flex-wrap items-center justify-between gap-gutter-sm pt-gutter-sm mt-gutter-xs border-t border-light-outline-variant text-light-on-surface-variant">
                        <span className="truncate">{dash(i.fullName)}{i.buildingName ? ` · ${i.buildingName}` : ''}</span>
                        <span className="tabular-nums">#{i.id} · {formatDate(i.createdAt)}</span>
                      </div>
                    </article>
                  ))}
                  <LazyListFooter {...lazy} />
                </>
              )}
            </div>
          </>
        )}
      </TableCard>

      {selected && <IssueDialog issue={selected} onClose={() => setSelectedId(null)} onStatus={changeStatus} />}
    </TablePage>
  );
}

/* ---------- details ---------- */

function InfoRow({ icon, label, children }) {
  return (
    <div className="flex items-center gap-gutter-sm min-w-0">
      <Icon name={icon} className="text-light-on-surface-variant shrink-0" />
      <span className="font-label text-label-md text-light-on-surface-variant shrink-0 w-16">{label}</span>
      <span className="min-w-0 truncate">{children}</span>
    </div>
  );
}

function IssueDialog({ issue, onClose, onStatus }) {
  const [busy, setBusy] = useState(null);
  const [opening, setOpening] = useState(false);
  const wa = waNumber(issue.phone);
  const replySubject = encodeURIComponent(`פנייה #${issue.id}: ${issue.subject}`);

  const setStatus = async (status) => {
    setBusy(status);
    await onStatus(issue, status);
    setBusy(null);
  };

  const openFile = async () => {
    setOpening(true);
    try {
      await openIssueAttachment(issue.id);
    } catch (err) {
      toast.error('פתיחת הקובץ נכשלה', err.message);
    } finally {
      setOpening(false);
    }
  };

  const statusButton = (status, icon) => {
    const active = issue.status === status;
    return (
      <button
        key={status}
        type="button"
        onClick={() => setStatus(status)}
        disabled={active || busy !== null}
        aria-pressed={active}
        className={`inline-flex items-center justify-center gap-gutter-xs min-h-[40px] px-gutter-md rounded-md border font-label text-label-lg transition-colors disabled:cursor-default ${
          active ? 'border-light-primary bg-light-primary text-white' : 'border-light-outline-variant hover:bg-light-surface-container-low disabled:opacity-60'
        }`}
      >
        <Icon name={busy === status ? 'progress_activity' : icon} className={busy === status ? 'animate-spin' : ''} />
        {STATUS[status].label}
      </button>
    );
  };

  return (
    <Dialog
      title={`פנייה #${issue.id}`}
      subtitle={issue.subject}
      icon="support_agent"
      size="sm:max-w-2xl"
      onClose={onClose}
      footer={<button type="button" className={btnOutline} onClick={onClose}>סגירה</button>}
    >
      <div className="flex flex-col gap-gutter-lg">
        <div className="flex flex-wrap items-center gap-gutter-xs">
          <StatusChip status={issue.status} />
          <TypeChips issue={issue} />
          <span className="font-label text-label-md text-light-on-surface-variant tabular-nums">
            {formatDate(issue.createdAt)} {timeOf(issue.createdAt)}
          </span>
        </div>

        <section className="flex flex-col gap-gutter-sm">
          <h4 className="font-title text-title-md">הפונה</h4>
          <InfoRow icon="person" label="שם">{dash(issue.fullName)}</InfoRow>
          <InfoRow icon="mail" label="אימייל">
            <a href={`mailto:${issue.email}?subject=${replySubject}`} className="text-light-primary hover:underline" dir="ltr">{issue.email}</a>
          </InfoRow>
          <InfoRow icon="call" label="טלפון">
            {issue.phone ? <a href={`tel:${issue.phone}`} className="text-light-primary hover:underline tabular-nums" dir="ltr">{issue.phone}</a> : '-'}
          </InfoRow>
          <InfoRow icon="apartment" label="בניין">
            {issue.buildingId
              ? <Link to={`/buildings/${issue.buildingId}`} className="text-light-primary hover:underline">{issue.buildingName || `בניין ${issue.buildingId}`}</Link>
              : '-'}
          </InfoRow>
          <div className="flex flex-wrap gap-gutter-xs pt-gutter-xs">
            <a href={`mailto:${issue.email}?subject=${replySubject}`} className={`${btnOutline} h-9`}>
              <Icon name="reply" />
              מענה במייל
            </a>
            {wa && (
              <a href={`https://wa.me/${wa}`} target="_blank" rel="noopener noreferrer" className={`${btnOutline} h-9`}>
                <Icon name="chat" />
                וואטסאפ
              </a>
            )}
          </div>
        </section>

        <section className="flex flex-col gap-gutter-sm">
          <h4 className="font-title text-title-md">פירוט</h4>
          <p className="whitespace-pre-wrap break-words p-gutter-md rounded-md bg-light-surface-container-low font-body text-body-md">
            {issue.text?.trim() || <span className="text-light-on-surface-variant">לא נכתב פירוט</span>}
          </p>
          {issue.hasAttachment && (
            <button type="button" onClick={openFile} disabled={opening} className={`${btnOutline} self-start h-9`}>
              <Icon name={opening ? 'progress_activity' : 'attach_file'} className={opening ? 'animate-spin' : ''} />
              {issue.attachmentName || 'קובץ מצורף'}
            </button>
          )}
        </section>

        <section className="flex flex-col gap-gutter-sm">
          <h4 className="font-title text-title-md">סטטוס</h4>
          <div className="grid grid-cols-3 gap-gutter-xs">
            {statusButton(1, 'fiber_new')}
            {statusButton(2, 'pending')}
            {statusButton(3, 'check_circle')}
          </div>
          <span className="font-label text-label-md text-light-on-surface-variant">
            הפונה רואה "בטיפול" עד שהפנייה מסומנת "טופל". בסימון "טופל" נשלח אליו מייל עדכון.
          </span>
        </section>
      </div>
    </Dialog>
  );
}
