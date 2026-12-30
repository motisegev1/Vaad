import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { authStorage } from '../../utils/authStorage';
import { getListPaymentsByBuildingId, getVaadMonthlySimple } from '../../Fetch/fetchPayment';
import { getExpenses } from '../../Fetch/fetchExpenses';
import { getTasks } from '../../Fetch/fetchTasks';
import { getListUsers } from '../../Fetch/fetchUser';
import { getBuildingInfo } from '../../Fetch/fetchBuilding';
import { getBillingSettings } from '../../Fetch/fetchBuildingSettings';
import SearchableSelect from '../../components/ui/SearchableSelect';
import { SegmentedPills, TableFilterBar, TableHeader, useMediaQuery } from '../../components/ui/TablePage';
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
    <SegmentedPills ariaLabel="תקופת הדוח" options={PERIODS.map(([value, label]) => ({ value, label }))} value={period} onChange={setPeriod} />
  );
  const monthSelect = (
    <SearchableSelect value={month} onChange={(e) => setMonth(Number(e.target.value))} disabled={period === 'year'} aria-label="חודש" className="w-[120px]" searchPlaceholder="חיפוש חודש...">
      {Array.from({ length: 12 }, (_, i) => <option key={i + 1} value={i + 1}>{monthName(i + 1)}</option>)}
    </SearchableSelect>
  );
  const yearSelect = (
    <SearchableSelect value={year} onChange={(e) => setYear(Number(e.target.value))} aria-label="שנה" className="w-[110px]" mono searchPlaceholder="חיפוש שנה...">
      {yearsOf(data).map((y) => <option key={y} value={y}>{y}</option>)}
    </SearchableSelect>
  );
  const exportButton = (label) => (
    <Button icon="download" disabled={!ready} onClick={() => printReport(report, buildingName)}>{label}</Button>
  );

  return (
    <div className="tw flex flex-col gap-gutter-lg lg:gap-gutter-xl text-light-on-surface font-body" dir="rtl">
      <TableHeader title="דוחות מתקדמים" note={`סיכום ${periodLabel} • הכנסות, הוצאות, גבייה ויתרות פתוחות`} actions={exportButton('ייצוא PDF')} />
      <TableFilterBar filters={toggle}>
        {monthSelect}
        {yearSelect}
      </TableFilterBar>

      {status === 'loading' && <SkeletonLoader label="טוען דוח..." kpis={4} variant="table" columns={4} rows={6} />}
      {status === 'noBuilding' && <EmptyState icon="apartment" text="לא נבחר בניין." />}
      {status === 'error' && (
        <EmptyState icon="cloud_off" text="לא הצלחנו לטעון את נתוני הדוח.">
          <Button icon="refresh" onClick={load}>ניסיון נוסף</Button>
        </EmptyState>
      )}
      {ready && (isDesktop
        ? <DesktopReport report={report} lastReminder={data.lastReminder} onOpenMonth={openMonth} />
        : <MobileReport report={report} onOpenMonth={openMonth} />)}
      {ready && <p className="m-0 font-label text-label-sm text-light-on-surface-variant">ההכנסות, הגבייה והחובות מחושבים לפי החודש שעבורו נרשם התשלום. ההוצאות מחושבות לפי תאריך ההוצאה.</p>}
    </div>
  );
}
