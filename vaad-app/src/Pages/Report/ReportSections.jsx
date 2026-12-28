import React from 'react';
import { EmptyState, Icon } from '../../components/ui/kit';
import { useColumnSearch, ColumnSearchButton } from '../../components/ui/TablePage';
import { balanceText, collectionPercent, collectionText, expenseText, incomeText, money, monthName, openMonthsText, periodName, shortDate } from './reportFormat';

const card = 'rounded-md bg-light-surface-container-lowest border border-light-outline-variant';
const muted = 'text-light-on-surface-variant';

const Amount = ({ value, signed, className = '' }) => (
  <span dir="ltr" className={`shrink-0 font-mono tabular-nums whitespace-nowrap ${className}`}>{money(value, signed)}</span>
);
const previousText = ({ month }) => (month === null ? 'שנה קודמת' : 'חודש קודם');

const Kpi = ({ label, value, sub, icon, color = 'text-light-on-surface', filled }) => (
  <div className={`p-gutter-lg rounded-md flex items-center justify-between gap-gutter-md ${filled ? 'bg-light-primary-container text-light-on-primary' : 'bg-light-surface-container-lowest border border-light-outline-variant'}`}>
    <div className="min-w-0 flex flex-col gap-gutter-xs">
      <span className={`font-label text-label-md ${filled ? 'text-light-on-primary-container' : muted}`}>{label}</span>
      <span dir="ltr" className={`font-headline text-headline-md tabular-nums truncate text-right ${filled ? 'text-light-on-primary' : color}`}>{value}</span>
      <span className={`font-label text-label-sm ${filled ? 'text-light-on-primary-container' : muted}`}>{sub}</span>
    </div>
    <div className={`w-10 h-10 rounded-md flex items-center justify-center shrink-0 ${filled ? 'bg-light-primary text-light-on-primary' : `bg-light-surface-container ${color}`}`}>
      <Icon name={icon} className="text-[20px]" />
    </div>
  </div>
);

/* A list with a fixed title and total; only the lines scroll */
const Ledger = ({ title, icon, color, total, lines, textOf, emptyText }) => (
  <section aria-label={title} className={`${card} p-gutter-lg flex flex-col gap-gutter-md min-w-0`}>
    <div className="flex items-center justify-between gap-gutter-sm pb-gutter-sm border-b border-light-outline-variant">
      <h2 className={`flex items-center gap-gutter-xs font-headline text-title-md ${color}`}><Icon name={icon} className="text-[20px]" />{title}</h2>
      <span className={`flex items-center gap-gutter-xs font-label text-label-md ${muted}`}>סה״כ <Amount value={total} className={`text-title-md font-bold ${color}`} /></span>
    </div>
    {lines.length === 0 ? <EmptyState icon={icon} text={emptyText} /> : (
      <ul tabIndex={0} aria-label={`פירוט ${title}`} className="m-0 p-0 pl-gutter-sm list-none max-h-52 overflow-y-auto divide-y divide-light-outline-variant">
        {lines.map((line, i) => {
          const { title: name, sub } = textOf(line);
          return (
            <li key={i} className="py-gutter-sm flex items-center justify-between gap-gutter-md">
              <span className="min-w-0 flex flex-col">
                <span className="font-body text-body-md text-light-on-surface break-words">{name}</span>
                <span className={`font-label text-label-sm break-words ${muted}`}>{sub}</span>
              </span>
              <Amount value={line.total} className="text-mono-md text-light-on-surface" />
            </li>
          );
        })}
      </ul>
    )}
  </section>
);

const LEGEND = [['הכנסות', 'bg-light-positive'], ['הוצאות', 'bg-light-tertiary']];

/* Two bars per month. In a monthly report the chosen month stands out; a click on a month opens its report. */
const MonthsChart = ({ report, months, compact, onOpenMonth }) => {
  const max = Math.max(1, ...months.flatMap((m) => [m.income, m.expenses]));
  const height = (value) => (value > 0 ? `${Math.max(2, (value / max) * 100)}%` : '0%');
  return (
    <section aria-label="הכנסות מול הוצאות לפי חודש" className={`${card} p-gutter-lg lg:p-gutter-xl flex flex-col justify-between gap-gutter-lg min-w-0`}>
      <div className="flex flex-wrap items-center justify-between gap-gutter-md">
        <div className="flex flex-col gap-gutter-xs">
          <h2 className="font-headline text-title-lg">הכנסות מול הוצאות{compact ? '' : ' לפי חודש'}</h2>
          <span className={`font-body text-body-md ${muted}`}>
            {months.length < 12 ? `${monthName(months[0].month)} עד ${monthName(months[months.length - 1].month)} ${report.year}` : `שנת ${report.year}`}
            {!compact && ' • לחיצה על חודש פותחת את הדוח שלו'}
          </span>
        </div>
        <div className="flex items-center gap-gutter-lg">
          {LEGEND.map(([label, color]) => (
            <span key={label} className="flex items-center gap-gutter-xs font-label text-label-md"><span className={`w-3 h-3 rounded-sm ${color}`} />{label}</span>
          ))}
        </div>
      </div>
      <div className="flex items-end gap-gutter-xs border-b border-light-outline-variant pb-gutter-sm">
        {months.map((m) => {
          const chosen = report.month === m.month;
          const label = `${monthName(m.month)}: הכנסות ${money(m.income)}, הוצאות ${money(m.expenses)}`;
          return (
            <button
              key={m.month}
              type="button"
              title={label}
              aria-label={label}
              aria-current={chosen || undefined}
              onClick={() => onOpenMonth(m.month)}
              className={`flex-1 min-w-0 p-0 py-gutter-xs border-0 rounded bg-transparent hover:bg-light-surface-container-low cursor-pointer flex flex-col items-center gap-gutter-xs ${report.month === null || chosen ? '' : 'opacity-50'}`}
            >
              <span className="flex items-end justify-center gap-0.5 lg:gap-1 h-40 w-full">
                <span className="w-2 lg:w-2.5 rounded-t-sm bg-light-positive" style={{ height: height(m.income) }} />
                <span className="w-2 lg:w-2.5 rounded-t-sm bg-light-tertiary" style={{ height: height(m.expenses) }} />
              </span>
              <span className={`font-label text-label-sm ${chosen ? 'font-bold text-light-on-surface' : muted}`}>{compact && months.length === 12 ? m.month : monthName(m.month, 'short')}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
};

const CATEGORY_COLORS = ['bg-light-primary', 'bg-light-secondary', 'bg-light-tertiary', 'bg-light-outline'];

const Categories = ({ report, title }) => (
  <section aria-label={title} className={`${card} p-gutter-lg lg:p-gutter-xl flex flex-col gap-gutter-lg min-w-0`}>
    <h2 className="font-headline text-title-lg">{title}</h2>
    {report.categories.length === 0 ? <EmptyState icon="receipt_long" text="לא נרשמו הוצאות בתקופה הזו" /> : (
      <>
        {report.categories.map((c, i) => (
          <div key={c.name} className="flex flex-col gap-gutter-xs">
            <div className="flex items-center justify-between gap-gutter-sm">
              <span className="min-w-0 font-label text-label-md break-words">{c.name}</span>
              <span dir="ltr" className="shrink-0 font-mono text-mono-md tabular-nums">{money(c.total)} ({c.percent}%)</span>
            </div>
            <div className="w-full h-2 rounded-full bg-light-surface-container overflow-hidden">
              <div className={`h-full rounded-full ${CATEGORY_COLORS[Math.min(i, CATEGORY_COLORS.length - 1)]}`} style={{ width: `${c.percent}%` }} />
            </div>
          </div>
        ))}
        <p className={`m-0 pt-gutter-sm border-t border-light-outline-variant font-label text-label-md ${muted}`}>
          קבועות <Amount value={report.fixed} /> • משתנות <Amount value={report.variable} />
        </p>
      </>
    )}
  </section>
);

const th = `px-gutter-lg py-gutter-md text-right font-label text-label-md ${muted}`;
const td = 'px-gutter-lg py-gutter-md font-body text-body-md text-light-on-surface';

const NO_DEBTS = [];
const DEBT_COLUMNS = [
  { key: 'apartment', label: 'דירה', value: (d) => d.apartment, exact: true },
  { key: 'names', label: 'שם דייר', value: (d) => d.names },
  { key: 'months', label: 'חודשים פתוחים', value: (d) => openMonthsText(d) },
  { key: 'debt', label: 'סכום חוב', value: (d) => (d.fee > 0 ? [money(d.debt), d.debt] : 'לא הוגדר סכום') },
];

const Debts = ({ report, lastReminder }) => {
  const { collection } = report;
  const debts = collection?.debts || NO_DEBTS;
  const columnSearch = useColumnSearch(debts, DEBT_COLUMNS);
  const rows = columnSearch.rows;
  return (
    <section aria-label="ריכוז יתרות פתוחות לגבייה" className={`${card} overflow-hidden`}>
      <div className="p-gutter-lg border-b border-light-outline-variant flex flex-wrap items-center justify-between gap-gutter-sm">
        <div className="flex flex-col gap-gutter-xs">
          <h2 className="font-headline text-title-lg">ריכוז יתרות פתוחות לגבייה</h2>
          <span className={`font-body text-body-md ${muted}`}>
            חודשים שלא שולמו מתוך {periodName(report)}{lastReminder ? ` • התזכורות האוטומטיות הופעלו לאחרונה ב-${shortDate(lastReminder)}` : ''}
          </span>
        </div>
        {debts.length > 0 && (
          <div className="flex items-center gap-gutter-sm">
            <span className="px-gutter-sm py-gutter-xs rounded-full bg-light-error-container text-light-on-error-container font-label text-label-md tabular-nums">
              {debts.length === 1 ? 'דירה אחת בחוב' : `${debts.length} דירות בחוב`}
            </span>
            <ColumnSearchButton search={columnSearch} />
          </div>
        )}
      </div>
      {debts.length === 0 ? (
        <EmptyState icon={collection ? 'task_alt' : 'cloud_off'} text={collection?.percent != null ? 'כל הדירות שילמו בתקופה הזו' : collectionText(report)} />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-right">
            <thead>
              <tr className="bg-light-surface-container-low border-b border-light-outline-variant">
                <th scope="col" className={th}>דירה</th><th scope="col" className={th}>שם דייר</th><th scope="col" className={th}>חודשים פתוחים</th><th scope="col" className={th}>סכום חוב</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant">
              {rows.length === 0 && <tr><td colSpan={4} className={`${td} text-center ${muted}`}>לא נמצאו דירות התואמות לחיפוש</td></tr>}
              {rows.map((d) => (
                <tr key={d.apartment}>
                  <th scope="row" className={`${td} text-right font-semibold`}>{d.apartment}</th>
                  <td className={td}>{d.names.join(', ') || '—'}</td>
                  <td className={td}>{report.month === null && `${d.openMonths.length}: `}{openMonthsText(d)}</td>
                  <td className={td}>{d.fee > 0 ? <Amount value={d.debt} className="text-mono-md text-light-error" /> : 'לא הוגדר סכום'}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-light-outline-variant bg-light-surface-container-low">
                <th scope="row" colSpan={3} className={`${td} text-right font-semibold`}>{columnSearch.active ? 'סה״כ לתוצאות החיפוש' : 'סה״כ'}</th>
                <td className={`${td} font-semibold`}><Amount value={columnSearch.active ? rows.reduce((sum, d) => sum + (Number(d.debt) || 0), 0) : collection.totalDebt} className="text-mono-md" /></td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </section>
  );
};

const TASKS = [['total', 'נפתחו'], ['completed', 'הושלמו'], ['inProgress', 'בטיפול'], ['pending', 'ממתינות']];

const Tasks = ({ report }) => (
  <section aria-label="משימות בתקופה" className={`${card} p-gutter-lg flex flex-wrap items-center gap-x-gutter-xl gap-y-gutter-sm`}>
    <h2 className="flex items-center gap-gutter-xs font-headline text-title-md"><Icon name="checklist" className="text-[20px] text-light-primary" />משימות בתקופה</h2>
    {TASKS.map(([key, label]) => (
      <span key={key} className={`font-label text-label-md ${muted}`}>{label} <strong className="text-light-on-surface tabular-nums">{report.tasks[key]}</strong></span>
    ))}
  </section>
);

export function DesktopReport({ report, lastReminder, onOpenMonth }) {
  const before = (value) => <>{previousText(report)}: <span dir="ltr">{money(value)}</span></>;
  return (
    <>
      <section aria-label="מדדים פיננסיים" className="grid grid-cols-2 xl:grid-cols-4 gap-gutter-md items-stretch">
        <Kpi filled label="יתרה נטו לתקופה" value={money(report.balance, true)} sub={balanceText(report)} icon="account_balance_wallet" />
        <Kpi label={`סה״כ הכנסות (${periodName(report)})`} value={money(report.income)} sub={before(report.previous.income)} icon="trending_up" color="text-light-positive" />
        <Kpi label={`סה״כ הוצאות (${periodName(report)})`} value={money(report.expenses)} sub={before(report.previous.expenses)} icon="receipt_long" color="text-light-tertiary" />
        <Kpi label="שיעור גבייה" value={collectionPercent(report) ?? '—'} sub={collectionText(report)} icon="pie_chart" color="text-light-positive" />
      </section>
      <div className="grid grid-cols-2 gap-gutter-lg">
        <Ledger title="סעיף הכנסות" icon="south_west" color="text-light-positive" total={report.income} lines={report.incomeLines} textOf={incomeText} emptyText="לא נרשמו תשלומים בתקופה הזו" />
        <Ledger title="סעיף הוצאות" icon="north_east" color="text-light-on-surface" total={report.expenses} lines={report.expenseLines} textOf={expenseText} emptyText="לא נרשמו הוצאות בתקופה הזו" />
      </div>
      <div className="grid grid-cols-12 gap-gutter-lg items-stretch">
        <div className="col-span-8 grid min-w-0"><MonthsChart report={report} months={report.months} onOpenMonth={onOpenMonth} /></div>
        <div className="col-span-4 grid min-w-0"><Categories report={report} title="התפלגות הוצאות לפי קטגוריה" /></div>
      </div>
      <Debts report={report} lastReminder={lastReminder} />
      <Tasks report={report} />
    </>
  );
}

export function MobileReport({ report, onOpenMonth }) {
  const { balance, usedPercent, month } = report;
  const percent = collectionPercent(report);
  const over = balance < 0;
  // The half year around the chosen month, or the whole year
  const months = month === null ? report.months : month <= 6 ? report.months.slice(0, 6) : report.months.slice(6);
  return (
    <>
      <section aria-label="יתרה נטו" className="p-gutter-lg rounded-md bg-light-primary-container text-light-on-primary flex flex-col gap-gutter-sm">
        <div className="flex items-center justify-between gap-gutter-sm">
          <span className="font-label text-label-md text-light-on-primary-container">יתרה נטו לתקופה</span>
          <span className={`px-gutter-sm py-gutter-xs rounded-full font-label text-label-sm ${over ? 'bg-light-error-container text-light-on-error-container' : 'bg-light-positive-soft text-light-on-positive-soft'}`}>{balanceText(report)}</span>
        </div>
        <span dir="ltr" className="font-headline text-headline-lg tabular-nums text-right">{money(balance, true)}</span>
        <span className="font-label text-label-sm text-light-on-primary-container">{collectionText(report)}{percent && ` • גבייה של ${percent}`}</span>
      </section>
      <div className="grid grid-cols-2 gap-gutter-sm">
        {[['הכנסות', 'south_west', 'income', 'text-light-positive'], ['הוצאות', 'north_east', 'expenses', 'text-light-tertiary']].map(([label, icon, key, color]) => (
          <section key={key} aria-label={label} className={`${card} p-gutter-md flex flex-col gap-gutter-xs min-w-0`}>
            <span className={`flex items-center gap-gutter-xs font-label text-label-md ${muted}`}><Icon name={icon} className={color} />{label}</span>
            <span dir="ltr" className={`font-headline text-title-lg tabular-nums text-right ${color}`}>{money(report[key])}</span>
            <span className={`font-label text-label-sm ${muted}`}>{previousText(report)}: <span dir="ltr">{money(report.previous[key])}</span></span>
          </section>
        ))}
      </div>
      <section aria-label="יחס הוצאות מתוך ההכנסות" className={`${card} p-gutter-lg flex flex-col gap-gutter-sm`}>
        <div className="flex items-center justify-between gap-gutter-sm">
          <span className="font-label text-label-md">יחס הוצאות מתוך ההכנסות</span>
          <span className={`font-label text-label-md tabular-nums ${over ? 'text-light-error' : 'text-light-positive'}`}>{usedPercent === null ? 'אין הכנסות' : `${usedPercent}% נוצלו`}</span>
        </div>
        <div className="w-full h-2 rounded-full bg-light-surface-container overflow-hidden">
          <div className={`h-full rounded-full ${over ? 'bg-light-error' : 'bg-light-positive'}`} style={{ width: `${Math.min(100, usedPercent ?? (over ? 100 : 0))}%` }} />
        </div>
      </section>
      <MonthsChart report={report} months={months} compact onOpenMonth={onOpenMonth} />
      <Categories report={report} title="חלוקת הוצאות" />
      <Tasks report={report} />
    </>
  );
}
