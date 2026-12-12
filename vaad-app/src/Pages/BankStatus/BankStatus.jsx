import React, { useState, useEffect } from 'react';
import { getBanksByBuilding, createBank, updateBank, deleteBank } from '../../Fetch/fetchBank';
import SearchableSelect from '../../components/ui/SearchableSelect';
import { Icon, Dialog, KpiCard, EmptyState, Spinner, btnPrimary, btnOutline, btnDanger, iconButton, inputBase } from '../../components/ui/kit';

const BankStatus = () => {
  const [banks, setBanks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [showModal, setShowModal] = useState(false);
  const [editingBank, setEditingBank] = useState(null);
  const [formData, setFormData] = useState({
    bankName: '',
    year: new Date().getFullYear(),
    month: new Date().getMonth() + 1,
    moneyLeft: ''
  });
  const [saving, setSaving] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [bankFilter, setBankFilter] = useState('all');
  const [deleteTarget, setDeleteTarget] = useState(null);

  // Get building ID from localStorage
  const getBuildingId = () => {
    try {
      const userData = JSON.parse(localStorage.getItem('user'));
      return userData?.buildingId;
    } catch {
      return null;
    }
  };

  const buildingId = getBuildingId();

  // Load banks on mount and when building changes
  useEffect(() => {
    if (buildingId) {
      loadBanks();
    }

    // Listen for building changes
    const handleBuildingChange = () => {
      loadBanks();
    };

    window.addEventListener('buildingChanged', handleBuildingChange);
    return () => window.removeEventListener('buildingChanged', handleBuildingChange);
  }, [buildingId]);

  useEffect(() => {
    if (!showModal && !deleteTarget) return;
    const onKey = (e) => {
      if (e.key !== 'Escape' || document.querySelector('[data-ui-popover]')) return;
      if (deleteTarget) setDeleteTarget(null);
      else if (!saving) handleCloseModal();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });

  const loadBanks = async () => {
    const currentBuildingId = getBuildingId();
    if (!currentBuildingId) {
      setError('לא נבחר בניין');
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      setError(null);
      const data = await getBanksByBuilding(currentBuildingId);
      setBanks(data || []);
    } catch (err) {
      console.error('Error loading banks:', err);
      setError('שגיאה בטעינת נתוני הבנק');
    } finally {
      setLoading(false);
    }
  };

  const handleOpenModal = (bank = null) => {
    if (bank) {
      setEditingBank(bank);
      setFormData({
        bankName: bank.bankName,
        year: bank.year,
        month: bank.month,
        moneyLeft: bank.moneyLeft.toString()
      });
    } else {
      setEditingBank(null);
      setFormData({
        bankName: '',
        year: new Date().getFullYear(),
        month: new Date().getMonth() + 1,
        moneyLeft: ''
      });
    }
    setShowModal(true);
  };

  const handleCloseModal = () => {
    setShowModal(false);
    setEditingBank(null);
    setFormData({
      bankName: '',
      year: new Date().getFullYear(),
      month: new Date().getMonth() + 1,
      moneyLeft: ''
    });
  };

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: value
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    const currentBuildingId = getBuildingId();
    if (!currentBuildingId) {
      alert('לא נבחר בניין');
      return;
    }

    if (!formData.bankName.trim()) {
      alert('יש להזין שם בנק');
      return;
    }

    if (!formData.moneyLeft || parseFloat(formData.moneyLeft) < 0) {
      alert('יש להזין סכום תקין');
      return;
    }

    try {
      setSaving(true);

      const bankData = {
        bankName: formData.bankName.trim(),
        year: parseInt(formData.year),
        month: parseInt(formData.month),
        moneyLeft: parseFloat(formData.moneyLeft),
        buildingID: currentBuildingId
      };

      if (editingBank) {
        await updateBank(editingBank.id, bankData);
      } else {
        await createBank(bankData);
      }

      handleCloseModal();
      loadBanks();
    } catch (err) {
      console.error('Error saving bank:', err);
      alert('שגיאה בשמירת הנתונים');
    } finally {
      setSaving(false);
    }
  };

  // Confirmation happens in the delete dialog
  const handleDelete = async (id) => {
    try {
      await deleteBank(id);
      loadBanks();
    } catch (err) {
      console.error('Error deleting bank:', err);
      alert('שגיאה במחיקת הרשומה');
    }
  };

  const formatMoney = (amount) => {
    const n = Number(amount) || 0;
    const digits = Math.abs(n).toLocaleString('he-IL', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
    return `${n < 0 ? '-' : ''}₪${digits}`;
  };

  const getMonthName = (month) => {
    const months = [
      'ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני',
      'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'
    ];
    return months[month - 1] || '';
  };

  // Latest record per bank (list arrives newest first) and change vs that bank's previous record
  const previousOf = (index) => {
    const bank = banks[index];
    for (let i = index + 1; i < banks.length; i++) {
      if (banks[i].bankName === bank.bankName) return banks[i];
    }
    return null;
  };
  const bankNames = Array.from(new Set(banks.map(b => b.bankName)));
  const latest = banks[0];
  const latestPrev = latest ? previousOf(0) : null;
  const latestDelta = latest && latestPrev ? latest.moneyLeft - latestPrev.moneyLeft : null;
  const latestPerBank = bankNames.map(name => banks.find(b => b.bankName === name));
  const totalAcrossBanks = latestPerBank.reduce((sum, b) => sum + (b?.moneyLeft || 0), 0);

  const visibleRows = banks
    .map((bank, index) => ({ bank, index }))
    .filter(({ bank }) => bankFilter === 'all' || bank.bankName === bankFilter)
    .filter(({ bank }) => {
      const q = searchTerm.trim();
      if (!q) return true;
      return [bank.bankName, bank.year, getMonthName(bank.month), bank.moneyLeft]
        .some(v => String(v ?? '').includes(q));
    });

  const Delta = ({ index }) => {
    const prev = previousOf(index);
    if (!prev) return <span className="font-label text-label-md text-light-on-surface-variant">—</span>;
    const diff = banks[index].moneyLeft - prev.moneyLeft;
    const tone = diff > 0 ? 'text-light-primary' : diff < 0 ? 'text-light-error' : 'text-light-on-surface-variant';
    return (
      <span className={`inline-flex items-center gap-[2px] font-mono text-mono-md tabular-nums ${tone}`} dir="ltr">
        {diff !== 0 && <Icon name={diff > 0 ? 'arrow_upward' : 'arrow_downward'} className="text-[14px]" />}
        {diff > 0 ? '+' : ''}{formatMoney(diff)}
      </span>
    );
  };

  const RowActions = ({ bank }) => (
    <div className="flex items-center gap-gutter-xs">
      <button type="button" className={iconButton} onClick={() => handleOpenModal(bank)} title="עריכה" aria-label={`עריכת רשומה ${bank.id}`}>
        <Icon name="edit" />
      </button>
      <button type="button" className={`${iconButton} hover:!text-light-error hover:!bg-light-error-container`} onClick={() => setDeleteTarget(bank)} title="מחיקה" aria-label={`מחיקת רשומה ${bank.id}`}>
        <Icon name="delete" />
      </button>
    </div>
  );

  const fieldLabel = 'flex items-center gap-gutter-xs font-label text-label-lg text-light-on-surface';

  return (
    <div className="tw flex flex-col gap-gutter-lg lg:gap-gutter-xl text-light-on-surface font-body" dir="rtl">
      {/* Title */}
      <div className="flex flex-wrap items-center justify-between gap-gutter-lg">
        <div className="flex flex-col gap-gutter-xs">
          <h1 className="font-headline text-headline-md lg:text-headline-lg text-light-on-surface">סטטוס בנק</h1>
          <p className="font-body text-body-md text-light-on-surface-variant">מעקב חודשי אחר יתרת חשבון הוועד בכל בנק</p>
        </div>
        <button type="button" className={btnPrimary} onClick={() => handleOpenModal()}>
          <Icon name="add" />
          הוסף רשומה
        </button>
      </div>

      {error && (
        <div role="alert" className="p-gutter-md rounded-md bg-light-error-container text-light-on-error-container font-label text-label-lg flex items-start gap-gutter-sm">
          <Icon name="error" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div role="status" className="flex flex-col items-center justify-center gap-gutter-md py-section rounded-md border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface-variant">
          <Spinner />
          <p className="font-label text-label-lg">טוען נתונים...</p>
        </div>
      ) : banks.length === 0 ? (
        <div className="rounded-md border border-dashed border-light-outline-variant bg-light-surface-container-lowest">
          <EmptyState icon="account_balance" text="אין רשומות בנק עדיין">
            <p className="font-body text-body-md text-light-on-surface-variant">לחצו על "הוסף רשומה" כדי להזין את היתרה הראשונה</p>
            <button type="button" className={btnPrimary} onClick={() => handleOpenModal()}>
              <Icon name="add" />
              הוסף רשומה
            </button>
          </EmptyState>
        </div>
      ) : (
        <>
          {/* KPIs: desktop */}
          <section aria-label="סיכום חשבון בנק" className="hidden md:grid grid-cols-3 gap-gutter-lg items-stretch">
            <KpiCard
              label="יתרה אחרונה"
              value={formatMoney(latest.moneyLeft)}
              icon="account_balance"
              tone={latest.moneyLeft >= 0 ? 'primary' : 'error'}
              valueDir="ltr"
              sub={`${latest.bankName} • ${getMonthName(latest.month)} ${latest.year}`}
            />
            <KpiCard
              label="שינוי מהחודש הקודם"
              value={latestDelta === null ? '—' : `${latestDelta > 0 ? '+' : ''}${formatMoney(latestDelta)}`}
              icon={latestDelta !== null && latestDelta < 0 ? 'trending_down' : 'trending_up'}
              tone={latestDelta === null ? 'neutral' : latestDelta < 0 ? 'error' : 'primary'}
              valueDir="ltr"
              sub={latestPrev ? `לעומת ${getMonthName(latestPrev.month)} ${latestPrev.year}` : 'אין רשומה קודמת לבנק זה'}
            />
            <KpiCard
              label={bankNames.length > 1 ? 'סה"כ בכל הבנקים' : 'רשומות במעקב'}
              value={bankNames.length > 1 ? formatMoney(totalAcrossBanks) : banks.length}
              icon="savings"
              tone="secondary"
              valueDir={bankNames.length > 1 ? 'ltr' : undefined}
              sub={bankNames.length > 1 ? `יתרה אחרונה של ${bankNames.length} בנקים` : `חודשי יתרה עבור ${latest.bankName}`}
            />
          </section>

          {/* KPI: mobile */}
          <section aria-label="סיכום חשבון בנק" className="md:hidden p-gutter-lg rounded-md bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-gutter-sm">
            <div className="flex items-center justify-between gap-gutter-sm">
              <span className="font-label text-label-md text-light-on-surface-variant">יתרה אחרונה ב{latest.bankName}</span>
              {latestDelta !== null && (
                <span className={`px-gutter-sm py-gutter-xs rounded-full bg-light-surface-container font-mono text-label-sm tabular-nums ${latestDelta < 0 ? 'text-light-error' : 'text-light-primary'}`} dir="ltr">
                  {latestDelta > 0 ? '+' : ''}{formatMoney(latestDelta)}
                </span>
              )}
            </div>
            <span className={`font-headline text-headline-lg tabular-nums ${latest.moneyLeft >= 0 ? 'text-light-primary' : 'text-light-error'}`} dir="ltr" style={{ textAlign: 'right' }}>
              {formatMoney(latest.moneyLeft)}
            </span>
            <span className="font-label text-label-sm text-light-on-surface-variant">
              עודכן ל{getMonthName(latest.month)} {latest.year}
              {bankNames.length > 1 && <> • סה"כ בכל הבנקים <span dir="ltr">{formatMoney(totalAcrossBanks)}</span></>}
            </span>
          </section>

          {/* Records */}
          <section className="flex flex-col gap-gutter-md md:gap-0 md:rounded-md md:bg-light-surface-container-lowest md:border md:border-light-outline-variant md:overflow-hidden">
            <div className="md:p-gutter-lg md:border-b md:border-light-outline-variant flex flex-col md:flex-row md:items-center md:justify-between gap-gutter-sm">
              <div className="relative flex-1 md:max-w-md">
                <Icon name="search" className="text-light-on-surface-variant absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="חיפוש לפי בנק, חודש, שנה או סכום..."
                  aria-label="חיפוש רשומות"
                  className={`${inputBase} pr-10`}
                />
              </div>
              {bankNames.length > 1 && (
                <div className="flex items-center gap-gutter-xs overflow-x-auto pb-1 md:pb-0" role="group" aria-label="סינון לפי בנק">
                  {[['all', `הכל (${banks.length})`], ...bankNames.map(n => [n, `${n} (${banks.filter(b => b.bankName === n).length})`])].map(([value, label]) => {
                    const active = bankFilter === value;
                    return (
                      <button
                        key={value}
                        type="button"
                        onClick={() => setBankFilter(value)}
                        aria-pressed={active}
                        className={`shrink-0 px-gutter-md py-gutter-xs rounded-full font-label text-label-md transition-colors duration-state-change ${
                          active ? 'bg-light-primary text-light-on-primary' : 'bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface-variant hover:bg-light-surface-container-low'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Desktop table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-right border-collapse">
                <thead>
                  <tr className="bg-light-surface-container-low border-b border-light-outline-variant">
                    {['מזהה', 'בנק', 'חודש', 'יתרה', 'שינוי', 'פעולות'].map(h => (
                      <th key={h} scope="col" className="px-gutter-lg py-gutter-md font-label text-label-md text-light-on-surface-variant whitespace-nowrap">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant">
                  {visibleRows.length > 0 ? visibleRows.map(({ bank, index }) => (
                    <tr key={bank.id} className="hover:bg-light-surface-container-low/60 transition-colors duration-state-change">
                      <td className="px-gutter-lg py-gutter-md font-mono text-mono-md text-light-on-surface-variant tabular-nums">#{bank.id}</td>
                      <td className="px-gutter-lg py-gutter-md">
                        <span className="inline-flex items-center gap-gutter-xs font-label text-label-lg text-light-on-surface">
                          <Icon name="account_balance" className="text-light-primary" />
                          {bank.bankName}
                        </span>
                      </td>
                      <td className="px-gutter-lg py-gutter-md font-body text-body-md text-light-on-surface whitespace-nowrap">
                        {getMonthName(bank.month)} <span className="font-mono tabular-nums">{bank.year}</span>
                      </td>
                      <td className={`px-gutter-lg py-gutter-md font-mono text-mono-md tabular-nums whitespace-nowrap ${bank.moneyLeft >= 0 ? 'text-light-on-surface' : 'text-light-error'}`} dir="ltr" style={{ textAlign: 'right' }}>
                        {formatMoney(bank.moneyLeft)}
                      </td>
                      <td className="px-gutter-lg py-gutter-md whitespace-nowrap"><Delta index={index} /></td>
                      <td className="px-gutter-lg py-gutter-md"><RowActions bank={bank} /></td>
                    </tr>
                  )) : (
                    <tr><td colSpan="6"><EmptyState icon="search_off" text="לא נמצאו רשומות התואמות לחיפוש" /></td></tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Mobile cards */}
            <div className="md:hidden flex flex-col gap-gutter-sm">
              {visibleRows.length > 0 ? visibleRows.map(({ bank, index }) => (
                <article key={bank.id} className="p-gutter-md rounded-md bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-gutter-xs">
                  <div className="flex items-center justify-between gap-gutter-sm">
                    <span className="font-label text-label-lg text-light-on-surface truncate">{bank.bankName} • {getMonthName(bank.month)} {bank.year}</span>
                    <span className={`font-mono text-mono-md tabular-nums shrink-0 ${bank.moneyLeft >= 0 ? 'text-light-on-surface' : 'text-light-error'}`} dir="ltr">{formatMoney(bank.moneyLeft)}</span>
                  </div>
                  <div className="flex items-center justify-between gap-gutter-sm">
                    <Delta index={index} />
                    <RowActions bank={bank} />
                  </div>
                </article>
              )) : (
                <div className="rounded-md border border-dashed border-light-outline-variant">
                  <EmptyState icon="search_off" text="לא נמצאו רשומות התואמות לחיפוש" />
                </div>
              )}
            </div>
          </section>
        </>
      )}

      {/* Add / edit dialog */}
      {showModal && (
        <Dialog
          title={editingBank ? 'עריכת רשומה' : 'הוספת רשומה חדשה'}
          subtitle="יתרת חשבון הוועד בסוף החודש"
          icon={editingBank ? 'edit' : 'account_balance'}
          onClose={handleCloseModal}
          closeDisabled={saving}
          footer={(
            <>
              <button type="button" className={`${btnOutline} flex-1 sm:flex-none`} onClick={handleCloseModal} disabled={saving}>ביטול</button>
              <button type="submit" form="bank-form" className={`${btnPrimary} flex-1 sm:flex-none`} disabled={saving}>
                {saving ? <Spinner className="w-4 h-4 border-2 border-light-on-primary" /> : <Icon name="check" />}
                {saving ? 'שומר...' : (editingBank ? 'עדכן' : 'הוסף')}
              </button>
            </>
          )}
        >
          <form id="bank-form" onSubmit={handleSubmit} className="flex flex-col gap-gutter-lg">
            <div className="flex flex-col gap-gutter-xs">
              <label htmlFor="bankName" className={fieldLabel}>שם בנק <span className="text-light-error">*</span></label>
              <input
                type="text"
                id="bankName"
                name="bankName"
                value={formData.bankName}
                onChange={handleInputChange}
                placeholder="לדוגמה: בנק הפועלים"
                required
                className={`${inputBase} min-h-[44px]`}
              />
            </div>

            <div className="grid grid-cols-2 gap-gutter-md">
              <div className="flex flex-col gap-gutter-xs">
                <label htmlFor="month" className={fieldLabel}>חודש</label>
                <SearchableSelect
                  id="month"
                  name="month"
                  value={formData.month}
                  onChange={handleInputChange}
                  required
                  searchPlaceholder="חיפוש חודש..."
                  triggerClassName="min-h-[44px]"
                >
                  {Array.from({ length: 12 }, (_, i) => (
                    <option key={i + 1} value={i + 1}>
                      {getMonthName(i + 1)}
                    </option>
                  ))}
                </SearchableSelect>
              </div>
              <div className="flex flex-col gap-gutter-xs">
                <label htmlFor="year" className={fieldLabel}>שנה</label>
                <SearchableSelect
                  id="year"
                  name="year"
                  value={formData.year}
                  onChange={handleInputChange}
                  required
                  mono
                  searchPlaceholder="חיפוש שנה..."
                  triggerClassName="min-h-[44px]"
                >
                  {Array.from({ length: 10 }, (_, i) => {
                    const year = new Date().getFullYear() - 5 + i;
                    return (
                      <option key={year} value={year}>
                        {year}
                      </option>
                    );
                  })}
                </SearchableSelect>
              </div>
            </div>

            <div className="flex flex-col gap-gutter-xs">
              <label htmlFor="moneyLeft" className={fieldLabel}>יתרה בבנק (₪) <span className="text-light-error">*</span></label>
              <input
                type="number"
                id="moneyLeft"
                name="moneyLeft"
                value={formData.moneyLeft}
                onChange={handleInputChange}
                placeholder="0.00"
                step="0.01"
                inputMode="decimal"
                required
                className={`${inputBase} min-h-[44px] font-mono tabular-nums`}
              />
            </div>
          </form>
        </Dialog>
      )}

      {/* Delete confirmation */}
      {deleteTarget && (
        <Dialog
          title="מחיקת רשומה"
          subtitle={`${deleteTarget.bankName} • ${getMonthName(deleteTarget.month)} ${deleteTarget.year}`}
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

export default BankStatus;
