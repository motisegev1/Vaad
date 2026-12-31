import { authStorage } from '../../utils/authStorage';
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { createConsumption, getConsumptionsByBuildingId } from '../../Fetch/fetchElectricVehicleConsumption';
import { getListUsers } from '../../Fetch/fetchUser';
import DatePicker from '../../components/ui/DatePicker';
import SearchableSelect from '../../components/ui/SearchableSelect';
import Spinner from '../../components/ui/Spinner';
import { Icon, Button, btnOutline } from '../../components/ui/kit';
import { checkRequired } from '../../components/ui/fieldErrors';
import { tenantOption } from '../../utils/tenantOption';
import { validateFields, toInt, toNumber, MAX_AMOUNT } from '../../utils/formValidation';
import { EvFormShell, EvField, evNumberInput } from './EvFormParts';
import { calculateCharge, latestReading, parkingNumbers } from './evCharge';

const FORM_ID = 'ev-create-form';
const LOWER_READING = 'המונה הנוכחי נמוך מהמונה של החודש הקודם. אם המונה הוחלף, יש להזין 0 במונה חודש קודם.';

// Today as yyyy-mm-dd in local time (toISOString gives yesterday's date before 03:00 in Israel)
const todayLocal = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const idOf = (user) => String(user.userID || user.userId || user.id || '');
const hebrewDate = (iso) => String(iso).split('T')[0].split('-').reverse().join('/');
const money = (n) => `₪${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const quantity = (n) => n.toLocaleString('en-US', { maximumFractionDigits: 2 });

// What belongs to one tenant: cleared whenever the choice changes
const EMPTY_READING = { previousCounter: '', counter: '', totalMoneyPaid: '', dateCharged: '', parkingNumber: '' };

const Card = ({ icon, title, locked, children }) => (
  <section className={`rounded-md border border-light-outline-variant overflow-hidden ${locked ? 'bg-light-surface-container-low' : 'bg-light-surface-container-lowest'}`}>
    <CardHeader icon={icon} title={title} locked={locked} />
    <div className="p-gutter-lg flex flex-col gap-gutter-lg">{children}</div>
  </section>
);

const CardHeader = ({ icon, title, locked }) => (
  <div className="px-gutter-lg py-gutter-md border-b border-light-outline-variant flex items-center gap-gutter-sm">
    <Icon name={icon} className={locked ? 'text-light-outline' : 'text-light-primary'} />
    <h2 className="font-headline text-title-md text-light-on-surface">{title}</h2>
    {locked && <LockBadge />}
  </div>
);

const LockBadge = () => (
  <span className="mr-auto inline-flex items-center gap-gutter-xs px-gutter-sm py-[2px] rounded-full bg-light-surface-container-high text-light-on-surface-variant font-label text-label-sm">
    <Icon name="lock" className="text-[14px]" />
    נעול
  </span>
);

const Detail = ({ icon, label, children }) => (
  <div className="flex items-center gap-gutter-sm min-w-0">
    <Icon name={icon} className="text-light-primary text-[20px]" />
    <div className="flex flex-col min-w-0">
      <span className="font-label text-label-sm text-light-on-surface-variant">{label}</span>
      <span className="font-label text-label-lg text-light-on-surface">{children}</span>
    </div>
  </div>
);

const SummaryRow = ({ label, value }) => (
  <div className="flex items-center justify-between gap-gutter-md">
    <dt className="font-body text-body-md text-light-on-surface-variant">{label}</dt>
    <dd className="m-0 font-mono text-mono-md text-light-on-surface tabular-nums" dir="ltr">{value}</dd>
  </div>
);

const balanceView = (balance) => {
  if (balance > 0) return { label: 'יתרה פתוחה', tone: 'text-light-error' };
  if (balance < 0) return { label: 'החזר לדייר', tone: 'text-light-positive' };
  return { label: 'יתרה פתוחה', tone: 'text-light-on-surface' };
};

const ElectricVehicleCreate = () => {
  const navigate = useNavigate();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [buildingId, setBuildingId] = useState(null);
  const [users, setUsers] = useState([]);
  const [tenantCount, setTenantCount] = useState(0); // everyone with an apartment, with or without a charging station
  const [isLoadingUsers, setIsLoadingUsers] = useState(false);
  const [tenant, setTenant] = useState(null);
  const [loadingReading, setLoadingReading] = useState(false);
  const [readingHint, setReadingHint] = useState('');
  const [paymentOpen, setPaymentOpen] = useState(false); // mobile only; always open on desktop
  const [formData, setFormData] = useState({ date: todayLocal(), powerConsumption: '', ...EMPTY_READING });
  const readingRequest = useRef(0);
  const paymentRef = useRef(null);

  const locked = !tenant;

  useEffect(() => {
    const user = JSON.parse(authStorage.getItem('user'));
    if (!user?.buildingId) {
      setError('לא נמצא מזהה בניין. אנא התחבר מחדש.');
      return;
    }
    setBuildingId(user.buildingId);

    setIsLoadingUsers(true);
    getListUsers(user.buildingId)
      .then((data) => {
        setUsers(data.filter((u) => u.chargingStation === true));
        setTenantCount(data.filter((u) => u.apartmentNumber || u.chargingStation === true).length);
      })
      .catch((err) => {
        console.error('Error fetching users:', err);
        setError('טעינת רשימת הדיירים נכשלה. אנא רענן את הדף ונסה שוב.');
      })
      .finally(() => setIsLoadingUsers(false));

    // The price of the building's last record (ordered by date, newest first)
    const fillPrice = (price) => setFormData((prev) => (prev.powerConsumption === '' ? { ...prev, powerConsumption: price } : prev));
    getConsumptionsByBuildingId(user.buildingId)
      .then((data) => fillPrice(String(data?.[0]?.powerConsumption ?? '0')))
      .catch(() => fillPrice('0'));
  }, []);

  const sortedUsers = useMemo(
    () => [...users].sort((a, b) => (parseInt(a.apartmentNumber) || 0) - (parseInt(b.apartmentNumber) || 0)),
    [users]
  );

  const parkings = useMemo(() => parkingNumbers(tenant?.parkingNumber), [tenant]);
  const phone = tenant?.phone && tenant.phone !== '000-0000000' ? tenant.phone : '';
  const charge = calculateCharge(formData);
  const balance = balanceView(charge.balance);

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleTenantChange = async (e) => {
    const next = sortedUsers.find((u) => idOf(u) === String(e.target.value)) || null;
    // An answer for the tenant chosen before must not fill this one's reading
    readingRequest.current += 1;
    const request = readingRequest.current;

    setTenant(next);
    setError(null);
    setReadingHint('');
    setPaymentOpen(false);
    setFormData((prev) => ({ ...prev, ...EMPTY_READING, parkingNumber: next ? parkingNumbers(next.parkingNumber)[0] ?? '' : '' }));
    setLoadingReading(!!next);
    if (!next) return;

    try {
      const last = latestReading(await getConsumptionsByBuildingId(buildingId), idOf(next));
      if (request !== readingRequest.current) return;
      setFormData((prev) => ({ ...prev, previousCounter: last ? String(last.counter) : '0' }));
      setReadingHint(last ? `נטען מהקריאה האחרונה, ${hebrewDate(last.date)}` : 'אין קריאה קודמת לדייר זה');
    } catch (err) {
      if (request !== readingRequest.current) return;
      console.error('Error loading previous counter:', err);
      // Not 0: that would charge the tenant for the whole meter
      setReadingHint('טעינת הקריאה הקודמת נכשלה — יש להזין אותה ידנית');
    }
    setLoadingReading(false);
  };

  const togglePayment = () => {
    // A wrong value stays in view, otherwise saving would be refused with the reason hidden
    if (paymentOpen && !checkRequired(paymentRef.current, { nativeChecks: true })) return;
    setPaymentOpen(!paymentOpen);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (saving || loadingReading) return;
    setError(null);

    if (!buildingId) {
      setError('לא נמצא מזהה בניין. אנא התחבר מחדש.');
      return;
    }
    if (!tenant) {
      setError('יש לבחור דייר');
      return;
    }

    const { isValid, firstError } = validateFields(formData, {
      parkingNumber: { label: 'מספר חניה', type: 'int', required: true, min: 0 },
      date: { label: 'תאריך קריאה', type: 'date', required: true },
      previousCounter: { label: 'מונה חודש קודם', type: 'number', required: true, min: 0 },
      counter: { label: 'מונה נוכחי', type: 'number', required: true, min: 0 },
      powerConsumption: { label: 'מחיר לקוט״ש', type: 'number', required: true, min: 0, max: MAX_AMOUNT },
      totalMoneyPaid: { label: 'סכום ששולם', type: 'number', min: 0, max: MAX_AMOUNT },
      dateCharged: { label: 'תאריך חיוב', type: 'date' },
    });
    // A lower reading gives a negative charge, which the server refuses
    if (!isValid || charge.lowerReading) {
      setError(firstError || LOWER_READING);
      return;
    }

    setSaving(true);
    try {
      await createConsumption({
        Date: formData.date,
        Counter: toNumber(formData.counter),
        PowerConsumption: toNumber(formData.powerConsumption),
        ParkingNumber: toInt(formData.parkingNumber),
        PhoneNumber: tenant.phone || '',
        TotalPowerConsumptionPerMonth: charge.consumption,
        TotalMoneyNeedPay: charge.total,
        DateCharged: formData.dateCharged || null,
        TotalMoneyPaid: toNumber(formData.totalMoneyPaid) ?? 0,
        BuildingID: toInt(buildingId),
        ApartmentNumber: String(tenant.apartmentNumber ?? '').trim(),
        UserID: toInt(idOf(tenant)),
        UserName: tenant.fullName || '',
      });
      navigate('/app/electric-vehicle');
    } catch (err) {
      console.error('Error creating consumption:', err);
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = () => navigate('/app/electric-vehicle');

  // On mobile the message is at the top of the page, far from the save button
  const errorRef = useRef(null);
  useEffect(() => {
    if (error) errorRef.current?.scrollIntoView?.({ block: 'center' });
  }, [error]);

  // The subscription notice (SubscriptionToast) moves up, so the bottom bar does not cover its button
  useEffect(() => {
    document.documentElement.style.setProperty('--page-action-bar', '68px');
    return () => document.documentElement.style.removeProperty('--page-action-bar');
  }, []);

  const saveButton = (className) => (
    <Button data-edit type="submit" form={FORM_ID} icon={locked ? 'lock' : 'check'} loading={saving} loadingText="שומר רשומה..." disabled={locked || loadingReading} className={className}>
      שמור רשומה
    </Button>
  );
  const cancelButton = (className) => (
    <button type="button" className={`${btnOutline} ${className}`} onClick={handleCancel} disabled={saving}>ביטול</button>
  );

  const tenantHint = isLoadingUsers
    ? <span className="inline-flex items-center gap-gutter-xs" role="status"><Spinner size="sm" decorative />טוען דיירים...</span>
    : `${users.length === 0 ? 'אין דיירים עם עמדת טעינה' : `מוצגים רק דיירים עם עמדת טעינה (${users.length} מתוך ${tenantCount})`}. להוספת דייר לרשימה: מסך דיירים, עריכת הדייר, "עמדת טעינה" – כן.`;

  return (
    <EvFormShell
      title="הוספת צריכת חשמל"
      subtitle="קריאת מונה חודשית לעמדת טעינה וחישוב החיוב לדייר"
      icon="ev_station"
      onBack={handleCancel}
      error={error && <span ref={errorRef}>{error}</span>}
    >
      <form id={FORM_ID} onSubmit={handleSubmit} noValidate data-native-checks className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start pb-16 lg:pb-0">
        <div className="lg:col-span-7 xl:col-span-8 min-w-0 flex flex-col gap-gutter-lg">
          <Card icon="person" title="בחירת דייר ותאריך קריאה">
            <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3 gap-gutter-lg">
              <div className="md:col-span-2 lg:col-span-1 xl:col-span-2 min-w-0">
                <EvField label="בחר דייר" required hint={tenantHint}>
                  <SearchableSelect
                    value={tenant ? idOf(tenant) : ''}
                    onChange={handleTenantChange}
                    aria-label="בחר דייר"
                    required
                    requiredMessage="שדה חובה — יש לבחור דייר"
                    searchPlaceholder="חיפוש לפי שם, דירה או קומה..."
                    disabled={isLoadingUsers || saving}
                    className="w-full"
                    triggerClassName="min-h-[44px]"
                  >
                    <option value="">בחר דייר...</option>
                    {sortedUsers.map((user) => {
                      const opt = tenantOption(user, idOf(user));
                      return (
                        <option key={opt.value} value={opt.value} data-description={opt.description} data-keywords={opt.keywords} data-selected-label={opt.selectedLabel}>
                          {opt.label}
                        </option>
                      );
                    })}
                  </SearchableSelect>
                </EvField>
              </div>
              <EvField label="תאריך קריאה" required>
                <DatePicker name="date" value={formData.date} onChange={handleInputChange} required disabled={locked} aria-label="תאריך קריאה" inputClassName="min-h-[44px]" />
              </EvField>
            </div>

            {locked ? (
              <p className="m-0 p-gutter-md rounded-md bg-light-primary-soft text-light-on-primary-soft font-label text-label-lg flex items-center gap-gutter-sm">
                <Icon name="lock" className="text-[20px]" />
                יש לבחור דייר כדי לפתוח את שאר השדות
              </p>
            ) : (
              <div role="group" aria-label="פרטי הדייר" className="p-gutter-md rounded-md bg-light-surface-container-low border border-light-outline-variant grid grid-cols-2 md:grid-cols-3 gap-gutter-md">
                <Detail icon="apartment" label="מספר דירה">{tenant.apartmentNumber || 'לא הוגדר'}</Detail>
                <Detail icon="local_parking" label="מספר חניה">
                  {parkings.length === 1 && parkings[0]}
                  {parkings.length > 1 && (
                    <SearchableSelect name="parkingNumber" value={formData.parkingNumber} onChange={handleInputChange} aria-label="מספר חניה" searchable={false} size="sm" className="w-20">
                      {parkings.map((p) => <option key={p} value={p}>{p}</option>)}
                    </SearchableSelect>
                  )}
                  {parkings.length === 0 && (
                    <input type="number" min="0" step="1" name="parkingNumber" value={formData.parkingNumber} onChange={handleInputChange} required aria-label="מספר חניה" placeholder="יש להזין" className={`${evNumberInput} !w-28`} />
                  )}
                </Detail>
                <div className="col-span-2 md:col-span-1 min-w-0">
                  <Detail icon="call" label="טלפון ליצירת קשר">{phone ? <span dir="ltr">{phone}</span> : 'לא הוזן'}</Detail>
                </div>
              </div>
            )}
          </Card>

          <Card icon="bolt" title="קריאת מונה ותעריף" locked={locked}>
            <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3 gap-gutter-lg">
              <EvField label="מונה חודש קודם (kWh)" htmlFor="previousCounter" required hint={loadingReading ? <span role="status">טוען קריאה קודמת...</span> : readingHint || 'נטען אוטומטית לאחר בחירת דייר'}>
                <input id="previousCounter" type="number" inputMode="decimal" min="0" step="0.01" name="previousCounter" value={formData.previousCounter} onChange={handleInputChange} placeholder="0.00" required disabled={locked || loadingReading} className={`${evNumberInput} disabled:cursor-not-allowed`} />
              </EvField>
              <EvField label="מונה נוכחי (kWh)" htmlFor="counter" required hint="קריאת המונה החדשה">
                <input id="counter" type="number" inputMode="decimal" min="0" step="0.01" name="counter" value={formData.counter} onChange={handleInputChange} placeholder="0.00" required disabled={locked} className={`${evNumberInput} disabled:cursor-not-allowed`} />
              </EvField>
              <EvField label="מחיר לקוט״ש (₪)" htmlFor="powerConsumption" required hint="התעריף מהרשומה האחרונה בבניין">
                <input id="powerConsumption" type="number" inputMode="decimal" min="0" step="0.01" name="powerConsumption" value={formData.powerConsumption} onChange={handleInputChange} placeholder="0.58" required disabled={locked} className={`${evNumberInput} disabled:cursor-not-allowed`} />
              </EvField>
            </div>
            {charge.lowerReading && (
              <p className="m-0 p-gutter-md rounded-md bg-light-tertiary-container text-light-on-tertiary-container font-label text-label-lg">{LOWER_READING}</p>
            )}
          </Card>

          {/* Mobile: the result right under the reading */}
          <section aria-label="סיכום חיוב" className="lg:hidden rounded-md bg-light-primary-soft border border-light-primary/20 p-gutter-md grid grid-cols-3 gap-gutter-sm text-center">
            {[
              ['צריכה', `${quantity(charge.consumption)} kWh`, 'text-light-on-surface'],
              ['סה״כ לתשלום', money(charge.total), 'text-light-primary font-bold'],
              [balance.label, money(Math.abs(charge.balance)), balance.tone],
            ].map(([label, value, tone]) => (
              <div key={label} className="flex flex-col gap-[2px] min-w-0">
                <span className="font-label text-label-sm text-light-on-surface-variant">{label}</span>
                <span className={`font-mono text-mono-md tabular-nums break-words ${tone}`} dir="ltr">{value}</span>
              </div>
            ))}
          </section>

          <section className={`rounded-md border border-light-outline-variant overflow-hidden ${locked ? 'bg-light-surface-container-low' : 'bg-light-surface-container-lowest'}`}>
            <div className="hidden lg:block">
              <CardHeader icon="payments" title="תשלום בפועל (אופציונלי)" locked={locked} />
            </div>
            <button
              type="button"
              onClick={togglePayment}
              disabled={locked}
              aria-expanded={paymentOpen}
              aria-controls="ev-payment"
              className="lg:hidden w-full min-h-[52px] px-gutter-lg py-gutter-md border-0 bg-transparent flex items-center gap-gutter-sm text-right font-headline text-title-md text-light-on-surface disabled:cursor-not-allowed"
            >
              <Icon name="payments" className={locked ? 'text-light-outline' : 'text-light-primary'} />
              כבר בוצע תשלום?
              {locked ? <LockBadge /> : <Icon name="expand_more" className={`mr-auto transition-transform ${paymentOpen ? 'rotate-180' : ''}`} />}
            </button>
            <div id="ev-payment" ref={paymentRef} className={`p-gutter-lg grid-cols-1 sm:grid-cols-2 gap-gutter-lg lg:grid ${paymentOpen ? 'grid' : 'hidden'}`}>
              <EvField label="סכום ששולם (₪)" htmlFor="totalMoneyPaid" hint="סכום שכבר שולם">
                <input id="totalMoneyPaid" type="number" inputMode="decimal" min="0" step="0.01" name="totalMoneyPaid" value={formData.totalMoneyPaid} onChange={handleInputChange} placeholder="0.00" disabled={locked} className={`${evNumberInput} disabled:cursor-not-allowed`} />
              </EvField>
              <EvField label="תאריך חיוב" hint="תאריך החיוב בפועל">
                <DatePicker name="dateCharged" value={formData.dateCharged} onChange={handleInputChange} disabled={locked} aria-label="תאריך חיוב" inputClassName="min-h-[44px]" />
              </EvField>
            </div>
          </section>
        </div>

        <aside aria-label="סיכום חישוב וחיוב" className="hidden lg:flex lg:col-span-5 xl:col-span-4 sticky top-gutter-lg flex-col rounded-md bg-light-surface-container-lowest border border-light-outline-variant overflow-hidden">
          <CardHeader icon="receipt_long" title="סיכום חישוב וחיוב" />
          <div className="p-gutter-lg flex flex-col gap-gutter-lg">
            <dl className="m-0 flex flex-col gap-gutter-md">
              <SummaryRow label="מונה נוכחי" value={quantity(toNumber(formData.counter) ?? 0)} />
              <SummaryRow label="פחות מונה קודם" value={`− ${quantity(toNumber(formData.previousCounter) ?? 0)}`} />
              <SummaryRow label="סה״כ צריכה" value={`${quantity(charge.consumption)} kWh`} />
              <SummaryRow label="תעריף לקוט״ש" value={`₪${toNumber(formData.powerConsumption) ?? 0}`} />
            </dl>
            <div className="p-gutter-md rounded-md bg-light-primary text-light-on-primary flex items-center justify-between gap-gutter-md">
              <span className="font-label text-label-lg">סה״כ לתשלום</span>
              <span className="font-mono text-title-md font-bold tabular-nums" dir="ltr" data-testid="ev-total">{money(charge.total)}</span>
            </div>
            <div className="flex items-center justify-between gap-gutter-md">
              <span className="font-label text-label-lg text-light-on-surface">{balance.label}</span>
              <span className={`font-mono text-mono-md font-bold tabular-nums ${balance.tone}`} dir="ltr" data-testid="ev-balance">{money(Math.abs(charge.balance))}</span>
            </div>
            <div className="flex flex-col gap-gutter-sm">
              {saveButton('w-full')}
              {cancelButton('w-full')}
            </div>
          </div>
        </aside>
      </form>

      {/* Mobile: above the app's bottom navigation (h-16). In <body>, because the page's entry animation would move a fixed element */}
      {createPortal(
        <div dir="rtl" className="tw lg:hidden fixed inset-x-0 bottom-16 z-[890] px-gutter-lg py-gutter-md bg-light-surface-container-lowest border-t border-light-outline-variant shadow-[0_-4px_12px_rgba(15,23,42,0.08)] flex gap-gutter-sm font-body">
          {saveButton('flex-1 min-h-[44px]')}
          {cancelButton('min-h-[44px] min-w-[96px]')}
        </div>,
        document.body
      )}
    </EvFormShell>
  );
};

export default ElectricVehicleCreate;
