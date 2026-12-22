import React, { useMemo, useState } from 'react';
import InstallBanner from '../../pwa/InstallBanner';
import SkeletonLoader, { SkeletonBar } from '../../components/ui/SkeletonLoader';

/*
 * Visual layer of the building dashboard (2026 redesign, Stitch screens vaad_1 / vaad_2).
 * Pure presentation: Dashboard.jsx owns all data loading, calculations and actions
 * and passes them in, so this file can be previewed with sample data.
 */

const ils = (n) => {
  const value = Math.round(Number(n) || 0);
  const abs = Math.abs(value).toLocaleString('he-IL');
  return value < 0 ? `-₪${abs}` : `₪${abs}`;
};

const pad = (n) => String(n).padStart(2, '0');
const dotDate = (d, withYear = true) =>
  d ? `${pad(d.getDate())}.${pad(d.getMonth() + 1)}${withYear ? `.${d.getFullYear()}` : ''}` : '';

const Icon = ({ name, className = '' }) => (
  <span className={`material-symbols-outlined text-[20px] ${className}`} aria-hidden="true">
    {name}
  </span>
);

const card =
  'bg-light-surface-container-lowest border border-light-outline-variant rounded-md dark:bg-dark-surface-container-lowest dark:border-dark-outline-variant';
const muted = 'text-light-on-surface-variant dark:text-dark-on-surface-variant';
const strong = 'text-light-on-surface dark:text-dark-on-surface';
const pill = 'inline-flex items-center px-gutter-md py-gutter-xs rounded-full font-label text-label-md whitespace-nowrap';
const linkBtn = 'font-label text-label-md text-light-primary hover:underline dark:text-dark-primary';
const secondaryBtn =
  'inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-label text-label-lg hover:bg-light-surface-container-low transition-colors duration-state-change focus-visible:ring-2 focus-visible:ring-light-primary dark:bg-dark-surface-container-lowest dark:text-dark-on-surface dark:border-dark-outline-variant';
const primaryBtn =
  'inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-sm rounded border border-light-primary bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container transition-colors duration-state-change focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-light-primary dark:bg-dark-primary dark:text-dark-on-primary';
const smallActionBtn =
  'inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-primary hover:bg-light-surface-container-low font-label text-label-md whitespace-nowrap focus-visible:ring-2 focus-visible:ring-light-primary dark:bg-dark-surface-container-lowest dark:text-dark-primary dark:border-dark-outline-variant';

// First load (no data yet): outline of the executive summary, the 4 KPI cards and the debtors table.
function DashboardSkeleton() {
  return (
    <>
      <div className={`${card} p-gutter-lg lg:p-gutter-xl flex flex-col lg:flex-row lg:items-center lg:justify-between gap-gutter-lg`} aria-hidden="true">
        <div className="flex flex-col gap-gutter-sm">
          <SkeletonBar className="h-7 w-44 rounded-sm" />
          <SkeletonBar className="h-3.5 w-64 max-w-full rounded-sm" />
        </div>
        <div className="flex flex-wrap items-center gap-gutter-lg">
          <div className="flex flex-col gap-gutter-xs">
            <SkeletonBar className="h-3 w-24 rounded-sm" />
            <SkeletonBar className="h-9 w-36 rounded-sm" />
          </div>
          <SkeletonBar className="h-10 w-32 rounded" />
          <SkeletonBar className="h-10 w-32 rounded" />
        </div>
      </div>
      <SkeletonLoader label="טוען נתוני דשבורד..." kpis={4} variant="table" columns={5} rows={5} />
    </>
  );
}

const isOverdue = (apt) => apt.monthsUnpaidCount >= 2;
const TOP_DEBTORS = 5; // rows shown in the dashboard; the full list is in the payments screen

// Empty state for the tasks/events rail: centred in whatever height the card stretches to
function EmptyRail({ icon, children }) {
  return (
    <div className="flex-1 flex flex-col items-center justify-center gap-gutter-sm py-6 text-center">
      <span className="w-10 h-10 rounded-full bg-light-surface-container-low text-light-on-surface-variant flex items-center justify-center dark:bg-dark-surface-container-low dark:text-dark-on-surface-variant">
        <Icon name={icon} className="text-[20px]" />
      </span>
      <p className={`font-body text-body-md ${muted}`}>{children}</p>
    </div>
  );
}
const debtOf = (apt) => apt.totalDebt || apt.monthsUnpaidCount * (apt.vaadMonthly || 0);

function DebtStatus({ apartment }) {
  if (isOverdue(apartment)) {
    return (
      <span className={`${pill} bg-light-error-container text-light-on-error-container`}>
        פיגור <span className="tabular-nums mx-1">{apartment.monthsUnpaidCount}</span> חודשים
      </span>
    );
  }
  return <span className={`${pill} bg-light-surface-container ${muted} dark:bg-dark-surface-container`}>חודש נוכחי</span>;
}

function taskBadge(task) {
  const priority = task.priority || task.Priority;
  const status = task.status || task.Status;
  if (priority === 'דחוף' || priority === 'גבוהה') return { label: 'דחוף', cls: 'bg-light-error-container text-light-on-error-container' };
  if (status === 'בטיפול') return { label: status, cls: `bg-light-surface-container ${muted}` };
  if (status === 'פתוח') return { label: status, cls: 'bg-light-secondary-container text-light-on-secondary-container' };
  return { label: status || '—', cls: `bg-light-surface-container ${muted}` };
}

function KpiCard({ title, icon, iconClass, value, valueClass = strong, note, noteClass = muted, compact }) {
  return (
    <article className={`${card} h-full ${compact ? 'p-gutter-lg' : 'p-gutter-xl'} flex flex-col justify-between gap-gutter-md`}>
      <header className="flex items-center justify-between gap-gutter-sm">
        <h2 className={`font-label text-label-lg ${muted}`}>{title}</h2>
        {icon && <Icon name={icon} className={`hidden sm:inline-block ${iconClass}`} />}
      </header>
      <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-gutter-xs sm:gap-gutter-sm">
        <p className={`font-headline text-headline-md sm:text-headline-lg tabular-nums text-right ${valueClass}`} dir="ltr">
          {value}
        </p>
        <span className={`font-label text-label-md ${noteClass}`}>{note}</span>
      </div>
    </article>
  );
}

function WhatsAppMenu({ whatsapp, disabled }) {
  return (
    <div className={`relative ${whatsapp.wrapperClassName || ''}`}>
      <button
        type="button"
        onClick={whatsapp.onToggle}
        disabled={disabled}
        aria-haspopup="menu"
        aria-expanded={whatsapp.open}
        title="שליחת דוח חובות ב-WhatsApp"
        className={`${smallActionBtn} disabled:opacity-50 disabled:cursor-not-allowed`}
      >
        <Icon name="chat" className="text-[16px]" />
        <span>דוח ב-WhatsApp</span>
        <Icon name="expand_more" className={`text-[16px] transition-transform ${whatsapp.open ? 'rotate-180' : ''}`} />
      </button>
      {whatsapp.open && (
        <div
          role="menu"
          className={`${card} absolute left-0 top-full mt-1 z-40 w-56 shadow-lg py-gutter-xs`}
        >
          <button type="button" role="menuitem" onClick={whatsapp.onSendSummary} className={`w-full text-right px-gutter-md py-gutter-sm font-body text-body-md ${strong} hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low`}>
            דוח כתמונה (ללא טלפונים)
          </button>
          <button type="button" role="menuitem" onClick={whatsapp.onSendWithPhones} className={`w-full text-right px-gutter-md py-gutter-sm font-body text-body-md ${strong} hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low`}>
            טקסט כולל מספרי טלפון
          </button>
        </div>
      )}
    </div>
  );
}

export default function DashboardView({
  isLoading,
  isInitialLoading, // first load, nothing to show yet -> skeleton
  activeSince, // Date | null
  subtitleParts = [], // e.g. [bankName, 'חשבון ועד פעיל', '81 יחידות דיור רשומות']
  bankBalance, // number | null
  income,
  expenses,
  net,
  paymentsCount,
  expensesCount,
  unpaidApartments = [],
  tasks = [],
  events = [],
  parseDate,
  actions,
  whatsapp,
  topBanner = null, // conditional alert banner shown at the very top (e.g. insurance expiring / expired)
}) {
  const [filter, setFilter] = useState('all');

  const overdueCount = unpaidApartments.filter(isOverdue).length;
  const currentCount = unpaidApartments.length - overdueCount;
  const totalDebt = unpaidApartments.reduce((sum, apt) => sum + debtOf(apt), 0);

  const sortedDebtors = useMemo(
    () => [...unpaidApartments].sort((a, b) => debtOf(b) - debtOf(a) || b.monthsUnpaidCount - a.monthsUnpaidCount),
    [unpaidApartments]
  );
  const filteredDebtors = sortedDebtors.filter((apt) =>
    filter === 'all' ? true : filter === 'overdue' ? isOverdue(apt) : !isOverdue(apt)
  );
  // The dashboard shows the top debtors only; the full list lives in the payments screen.
  const visibleDebtors = filteredDebtors.slice(0, TOP_DEBTORS);
  const mobileDebtors = sortedDebtors.slice(0, TOP_DEBTORS);
  const hiddenDebtors = filteredDebtors.length > TOP_DEBTORS;
  const hiddenMobileDebtors = sortedDebtors.length > TOP_DEBTORS;

  const upcomingTasks = useMemo(() => {
    const open = tasks.filter((t) => (t.status || t.Status) !== 'הושלם');
    const time = (t) => parseDate(t.date || t.Date)?.getTime() ?? Infinity;
    return open.sort((a, b) => time(a) - time(b)).slice(0, 3);
  }, [tasks, parseDate]);

  const upcomingEvents = useMemo(() => {
    const time = (e) => parseDate(e.date)?.getTime() ?? Infinity;
    return [...events].sort((a, b) => time(a) - time(b)).slice(0, 3);
  }, [events, parseDate]);

  const showAllLink = (more, count) => (more ? (
    <button type="button" onClick={actions.onOpenDebtors || actions.onOpenPayments} className="inline-flex items-center gap-gutter-xs text-light-primary font-label text-label-lg hover:underline dark:text-dark-primary">
      <span>הצג את כל <span className="tabular-nums">{count}</span> הדיירים החייבים</span>
      <Icon name="arrow_back" className="text-[18px]" />
    </button>
  ) : (
    <button type="button" onClick={actions.onOpenPayments} className="inline-flex items-center gap-gutter-xs text-light-primary font-label text-label-lg hover:underline dark:text-dark-primary">
      <span>לניהול תשלומים מלא</span>
      <Icon name="chevron_left" className="text-[18px]" />
    </button>
  ));

  const filterButton = (key, label, count) => (
    <button
      key={key}
      type="button"
      onClick={() => setFilter(key)}
      aria-pressed={filter === key}
      className={`px-gutter-md py-gutter-xs rounded font-label text-label-md whitespace-nowrap focus-visible:ring-2 focus-visible:ring-light-primary ${
        filter === key
          ? 'bg-light-primary-soft text-light-on-primary-soft dark:bg-dark-surface-container dark:text-dark-primary'
          : `${muted} hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low`
      }`}
    >
      {label} (<span className="tabular-nums">{count}</span>)
    </button>
  );

  const debtorAction = (apt) =>
    isOverdue(apt) ? (
      <button type="button" className={smallActionBtn} onClick={(e) => { e.stopPropagation(); actions.onApartmentClick(apt); }}>
        שלח תזכורת
      </button>
    ) : (
      <button type="button" className={smallActionBtn} onClick={(e) => { e.stopPropagation(); actions.onRecordPayment(apt); }}>
        תעד תשלום
      </button>
    );

  const names = (apt) => apt.users.slice(0, 2).map((u) => u.name).join(', ') || `דירה ${apt.apartmentNumber}`;
  const firstPhone = (apt) => apt.users.find((u) => u.phone)?.phone;

  return (
    <div dir="rtl" className={`tw w-full max-w-7xl mx-auto flex flex-col gap-gutter-xl lg:gap-section font-body ${strong} transition-opacity ${isLoading && !isInitialLoading ? 'opacity-60' : ''}`} aria-busy={isLoading}>
      {/* Mobile only: "add Vaad AI to the home screen" */}
      <InstallBanner />

      {topBanner}

      {isInitialLoading ? (
        <DashboardSkeleton />
      ) : (
      <>

      {/* Executive summary */}
      <section aria-label="תקציר מנהלים" className={`${card} p-gutter-lg lg:p-gutter-xl flex flex-col lg:flex-row lg:items-center lg:justify-between gap-gutter-lg lg:gap-gutter-xl`}>
        <div className="flex flex-col gap-gutter-xs">
          <div className="flex flex-wrap items-center gap-gutter-md">
            <h1 className="font-headline text-headline-md lg:text-headline-lg">דשבורד הבניין</h1>
            {activeSince && (
              <button type="button" onClick={actions.onEditBuilding} title="עריכת פרטי הבניין" className={`${pill} gap-gutter-xs bg-light-surface-container-low ${muted} hover:bg-light-surface-container dark:bg-dark-surface-container-low`}>
                <Icon name="calendar_today" className="text-[16px]" />
                <span>
                  פעיל מאז <span className="tabular-nums">{dotDate(activeSince)}</span>
                </span>
              </button>
            )}
          </div>
          {subtitleParts.length > 0 && <p className={`font-body text-body-md ${muted}`}>{subtitleParts.join(' · ')}</p>}
        </div>

        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-gutter-lg lg:gap-gutter-xl">
          {bankBalance !== null && bankBalance !== undefined && (
            <button
              type="button"
              onClick={actions.onOpenBank}
              title="לסטטוס בנק"
              className="flex flex-col gap-gutter-xs text-right sm:border-l sm:border-light-outline-variant sm:pl-gutter-xl dark:sm:border-dark-outline-variant"
            >
              <span className={`font-label text-label-md ${muted}`}>יתרה נוכחית בקופה</span>
              <span className="flex items-baseline gap-gutter-sm">
                <span className="font-display text-display-lg-mobile lg:text-display-lg tabular-nums" dir="ltr">
                  {ils(bankBalance)}
                </span>
                {net >= 0 ? (
                  <span className={`${pill} bg-light-secondary-container text-light-on-secondary-container`}>מאוזן</span>
                ) : (
                  <span className={`${pill} bg-light-error-container text-light-on-error-container`}>גירעון החודש</span>
                )}
              </span>
            </button>
          )}
          <div className="grid grid-cols-2 sm:flex items-center gap-gutter-md">
            <button type="button" className={secondaryBtn} onClick={actions.onNewTask}>
              <Icon name="add_task" className="text-[18px]" />
              <span>צור משימה</span>
            </button>
            <button type="button" className={primaryBtn} onClick={() => actions.onRecordPayment()}>
              <Icon name="add" className="text-[18px]" />
              <span>תעד תשלום<span className="hidden sm:inline"> ועד</span></span>
            </button>
          </div>
        </div>
      </section>

      {/* KPI strip: 2x2 on mobile, 4 across on desktop */}
      <section aria-label="מדדים חודשיים" className="grid grid-cols-2 lg:grid-cols-4 gap-gutter-md lg:gap-gutter-lg items-stretch">
        <KpiCard
          title="הכנסות החודש"
          icon="trending_up"
          iconClass="text-light-secondary"
          value={ils(income)}
          note={<><span className="tabular-nums">{paymentsCount}</span> תשלומים החודש</>}
          noteClass="text-light-secondary dark:text-dark-secondary"
        />
        <KpiCard
          title="הוצאות החודש"
          icon="receipt_long"
          iconClass="text-light-error"
          value={ils(expenses)}
          note={<><span className="tabular-nums">{expensesCount}</span> חשבוניות החודש</>}
        />
        <KpiCard
          title="מאזן חודשי נטו"
          icon="account_balance_wallet"
          iconClass={net < 0 ? 'text-light-error' : 'text-light-primary'}
          value={ils(net)}
          valueClass={net < 0 ? 'text-light-error dark:text-dark-error' : strong}
          note={net < 0 ? 'גירעון זמני' : 'עודף החודש'}
          noteClass={net < 0 ? 'text-light-error dark:text-dark-error' : 'text-light-primary dark:text-dark-primary'}
        />
        <KpiCard
          title="דיירים חייבים"
          icon="warning"
          iconClass="text-light-primary"
          value={unpaidApartments.length}
          note={<span dir="ltr" className="tabular-nums">סה״כ {ils(totalDebt)} חוב</span>}
          noteClass="text-light-primary dark:text-dark-primary"
        />
      </section>

      {/* Debtors (8 cols) + tasks/events rail (4 cols) */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-stretch">
        <div className={`${card} lg:col-span-8 flex flex-col`}>
          <div className="p-gutter-lg lg:p-gutter-xl border-b border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-gutter-md">
            <div className="flex items-center justify-between gap-gutter-md">
              <div className="flex items-center gap-gutter-md min-w-0">
                <h2 className="font-title text-title-lg truncate">
                  <span className="hidden sm:inline">דיירים חייבים ומעקב גבייה</span>
                  <span className="sm:hidden">דיירים חייבים</span>
                </h2>
                <span className="inline-flex items-center justify-center px-gutter-sm py-gutter-xs rounded-full bg-light-primary text-light-on-primary font-label text-label-md tabular-nums dark:bg-dark-primary dark:text-dark-on-primary">
                  {unpaidApartments.length}
                </span>
              </div>
              <WhatsAppMenu whatsapp={whatsapp} disabled={isLoading || unpaidApartments.length === 0} />
            </div>
            <div className="hidden sm:flex flex-wrap items-center gap-gutter-xs" role="group" aria-label="סינון חייבים">
              {filterButton('all', 'הכל', unpaidApartments.length)}
              {filterButton('overdue', 'פיגור 2+ חודשים', overdueCount)}
              {filterButton('current', 'חודש נוכחי', currentCount)}
            </div>
          </div>

          {unpaidApartments.length === 0 ? (
            <div className={`p-section text-center font-body text-body-lg ${muted}`}>כל הדיירים שילמו בזמן</div>
          ) : (
            <>
              {/* Desktop/tablet table */}
              <div className="hidden sm:block w-full overflow-x-auto">
                <table className="w-full text-right border-collapse">
                  <thead className="bg-light-surface-container-low border-b border-light-outline-variant dark:bg-dark-surface-container-low dark:border-dark-outline-variant">
                    <tr>
                      {['דייר', 'דירה', 'יתרת חוב', 'סטטוס'].map((h) => (
                        <th key={h} scope="col" className={`px-gutter-lg py-gutter-md font-label text-label-md ${muted}`}>{h}</th>
                      ))}
                      <th scope="col" className={`px-gutter-lg py-gutter-md font-label text-label-md ${muted} text-left`}>פעולה</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                    {visibleDebtors.map((apt) => (
                      <tr
                        key={apt.id}
                        onClick={() => actions.onApartmentClick(apt)}
                        title={apt.unpaidMonths?.length ? `חודשים שלא שולמו: ${apt.unpaidMonths.join(', ')}` : undefined}
                        className="cursor-pointer hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low"
                      >
                        <td className="px-gutter-lg py-gutter-md">
                          <div className="flex flex-col">
                            <span className="font-label text-label-lg">{names(apt)}</span>
                            {apt.users.length > 2 && <span className={`font-label text-label-sm ${muted}`}>+{apt.users.length - 2} נוספים</span>}
                            {firstPhone(apt) && (
                              <span className={`font-mono text-mono-md tabular-nums ${muted} text-right`} dir="ltr">{firstPhone(apt)}</span>
                            )}
                          </div>
                        </td>
                        <td className="px-gutter-lg py-gutter-md font-body text-body-md">
                          דירה <span className="tabular-nums">{apt.apartmentNumber}</span>
                        </td>
                        <td className={`px-gutter-lg py-gutter-md font-headline text-title-md tabular-nums ${isOverdue(apt) ? 'text-light-error dark:text-dark-error' : ''}`} dir="ltr">
                          <span className="block text-right">{ils(debtOf(apt))}</span>
                        </td>
                        <td className="px-gutter-lg py-gutter-md"><DebtStatus apartment={apt} /></td>
                        <td className="px-gutter-lg py-gutter-md text-left">{debtorAction(apt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile cards: the top debtors */}
              <div className="sm:hidden flex flex-col divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                {mobileDebtors.map((apt) => (
                  <article key={apt.id} onClick={() => actions.onApartmentClick(apt)} className="p-gutter-lg flex items-center justify-between gap-gutter-md">
                    <div className="flex flex-col gap-gutter-xs min-w-0">
                      <span className="font-label text-label-lg truncate">{names(apt)}</span>
                      <span className={`font-body text-body-md ${muted}`}>
                        דירה <span className="tabular-nums">{apt.apartmentNumber}</span> ·{' '}
                        {isOverdue(apt) ? <>פיגור <span className="tabular-nums">{apt.monthsUnpaidCount}</span> חודשים</> : 'חודש נוכחי'}
                      </span>
                    </div>
                    <div className="flex flex-col items-end gap-gutter-xs shrink-0">
                      <span className={`font-headline text-title-md tabular-nums ${isOverdue(apt) ? 'text-light-error dark:text-dark-error' : ''}`} dir="ltr">{ils(debtOf(apt))}</span>
                      {debtorAction(apt)}
                    </div>
                  </article>
                ))}
              </div>
            </>
          )}

          <footer className="mt-auto px-gutter-lg lg:px-gutter-xl py-gutter-md border-t border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-between gap-gutter-md">
            <span className={`font-body text-body-md ${muted}`}>
              <span className="hidden sm:inline">
                מציג <span className="tabular-nums">{visibleDebtors.length}</span> מתוך <span className="tabular-nums">{filteredDebtors.length}</span> דירות חייבות
              </span>
            </span>
            {/* Desktop follows the active filter; mobile has no filters and always lists everyone */}
            <span className="hidden sm:inline-flex">{showAllLink(hiddenDebtors, filteredDebtors.length)}</span>
            <span className="sm:hidden inline-flex">{showAllLink(hiddenMobileDebtors, sortedDebtors.length)}</span>
          </footer>
        </div>

        <aside className="lg:col-span-4 flex flex-col gap-gutter-xl h-full">
          {/* Upcoming tasks */}
          <article className={`${card} flex-1 p-gutter-lg lg:p-gutter-xl flex flex-col justify-between gap-gutter-lg`}>
            <header className="flex items-center justify-between gap-gutter-sm border-b border-light-outline-variant dark:border-dark-outline-variant pb-gutter-md">
              <div className="flex items-center gap-gutter-sm">
                <Icon name="checklist" className="text-light-primary dark:text-dark-primary" />
                <h2 className="font-title text-title-lg">משימות קרובות</h2>
              </div>
              <button type="button" onClick={actions.onOpenTasks} className={linkBtn}>כל המשימות</button>
            </header>
            {upcomingTasks.length === 0 ? (
              <EmptyRail icon="task_alt">אין משימות פתוחות</EmptyRail>
            ) : (
              <ul className="flex-1 flex flex-col divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                {upcomingTasks.map((task) => {
                  const badge = taskBadge(task);
                  const due = parseDate(task.date || task.Date);
                  const owner = task.taskUser || task.TaskUser;
                  return (
                    <li key={task.tasksID || task.id} className="py-gutter-md first:pt-0 last:pb-0">
                      <button type="button" onClick={() => actions.onTaskClick(task)} className="w-full text-right flex items-start justify-between gap-gutter-md">
                        <span className="flex flex-col gap-gutter-xs min-w-0">
                          <span className="font-label text-label-lg">{task.description || task.Description}</span>
                          <span className={`font-body text-body-md ${muted}`}>
                            {[owner && `אחראי: ${owner}`, due && `יעד: ${dotDate(due)}`].filter(Boolean).join(' · ')}
                          </span>
                        </span>
                        <span className={`${pill} shrink-0 px-gutter-sm ${badge.cls}`}>{badge.label}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            <footer className="pt-gutter-sm border-t border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-end">
              <button type="button" onClick={actions.onNewTask} className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-sm bg-light-primary-soft text-light-on-primary-soft rounded font-label text-label-lg hover:bg-light-surface-container dark:bg-dark-surface-container-low dark:text-dark-primary">
                <Icon name="add" className="text-[18px]" />
                <span>הוסף משימה חדשה</span>
              </button>
            </footer>
          </article>

          {/* Upcoming events (desktop only in the mobile design) */}
          <article className={`${card} hidden sm:flex flex-1 p-gutter-lg lg:p-gutter-xl flex-col justify-between gap-gutter-lg`}>
            <header className="flex items-center justify-between gap-gutter-sm border-b border-light-outline-variant dark:border-dark-outline-variant pb-gutter-md">
              <div className="flex items-center gap-gutter-sm">
                <Icon name="event" className="text-light-secondary dark:text-dark-secondary" />
                <h2 className="font-title text-title-lg">אירועים קרובים</h2>
              </div>
              <button type="button" onClick={actions.onOpenEvents} className={linkBtn}>לוח שנה</button>
            </header>
            {upcomingEvents.length === 0 ? (
              <EmptyRail icon="event_available">אין אירועים קרובים</EmptyRail>
            ) : (
              <ul className="flex-1 flex flex-col divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                {upcomingEvents.map((event) => (
                  <li key={event.id} className="py-gutter-md first:pt-0 last:pb-0">
                    <button type="button" onClick={() => actions.onEventClick(event)} className="w-full text-right flex items-center justify-between gap-gutter-md">
                      <span className="flex flex-col gap-gutter-xs min-w-0">
                        <span className="font-label text-label-lg">{event.name}</span>
                        <span className={`font-body text-body-md ${muted}`}>
                          {[event.location, event.time].filter(Boolean).join(' · ')}
                        </span>
                      </span>
                      <span className={`font-mono text-mono-md tabular-nums ${muted}`}>{dotDate(parseDate(event.date), false)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </article>
        </aside>
      </section>
      </>
      )}
    </div>
  );
}
