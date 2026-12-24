import React from 'react';

/*
 * Debt report card, rendered off-screen and exported as a PNG (see DebtReportShareDialog).
 * Fixed 440px width, RTL, Heebo for headings / Assistant for text, tabular numbers.
 * Only plain Tailwind classes + an inline SVG icon (no icon font), so html-to-image renders it crisply.
 */

export const HIGH_DEBT_MONTHS = 6;

// Same calculation as the dashboard and the previous text report.
export const apartmentDebt = (apt) => apt.totalDebt || (apt.monthsUnpaidCount * (apt.vaadMonthly || 0));

export const formatReportDate = (date = new Date()) => {
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  return `${dd}.${mm}.${date.getFullYear()}`;
};

const ils = (n) => `₪${Number(n || 0).toLocaleString('he-IL', { maximumFractionDigits: 2 })}`;
const monthsLabel = (n) => (n === 1 ? 'חודש 1' : `${n} חודשים`);
const apartmentsLabel = (n) => (n === 1 ? 'דירה 1' : `${n} דירות`);

const BuildingIcon = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M4 21V5.5A1.5 1.5 0 0 1 5.5 4h7A1.5 1.5 0 0 1 14 5.5V21" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
    <path d="M14 10h4.5A1.5 1.5 0 0 1 20 11.5V21" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
    <path d="M2.5 21h19" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    <path d="M7.5 8h3M7.5 11.5h3M7.5 15h3M16.5 14h1M16.5 17h1" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
  </svg>
);

const BankIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M3 9.5 12 4l9 5.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20.5h18" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
  </svg>
);

const hasBankDetails = (bank) => !!(bank && (bank.bankName || bank.bankNumber || bank.accountNumber || bank.bankAccountName));

const BankField = ({ label, value }) => (
  <div className="flex flex-col gap-0.5 min-w-0">
    <span className="text-[11px] leading-4 text-[#64748B]">{label}</span>
    <span className="text-[14px] leading-5 font-semibold text-[#0F172A] tabular-nums break-words">{value || '—'}</span>
  </div>
);

const Kpi = ({ label, value, danger = false }) => (
  <div className={`rounded-lg border px-3 py-2.5 flex flex-col gap-1 ${danger ? 'bg-[#FEF2F2] border-[#FECACA]' : 'bg-[#F8FAFC] border-[#E2E8F0]'}`}>
    <span className={`text-[11px] leading-4 font-semibold ${danger ? 'text-[#DC2626]' : 'text-[#64748B]'}`}>{label}</span>
    <span className={`font-headline text-[17px] leading-6 font-bold tabular-nums ${danger ? 'text-[#DC2626]' : 'text-[#0F172A]'}`}>{value}</span>
  </div>
);

const DebtReportImageCard = React.forwardRef(function DebtReportImageCard({ apartments = [], buildingName = '', date = new Date(), bank = null }, ref) {
  const rows = [...apartments].sort((a, b) => (parseInt(a.apartmentNumber, 10) || 0) - (parseInt(b.apartmentNumber, 10) || 0));
  const totalDebt = rows.reduce((sum, apt) => sum + apartmentDebt(apt), 0);
  const highDebtCount = rows.filter((apt) => apt.monthsUnpaidCount >= HIGH_DEBT_MONTHS).length;
  const today = formatReportDate(date);

  return (
    <div ref={ref} dir="rtl" className="tw w-[440px] bg-white font-body text-[#0F172A] tabular-nums overflow-hidden">
      <div className="h-1.5 w-full bg-[#059669]" />

      {/* Header */}
      <header className="px-5 pt-5 pb-4 flex items-start justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-11 h-11 shrink-0 rounded-lg bg-[#ECFDF5] border border-[#A7F3D0] text-[#059669] flex items-center justify-center">
            <BuildingIcon />
          </div>
          <div className="min-w-0">
            <h1 className="font-headline text-[19px] leading-6 font-bold text-[#0F172A]">דוח חובות ועד בית</h1>
            <p className="text-[13px] leading-5 text-[#64748B] truncate">
              {buildingName ? `${buildingName} • ` : ''}
              <span className="tabular-nums">{today}</span>
            </p>
          </div>
        </div>
        <span className="shrink-0 mt-0.5 px-2.5 py-1 rounded-full bg-[#F1F5F9] border border-[#E2E8F0] text-[11px] leading-4 font-semibold text-[#475569]">דוח תקופתי</span>
      </header>

      {/* KPIs */}
      <div className="px-5 pb-4 grid grid-cols-3 gap-2">
        <Kpi label="סה״כ חוב פתוח" value={ils(totalDebt)} />
        <Kpi label="דירות חייבות" value={apartmentsLabel(rows.length)} />
        <Kpi label={`חוב ${HIGH_DEBT_MONTHS}+ חודשים`} value={apartmentsLabel(highDebtCount)} danger />
      </div>

      {/* Table */}
      <div className="border-t border-[#E2E8F0]">
        <div className="grid grid-cols-[88px_1fr_96px] gap-2 px-5 py-2 bg-[#F8FAFC] text-[11px] leading-4 font-semibold text-[#64748B]">
          <span>דירה</span>
          <span>פיגור בתשלום</span>
          <span className="text-left">סכום לתשלום</span>
        </div>
        <div className="divide-y divide-[#F1F5F9]">
          {rows.map((apt, i) => {
            const high = apt.monthsUnpaidCount >= HIGH_DEBT_MONTHS;
            return (
              <div key={`${apt.apartmentNumber}-${i}`} className={`grid grid-cols-[88px_1fr_96px] gap-2 items-center px-5 py-2.5 text-[14px] leading-5 ${high ? 'bg-[#FEF2F2]' : ''}`}>
                <span className="flex items-center gap-1.5 font-semibold">
                  {high && <span className="w-1.5 h-1.5 rounded-full bg-[#DC2626] shrink-0" />}
                  <span className="tabular-nums">דירה {apt.apartmentNumber}</span>
                </span>
                <span>
                  {high ? (
                    <span className="inline-flex px-2 py-0.5 rounded-full bg-[#FEE2E2] text-[#B91C1C] text-[12px] leading-4 font-semibold tabular-nums">
                      {monthsLabel(apt.monthsUnpaidCount)} • חוב גבוה
                    </span>
                  ) : (
                    <span className="text-[#475569] tabular-nums">{monthsLabel(apt.monthsUnpaidCount)}</span>
                  )}
                </span>
                <span className={`text-left font-semibold tabular-nums ${high ? 'text-[#B91C1C]' : 'text-[#0F172A]'}`}>{apartmentDebt(apt) > 0 ? ils(apartmentDebt(apt)) : 'לא הוגדר'}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Bank details for the transfer (only when the building has them) */}
      {hasBankDetails(bank) && (
        <div className="px-5 py-4">
          <div className="rounded-lg border border-[#A7F3D0] bg-[#ECFDF5] px-4 py-3">
            <div className="flex items-center gap-2 mb-2.5 text-[#047857]">
              <BankIcon />
              <span className="font-headline text-[13px] leading-5 font-bold">פרטי חשבון להעברה</span>
            </div>
            <div className="grid grid-cols-2 gap-x-4 gap-y-2.5">
              <BankField label="שם הבנק" value={bank.bankName} />
              <BankField label="מספר סניף" value={bank.bankNumber} />
              <BankField label="מספר חשבון" value={bank.accountNumber} />
              <BankField label="שם בעל החשבון" value={bank.bankAccountName} />
            </div>
          </div>
        </div>
      )}

      {/* Footer */}
      <footer className="bg-[#F8FAFC] border-t border-[#E2E8F0] px-5 py-3 flex items-center justify-between gap-3 text-[12px] leading-4 text-[#64748B]">
        <span className="font-semibold text-[#475569]">נשמח להסדרת התשלום בהקדם</span>
        <span dir="ltr" className="tabular-nums">vaad-ai.co.il • {today}</span>
      </footer>
    </div>
  );
});

export default DebtReportImageCard;
