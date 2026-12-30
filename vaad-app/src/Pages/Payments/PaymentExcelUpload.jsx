import React, { useCallback, useEffect, useState } from 'react';
import { createPaymentsFromExcel, getUsersForExcelUpload } from '../../Fetch/fetchPayment';
import ImportDialog, { Ltr } from '../../components/ui/ImportDialog';
import { useSpreadsheetImport, downloadCsv } from '../../components/ui/useSpreadsheetImport';
import { toast } from '../../components/ui/feedback';
import { toInt, toNumber, MAX_AMOUNT } from '../../utils/formValidation';

/** Amount cell -> number ('1,500', '₪350.50', '350 ש"ח'); null when it is not a clear number (never a partial one). */
export const parseExcelAmount = (value) => {
  const text = String(value ?? '').replace(/[\s₪\u200e\u200f]|ש["״']{0,2}ח|ILS|NIS/gi, '');
  if (text.includes(',') && !/^[+-]?\d{1,3}(,\d{3})+(\.\d+)?$/.test(text)) return null;
  return toNumber(text.replace(/,/g, ''));
};

/** Date cell -> 'yyyy-mm-ddT12:00:00' (no time zone, so the day never shifts); null when it is not a real date.
 *  Accepts an Excel serial number, yyyy-mm-dd, dd/mm/yyyy (also with - or .), mm/yyyy, and dates with a month name. */
export const parseExcelDate = (value) => {
  const text = String(value ?? '').trim();
  let y; let m; let d;
  let match;
  if (/^\d{5}(\.\d+)?$/.test(text)) {
    const date = new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(text)) * 86400000);
    [y, m, d] = [date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate()];
  } else if ((match = text.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T\s].*)?$/))) {
    [y, m, d] = match.slice(1).map(Number);
  } else if ((match = text.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})(?:\s.*)?$/))) {
    [d, m, y] = match.slice(1).map(Number);
    if (y < 100) y += 2000;
  } else if ((match = text.match(/^(\d{1,2})[-/.](\d{4})$/))) {
    [m, y] = match.slice(1).map(Number);
    d = 1;
  } else if (/[a-z]{3}/i.test(text) && /\d{4}/.test(text)) {
    const date = new Date(text);
    [y, m, d] = [date.getFullYear(), date.getMonth() + 1, date.getDate()];
  }
  const check = new Date(y, m - 1, d);
  if (!(y >= 1900 && y <= 2100) || check.getMonth() !== m - 1 || check.getDate() !== d) return null;
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}T12:00:00`;
};

const todayNoon = () => {
  const now = new Date();
  return parseExcelDate(`${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`);
};

// Import fields' read(): what is saved for the text of a cell (see ImportDialog)
export const readAmount = (text) => {
  const value = parseExcelAmount(text);
  if (!(value > 0 && value <= MAX_AMOUNT)) return { error: `סכום לא תקין: "${text}"` };
  return { value, shown: `₪${value.toLocaleString('he-IL')}` };
};
export const readDate = (text) => {
  const value = parseExcelDate(text);
  return value ? { value, shown: value.slice(0, 10).split('-').reverse().join('/') } : { error: `תאריך לא תקין: "${text}"` };
};

const readPaymentMethod = (text) => {
  const method = text.toLowerCase().replace(/[׳’`]/g, "'"); // צ׳ק = צ'ק
  const has = (...words) => words.some((word) => method.includes(word));
  if (has('cash', 'מזומן')) return { value: 'מזומן' };
  if (has('check', "צ'ק", 'צק')) return { value: "צ'ק" };
  if (has('bank', 'העברה', 'בנקאית')) return { value: 'העברה בנקאית' };
  if (has('credit', 'אשראי')) return { value: 'Credit Card', shown: 'אשראי' };
  return { value: 'מזומן' };
};

const FIELDS = [
  { key: 'tenantName', label: 'שם דייר', hint: 'כפי שהוא רשום במערכת', aliases: ['שם מלא', '=שם', 'דייר', 'משלם', 'שם המשלם', 'full name', 'tenant name', 'tenant', '=name'] },
  { key: 'apartmentNumber', label: 'מספר דירה', hint: 'די בשם או בדירה. שניהם יחד מדויקים יותר', aliases: ['דירה', "מס' דירה", 'apartment', 'apartment number', 'apt', 'unit'] },
  { key: 'paymentType', label: 'סוג תשלום', required: true, hint: 'ועד בית, תיקונים או אחר', aliases: ['סוג', 'עבור', 'payment type', '=type'] },
  { key: 'amount', label: 'סכום', required: true, hint: 'בשקלים, גדול מאפס', read: readAmount, aliases: ['סכום ששולם', 'שולם', 'amount', 'sum', 'total'] },
  { key: 'paymentDate', label: 'תאריך תשלום', emptyText: 'היום', hint: 'לדוגמה 31/01/2026', read: readDate, aliases: ['תאריך', 'payment date', 'date'] },
  { key: 'paymentMethod', label: 'אמצעי תשלום', emptyText: 'מזומן', emptyValue: 'מזומן', hint: "מזומן, צ'ק, העברה בנקאית או אשראי", read: readPaymentMethod, aliases: ['אופן תשלום', 'צורת תשלום', 'שיטת תשלום', 'payment method', 'method'] },
  { key: 'description', label: 'תיאור', aliases: ['הערות', 'הערה', 'פירוט', 'description', 'notes', 'details'] },
];
const ONE_OF = ['tenantName', 'apartmentNumber'];

const tenantLabel = ({ tenantName, apartmentNumber }) => {
  if (tenantName) return apartmentNumber ? `${tenantName} (דירה ${apartmentNumber})` : tenantName;
  return apartmentNumber ? `דירה ${apartmentNumber}` : 'לא צוין';
};

// By name and apartment together first, then the name alone, then the apartment alone
const findUserId = (users, { tenantName, apartmentNumber }) => {
  const nameMatch = (u) => u.fullName === tenantName;
  const apartmentMatch = (u) => [u.apartmentNumber, u.number].some((n) => String(n) === String(apartmentNumber));
  const user = (tenantName && apartmentNumber && users.find((u) => nameMatch(u) && apartmentMatch(u))) ||
    (tenantName && users.find(nameMatch)) ||
    (apartmentNumber && users.find(apartmentMatch));
  return user ? user.userId : null;
};

// The server's per-row errors are in English
const rowErrorText = (error) => {
  const text = String(error || '');
  if (/[\u0590-\u05FF]/.test(text)) return text;
  if (/already exists/i.test(text)) return 'כבר קיים תשלום לדירה זו בחודש של תאריך התשלום';
  if (/apartment relationship/i.test(text)) return 'הדייר אינו משויך לדירה פעילה בבניין';
  return 'השורה לא נשמרה. אנא בדוק את הנתונים ונסה שוב';
};

const PaymentExcelUpload = ({ onClose, onPaymentsCreated, buildingId }) => {
  const [users, setUsers] = useState(null); // The building's residents, null until loaded
  const checkRow = useCallback(
    (values) => (users && !findUserId(users, values) ? { error: `משתמש לא נמצא: ${tenantLabel(values)}` } : null),
    [users]
  );
  const imp = useSpreadsheetImport(FIELDS, { oneOf: ONE_OF, checkRow });
  const { records, setStep, setProgress, setResults } = imp;
  const [hasCreated, setHasCreated] = useState(false); // Payments were saved, the list must be refreshed on close
  // onPaymentsCreated also closes this dialog, so with row errors it waits until the user has seen them
  const handleClose = () => (hasCreated ? onPaymentsCreated() : onClose());

  // Fetch users when component mounts
  useEffect(() => {
    const fetchUsers = async () => {
      try {
        const usersData = await getUsersForExcelUpload(buildingId);
        setUsers(usersData || []);
      } catch (error) {
        console.error('❌ Failed to fetch users:', error);
        setUsers([]);
      }
    };

    if (buildingId) {
      fetchUsers();
    }
  }, [buildingId]);

  const processPayments = async () => {
    const validPayments = [];
    const errorResults = [];
    records.forEach(({ row, values, error }) => {
      const user = tenantLabel(values);
      const userId = error ? null : findUserId(users || [], values);
      if (!userId) {
        errorResults.push({ row, user, error: error || `משתמש לא נמצא: ${user}` });
        return;
      }
      let paymentDate = values.paymentDate || todayNoon();
      // Auto-fix: If description says January but date is December 2024, adjust to January 2025
      if (values.description.includes('ינואר') && paymentDate.includes('2024-12')) paymentDate = '2025-01-01T12:00:00';

      validPayments.push({
        UserId: userId,
        PaymentType: values.paymentType,
        Amount: values.amount,
        PaymentDate: paymentDate,
        PaymentMethod: values.paymentMethod,
        Description: values.description,
        BuildingId: toInt(buildingId),
        Status: 'שולם',
        // For the results screen
        _originalRowNumber: row,
        _userValue: user
      });
    });

    if (validPayments.length === 0) {
      setResults({ success: [], errors: errorResults });
      setStep('results');
      return;
    }

    setProgress({ current: 0, total: validPayments.length });
    setStep('importing');

    try {
      const result = await createPaymentsFromExcel(validPayments);

      const successResults = [];

      // Handle success results
      if (Array.isArray(result?.successes)) {
        result.successes.forEach(success => {
          const originalPayment = validPayments[success.paymentIndex - 1];
          successResults.push({
            row: originalPayment?._originalRowNumber || success.paymentIndex,
            user: originalPayment?._userValue || 'לא ידוע',
            // The API answers in camelCase; what was sent is the fallback
            amount: success.amount ?? originalPayment?.Amount,
            paymentType: success.paymentType ?? originalPayment?.PaymentType,
            paymentMethod: success.paymentMethod ?? originalPayment?.PaymentMethod,
            paymentDate: success.paymentDate ?? originalPayment?.PaymentDate,
            message: 'נוצר בהצלחה'
          });
        });
      }

      // Handle error results
      if (Array.isArray(result?.errors)) {
        result.errors.forEach(error => {
          const originalPayment = validPayments[error.paymentIndex - 1];
          errorResults.push({
            row: originalPayment?._originalRowNumber || error.paymentIndex,
            user: originalPayment?._userValue || error.user || 'לא ידוע',
            amount: error.amount || 0,
            error: rowErrorText(error.error)
          });
        });
      }

      errorResults.sort((a, b) => a.row - b.row);
      setResults({ success: successResults, errors: errorResults });
      setStep('results');

      // Notify parent component to refresh payments list (it closes this dialog: with row errors, only on close)
      if (successResults.length > 0) {
        setHasCreated(true);
        if (errorResults.length === 0) onPaymentsCreated();
      }

    } catch (error) {
      console.error('Bulk payment creation error:', error);

      const errorMessage = error.message || 'שגיאה בלתי צפויה ביצירת התשלומים';

      setResults({
        success: [],
        errors: [{
          row: 'כללי',
          user: 'שגיאה כללית',
          amount: '',
          error: errorMessage
        }]
      });

      setStep('results');

      toast.error('שגיאה ביצירת התשלומים', errorMessage);
    }
  };

  // Download template
  const downloadTemplate = () => {
    downloadCsv('template_payments.csv', [
      ['שם דייר', 'מספר דירה', 'סוג תשלום', 'סכום', 'תאריך תשלום', 'אמצעי תשלום', 'תיאור'],
      ['יוסי כהן', '12', 'ועד בית', '350', '01/01/2024', 'מזומן', 'תשלום ינואר'],
      ['רחל לוי', '15', 'תיקונים', '150', '15/01/2024', 'העברה בנקאית', 'השתתפות בתיקון מעלית'],
      ['דוד ישראלי', '8', 'ועד בית', '350', '01/01/2024', 'צ\'ק', 'תשלום ינואר']
    ]);
  };

  return (
    <ImportDialog
      imp={imp}
      title="ייבוא תשלומים מקובץ Excel או CSV"
      fields={FIELDS}
      importIcon="payments"
      importLabel={(count) => (count === 1 ? 'ייבא תשלום אחד למערכת' : `ייבא ${count} תשלומים למערכת`)}
      importingLabel="יוצר תשלומים..."
      onImport={processPayments}
      onTemplate={downloadTemplate}
      onClose={handleClose}
      createdTitle="תשלומים שנוצרו"
      renderSuccess={(r) => ({
        title: r.user,
        lines: [
          <>{r.paymentType} · <Ltr>₪{Number(r.amount).toLocaleString('he-IL')}</Ltr></>,
          <>{r.paymentMethod} · <Ltr>{new Date(r.paymentDate).toLocaleDateString('he-IL')}</Ltr></>,
        ],
      })}
      renderError={(e) => ({ title: e.row === 'כללי' ? e.user : `שורה ${e.row}: ${e.user}` })}
    />
  );
};

export default PaymentExcelUpload;
