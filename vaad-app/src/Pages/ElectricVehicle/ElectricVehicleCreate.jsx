import { authStorage } from '../../utils/authStorage';
import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { createConsumption, getConsumptionsByBuildingId } from '../../Fetch/fetchElectricVehicleConsumption';
import { getListUsers } from '../../Fetch/fetchUser';
import DatePicker from '../../components/ui/DatePicker';
import SearchableSelect from '../../components/ui/SearchableSelect';
import Spinner from '../../components/ui/Spinner';
import { tenantOption } from '../../utils/tenantOption';
import { validateFields, toInt, toNumber, MAX_AMOUNT } from '../../utils/formValidation';
import { EvFormShell, EvSection, EvField, EvCalculation, EvBalance, EvActions, evInput, evNumberInput, evReadOnly } from './EvFormParts';

// Today as yyyy-mm-dd in local time (toISOString gives yesterday's date before 03:00 in Israel)
const todayLocal = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const ElectricVehicleCreate = () => {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [buildingId, setBuildingId] = useState(null);
  const [users, setUsers] = useState([]);
  const [isLoadingUsers, setIsLoadingUsers] = useState(false);
  const [selectedTenant, setSelectedTenant] = useState(null);
  const [formData, setFormData] = useState({
    date: todayLocal(),
    counter: '',
    previousCounter: '', // מונה חודש קודם - יטען אוטומטית
    powerConsumption: '', // יטען מהשורה האחרונה או 0
    parkingNumber: '',
    phoneNumber: '',
    totalPowerConsumptionPerMonth: '', // כמות הקילוואט שצרכו
    totalMoneyNeedPay: 0, // יחושב אוטומטית
    dateCharged: null,
    totalMoneyPaid: 0,
    apartmentNumber: '',
    userID: '',
    userName: '',
    buildingID: null
  });

  // Get buildingId from localStorage and fetch users
  useEffect(() => {
    const user = JSON.parse(authStorage.getItem('user'));
    if (user && user.buildingId) {
      setBuildingId(user.buildingId);
      setFormData(prev => ({
        ...prev,
        buildingID: user.buildingId
      }));
      fetchUsers(user.buildingId);
    } else {
      setError('לא נמצא מזהה בניין. אנא התחבר מחדש.');
    }
  }, []);

  // Fetch users for the building - filter only users with charging station
  const fetchUsers = async (bldgId) => {
    setIsLoadingUsers(true);
    try {
      const data = await getListUsers(bldgId);
      // Filter only users who have charging station = true
      const usersWithChargingStation = data.filter(user => user.chargingStation === true);
      setUsers(usersWithChargingStation);
    } catch (err) {
      console.error('Error fetching users:', err);
    } finally {
      setIsLoadingUsers(false);
    }
  };

  // Fetch last PowerConsumption value for this building
  useEffect(() => {
    const fetchLastPrice = async () => {
      if (!buildingId) return;

      try {
        const data = await getConsumptionsByBuildingId(buildingId);
        if (data && data.length > 0) {
          // Get the last record's PowerConsumption (data is already ordered by date descending from API)
          const lastRecord = data[0];
          setFormData(prev => ({
            ...prev,
            powerConsumption: lastRecord.powerConsumption.toString()
          }));
        } else {
          // No records exist, set to 0
          setFormData(prev => ({
            ...prev,
            powerConsumption: '0'
          }));
        }
      } catch (err) {
        // If error, default to 0
        setFormData(prev => ({
          ...prev,
          powerConsumption: '0'
        }));
      }
    };

    fetchLastPrice();
  }, [buildingId]);

  // חישוב אוטומטי של totalMoneyNeedPay - (מונה נוכחי - מונה קודם) × מחיר לקילוואט
  useEffect(() => {
    const counter = parseFloat(formData.counter) || 0;
    const previousCounter = parseFloat(formData.previousCounter);
    const powerConsumption = parseFloat(formData.powerConsumption) || 0;

    // אם אין מונה קודם (ריק או 0), נקח רק את המונה הנוכחי
    let consumption;
    if (!previousCounter || previousCounter === '' || previousCounter === 0) {
      consumption = counter;
    } else {
      // אם יש מונה קודם, נחשב: מונה נוכחי - מונה קודם
      consumption = counter - parseFloat(previousCounter);
    }

    const calculatedAmount = consumption * powerConsumption;

    setFormData(prev => ({
      ...prev,
      totalPowerConsumptionPerMonth: consumption,
      totalMoneyNeedPay: calculatedAmount
    }));
  }, [formData.counter, formData.previousCounter, formData.powerConsumption]);

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: value
    }));
  };

  // Tenants sorted by apartment number (search is handled by SearchableSelect)
  const sortedUsers = [...users].sort((a, b) => {
    const apartmentA = parseInt(a.apartmentNumber) || 0;
    const apartmentB = parseInt(b.apartmentNumber) || 0;
    return apartmentA - apartmentB;
  });

  const handleTenantSelection = async (tenant) => {
    setSelectedTenant(tenant);
    setFormData(prev => ({
      ...prev,
      apartmentNumber: tenant.apartmentNumber || '',
      userName: tenant.fullName || '',
      phoneNumber: tenant.phone || '',
      userID: tenant.userID || tenant.userId || tenant.id || '',
      parkingNumber: String(tenant.parkingNumber ?? '')
    }));

    // טעינת המונה האחרון של המשתמש הזה
    try {
      const data = await getConsumptionsByBuildingId(buildingId);
      // סינון רשומות של המשתמש הנוכחי בלבד
      const userConsumptions = data.filter(c =>
        c.userID === (tenant.userID || tenant.userId || tenant.id)
      );

      if (userConsumptions && userConsumptions.length > 0) {
        // לקחת את הרשומה האחרונה (המונה האחרון)
        const lastConsumption = userConsumptions[0];
        setFormData(prev => ({
          ...prev,
          previousCounter: lastConsumption.counter.toString()
        }));
      } else {
        // אם אין רשומות קודמות, המונה הקודם הוא 0
        setFormData(prev => ({
          ...prev,
          previousCounter: '0'
        }));
      }
    } catch (err) {
      console.error('Error loading previous counter:', err);
      setFormData(prev => ({
        ...prev,
        previousCounter: '0'
      }));
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      // בדיקה שיש buildingId
      if (!buildingId) {
        setError('לא נמצא מזהה בניין. אנא התחבר מחדש.');
        return;
      }

      if (!toInt(formData.userID)) {
        setError('יש לבחור דייר');
        return;
      }

      // For parkingNumber: if it contains comma, take first number
      const parkingNumberValue = String(formData.parkingNumber ?? '').split(',')[0].trim();
      const { isValid, firstError } = validateFields({ ...formData, parkingNumber: parkingNumberValue }, {
        parkingNumber: { label: 'מספר חניה', type: 'int', required: true, min: 0 },
        date: { label: 'תאריך', type: 'date', required: true },
        previousCounter: { label: 'מונה חודש קודם', type: 'number' },
        counter: { label: 'מונה נוכחי', type: 'number', required: true, min: 0 },
        powerConsumption: { label: 'מחיר לקוט״ש', type: 'number', required: true, min: 0, max: MAX_AMOUNT },
        totalMoneyPaid: { label: 'סכום ששולם', type: 'number', max: MAX_AMOUNT },
        dateCharged: { label: 'תאריך חיוב', type: 'date' },
      });
      if (!isValid) {
        setError(firstError);
        return;
      }
      // A lower reading gives a negative charge, which the server refuses
      if (formData.totalMoneyNeedPay < 0) {
        setError('המונה הנוכחי נמוך מהמונה של החודש הקודם. אם המונה הוחלף, יש להזין 0 במונה חודש קודם.');
        return;
      }

      // המרת הערכים למספרים והמרה לפורמט PascalCase
      const dataToSubmit = {
        Date: formData.date,
        Counter: toNumber(formData.counter),
        PowerConsumption: toNumber(formData.powerConsumption),
        ParkingNumber: toInt(parkingNumberValue),
        PhoneNumber: formData.phoneNumber || '',
        TotalPowerConsumptionPerMonth: parseFloat(formData.totalPowerConsumptionPerMonth) || 0,
        TotalMoneyNeedPay: parseFloat(formData.totalMoneyNeedPay) || 0,
        DateCharged: formData.dateCharged && formData.dateCharged !== '' ? formData.dateCharged : null,
        TotalMoneyPaid: toNumber(formData.totalMoneyPaid) ?? 0,
        BuildingID: toInt(buildingId),
        ApartmentNumber: String(formData.apartmentNumber ?? '').trim(),
        UserID: toInt(formData.userID),
        UserName: formData.userName || ''
      };

      console.log('Data to submit:', dataToSubmit);
      await createConsumption(dataToSubmit);
      navigate('/app/electric-vehicle');
    } catch (err) {
      console.error('Error creating consumption:', err);
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleCancel = () => {
    navigate('/app/electric-vehicle');
  };

  return (
    <EvFormShell
      title="הוספת צריכת חשמל"
      subtitle="קריאת מונה חודשית לעמדת טעינה וחישוב החיוב לדייר"
      icon="ev_station"
      onBack={handleCancel}
      error={error}
    >
      <form onSubmit={handleSubmit} noValidate data-native-checks className="flex flex-col gap-gutter-lg">
        <EvSection icon="person" title="פרטים כלליים">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-lg">
            <div className="md:col-span-2">
              <EvField label="בחר דייר" required hint={isLoadingUsers ? <span className="inline-flex items-center gap-gutter-xs" role="status"><Spinner size="sm" decorative />טוען דיירים...</span> : (users.length === 0 ? 'אין דיירים עם עמדת טעינה' : 'מוצגים רק דיירים עם עמדת טעינה')}>
                <SearchableSelect
                  value={selectedTenant ? String(selectedTenant.userID || selectedTenant.userId || selectedTenant.id) : ''}
                  onChange={(e) => {
                    const tenant = sortedUsers.find(u => String(u.userID || u.userId || u.id) === String(e.target.value));
                    if (tenant) handleTenantSelection(tenant);
                  }}
                  aria-label="בחר דייר"
                  required
                  requiredMessage="שדה חובה — יש לבחור דייר"
                  searchPlaceholder="חיפוש לפי שם, דירה או קומה..."
                  disabled={isLoadingUsers}
                  className="w-full"
                  triggerClassName="min-h-[44px]"
                >
                  <option value="">בחר דייר...</option>
                  {sortedUsers.map(user => {
                    const opt = tenantOption(user, user.userID || user.userId || user.id);
                    return (
                      <option key={opt.value} value={opt.value} data-description={opt.description} data-keywords={opt.keywords} data-selected-label={opt.selectedLabel}>
                        {opt.label}
                      </option>
                    );
                  })}
                </SearchableSelect>
              </EvField>
            </div>

            <EvField label="מספר דירה" htmlFor="apartmentNumber" required>
              <input id="apartmentNumber" type="text" name="apartmentNumber" value={formData.apartmentNumber} readOnly required className={`${evNumberInput} ${evReadOnly}`} />
            </EvField>
            <EvField label="שם" htmlFor="userName" required>
              <input id="userName" type="text" name="userName" value={formData.userName} readOnly required className={`${evInput} ${evReadOnly}`} />
            </EvField>
            <EvField label="טלפון" htmlFor="phoneNumber" required>
              <input id="phoneNumber" type="tel" name="phoneNumber" value={formData.phoneNumber} readOnly required dir="ltr" className={`${evNumberInput} ${evReadOnly} text-right`} />
            </EvField>
            <EvField
              label="מספר חניה"
              htmlFor="parkingNumber"
              required
              hint={formData.parkingNumber && formData.parkingNumber.includes(',') ? 'נמצאו מספר חניות - ניתן לערוך ולהשאיר רק את החניה הרלוונטית' : undefined}
            >
              <input id="parkingNumber" type="text" name="parkingNumber" value={formData.parkingNumber} onChange={handleInputChange} placeholder="1" required className={evNumberInput} />
            </EvField>
            <EvField label="תאריך" required>
              <DatePicker name="date" value={formData.date} onChange={handleInputChange} required aria-label="תאריך" inputClassName="min-h-[44px]" />
            </EvField>
          </div>
        </EvSection>

        <EvSection icon="bolt" title="צריכת חשמל וחיוב">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-lg">
            <EvField label="מונה חודש קודם (kWh)" htmlFor="previousCounter" hint="קריאת המונה מהחודש הקודם">
              <input id="previousCounter" type="number" step="0.01" name="previousCounter" value={formData.previousCounter} onChange={handleInputChange} placeholder="0.00" className={`${evNumberInput} bg-light-surface-container-low`} />
            </EvField>
            <EvField label="מונה נוכחי (kWh)" htmlFor="counter" required hint="קריאת המונה החדשה">
              <input id="counter" type="number" step="0.01" name="counter" value={formData.counter} onChange={handleInputChange} placeholder="0.00" required className={evNumberInput} />
            </EvField>
            <EvField label="מחיר לקוט״ש (₪)" htmlFor="powerConsumption" required hint="התעריף הנוכחי של חברת החשמל">
              <input id="powerConsumption" type="number" step="0.01" name="powerConsumption" value={formData.powerConsumption} onChange={handleInputChange} placeholder="0.58" required className={evNumberInput} />
            </EvField>
            <EvField label='סה"כ צריכה (kWh)' htmlFor="totalPowerConsumptionPerMonth" hint="מונה נוכחי − מונה קודם">
              <input id="totalPowerConsumptionPerMonth" type="number" step="0.01" name="totalPowerConsumptionPerMonth" value={formData.totalPowerConsumptionPerMonth} readOnly placeholder="0.00" className={`${evNumberInput} ${evReadOnly}`} />
            </EvField>
          </div>

          <EvCalculation
            counter={formData.counter}
            previousCounter={formData.previousCounter}
            consumption={formData.totalPowerConsumptionPerMonth}
            price={formData.powerConsumption}
            total={formData.totalMoneyNeedPay}
          />

          <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-lg items-end">
            <EvField label="סכום ששולם (₪)" htmlFor="totalMoneyPaid" hint="סכום שכבר שולם (אופציונלי)">
              <input id="totalMoneyPaid" type="number" step="0.01" name="totalMoneyPaid" value={formData.totalMoneyPaid} onChange={handleInputChange} placeholder="0.00" className={evNumberInput} />
            </EvField>
            <EvField label="תאריך חיוב" hint="תאריך החיוב בפועל (אופציונלי)">
              <DatePicker name="dateCharged" value={formData.dateCharged || ''} onChange={handleInputChange} aria-label="תאריך חיוב" inputClassName="min-h-[44px]" />
            </EvField>
            <div className="md:pb-[22px]">
              <EvBalance needPay={formData.totalMoneyNeedPay} paid={formData.totalMoneyPaid} />
            </div>
          </div>
        </EvSection>

        <EvActions loading={loading} submitLabel="שמור רשומה" loadingText="שומר רשומה..." onCancel={handleCancel} />
      </form>
    </EvFormShell>
  );
};

export default ElectricVehicleCreate;
