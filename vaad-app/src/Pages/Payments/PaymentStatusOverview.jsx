import React, { useState, useEffect } from 'react';
import { getListPaymentsByBuildingId } from '../../Fetch/fetchPayment';
import { getListApartmensByBuildingId } from '../../Fetch/fetchapartment';
import { getListUsers } from '../../Fetch/fetchUser';
import SearchableSelect from '../../components/ui/SearchableSelect';
import SkeletonLoader from '../../components/ui/SkeletonLoader';
import { toast } from '../../components/ui/feedback';
import { Button, Dialog, EmptyState, Icon } from '../../components/ui/kit';
import { useIsMdUp } from '../../components/ui/TablePage';

const headCell = 'sticky top-0 py-gutter-sm font-label text-label-md text-light-on-surface-variant border-b border-light-outline-variant';

const StatusIcon = ({ paid = false, announce = false }) => (
  <span className="inline-flex align-middle">
    <Icon name={paid ? 'check' : 'close'} className={paid ? 'text-light-on-positive-soft' : 'text-light-error'} />
    {announce && <span className="sr-only">{paid ? 'שולם' : 'לא שולם'}</span>}
  </span>
);

const Metric = ({ label, value }) => (
  <div className="min-w-0 px-gutter-sm sm:px-gutter-md py-gutter-sm rounded-md border border-light-outline-variant bg-light-surface-container-low flex flex-col justify-between gap-[2px]">
    <dt className="font-label text-label-md font-normal text-light-on-surface-variant">{label}</dt>
    <dd className="m-0 font-mono text-title-md tabular-nums text-light-on-surface text-right" dir="ltr">{value}</dd>
  </div>
);

const PaymentStatusOverview = ({ onClose, buildingId }) => {
  const [selectedYear, setSelectedYear] = useState(new Date().getFullYear());
  const [selectedApartment, setSelectedApartment] = useState('all');
  const [payments, setPayments] = useState([]);
  const [apartments, setApartments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [paymentMatrix, setPaymentMatrix] = useState({});
  const isMdUp = useIsMdUp();

  const months = [
    { num: 1, name: 'ינואר', short: 'ינו׳' },
    { num: 2, name: 'פברואר', short: 'פבר׳' },
    { num: 3, name: 'מרץ', short: 'מרץ' },
    { num: 4, name: 'אפריל', short: 'אפר׳' },
    { num: 5, name: 'מאי', short: 'מאי' },
    { num: 6, name: 'יוני', short: 'יוני' },
    { num: 7, name: 'יולי', short: 'יולי' },
    { num: 8, name: 'אוגוסט', short: 'אוג׳' },
    { num: 9, name: 'ספטמבר', short: 'ספט׳' },
    { num: 10, name: 'אוקטובר', short: 'אוק׳' },
    { num: 11, name: 'נובמבר', short: 'נוב׳' },
    { num: 12, name: 'דצמבר', short: 'דצמ׳' }
  ];

  // Generate year options (current year +/- 5 years)
  const currentYear = new Date().getFullYear();
  const currentMonth = new Date().getMonth() + 1; // JavaScript months are 0-based
  const yearOptions = [];
  for (let year = currentYear - 5; year <= currentYear + 5; year++) {
    yearOptions.push(year);
  }

  useEffect(() => {
    // Reset state when component opens
    setPaymentMatrix({});
    setApartments([]);
    setPayments([]);
    fetchData();
  }, [buildingId, selectedYear]);

  const fetchData = async () => {
    console.log('=== FETCHDATA CALLED ===', 'buildingId:', buildingId, 'selectedYear:', selectedYear);
    setLoading(true);
    try {
      // Try to fetch apartments first
      console.log('Fetching apartments for building:', buildingId);
      let apartmentList = [];
      
      try {
        console.log('BEFORE apartment API call');
        const apartmentData = await getListApartmensByBuildingId(buildingId);
        console.log('AFTER apartment API call - Raw apartment data:', apartmentData);
        
        // Check if apartmentData is nested
        let apartments = apartmentData;
        if (apartmentData && apartmentData.data) {
          apartments = apartmentData.data;
        } else if (apartmentData && apartmentData.result) {
          apartments = apartmentData.result;
        }
        
        if (apartments && apartments.length > 0) {
          apartmentList = apartments;
          console.log('SUCCESS: Found apartments directly:', apartmentList.length);
        } else {
          console.log('No apartments found in direct fetch, apartments:', apartments);
        }
      } catch (aptError) {
        console.log('ERROR: Could not fetch apartments, trying users instead:', aptError);
      }
      
      // If no apartments, try to get from users
      if (apartmentList.length === 0) {
        console.log('No apartments found, fetching users...');
        const userData = await getListUsers(buildingId);
        console.log('Raw user data:', userData);
        
        // Extract unique apartments from users
        const apartmentMap = {};
        if (userData && Array.isArray(userData)) {
          console.log('Sample user structure:', userData[0]);
          userData.forEach(user => {
            console.log('Processing user:', user);
            // Try multiple property names for apartment number
            const aptNum = user.apartmentNumber || 
                          user.ApartmentNumber || 
                          user.apartment_number ||
                          user.Apartment ||
                          user.apartment ||
                          user.ApartmentNum ||
                          user.apt ||
                          user.Apt;
            
            const aptId = user.apartmentId || 
                         user.ApartmentID || 
                         user.apartmentID ||
                         user.apartment_id ||
                         user.id ||
                         user.userId ||
                         user.UserID;
            
            console.log(`User apartment info: aptNum=${aptNum}, aptId=${aptId}`);
            
            if (aptNum && !apartmentMap[aptNum]) {
              apartmentMap[aptNum] = {
                apartmentNumber: aptNum,
                apartmentID: aptId || aptNum,
                tenantName: user.fullName || user.FullName || user.name || user.Name
              };
            }
          });
          apartmentList = Object.values(apartmentMap);
          console.log('Extracted apartments from users:', apartmentList);
        }
      }
      
      console.log('Final apartment list:', apartmentList);
      
      // Sort apartments by number
      const sortedApartments = (apartmentList || []).sort((a, b) => {
        const numA = parseInt(a.apartmentNumber || a.ApartmentNumber || 0);
        const numB = parseInt(b.apartmentNumber || b.ApartmentNumber || 0);
        return numA - numB;
      });
      console.log('Sorted apartments:', sortedApartments);
      setApartments(sortedApartments);

      // Fetch all payments
      console.log('Fetching payments for building:', buildingId);
      const paymentData = await getListPaymentsByBuildingId(buildingId);
      console.log('Raw payment data:', paymentData);
      
      // Check if paymentData is nested
      let payments = paymentData;
      if (paymentData && paymentData.data) {
        payments = paymentData.data;
      } else if (paymentData && paymentData.result) {
        payments = paymentData.result;
      }
      
      console.log('Processed payments:', payments);
      setPayments(payments || []);

      // Extract apartments from payments if no apartments were found
      if (!sortedApartments || sortedApartments.length === 0) {
        const apartmentSet = new Set();
        (payments || []).forEach(payment => {
          const aptNum = payment.apartmentNumber || payment.ApartmentNumber;
          if (aptNum) {
            apartmentSet.add(aptNum);
          }
        });
        
        const extractedApartments = Array.from(apartmentSet)
          .sort((a, b) => parseInt(a) - parseInt(b))
          .map(aptNum => ({
            apartmentNumber: aptNum,
            apartmentID: aptNum
          }));
        
        console.log('Extracted apartments from payments:', extractedApartments);
        setApartments(extractedApartments);
        processPaymentMatrix(extractedApartments, payments || []);
      } else {
        processPaymentMatrix(sortedApartments, payments || []);
      }
    } catch (error) {
      console.error('Error fetching data:', error);
      toast.error('שגיאה בטעינת נתונים', error.message);
    } finally {
      setLoading(false);
    }
  };

  const processPaymentMatrix = (apartmentList, paymentList) => {
    const matrix = {};

    // Extract all unique apartment numbers from both apartments and payments
    const apartmentSet = new Set();
    
    // Add apartments from apartment list
    apartmentList.forEach(apt => {
      const aptNum = apt.apartmentNumber || apt.ApartmentNumber || apt.number;
      if (aptNum) {
        apartmentSet.add(String(aptNum));
      }
    });
    
    // Add apartments from payments
    paymentList.forEach(payment => {
      const aptNum = payment.apartmentNumber || payment.ApartmentNumber;
      if (aptNum) {
        apartmentSet.add(String(aptNum));
      }
    });

    // Initialize matrix for all apartments
    Array.from(apartmentSet).forEach(aptNum => {
      matrix[aptNum] = {};
      // Initialize all months as unpaid
      for (let month = 1; month <= 12; month++) {
        matrix[aptNum][month] = false;
      }
    });

    // Mark paid months based on payments
    paymentList.forEach(payment => {
      console.log('Processing payment:', payment);
      
      // Try multiple date fields
      let paymentDate = null;
      const dateFields = [
        payment.date,
        payment.Date, 
        payment.paymentDate,
        payment.PaymentDate,
        payment.paymentDateTime,
        payment.PaymentDateTime,
        payment.createdAt,
        payment.CreatedAt
      ];
      
      for (const dateField of dateFields) {
        if (dateField) {
          const testDate = new Date(dateField);
          if (!isNaN(testDate.getTime())) {
            paymentDate = testDate;
            break;
          }
        }
      }
      
      if (!paymentDate) {
        console.log('Could not parse date for payment:', payment);
        return;
      }
      
      const paymentYear = paymentDate.getFullYear();
      const paymentMonth = payment.month || payment.Month || (paymentDate.getMonth() + 1);

      console.log(`Payment date parsed: Year=${paymentYear}, Month=${paymentMonth}, SelectedYear=${selectedYear}`);

      if (paymentYear === selectedYear) {
        // Get apartment number directly from payment
        const aptNum = String(payment.apartmentNumber || payment.ApartmentNumber);
        
        if (aptNum && matrix[aptNum]) {
          // Check payment type - be more flexible with the check
          const paymentType = payment.paymentType || payment.PaymentType || payment.Type || payment.type || '';
          const paymentTypeLower = paymentType.toLowerCase();
          
          console.log(`Payment type: "${paymentType}" for apartment ${aptNum}, month ${paymentMonth}`);
          
          // Accept various payment type variations
          if (paymentTypeLower.includes('ועד') || 
              paymentTypeLower.includes('vaad') || 
              paymentTypeLower === 'regular' ||
              paymentTypeLower === 'רגיל' ||
              paymentType === '' || // If no type specified, assume it's a valid payment
              !paymentType) { // Also accept if payment type is undefined/null
            matrix[aptNum][paymentMonth] = true;
            console.log(`Marked as paid: Apartment ${aptNum}, Month ${paymentMonth}`);
          }
        }
      }
    });

    console.log('Payment matrix for year', selectedYear, ':', matrix);
    setPaymentMatrix(matrix);
  };

  const getFilteredApartments = () => {
    console.log('getFilteredApartments called, apartments:', apartments);
    if (selectedApartment === 'all') {
      return apartments;
    }
    return apartments.filter(apt => {
      const aptNum = apt.number || apt.apartmentNumber || apt.ApartmentNumber;
      return aptNum === selectedApartment;
    });
  };

  const calculateStats = () => {
    const stats = {
      totalApartments: apartments.length,
      totalMonths: 12,
      totalExpected: apartments.length * 12,
      totalPaid: 0,
      byMonth: {}
    };

    // Initialize month stats
    months.forEach(month => {
      stats.byMonth[month.num] = { paid: 0, total: apartments.length };
    });

    // Count paid payments
    Object.keys(paymentMatrix).forEach(aptNum => {
      months.forEach(month => {
        if (paymentMatrix[aptNum][month.num]) {
          stats.totalPaid++;
          stats.byMonth[month.num].paid++;
        }
      });
    });

    stats.percentage = stats.totalExpected > 0 
      ? Math.round((stats.totalPaid / stats.totalExpected) * 100) 
      : 0;

    return stats;
  };

  const stats = calculateStats();

  const aptNumOf = (apt) => apt.number || apt.apartmentNumber || apt.ApartmentNumber;
  const rows = getFilteredApartments().map((apartment, index) => ({
    key: apartment.apartmentID || apartment.ApartmentID || apartment.apartmentId || `apt-${index}`,
    number: aptNumOf(apartment),
    tenantName: apartment.tenantName,
    paid: paymentMatrix[aptNumOf(apartment)] || {},
  }));
  const isCurrent = (month) => selectedYear === currentYear && month.num === currentMonth;

  return (
    <Dialog
      title="סקירת תשלומי ועד בית"
      subtitle={<>שנת <span className="font-mono tabular-nums">{selectedYear}</span></>}
      icon="calendar_month"
      onClose={onClose}
      size="sm:max-w-6xl"
      bodyClassName="flex flex-col"
      footer={
        <div className="w-full flex flex-col sm:flex-row sm:items-center sm:justify-between gap-gutter-md">
          <div className="flex items-center justify-center gap-gutter-lg font-label text-label-md text-light-on-surface-variant">
            <span className="inline-flex items-center gap-gutter-xs"><StatusIcon paid /> שולם</span>
            <span className="inline-flex items-center gap-gutter-xs"><StatusIcon /> לא שולם</span>
          </div>
          <Button variant="outline" className="w-full sm:w-auto sm:min-w-[112px]" onClick={onClose}>סגור</Button>
        </div>
      }
    >
      <div className="shrink-0 p-gutter-lg flex flex-col lg:flex-row lg:items-end lg:justify-between gap-gutter-md border-b border-light-outline-variant">
        <div className="grid grid-cols-2 sm:flex gap-gutter-md">
          <div className="flex flex-col gap-gutter-xs">
            <span className="font-label text-label-md text-light-on-surface-variant">שנה</span>
            <SearchableSelect
              value={selectedYear}
              onChange={(e) => setSelectedYear(parseInt(e.target.value))}
              aria-label="שנה"
              className="w-full sm:w-[120px]"
              mono
              searchPlaceholder="חיפוש שנה..."
            >
              {yearOptions.map(year => (
                <option key={year} value={year}>{year}</option>
              ))}
            </SearchableSelect>
          </div>
          <div className="flex flex-col gap-gutter-xs">
            <span className="font-label text-label-md text-light-on-surface-variant">דירה</span>
            <SearchableSelect
              value={selectedApartment}
              onChange={(e) => setSelectedApartment(e.target.value)}
              aria-label="סינון דירה"
              className="w-full sm:w-[180px]"
              searchPlaceholder="חיפוש דירה..."
            >
              <option value="all">כל הדירות</option>
              {apartments.map((apt, index) => (
                <option key={apt.apartmentID || apt.ApartmentID || apt.apartmentId || `select-apt-${index}`} value={aptNumOf(apt)}>
                  דירה {aptNumOf(apt)}
                </option>
              ))}
            </SearchableSelect>
          </div>
        </div>

        <dl className="grid grid-cols-3 gap-gutter-sm lg:w-[480px]">
          <Metric label="סה״כ דירות" value={stats.totalApartments} />
          <Metric label="תשלומים שבוצעו" value={`${stats.totalPaid} / ${stats.totalExpected}`} />
          <Metric label="אחוז גבייה" value={`${stats.percentage}%`} />
        </dl>
      </div>

      {loading ? (
        <div className="p-gutter-lg"><SkeletonLoader bare label="טוען נתוני תשלומים..." variant="table" columns={isMdUp ? 7 : 3} rows={6} /></div>
      ) : apartments.length === 0 ? (
        <EmptyState icon="apartment" text="לא נמצאו דירות לבניין זה" />
      ) : isMdUp ? (
        <div className="min-h-0 overflow-auto scroll-thin">
          <table className="w-full min-w-[860px] table-fixed border-separate border-spacing-0 text-right">
            <colgroup>
              <col className="w-[150px]" />
              {months.map((month) => <col key={month.num} />)}
            </colgroup>
            <thead>
              <tr>
                <th scope="col" className={`${headCell} right-0 z-20 text-right px-gutter-lg bg-light-surface-container-low`}>דירה</th>
                {months.map((month) => (
                  <th key={month.num} scope="col" aria-current={isCurrent(month) ? 'date' : undefined} className={`${headCell} z-10 text-center ${isCurrent(month) ? 'bg-light-primary-soft text-light-on-primary-soft' : 'bg-light-surface-container-low'}`}>
                    <span className="block">{month.name}</span>
                    <span className="block font-mono text-mono-md tabular-nums font-normal" dir="ltr">
                      {stats.byMonth[month.num].paid}/{stats.byMonth[month.num].total}
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.key} className="group">
                  <th scope="row" className="sticky right-0 z-[5] px-gutter-lg py-gutter-sm bg-light-surface-container-lowest group-hover:bg-light-surface-container-low border-b border-light-outline-variant text-right font-normal">
                    <span className="block font-mono text-label-lg tabular-nums text-light-on-surface">{row.number}</span>
                    {row.tenantName && <span className="block truncate font-label text-label-md font-normal text-light-on-surface-variant" title={row.tenantName}>{row.tenantName}</span>}
                  </th>
                  {months.map((month) => (
                    <td key={month.num} className={`py-gutter-sm align-middle text-center border-b border-light-outline-variant ${isCurrent(month) ? 'bg-light-primary-soft/50' : 'group-hover:bg-light-surface-container-low'}`}>
                      <StatusIcon paid={!!row.paid[month.num]} announce />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <ul className="p-gutter-lg flex flex-col gap-gutter-md bg-light-background">
          {rows.map((row) => (
            <li key={row.key} className="p-gutter-md rounded-lg border border-light-outline-variant bg-light-surface-container-lowest flex flex-col gap-gutter-md">
              <div className="flex items-center justify-between gap-gutter-sm">
                <div className="min-w-0">
                  <h4 className="font-title text-title-md text-light-on-surface">דירה <span className="font-mono tabular-nums">{row.number}</span></h4>
                  {row.tenantName && <p className="truncate font-body text-body-md text-light-on-surface-variant">{row.tenantName}</p>}
                </div>
                <span className="shrink-0 font-mono text-mono-md tabular-nums text-light-on-surface-variant" dir="ltr">
                  {months.filter((month) => row.paid[month.num]).length}/12
                </span>
              </div>
              <ul className="grid grid-cols-6 gap-gutter-xs">
                {months.map((month) => (
                  <li key={month.num} className={`py-gutter-xs rounded flex flex-col items-center gap-[2px] ${isCurrent(month) ? 'bg-light-primary-soft' : 'bg-light-surface-container-low'}`}>
                    <span className="font-label text-label-sm text-light-on-surface-variant">{month.short}</span>
                    <StatusIcon paid={!!row.paid[month.num]} announce />
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  );
};

export default PaymentStatusOverview;