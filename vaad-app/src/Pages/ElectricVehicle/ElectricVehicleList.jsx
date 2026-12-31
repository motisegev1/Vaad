import { authStorage } from '../../utils/authStorage';
import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  getConsumptionsByBuildingId,
  deleteConsumption,
  formatAmount
} from '../../Fetch/fetchElectricVehicleConsumption';
import { sendWhatsAppMessage } from '../../utils/whatsappUtils';
import SearchableSelect from '../../components/ui/SearchableSelect';
import { Icon, Dialog, EmptyState, Button, SkeletonLoader, btnOutline } from '../../components/ui/kit';
import { TablePage, TableToolbar, SegmentedPills, TableCard, ScrollTable, table, clickableRow, usePagination, PaginationFooter, useLazyList, LazyListFooter, useColumnSearch } from '../../components/ui/TablePage';
import { toast, confirmAction } from '../../components/ui/feedback';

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
  const [selected, setSelected] = useState(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    // Get buildingId from localStorage
    const user = JSON.parse(authStorage.getItem('user'));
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
        toast.success('הודעת WhatsApp נוצרה', `WhatsApp נפתח לשליחה ל${consumption.userName} (${phoneNumber})`);
      } else {
        toast.error('לא ניתן לפתוח WhatsApp', 'בדוק את הגדרות הדפדפן.');
      }
    } catch (error) {
      console.error('❌ WhatsApp Share Error:', error);
      toast.error('שגיאה ביצירת הודעת WhatsApp', error.message);
    }
  };


  const searchedConsumptions = consumptions.filter(consumption => {
    const matchSearch =
      String(consumption.userName ?? '').toLowerCase().includes(searchTerm.toLowerCase()) ||
      String(consumption.phoneNumber ?? '').includes(searchTerm) ||
      String(consumption.parkingNumber ?? '').includes(searchTerm);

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

  const columnSearch = useColumnSearch(searchedConsumptions, [
    { key: 'date', label: 'תאריך', value: (c) => new Date(c.date).toLocaleDateString('he-IL') },
    { key: 'apartment', label: 'דירה', value: (c) => c.apartmentNumber, exact: true },
    { key: 'name', label: 'דייר', value: (c) => c.userName },
    { key: 'phone', label: 'טלפון', value: (c) => c.phoneNumber },
    { key: 'parking', label: 'חניה', value: (c) => c.parkingNumber },
    { key: 'counter', label: 'מונה', value: (c) => c.counter },
    { key: 'usage', label: 'צריכה (kWh)', value: (c) => c.totalPowerConsumptionPerMonth },
    { key: 'price', label: 'מחיר לקוט״ש', value: (c) => c.powerConsumption },
    { key: 'due', label: 'לתשלום', value: (c) => [formatAmount(c.totalMoneyNeedPay), c.totalMoneyNeedPay] },
    { key: 'paid', label: 'שולם', value: (c) => [formatAmount(c.totalMoneyPaid), c.totalMoneyPaid] },
    {
      key: 'balance', label: 'יתרה', type: 'chips', options: ['שולם', 'חוב', 'זכות'],
      value: (c) => (c.totalMoneyNeedPay === c.totalMoneyPaid ? 'שולם' : c.totalMoneyNeedPay > c.totalMoneyPaid ? 'חוב' : 'זכות'),
    },
  ]);
  const filteredConsumptions = columnSearch.rows;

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
      return <span className="inline-flex px-gutter-sm py-[2px] rounded-full bg-light-positive-soft text-light-on-positive-soft font-label text-label-sm whitespace-nowrap">שולם</span>;
    }
    return (
      <span className={`inline-flex items-center gap-[4px] px-gutter-sm py-[2px] rounded-full font-label text-label-sm whitespace-nowrap ${diff > 0 ? 'bg-light-error-container text-light-on-error-container' : 'bg-light-surface-container text-light-secondary'}`}>
        {diff > 0 ? 'חוב' : 'זכות'}
        <span className="font-mono tabular-nums" dir="ltr">{formatAmount(Math.abs(diff))}</span>
      </span>
    );
  };

  const pager = usePagination(filteredConsumptions, { resetKeys: [searchTerm, filterMonth, filterYear, showOnlyUnpaid, columnSearch.key] });
  const lazy = useLazyList(filteredConsumptions, { resetKeys: [searchTerm, filterMonth, filterYear, showOnlyUnpaid, columnSearch.key] });
  const rowLabel = (c) => `פתיחת רשומה: דירה ${c.apartmentNumber} • ${c.userName} • ${formatDate(c.date)}`;

  // Delete from inside the record dialog (with confirmation)
  const requestDelete = async (consumption) => {
    const ok = await confirmAction({
      title: 'מחיקת רשומה',
      message: `דירה ${consumption.apartmentNumber} • ${consumption.userName} • ${formatDate(consumption.date)} — האם אתה בטוח שברצונך למחוק רשומה זו?`,
      confirmLabel: 'מחק רשומה',
    });
    if (!ok) return;
    setDeleting(true);
    try {
      await handleDelete(consumption.id);
    } finally {
      setDeleting(false);
      setSelected(null);
    }
  };

  // Totals (were KPI cards) shown compactly in the pagination footer
  const footerSummary = loading ? null : (
    <span className="inline-flex flex-wrap items-center gap-x-gutter-sm gap-y-1">
      <span>צריכה <span className="font-mono tabular-nums text-light-primary" dir="ltr">{formatKwh(totalConsumption)}</span></span>
      <span>• לתשלום <span className="font-mono tabular-nums" dir="ltr">{formatAmount(totalAmount)}</span></span>
      <span>• שולם <span className="font-mono tabular-nums" dir="ltr">{formatAmount(totalPaid)}</span></span>
      <span>• יתרת חוב <span className={`font-mono tabular-nums ${totalUnpaid > 0 ? 'text-light-error' : ''}`} dir="ltr">{formatAmount(totalUnpaid)}</span></span>
    </span>
  );

  const detailRow = (label, value, valueClass = '') => (
    <div className="flex items-center justify-between gap-gutter-md py-gutter-xs">
      <span className="font-label text-label-md text-light-on-surface-variant">{label}</span>
      <span className={`font-mono text-mono-md tabular-nums text-light-on-surface ${valueClass}`} dir="ltr">{value}</span>
    </div>
  );

  return (
    <>
      <TablePage>
        <TableToolbar
          title="רכבים חשמליים"
          count={loading ? undefined : consumptions.length}
          search={{ value: searchTerm, onChange: setSearchTerm, placeholder: 'חיפוש לפי שם, טלפון או חניה...' }}
          columnSearch={columnSearch}
          filters={(
            <SegmentedPills
              ariaLabel="סינון לפי יתרה"
              options={[{ value: false, label: 'הכל' }, { value: true, label: 'עם יתרה בלבד' }]}
              value={showOnlyUnpaid}
              onChange={setShowOnlyUnpaid}
            />
          )}
          actions={<Button data-edit icon="add" onClick={() => navigate('/app/electric-vehicle/create')}>הוסף צריכה</Button>}
        >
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
            {hasFilters && (
              <button type="button" onClick={clearFilters} className={`${btnOutline} text-light-on-surface-variant`} title="נקה מסננים">
                <Icon name="filter_alt_off" />
                נקה
              </button>
            )}
          </div>
        </TableToolbar>

        {error && (
          <div role="alert" className="shrink-0 p-gutter-md rounded-md bg-light-error-container text-light-on-error-container font-label text-label-lg flex items-start gap-gutter-sm">
            <Icon name="error" />
            <span>{error}</span>
          </div>
        )}

        <TableCard footer={<PaginationFooter {...pager} summary={footerSummary} desktopOnly />}>
          {loading ? (
            <>
              <SkeletonLoader label="טוען נתוני צריכת חשמל..." variant="table" columns={9} rows={6} bare className="hidden md:flex" />
              <SkeletonLoader label="טוען נתוני צריכת חשמל..." rows={5} bare className="md:hidden" />
            </>
          ) : filteredConsumptions.length === 0 ? (
            <EmptyState icon={hasFilters || columnSearch.active ? 'search_off' : 'ev_station'} text={hasFilters || columnSearch.active ? 'לא נמצאו רשומות התואמות לסינון' : 'אין רשומות להצגה'} />
          ) : (
            <>
              <ScrollTable className="hidden md:flex">
                <thead className={table.thead}>
                  <tr>
                    {['תאריך', 'דירה ודייר', 'חניה', 'מונה', 'צריכה', 'מחיר לקוט״ש', 'לתשלום', 'שולם', 'יתרה'].map(h => (
                      <th key={h} scope="col" className={table.th}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className={table.tbody}>
                  {pager.pageItems.map((consumption) => (
                    <tr key={consumption.id} {...clickableRow(() => setSelected(consumption), rowLabel(consumption))} className={table.tr}>
                      <td className={`${table.td} font-mono text-mono-md text-light-on-surface-variant tabular-nums whitespace-nowrap`}>{formatDate(consumption.date)}</td>
                      <td className={table.td}>
                        <div className="flex flex-col">
                          <span className="font-label text-label-lg text-light-on-surface whitespace-nowrap">דירה {consumption.apartmentNumber} • {consumption.userName}</span>
                          <span className="font-mono text-label-sm text-light-on-surface-variant tabular-nums" dir="ltr" style={{ textAlign: 'right' }}>{consumption.phoneNumber}</span>
                        </div>
                      </td>
                      <td className={`${table.td} font-mono text-mono-md text-light-on-surface tabular-nums`}>{consumption.parkingNumber}</td>
                      <td className={`${table.td} font-mono text-mono-md text-light-on-surface-variant tabular-nums`}>{consumption.counter.toFixed(2)}</td>
                      <td className={`${table.td} font-mono text-mono-md text-light-on-surface tabular-nums whitespace-nowrap`} dir="ltr" style={{ textAlign: 'right' }}>{consumption.totalPowerConsumptionPerMonth.toFixed(2)} kWh</td>
                      <td className={`${table.td} font-mono text-mono-md text-light-on-surface-variant tabular-nums`} dir="ltr" style={{ textAlign: 'right' }}>₪{consumption.powerConsumption.toFixed(2)}</td>
                      <td className={`${table.td} font-mono text-mono-md text-light-on-surface tabular-nums whitespace-nowrap`} dir="ltr" style={{ textAlign: 'right' }}>{formatAmount(consumption.totalMoneyNeedPay)}</td>
                      <td className={`${table.td} font-mono text-mono-md text-light-on-surface-variant tabular-nums whitespace-nowrap`} dir="ltr" style={{ textAlign: 'right' }}>{formatAmount(consumption.totalMoneyPaid)}</td>
                      <td className={table.td}><BalancePill consumption={consumption} /></td>
                    </tr>
                  ))}
                </tbody>
              </ScrollTable>

              <div className="md:hidden w-full overflow-x-hidden flex flex-col gap-gutter-sm p-gutter-sm">
                <div className="text-label-md font-label text-light-on-surface-variant">{footerSummary}</div>
                {lazy.visibleItems.map((consumption) => (
                  <article
                    key={consumption.id}
                    {...clickableRow(() => setSelected(consumption), rowLabel(consumption))}
                    className="p-gutter-md rounded-md bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-gutter-xs cursor-pointer hover:bg-light-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary/40 transition-colors"
                  >
                    <div className="flex items-center justify-between gap-gutter-sm">
                      <span className="font-label text-label-lg text-light-on-surface truncate">
                        דירה {consumption.apartmentNumber} • {consumption.userName}
                      </span>
                      <span className="font-mono text-mono-md text-light-on-surface tabular-nums shrink-0" dir="ltr">{formatAmount(consumption.totalMoneyNeedPay)}</span>
                    </div>
                    <div className="flex items-center justify-between gap-gutter-sm">
                      <span className="font-mono text-label-sm text-light-on-surface-variant tabular-nums">
                        חניה {consumption.parkingNumber} • <span dir="ltr">{consumption.totalPowerConsumptionPerMonth.toFixed(2)} kWh</span> • {formatDate(consumption.date)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-gutter-sm pt-gutter-xs border-t border-light-outline-variant/60">
                      <BalancePill consumption={consumption} />
                      <Icon name="chevron_left" className="text-light-on-surface-variant" />
                    </div>
                  </article>
                ))}
                <LazyListFooter {...lazy} />
              </div>
            </>
          )}
        </TableCard>
      </TablePage>

      {/* Record card: details + WhatsApp / edit / delete (were row actions) */}
      {selected && (
        <Dialog
          title={`חניה ${selected.parkingNumber} • ${selected.userName}`}
          subtitle={`דירה ${selected.apartmentNumber} • ${formatDate(selected.date)}`}
          icon="ev_station"
          onClose={() => setSelected(null)}
          closeDisabled={deleting}
          footer={(
            <>
              <Button data-edit variant="danger" icon="delete" className="w-full sm:w-auto sm:me-auto" onClick={() => requestDelete(selected)} loading={deleting} loadingText="מוחק..." disabled={loading}>
                מחיקה
              </Button>
              <Button variant="outline" icon="share" className="flex-1 sm:flex-none" onClick={() => handleWhatsAppShare(selected)} disabled={loading || deleting}>
                שליחה ב-WhatsApp
              </Button>
              <Button data-edit icon="edit" className="flex-1 sm:flex-none" onClick={() => goEdit(selected)} disabled={loading || deleting}>
                עריכה
              </Button>
            </>
          )}
        >
          <div className="flex flex-col divide-y divide-light-outline-variant">
            {detailRow('טלפון', selected.phoneNumber)}
            {detailRow('מונה', selected.counter.toFixed(2))}
            {detailRow('צריכה חודשית', `${selected.totalPowerConsumptionPerMonth.toFixed(2)} kWh`)}
            {detailRow('מחיר לקוט״ש', `₪${selected.powerConsumption.toFixed(2)}`)}
            {detailRow('לתשלום', formatAmount(selected.totalMoneyNeedPay))}
            {detailRow('שולם', formatAmount(selected.totalMoneyPaid))}
            <div className="flex items-center justify-between gap-gutter-md py-gutter-xs">
              <span className="font-label text-label-md text-light-on-surface-variant">יתרה</span>
              <BalancePill consumption={selected} />
            </div>
          </div>
        </Dialog>
      )}
    </>
  );
};

export default ElectricVehicleList;
