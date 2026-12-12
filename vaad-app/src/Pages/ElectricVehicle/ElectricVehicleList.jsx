import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  getConsumptionsByBuildingId,
  deleteConsumption,
  formatAmount
} from '../../Fetch/fetchElectricVehicleConsumption';
import { sendWhatsAppMessage } from '../../utils/whatsappUtils';
import SearchableSelect from '../../components/ui/SearchableSelect';
import { Icon, Dialog, KpiCard, EmptyState, Spinner, btnPrimary, btnOutline, btnDanger, iconButton, inputBase, menuItem } from '../../components/ui/kit';

// Action menu (sheet): WhatsApp / edit / delete
const ActionMenu = ({ consumption, onEdit, onDelete, onWhatsAppShare, loading }) => {
  const [isOpen, setIsOpen] = useState(false);

  const actions = [
    { label: 'שליחה ב-WhatsApp', icon: 'share', onClick: () => onWhatsAppShare(consumption), disabled: loading },
    { label: 'עריכה', icon: 'edit', onClick: () => onEdit(consumption), disabled: loading },
    { label: 'מחיקה', icon: 'delete', onClick: () => onDelete(consumption), disabled: loading, isDanger: true }
  ];

  const handleActionClick = (action) => {
    if (!action.disabled) {
      action.onClick();
      setIsOpen(false);
    }
  };

  return (
    <>
      <button
        type="button"
        className={iconButton}
        onClick={() => setIsOpen(true)}
        disabled={loading}
        aria-label="פתח תפריט פעולות"
        title="פעולות"
      >
        <Icon name="more_vert" />
      </button>

      {isOpen && (
        <Dialog
          title={`חניה ${consumption.parkingNumber} • ${consumption.userName}`}
          subtitle={`דירה ${consumption.apartmentNumber} • ${new Date(consumption.date).toLocaleDateString('he-IL')}`}
          icon="ev_station"
          onClose={() => setIsOpen(false)}
        >
          <div className="flex flex-col gap-gutter-xs">
            {actions.map((action, index) => (
              <button
                key={index}
                type="button"
                onClick={() => handleActionClick(action)}
                disabled={action.disabled}
                className={`${menuItem} py-gutter-md ${action.isDanger ? '!text-light-error hover:!bg-light-error-container' : ''}`}
              >
                <Icon name={action.icon} className={action.isDanger ? 'text-light-error' : 'text-light-primary'} />
                {action.label}
              </button>
            ))}
          </div>
        </Dialog>
      )}
    </>
  );
};

const ElectricVehicleList = () => {
  const navigate = useNavigate();
  const [consumptions, setConsumptions] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterMonth, setFilterMonth] = useState('');
  const [filterYear, setFilterYear] = useState(new Date().getFullYear());
  const [showOnlyUnpaid, setShowOnlyUnpaid] = useState(false);
  const [buildingId, setBuildingId] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);

  useEffect(() => {
    // Get buildingId from localStorage
    const user = JSON.parse(localStorage.getItem('user'));
    if (user && user.buildingId) {
      setBuildingId(user.buildingId);
    }
  }, []);

  useEffect(() => {
    if (buildingId) {
      fetchConsumptions();
    }
  }, [buildingId]);

  const fetchConsumptions = async () => {
    if (!buildingId) {
      setError('לא נמצא מזהה בניין');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const data = await getConsumptionsByBuildingId(buildingId);
      setConsumptions(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  // Confirmation happens in the delete dialog
  const requestDelete = (consumption) => setDeleteTarget(consumption);

  const handleDelete = async (id) => {
    setLoading(true);
    setError(null);

    try {
      await deleteConsumption(id);
      await fetchConsumptions();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const clearFilters = () => {
    setSearchTerm('');
    setFilterMonth('');
    setFilterYear(new Date().getFullYear());
    setShowOnlyUnpaid(false);
  };

  const handleWhatsAppShare = (consumption) => {
    try {
      const balance = Math.abs(consumption.totalMoneyNeedPay - consumption.totalMoneyPaid);
      const balanceType = (consumption.totalMoneyNeedPay - consumption.totalMoneyPaid) > 0 ? 'חוב' : 'זכות';

      let message = `🔌 *קבלה על צריכת חשמל*\n`;
      message += `${'─'.repeat(30)}\n\n`;
      message += `📅 *תאריך:* ${new Date(consumption.date).toLocaleDateString('he-IL')}\n`;
      message += `👤 *שם:* ${consumption.userName}\n`;
      message += `🏠 *דירה:* ${consumption.apartmentNumber}\n`;
      message += `🚗 *חניה:* ${consumption.parkingNumber}\n`;
      message += `📞 *טלפון:* ${consumption.phoneNumber}\n\n`;

      message += `⚡ *פרטי צריכה:*\n`;
      message += `• מונה: ${consumption.counter.toFixed(2)}\n`;
      message += `• מחיר לקילוואט: ₪${consumption.powerConsumption.toFixed(2)}\n`;
      message += `• צריכה חודשית: ${consumption.totalPowerConsumptionPerMonth.toFixed(2)} kWh\n\n`;

      message += `💰 *פירוט כספי:*\n`;
      message += `• לתשלום: ${formatAmount(consumption.totalMoneyNeedPay)}\n`;
      message += `• שולם: ${formatAmount(consumption.totalMoneyPaid)}\n`;
      message += `• יתרה (${balanceType}): ${formatAmount(balance)}\n\n`;

      message += `${'─'.repeat(30)}\n`;
      message += `💻 מערכת ניהול ועד הבית\n`;
      message += `⏰ ${new Date().toLocaleString('he-IL')}`;

      const phoneNumber = consumption.phoneNumber;
      const whatsappResult = sendWhatsAppMessage(message, phoneNumber);

      if (whatsappResult) {
        setTimeout(() => {
          alert(`✅ הודעת WhatsApp נוצרה בהצלחה!\n\n📱 WhatsApp נפתח לשליחה ל${consumption.userName} (${phoneNumber})`);
        }, 500);
      } else {
        alert('⚠️ לא ניתן לפתוח WhatsApp. בדוק הגדרות הדפדפן.');
      }
    } catch (error) {
      console.error('❌ WhatsApp Share Error:', error);
      alert(`❌ שגיאה ביצירת הודעת WhatsApp: ${error.message}`);
    }
  };


  const filteredConsumptions = consumptions.filter(consumption => {
    const matchSearch =
      consumption.userName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      consumption.phoneNumber.includes(searchTerm) ||
      consumption.parkingNumber.toString().includes(searchTerm);

    // חישוב יתרה
    const balance = Math.abs(consumption.totalMoneyNeedPay - consumption.totalMoneyPaid);

    // סינון לפי יתרה
    const matchUnpaid = !showOnlyUnpaid || balance !== 0;

    if (!filterMonth) return matchSearch && matchUnpaid;

    const consumptionDate = new Date(consumption.date);
    const matchMonth = consumptionDate.getMonth() + 1 === parseInt(filterMonth);
    const matchYear = consumptionDate.getFullYear() === parseInt(filterYear);

    return matchSearch && matchMonth && matchYear && matchUnpaid;
  });

  const totalConsumption = filteredConsumptions.reduce((sum, c) => sum + c.totalPowerConsumptionPerMonth, 0);
  const totalAmount = filteredConsumptions.reduce((sum, c) => sum + c.totalMoneyNeedPay, 0);
  const totalPaid = filteredConsumptions.reduce((sum, c) => sum + c.totalMoneyPaid, 0);
  const totalUnpaid = totalAmount - totalPaid;

  const hasFilters = !!(searchTerm || filterMonth || Number(filterYear) !== new Date().getFullYear() || showOnlyUnpaid);
  const goEdit = (cons) => navigate(`/app/electric-vehicle/edit/${cons.id}`);
  const formatKwh = (v) => `${(Number(v) || 0).toLocaleString('he-IL', { maximumFractionDigits: 2 })} kWh`;
  const formatDate = (d) => new Date(d).toLocaleDateString('he-IL');
  const MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];

  const BalancePill = ({ consumption }) => {
    const diff = consumption.totalMoneyNeedPay - consumption.totalMoneyPaid;
    if (diff === 0) {
      return <span className="inline-flex px-gutter-sm py-[2px] rounded-full bg-light-surface-container text-light-primary font-label text-label-sm whitespace-nowrap">שולם</span>;
    }
    return (
      <span className={`inline-flex items-center gap-[4px] px-gutter-sm py-[2px] rounded-full font-label text-label-sm whitespace-nowrap ${diff > 0 ? 'bg-light-error-container text-light-on-error-container' : 'bg-light-surface-container text-light-secondary'}`}>
        {diff > 0 ? 'חוב' : 'זכות'}
        <span className="font-mono tabular-nums" dir="ltr">{formatAmount(Math.abs(diff))}</span>
      </span>
    );
  };

  return (
    <div className="tw flex flex-col gap-gutter-lg lg:gap-gutter-xl text-light-on-surface font-body" dir="rtl">
      {/* Title */}
      <div className="flex flex-wrap items-center justify-between gap-gutter-lg">
        <div className="flex flex-col gap-gutter-xs">
          <h1 className="font-headline text-headline-md lg:text-headline-lg text-light-on-surface">עמדות טעינה וצריכת חשמל</h1>
          <p className="font-body text-body-md text-light-on-surface-variant">
            קריאות מונה חודשיות וחיוב הדיירים על טעינת רכבים חשמליים
            {filterMonth ? ` • ${MONTHS[parseInt(filterMonth) - 1]} ${filterYear}` : ''}
          </p>
        </div>
        <button type="button" className={btnPrimary} onClick={() => navigate('/app/electric-vehicle/create')}>
          <Icon name="add" />
          הוסף צריכה
        </button>
      </div>

      {error && (
        <div role="alert" className="p-gutter-md rounded-md bg-light-error-container text-light-on-error-container font-label text-label-lg flex items-start gap-gutter-sm">
          <Icon name="error" />
          <span>{error}</span>
        </div>
      )}

      {/* KPIs */}
      <section aria-label="סיכום צריכה" className="hidden md:grid grid-cols-2 xl:grid-cols-4 gap-gutter-lg items-stretch">
        <KpiCard label='סה"כ צריכה' value={formatKwh(totalConsumption)} icon="bolt" tone="primary" valueDir="ltr" sub={`${filteredConsumptions.length} רשומות`} />
        <KpiCard label='סה"כ לתשלום' value={formatAmount(totalAmount)} icon="payments" valueDir="ltr" />
        <KpiCard label='סה"כ שולם' value={formatAmount(totalPaid)} icon="task_alt" tone="secondary" valueDir="ltr" />
        <KpiCard label="יתרת חוב לדיירים" value={formatAmount(totalUnpaid)} icon="account_balance_wallet" tone={totalUnpaid > 0 ? 'error' : 'neutral'} valueDir="ltr" />
      </section>
      <section aria-label="סיכום צריכה" className="grid md:hidden grid-cols-3 gap-gutter-sm">
        {[
          ['צריכה', formatKwh(totalConsumption), 'text-light-primary'],
          ['לתשלום', formatAmount(totalAmount), 'text-light-on-surface'],
          ['חוב', formatAmount(totalUnpaid), totalUnpaid > 0 ? 'text-light-error' : 'text-light-on-surface']
        ].map(([label, value, color]) => (
          <div key={label} className="p-gutter-md rounded-md bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-gutter-xs min-w-0">
            <span className="font-label text-label-sm text-light-on-surface-variant">{label}</span>
            <span className={`font-headline text-title-md tabular-nums truncate ${color}`} dir="ltr" style={{ textAlign: 'right' }}>{value}</span>
          </div>
        ))}
      </section>

      {/* Filters */}
      <div className="flex flex-col lg:flex-row lg:items-center gap-gutter-sm">
        <div className="relative flex-1 lg:max-w-sm">
          <Icon name="search" className="text-light-on-surface-variant absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            placeholder="חיפוש לפי שם, טלפון או חניה..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            aria-label="חיפוש צריכה"
            className={`${inputBase} pr-10`}
          />
        </div>
        <div className="flex items-center gap-gutter-sm flex-wrap">
          <SearchableSelect
            value={filterMonth}
            onChange={(e) => setFilterMonth(e.target.value)}
            aria-label="חודש"
            searchPlaceholder="חיפוש חודש..."
            className="w-[140px]"
          >
            <option value="">כל החודשים</option>
            {MONTHS.map((m, i) => <option key={m} value={String(i + 1)}>{m}</option>)}
          </SearchableSelect>
          <SearchableSelect
            value={filterYear}
            onChange={(e) => setFilterYear(Number(e.target.value))}
            aria-label="שנה"
            mono
            disabled={!filterMonth}
            className="w-[100px]"
          >
            {Array.from({ length: 5 }, (_, i) => new Date().getFullYear() - i).map(year => (
              <option key={year} value={year}>{year}</option>
            ))}
          </SearchableSelect>
          <button
            type="button"
            onClick={() => setShowOnlyUnpaid(v => !v)}
            aria-pressed={showOnlyUnpaid}
            className={`inline-flex items-center gap-gutter-xs px-gutter-md min-h-[40px] rounded-full font-label text-label-md transition-colors duration-state-change ${
              showOnlyUnpaid ? 'bg-light-primary text-light-on-primary' : 'bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface-variant hover:bg-light-surface-container-low'
            }`}
          >
            <Icon name={showOnlyUnpaid ? 'check' : 'filter_list'} />
            עם יתרה בלבד
          </button>
          {hasFilters && (
            <button type="button" onClick={clearFilters} className={`${btnOutline} text-light-on-surface-variant`} title="נקה מסננים">
              <Icon name="filter_alt_off" />
              נקה
            </button>
          )}
        </div>
      </div>

      {/* Records */}
      {loading ? (
        <div role="status" className="flex flex-col items-center justify-center gap-gutter-md py-section rounded-md border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface-variant">
          <Spinner />
          <p className="font-label text-label-lg">טוען נתונים...</p>
        </div>
      ) : filteredConsumptions.length === 0 ? (
        <div className="rounded-md border border-dashed border-light-outline-variant bg-light-surface-container-lowest">
          <EmptyState icon={hasFilters ? 'search_off' : 'ev_station'} text={hasFilters ? 'לא נמצאו רשומות התואמות לסינון' : 'אין רשומות להצגה'} />
        </div>
      ) : (
        <>
          <section className="hidden md:block rounded-md bg-light-surface-container-lowest border border-light-outline-variant overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-right border-collapse">
                <thead>
                  <tr className="bg-light-surface-container-low border-b border-light-outline-variant">
                    {['תאריך', 'דירה ודייר', 'חניה', 'מונה', 'צריכה', 'מחיר לקוט״ש', 'לתשלום', 'שולם', 'יתרה', 'פעולות'].map(h => (
                      <th key={h} scope="col" className="px-gutter-md py-gutter-md font-label text-label-md text-light-on-surface-variant whitespace-nowrap">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant">
                  {filteredConsumptions.map((consumption) => (
                    <tr key={consumption.id} className="hover:bg-light-surface-container-low/60 transition-colors duration-state-change">
                      <td className="px-gutter-md py-gutter-md font-mono text-mono-md text-light-on-surface-variant tabular-nums whitespace-nowrap">{formatDate(consumption.date)}</td>
                      <td className="px-gutter-md py-gutter-md">
                        <div className="flex flex-col">
                          <span className="font-label text-label-lg text-light-on-surface whitespace-nowrap">דירה {consumption.apartmentNumber} • {consumption.userName}</span>
                          <span className="font-mono text-label-sm text-light-on-surface-variant tabular-nums" dir="ltr" style={{ textAlign: 'right' }}>{consumption.phoneNumber}</span>
                        </div>
                      </td>
                      <td className="px-gutter-md py-gutter-md font-mono text-mono-md text-light-on-surface tabular-nums">{consumption.parkingNumber}</td>
                      <td className="px-gutter-md py-gutter-md font-mono text-mono-md text-light-on-surface-variant tabular-nums">{consumption.counter.toFixed(2)}</td>
                      <td className="px-gutter-md py-gutter-md font-mono text-mono-md text-light-on-surface tabular-nums whitespace-nowrap" dir="ltr" style={{ textAlign: 'right' }}>{consumption.totalPowerConsumptionPerMonth.toFixed(2)} kWh</td>
                      <td className="px-gutter-md py-gutter-md font-mono text-mono-md text-light-on-surface-variant tabular-nums" dir="ltr" style={{ textAlign: 'right' }}>₪{consumption.powerConsumption.toFixed(2)}</td>
                      <td className="px-gutter-md py-gutter-md font-mono text-mono-md text-light-on-surface tabular-nums whitespace-nowrap" dir="ltr" style={{ textAlign: 'right' }}>{formatAmount(consumption.totalMoneyNeedPay)}</td>
                      <td className="px-gutter-md py-gutter-md font-mono text-mono-md text-light-on-surface-variant tabular-nums whitespace-nowrap" dir="ltr" style={{ textAlign: 'right' }}>{formatAmount(consumption.totalMoneyPaid)}</td>
                      <td className="px-gutter-md py-gutter-md"><BalancePill consumption={consumption} /></td>
                      <td className="px-gutter-md py-gutter-md">
                        <div className="flex items-center gap-gutter-xs">
                          <button type="button" className={iconButton} onClick={() => goEdit(consumption)} disabled={loading} aria-label="ערוך רשומה" title="עריכה">
                            <Icon name="edit" />
                          </button>
                          <ActionMenu consumption={consumption} onEdit={goEdit} onDelete={requestDelete} onWhatsAppShare={handleWhatsAppShare} loading={loading} />
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="md:hidden flex flex-col gap-gutter-sm">
            {filteredConsumptions.map((consumption) => (
              <article key={consumption.id} className="p-gutter-md rounded-md bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-gutter-xs">
                <div className="flex items-center justify-between gap-gutter-sm">
                  <button type="button" onClick={() => goEdit(consumption)} className="text-right font-label text-label-lg text-light-on-surface hover:text-light-primary truncate">
                    דירה {consumption.apartmentNumber} • {consumption.userName}
                  </button>
                  <span className="font-mono text-mono-md text-light-on-surface tabular-nums shrink-0" dir="ltr">{formatAmount(consumption.totalMoneyNeedPay)}</span>
                </div>
                <div className="flex items-center justify-between gap-gutter-sm">
                  <span className="font-mono text-label-sm text-light-on-surface-variant tabular-nums">
                    חניה {consumption.parkingNumber} • <span dir="ltr">{consumption.totalPowerConsumptionPerMonth.toFixed(2)} kWh</span> • {formatDate(consumption.date)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-gutter-sm pt-gutter-xs border-t border-light-outline-variant/60">
                  <BalancePill consumption={consumption} />
                  <ActionMenu consumption={consumption} onEdit={goEdit} onDelete={requestDelete} onWhatsAppShare={handleWhatsAppShare} loading={loading} />
                </div>
              </article>
            ))}
          </section>
        </>
      )}

      {/* Delete confirmation */}
      {deleteTarget && (
        <Dialog
          title="מחיקת רשומה"
          subtitle={`דירה ${deleteTarget.apartmentNumber} • ${deleteTarget.userName} • ${formatDate(deleteTarget.date)}`}
          icon="delete"
          iconTone="error"
          onClose={() => setDeleteTarget(null)}
          footer={(
            <>
              <button type="button" className={`${btnOutline} flex-1 sm:flex-none`} onClick={() => setDeleteTarget(null)}>ביטול</button>
              <button
                type="button"
                className={`${btnDanger} flex-1 sm:flex-none`}
                onClick={() => {
                  const id = deleteTarget.id;
                  setDeleteTarget(null);
                  handleDelete(id);
                }}
              >
                <Icon name="delete" />
                מחק
              </button>
            </>
          )}
        >
          <p className="font-body text-body-md text-light-on-surface">האם אתה בטוח שברצונך למחוק רשומה זו?</p>
        </Dialog>
      )}
    </div>
  );
};

export default ElectricVehicleList;
