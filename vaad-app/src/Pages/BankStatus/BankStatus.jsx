import { authStorage } from '../../utils/authStorage';
import React, { useState, useEffect } from 'react';
import { getBanksByBuilding, createBank, updateBank, deleteBank } from '../../Fetch/fetchBank';
import SearchableSelect from '../../components/ui/SearchableSelect';
import { Icon, Dialog, EmptyState, SkeletonLoader, Button, btnOutline, inputBase } from '../../components/ui/kit';
import { TablePage, TableToolbar, SegmentedPills, TableCard, ScrollTable, table, clickableRow, TableEmptyRow, usePagination, PaginationFooter, useLazyList, LazyListFooter, useColumnSearch } from '../../components/ui/TablePage';
import { toast, confirmAction } from '../../components/ui/feedback';
import { validateFields, toInt, toNumber } from '../../utils/formValidation';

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
  const [deleting, setDeleting] = useState(false);

  // Get building ID from localStorage
  const getBuildingId = () => {
    try {
      const userData = JSON.parse(authStorage.getItem('user'));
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
    if (!showModal) return;
    const onKey = (e) => {
      if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('[data-ui-popover]')) return;
      if (!saving && !deleting) handleCloseModal();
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
        bankName: bank.bankName || '',
        year: bank.year,
        month: bank.month,
        moneyLeft: String(bank.moneyLeft ?? '')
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
      toast.error('לא נבחר בניין');
      return;
    }

    const { isValid, firstError } = validateFields(formData, {
      bankName: { label: 'שם בנק', required: true, maxLength: 100 },
      month: { label: 'חודש', type: 'int', required: true, min: 1, max: 12 },
      year: { label: 'שנה', type: 'int', required: true, min: 1900, max: 2100 },
      moneyLeft: { label: 'יתרה בבנק', type: 'number', required: true, min: -1000000000, max: 1000000000 },
    });
    if (!isValid) {
      toast.info('יש לתקן את הפרטים', firstError);
      return;
    }

    try {
      setSaving(true);

      const bankData = {
        bankName: formData.bankName.trim(),
        year: toInt(formData.year),
        month: toInt(formData.month),
        moneyLeft: toNumber(formData.moneyLeft),
        buildingID: toInt(currentBuildingId)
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
      toast.error('שגיאה בשמירת הנתונים', err?.message);
    } finally {
      setSaving(false);
    }
  };

  // Confirmation happens in the delete dialog
  const handleDelete = async (id) => {
    setDeleting(true);
    try {
      await deleteBank(id);
      loadBanks();
    } catch (err) {
      console.error('Error deleting bank:', err);
      toast.error('שגיאה במחיקת הרשומה', err?.message);
    } finally {
      setDeleting(false);
    }
  };

  // Delete from inside the edit dialog (with confirmation)
  const requestDelete = async () => {
    const bank = editingBank;
    if (!bank) return;
    const ok = await confirmAction({
      title: 'מחיקת רשומה',
      message: `${bank.bankName} • ${getMonthName(bank.month)} ${bank.year} — האם אתה בטוח שברצונך למחוק רשומה זו?`,
      confirmLabel: 'מחק רשומה',
    });
    if (!ok) return;
    await handleDelete(bank.id);
    handleCloseModal();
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

  const searchedRows = banks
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
    const tone = diff > 0 ? 'text-light-positive' : diff < 0 ? 'text-light-error' : 'text-light-on-surface-variant';
    return (
      <span className={`inline-flex items-center gap-[2px] font-mono text-mono-md tabular-nums ${tone}`} dir="ltr">
        {diff !== 0 && <Icon name={diff > 0 ? 'arrow_upward' : 'arrow_downward'} className="text-[14px]" />}
        {diff > 0 ? '+' : ''}{formatMoney(diff)}
      </span>
    );
  };

  const columnSearch = useColumnSearch(searchedRows, [
    { key: 'id', label: 'מזהה', value: ({ bank }) => bank.id, exact: true },
    { key: 'bank', label: 'בנק', value: ({ bank }) => bank.bankName, type: 'chips' },
    { key: 'month', label: 'חודש', value: ({ bank }) => `${getMonthName(bank.month)} ${bank.year}` },
    { key: 'balance', label: 'יתרה', value: ({ bank }) => [formatMoney(bank.moneyLeft), bank.moneyLeft] },
    {
      key: 'change', label: 'שינוי',
      value: ({ bank, index }) => { const prev = previousOf(index); return prev ? [formatMoney(bank.moneyLeft - prev.moneyLeft), bank.moneyLeft - prev.moneyLeft] : ''; },
    },
  ]);
  const visibleRows = columnSearch.rows;

  const pager = usePagination(visibleRows, { resetKeys: [searchTerm, bankFilter, columnSearch.key] });
  const lazy = useLazyList(visibleRows, { resetKeys: [searchTerm, bankFilter, columnSearch.key] });

  const fieldLabel = 'flex items-center gap-gutter-xs font-label text-label-lg text-light-on-surface';

  const filterOptions = [
    { value: 'all', label: 'הכל', count: banks.length },
    ...bankNames.map(n => ({ value: n, label: n, count: banks.filter(b => b.bankName === n).length }))
  ];

  // Key numbers (were KPI cards) shown compactly in the pagination footer
  const footerSummary = latest ? (
    <span className="inline-flex flex-wrap items-center gap-x-gutter-sm gap-y-1">
      <span>
        יתרה אחרונה ({latest.bankName} • {getMonthName(latest.month)} {latest.year}):{' '}
        <span className={`font-mono tabular-nums ${latest.moneyLeft >= 0 ? 'text-light-positive' : 'text-light-error'}`} dir="ltr">{formatMoney(latest.moneyLeft)}</span>
      </span>
      {latestDelta !== null && (
        <span className={`font-mono tabular-nums ${latestDelta < 0 ? 'text-light-error' : 'text-light-positive'}`} dir="ltr" title={`לעומת ${getMonthName(latestPrev.month)} ${latestPrev.year}`}>
          {latestDelta > 0 ? '+' : ''}{formatMoney(latestDelta)}
        </span>
      )}
      {bankNames.length > 1 && (
        <span>• סה"כ בכל הבנקים <span className="font-mono tabular-nums" dir="ltr">{formatMoney(totalAcrossBanks)}</span></span>
      )}
    </span>
  ) : null;

  return (
    <>
      <TablePage>
        <TableToolbar
          title="סטטוס בנק"
          count={loading ? undefined : banks.length}
          search={{ value: searchTerm, onChange: setSearchTerm, placeholder: 'חיפוש לפי בנק, חודש, שנה או סכום...' }}
          columnSearch={columnSearch}
          filters={bankNames.length > 1 ? (
            <SegmentedPills ariaLabel="סינון לפי בנק" options={filterOptions} value={bankFilter} onChange={setBankFilter} />
          ) : null}
          actions={<Button data-edit icon="add" onClick={() => handleOpenModal()}>הוסף רשומה</Button>}
        />

        {error && (
          <div role="alert" className="shrink-0 p-gutter-md rounded-md bg-light-error-container text-light-on-error-container font-label text-label-lg flex items-start gap-gutter-sm">
            <Icon name="error" />
            <span>{error}</span>
          </div>
        )}

        <TableCard footer={<PaginationFooter {...pager} summary={footerSummary} desktopOnly />}>
          {loading ? (
            <SkeletonLoader label="טוען נתוני בנק..." variant="table" columns={5} rows={6} bare />
          ) : banks.length === 0 ? (
            <EmptyState icon="account_balance" text="אין רשומות בנק עדיין">
              <p className="font-body text-body-md text-light-on-surface-variant">לחצו על "הוסף רשומה" כדי להזין את היתרה הראשונה</p>
            </EmptyState>
          ) : (
            <>
              {/* Desktop table */}
              <ScrollTable className="hidden md:flex">
                <thead className={table.thead}>
                  <tr>
                    {['מזהה', 'בנק', 'חודש', 'יתרה', 'שינוי'].map(h => (
                      <th key={h} scope="col" className={table.th}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className={table.tbody}>
                  {pager.pageItems.length > 0 ? pager.pageItems.map(({ bank, index }) => (
                    <tr key={bank.id} {...clickableRow(() => handleOpenModal(bank), `עריכת רשומה ${bank.bankName} ${getMonthName(bank.month)} ${bank.year}`)} className={table.tr}>
                      <td className={`${table.td} font-mono text-mono-md text-light-on-surface-variant tabular-nums`}>#{bank.id}</td>
                      <td className={table.td}>
                        <span className="inline-flex items-center gap-gutter-xs font-label text-label-lg text-light-on-surface">
                          <Icon name="account_balance" className="text-light-primary" />
                          {bank.bankName}
                        </span>
                      </td>
                      <td className={`${table.td} text-light-on-surface whitespace-nowrap`}>
                        {getMonthName(bank.month)} <span className="font-mono tabular-nums">{bank.year}</span>
                      </td>
                      <td className={`${table.td} font-mono text-mono-md tabular-nums whitespace-nowrap ${bank.moneyLeft >= 0 ? 'text-light-on-surface' : 'text-light-error'}`} dir="ltr" style={{ textAlign: 'right' }}>
                        {formatMoney(bank.moneyLeft)}
                      </td>
                      <td className={`${table.td} whitespace-nowrap`}><Delta index={index} /></td>
                    </tr>
                  )) : (
                    <TableEmptyRow colSpan={5}>לא נמצאו רשומות התואמות לחיפוש</TableEmptyRow>
                  )}
                </tbody>
              </ScrollTable>

              {/* Mobile cards */}
              <div className="md:hidden flex flex-col gap-gutter-sm p-gutter-sm">
                {footerSummary && (
                  <div className="font-label text-label-md text-light-on-surface-variant">{footerSummary}</div>
                )}
                {lazy.visibleItems.length > 0 ? lazy.visibleItems.map(({ bank, index }) => (
                  <article
                    key={bank.id}
                    {...clickableRow(() => handleOpenModal(bank), `עריכת רשומה ${bank.bankName} ${getMonthName(bank.month)} ${bank.year}`)}
                    className="p-gutter-md rounded-md bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-gutter-xs cursor-pointer hover:bg-light-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary/40 transition-colors"
                  >
                    <div className="flex items-center justify-between gap-gutter-sm">
                      <span className="font-label text-label-lg text-light-on-surface truncate">{bank.bankName} • {getMonthName(bank.month)} {bank.year}</span>
                      <span className={`font-mono text-mono-md tabular-nums shrink-0 ${bank.moneyLeft >= 0 ? 'text-light-on-surface' : 'text-light-error'}`} dir="ltr">{formatMoney(bank.moneyLeft)}</span>
                    </div>
                    <div className="flex items-center justify-between gap-gutter-sm">
                      <Delta index={index} />
                      <Icon name="chevron_left" className="text-light-on-surface-variant" />
                    </div>
                  </article>
                )) : (
                  <EmptyState icon="search_off" text="לא נמצאו רשומות התואמות לחיפוש" />
                )}
                <LazyListFooter {...lazy} />
              </div>
            </>
          )}
        </TableCard>
      </TablePage>

      {/* Add / edit dialog */}
      {showModal && (
        <Dialog
          title={editingBank ? 'עריכת רשומה' : 'הוספת רשומה חדשה'}
          subtitle="יתרת חשבון הוועד בסוף החודש"
          icon={editingBank ? 'edit' : 'account_balance'}
          onClose={handleCloseModal}
          closeDisabled={saving || deleting}
          footer={(
            <>
              {editingBank && (
                <Button data-edit variant="danger" icon="delete" className="w-full sm:w-auto sm:me-auto" onClick={requestDelete} loading={deleting} loadingText="מוחק..." disabled={saving}>
                  מחיקה
                </Button>
              )}
              <button type="button" className={`${btnOutline} flex-1 sm:flex-none`} onClick={handleCloseModal} disabled={saving || deleting}>ביטול</button>
              <Button data-edit type="submit" form="bank-form" className="flex-1 sm:flex-none" icon="check" disabled={deleting} loading={saving} loadingText={editingBank ? 'שומר שינויים...' : 'מוסיף רשומה...'}>
                {editingBank ? 'עדכן' : 'הוסף'}
              </Button>
            </>
          )}
        >
          <form id="bank-form" onSubmit={handleSubmit} noValidate data-native-checks className="flex flex-col gap-gutter-lg">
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
                required
                className={`${inputBase} min-h-[44px] font-mono tabular-nums`}
              />
            </div>
          </form>
        </Dialog>
      )}
    </>
  );
};

export default BankStatus;
