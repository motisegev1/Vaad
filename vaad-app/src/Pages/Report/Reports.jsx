import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { authStorage } from '../../utils/authStorage';
import { getListPaymentsByBuildingId, getVaadMonthlySimple } from '../../Fetch/fetchPayment';
import { getExpenses } from '../../Fetch/fetchExpenses';
import { getTasks } from '../../Fetch/fetchTasks';
import { getListUsers } from '../../Fetch/fetchUser';
import { getBuildingInfo } from '../../Fetch/fetchBuilding';
import { getBillingSettings } from '../../Fetch/fetchBuildingSettings';
import SearchableSelect from '../../components/ui/SearchableSelect';
import { useMediaQuery } from '../../components/ui/TablePage';
import { Button, EmptyState, SkeletonLoader } from '../../components/ui/kit';
import { buildReport } from '../../utils/reportData';
import { DesktopReport, MobileReport } from './ReportSections';
import { monthName, periodName } from './reportFormat';
import { printReport } from './printReport';

const readUser = () => {
  try { return JSON.parse(authStorage.getItem('user')) || {}; } catch { return {}; }
};

/* Everything the report needs. Without the payments, expenses, tasks or residents there is no report; the rest is optional. */
const loadBuilding = async (buildingId) => {
  const optional = (request) => request.catch(() => null);
  const [payments, expenses, tasks, users, fees, building, billing] = await Promise.all([
    getListPaymentsByBuildingId(buildingId),
    getExpenses(buildingId),
    getTasks(buildingId),
    getListUsers(buildingId),
    optional(getVaadMonthlySimple(buildingId)),
    optional(getBuildingInfo(buildingId)),
    optional(getBillingSettings(buildingId)),
  ]);
  return {
    payments: payments || [],
    expenses: expenses?.data || expenses || [],
    tasks: tasks?.tasks || tasks || [],
    users: users || [],
    fees,
    createDate: building?.data?.createDate || building?.createDate || null,
    hasCollection: Boolean(fees && building), // otherwise debts would be guessed
    lastReminder: billing?.lastReminderRunDate || null,
  };
};

const yearsOf = (data) => {
  const now = new Date().getFullYear();
  const recorded = [...(data?.payments || []), ...(data?.expenses || [])]
    .map((item) => new Date(item.date ?? item.Date ?? NaN).getFullYear())
    .filter((year) => year >= 2020);
  return [...new Set([now, now - 1, now - 2, ...recorded])].sort((a, b) => b - a);
};

const PERIODS = [['month', 'חודשי'], ['year', 'שנתי']];

export default function Reports() {
  const [data, setData] = useState(null);
  const [status, setStatus] = useState('loading'); // loading, ready, error, noBuilding
  const [period, setPeriod] = useState('year');
  const [month, setMonth] = useState(new Date().getMonth() + 1);
  const [year, setYear] = useState(new Date().getFullYear());
  const [buildingName, setBuildingName] = useState('');
  const isDesktop = useMediaQuery('(min-width: 1024px)');
  const lastLoad = useRef(0);

  const load = useCallback(async () => {
    const id = ++lastLoad.current; // an answer for a building that was left is ignored
    const user = readUser();
    setBuildingName(user.currentBuilding?.buildingName || '');
    if (!user.buildingId) { setStatus('noBuilding'); return; }
    setStatus('loading');
    try {
      const loaded = await loadBuilding(user.buildingId);
      if (id !== lastLoad.current) return;
      setData(loaded);
      setStatus('ready');
    } catch {
      if (id === lastLoad.current) setStatus('error'); // zeros would look like a building with no activity
    }
  }, []);

  useEffect(() => {
    load();
    window.addEventListener('buildingChanged', load);
    return () => {
      lastLoad.current += 1;
      window.removeEventListener('buildingChanged', load);
    };
  }, [load]);

  const reportMonth = period === 'month' ? month : null;
  const report = useMemo(() => {
    if (!data) return null;
    const built = buildReport(data, year, reportMonth);
    return data.hasCollection ? built : { ...built, collection: null };
  }, [data, year, reportMonth]);

  const openMonth = (chosen) => {
    setMonth(chosen);
    setPeriod('month');
  };
  const ready = status === 'ready' && report;
  const periodLabel = periodName({ year, month: reportMonth });

  const toggle = (
    <div role="group" aria-label="תקופת הדוח" className="grid grid-cols-2 p-gutter-xs rounded-md bg-light-surface-container border border-light-outline-variant">
      {(isDesktop ? [...PERIODS].reverse() : PERIODS).map(([key, label]) => (
        <button
          key={key}
          type="button"
          aria-pressed={period === key}
          onClick={() => setPeriod(key)}
          className={`px-gutter-md py-gutter-xs border-0 rounded cursor-pointer font-label text-label-md transition-colors duration-state-change ${period === key ? 'bg-light-primary text-light-on-primary' : 'bg-transparent text-light-on-surface-variant hover:text-light-on-surface'}`}
        >
          {label}
        </button>
      ))}
    </div>
  );
  const monthSelect = (
    <SearchableSelect value={month} onChange={(e) => setMonth(Number(e.target.value))} disabled={period === 'year'} aria-label="חודש" className="w-full lg:w-[120px]" searchPlaceholder="חיפוש חודש...">
      {Array.from({ length: 12 }, (_, i) => <option key={i + 1} value={i + 1}>{monthName(i + 1)}</option>)}
    </SearchableSelect>
  );
  const yearSelect = (
    <SearchableSelect value={year} onChange={(e) => setYear(Number(e.target.value))} aria-label="שנה" className="w-full lg:w-[110px]" mono searchPlaceholder="חיפוש שנה...">
      {yearsOf(data).map((y) => <option key={y} value={y}>{y}</option>)}
    </SearchableSelect>
  );
  const exportButton = (label, className = '') => (
    <Button icon="download" className={className} disabled={!ready} onClick={() => printReport(report, buildingName)}>{label}</Button>
  );

  return (
    <div className="tw flex flex-col gap-gutter-lg lg:gap-gutter-xl text-light-on-surface font-body" dir="rtl">
      {isDesktop ? (
        <div className="flex flex-wrap items-center justify-between gap-gutter-lg">
          <div className="flex flex-col gap-gutter-xs">
            <h1 className="font-headline text-headline-lg">דוחות מתקדמים</h1>
            <p className="font-body text-body-md text-light-on-surface-variant">סיכום {periodLabel} • הכנסות, הוצאות, גבייה ויתרות פתוחות</p>
          </div>
          <div className="flex flex-wrap items-center gap-gutter-sm">{toggle}{monthSelect}{yearSelect}{exportButton('ייצוא PDF')}</div>
        </div>
      ) : (
        <section aria-label="תקופה" className="p-gutter-lg rounded-md bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-gutter-md">
          <div className="flex items-center justify-between gap-gutter-sm">
            <div className="min-w-0 flex flex-col">
              <h1 className="font-headline text-title-lg">דוח כספי מסכם</h1>
              <span className="font-label text-label-md text-light-on-surface-variant">{periodLabel}</span>
            </div>
            {toggle}
          </div>
          <div className="grid grid-cols-2 gap-gutter-sm">{monthSelect}{yearSelect}</div>
        </section>
      )}

      {status === 'loading' && <SkeletonLoader label="טוען דוח..." kpis={4} variant="table" columns={4} rows={6} />}
      {status === 'noBuilding' && <EmptyState icon="apartment" text="לא נבחר בניין." />}
      {status === 'error' && (
        <EmptyState icon="cloud_off" text="לא הצלחנו לטעון את נתוני הדוח.">
          <Button icon="refresh" onClick={load}>ניסיון נוסף</Button>
        </EmptyState>
      )}
      {ready && (isDesktop
        ? <DesktopReport report={report} lastReminder={data.lastReminder} onOpenMonth={openMonth} />
        : <><MobileReport report={report} onOpenMonth={openMonth} />{exportButton('ייצוא דוח', 'w-full')}</>)}
      {ready && <p className="m-0 font-label text-label-sm text-light-on-surface-variant">ההכנסות, הגבייה והחובות מחושבים לפי החודש שעבורו נרשם התשלום. ההוצאות מחושבות לפי תאריך ההוצאה.</p>}
    </div>
  );
}
