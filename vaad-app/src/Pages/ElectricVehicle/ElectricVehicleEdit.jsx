import React, { useState, useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  getConsumptionById,
  updateConsumption,
  getConsumptionsByBuildingId
} from '../../Fetch/fetchElectricVehicleConsumption';
import DatePicker from '../../components/ui/DatePicker';
import { Spinner } from '../../components/ui/kit';
import { EvFormShell, EvSection, EvField, EvCalculation, EvBalance, EvActions, evInput, evNumberInput, evReadOnly } from './EvFormParts';

const ElectricVehicleEdit = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [formData, setFormData] = useState({
    date: '',
    counter: '',
    previousCounter: '', // מונה חודש קודם
    powerConsumption: '',
    parkingNumber: '',
    phoneNumber: '',
    totalPowerConsumptionPerMonth: '',
    totalMoneyNeedPay: 0,
    dateCharged: null,
    totalMoneyPaid: 0,
    apartmentNumber: '',
    userID: '',
    userName: ''
  });

  // טעינת הנתונים הקיימים
  useEffect(() => {
    fetchConsumption();
  }, [id]);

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

  const fetchConsumption = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await getConsumptionById(id);

      // חישוב המונה הקודם מהרשומה הנוכחית
      const previousCounter = data.counter - data.totalPowerConsumptionPerMonth;

      setFormData({
        date: data.date.split('T')[0],
        counter: data.counter,
        previousCounter: previousCounter,
        powerConsumption: data.powerConsumption,
        parkingNumber: data.parkingNumber,
        phoneNumber: data.phoneNumber,
        totalPowerConsumptionPerMonth: data.totalPowerConsumptionPerMonth,
        totalMoneyNeedPay: data.totalMoneyNeedPay,
        dateCharged: data.dateCharged ? data.dateCharged.split('T')[0] : null,
        totalMoneyPaid: data.totalMoneyPaid,
        apartmentNumber: data.apartmentNumber,
        userID: data.userID,
        userName: data.userName,
        buildingID: data.buildingID
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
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
    setLoading(true);
    setError(null);

    try {
      // המרת הערכים למספרים
      const dataToSubmit = {
        ...formData,
        counter: parseFloat(formData.counter),
        powerConsumption: parseFloat(formData.powerConsumption),
        parkingNumber: parseInt(formData.parkingNumber),
        totalPowerConsumptionPerMonth: parseFloat(formData.totalPowerConsumptionPerMonth),
        totalMoneyNeedPay: parseFloat(formData.totalMoneyNeedPay),
        totalMoneyPaid: parseFloat(formData.totalMoneyPaid),
        apartmentNumber: parseInt(formData.apartmentNumber),
        userID: parseInt(formData.userID)
      };

      await updateConsumption(id, dataToSubmit);
      navigate('/app/electric-vehicle');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleCancel = () => {
    navigate('/app/electric-vehicle');
  };

  if (loading && !formData.parkingNumber) {
    return (
      <div className="tw flex flex-col items-center justify-center gap-gutter-md py-section rounded-md border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface-variant" dir="rtl" role="status">
        <Spinner />
        <p className="font-label text-label-lg">טוען נתונים...</p>
      </div>
    );
  }

  return (
    <EvFormShell
      title="עריכת רשומת צריכת חשמל"
      subtitle={formData.userName ? `${formData.userName} • דירה ${formData.apartmentNumber} • חניה ${formData.parkingNumber}` : undefined}
      icon="edit_note"
      onBack={handleCancel}
      error={error}
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-gutter-lg">
        <EvSection icon="local_parking" title="פרטי רכב">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-lg">
            <EvField label="תאריך" required>
              <DatePicker name="date" value={formData.date} onChange={handleInputChange} required aria-label="תאריך" inputClassName="min-h-[44px]" />
            </EvField>
            <EvField label="מספר חניה" htmlFor="parkingNumber" required>
              <input id="parkingNumber" type="number" name="parkingNumber" value={formData.parkingNumber} onChange={handleInputChange} placeholder="1" required className={evNumberInput} />
            </EvField>
          </div>
        </EvSection>

        <EvSection icon="person" title="פרטי דייר">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-lg">
            <EvField label="מספר דירה" htmlFor="apartmentNumber" required>
              <input id="apartmentNumber" type="number" name="apartmentNumber" value={formData.apartmentNumber} onChange={handleInputChange} placeholder="1" required className={evNumberInput} />
            </EvField>
            <EvField label="שם" htmlFor="userName" required>
              <input id="userName" type="text" name="userName" value={formData.userName} onChange={handleInputChange} placeholder="שם מלא" required className={evInput} />
            </EvField>
            <EvField label="טלפון" htmlFor="phoneNumber" required>
              <input id="phoneNumber" type="tel" name="phoneNumber" value={formData.phoneNumber} onChange={handleInputChange} placeholder="050-1234567" required dir="ltr" className={`${evNumberInput} text-right`} />
            </EvField>
            <EvField label="מזהה משתמש" htmlFor="userID" required>
              <input id="userID" type="number" name="userID" value={formData.userID} onChange={handleInputChange} placeholder="1" required className={evNumberInput} />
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
            <EvField label="סכום ששולם (₪)" htmlFor="totalMoneyPaid" hint="סכום שכבר שולם">
              <input id="totalMoneyPaid" type="number" step="0.01" name="totalMoneyPaid" value={formData.totalMoneyPaid} onChange={handleInputChange} placeholder="0.00" className={evNumberInput} />
            </EvField>
            <EvField label="תאריך חיוב" hint="תאריך החיוב בפועל">
              <DatePicker name="dateCharged" value={formData.dateCharged || ''} onChange={handleInputChange} aria-label="תאריך חיוב" inputClassName="min-h-[44px]" />
            </EvField>
            <div className="md:pb-[22px]">
              <EvBalance needPay={formData.totalMoneyNeedPay} paid={formData.totalMoneyPaid} />
            </div>
          </div>
        </EvSection>

        <EvActions loading={loading} submitLabel="עדכן רשומה" onCancel={handleCancel} />
      </form>
    </EvFormShell>
  );
};

export default ElectricVehicleEdit;
