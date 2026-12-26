import React, { useState, useEffect } from 'react';
import { createPaymentsFromExcel, getUsersForExcelUpload } from '../../Fetch/fetchPayment';
import ImportDialog, { Ltr } from '../../components/ui/ImportDialog';
import { useSpreadsheetImport, downloadCsv } from '../../components/ui/useSpreadsheetImport';
import { toast } from '../../components/ui/feedback';
import { toInt, toNumber, isBlank, MAX_AMOUNT } from '../../utils/formValidation';

const FIELDS = [
  { key: 'tenantName', label: 'שם דייר', hint: 'כפי שהוא רשום במערכת' },
  { key: 'apartmentNumber', label: 'מספר דירה', hint: 'שם ודירה יחד נותנים את ההתאמה המדויקת ביותר' },
  { key: 'paymentType', label: 'סוג תשלום', required: true, hint: 'ועד בית, תיקונים או אחר' },
  { key: 'amount', label: 'סכום', required: true },
  { key: 'paymentDate', label: 'תאריך תשלום', emptyText: 'היום', hint: 'לדוגמה 31/01/2026. ריק = היום' },
  { key: 'paymentMethod', label: 'אמצעי תשלום', emptyText: 'מזומן', hint: 'מזומן, צ\'ק, העברה בנקאית או אשראי. ריק = מזומן' },
  { key: 'description', label: 'תיאור' },
];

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

// The server's per-row errors are in English
const rowErrorText = (error) => {
  const text = String(error || '');
  if (/[\u0590-\u05FF]/.test(text)) return text;
  if (/already exists/i.test(text)) return 'כבר קיים תשלום לדירה זו בחודש של תאריך התשלום';
  if (/apartment relationship/i.test(text)) return 'הדייר אינו משויך לדירה פעילה בבניין';
  return 'השורה לא נשמרה. אנא בדוק את הנתונים ונסה שוב';
};

const PaymentExcelUpload = ({ onClose, onPaymentsCreated, buildingId }) => {
  const imp = useSpreadsheetImport(FIELDS);
  const { excelData, rowNumbers, columnMapping, columnOf, setStep: setCurrentStep, setProgress, setResults } = imp;
  const [users, setUsers] = useState([]); // Store users data for ID lookup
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

  // Helper function to get user ID by name and/or apartment number
  const getUserId = (tenantName, apartmentNumber) => {
    const nameMatch = (u) => u.fullName === tenantName;
    const apartmentMatch = (u) => [u.apartmentNumber, u.number].some((n) => String(n) === String(apartmentNumber));
    // Both first, then the name alone, then the apartment alone
    const user = (tenantName && apartmentNumber && users.find((u) => nameMatch(u) && apartmentMatch(u))) ||
      (tenantName && users.find(nameMatch)) ||
      (apartmentNumber && users.find(apartmentMatch));
    return user ? user.userId : null;
  };

  // Map payment method
  const mapPaymentMethod = (method) => {
    if (!method) return 'מזומן';
    
    const methodLower = method.toLowerCase().replace(/[׳’`]/g, "'"); // צ׳ק = צ'ק
    if (methodLower.includes('cash') || methodLower.includes('מזומן')) return 'מזומן';
    if (methodLower.includes('check') || methodLower.includes('צ\'ק') || methodLower.includes('צק')) return 'צ\'ק';
    if (methodLower.includes('bank') || methodLower.includes('העברה') || methodLower.includes('בנקאית')) return 'העברה בנקאית';
    if (methodLower.includes('credit') || methodLower.includes('אשראי')) return 'Credit Card';
    
    return 'מזומן'; // Default
  };

  // Process payments
  const processPayments = async () => {
    // Required fields validation
    if (!columnMapping.amount || !columnMapping.paymentType) {
      toast.info('חסרות עמודות חובה', 'יש לבחור עמודות עבור: סכום וסוג תשלום');
      return;
    }
    
    if (!columnMapping.tenantName && !columnMapping.apartmentNumber) {
      toast.info('חסרה עמודת זיהוי', 'יש לבחור עמודה עבור שם דייר או מספר דירה (או שניהם)');
      return;
    }

    setCurrentStep(4); // Processing step
    const totalRows = excelData.length;
    setProgress({ current: 0, total: totalRows });

    try {
      // Prepare data for bulk creation
      const paymentsToCreate = [];

      // Map Excel data to payment objects
      const tenantNameIndex = columnOf('tenantName');
      const apartmentIndex = columnOf('apartmentNumber');
      const typeIndex = columnOf('paymentType');
      const amountIndex = columnOf('amount');
      const dateIndex = columnOf('paymentDate');
      const methodIndex = columnOf('paymentMethod');
      const descriptionIndex = columnOf('description');

      // Process each row to create payment data objects
      for (let i = 0; i < excelData.length; i++) {
        const row = excelData[i];
        
        // Update progress for every 5 rows to make it smoother
        if (i % 5 === 0 || i === excelData.length - 1) {
          setProgress({ current: i + 1, total: totalRows });
          // Allow UI to update
          await new Promise(resolve => setTimeout(resolve, 0));
        }

        const tenantName = tenantNameIndex >= 0 ? row[tenantNameIndex]?.toString().trim() : '';
        const apartmentNumber = apartmentIndex >= 0 ? row[apartmentIndex]?.toString().trim() : '';
        const paymentType = row[typeIndex]?.toString().trim();
        const amountStr = row[amountIndex]?.toString().trim();
        const paymentDate = dateIndex >= 0 ? row[dateIndex]?.toString().trim() : '';
        const paymentMethod = methodIndex >= 0 ? row[methodIndex]?.toString().trim() : '';
        const description = descriptionIndex >= 0 ? row[descriptionIndex]?.toString().trim() : '';

        // A bad cell fails only its own row
        const amount = parseExcelAmount(amountStr);
        const userId = getUserId(tenantName, apartmentNumber);
        let parsedPaymentDate = isBlank(paymentDate) ? todayNoon() : parseExcelDate(paymentDate);
        const userDisplay = tenantName && apartmentNumber ? `${tenantName} (דירה ${apartmentNumber})` :
                            tenantName ? tenantName :
                            apartmentNumber ? `דירה ${apartmentNumber}` : 'לא צוין';

        const rowError =
          !userId ? `משתמש לא נמצא: ${userDisplay}` :
          !paymentType ? 'סוג תשלום חסר' :
          isBlank(amountStr) ? 'סכום חסר' :
          !(amount > 0 && amount <= MAX_AMOUNT) ? `סכום לא תקין: "${amountStr}"` :
          !parsedPaymentDate ? `תאריך תשלום לא תקין: "${paymentDate}"` : null;
        if (rowError) {
          paymentsToCreate.push({
            _error: true,
            _rowIndex: i,
            _originalRowNumber: rowNumbers[i],
            userValue: userDisplay,
            error: rowError
          });
          continue;
        }

        // Auto-fix: If description says January but date is December 2024, adjust to January 2025
        if (description && description.includes('ינואר') && parsedPaymentDate.includes('2024-12')) {
          parsedPaymentDate = '2025-01-01T12:00:00';
        }
        
        const paymentData = {
          UserId: userId,
          PaymentType: paymentType,
          Amount: amount,
          PaymentDate: parsedPaymentDate,
          PaymentMethod: mapPaymentMethod(paymentMethod),
          Description: description || '',
          BuildingId: toInt(buildingId),
          Status: 'שולם',
          // Add row index for error tracking
          _rowIndex: i,
          _originalRowNumber: rowNumbers[i],
          _userValue: userDisplay
        };

        paymentsToCreate.push(paymentData);
      }

      // Separate errors from valid payments
      const errors = paymentsToCreate.filter(p => p._error);
      const validPayments = paymentsToCreate.filter(p => !p._error);

      if (validPayments.length === 0) {
        setResults({
          success: [],
          errors: errors.map(e => ({
            row: e._originalRowNumber,
            user: e.userValue,
            error: e.error
          }))
        });
        setCurrentStep(5);
        return;
      }

      // Show that we're processing the data
      setProgress({ current: totalRows, total: totalRows + 1 }); // Show almost complete
      
      // Add small delay to show progress before API call
      await new Promise(resolve => setTimeout(resolve, 100));

      // Call the bulk API (temporarily use old format until backend supports new structure)
      const result = await createPaymentsFromExcel(validPayments);

      // Update progress to show completion
      setProgress({ current: totalRows + 1, total: totalRows + 1 });

      // Process the results from the bulk API
      const successResults = [];
      const errorResults = [...errors.map(e => ({
        row: e._originalRowNumber,
        user: e.userValue,
        error: e.error
      }))];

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

      setResults({ success: successResults, errors: errorResults });
      setCurrentStep(5); // Results step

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

      setCurrentStep(5); // Results step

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

  const canImport = !!((columnMapping.tenantName || columnMapping.apartmentNumber) && columnMapping.paymentType && columnMapping.amount);

  return (
    <ImportDialog
      imp={imp}
      title="העלאת תשלומים מקובץ Excel או CSV"
      fields={FIELDS}
      guide={{
        required: ['שורת כותרות בקובץ', 'שם דייר או מספר דירה (לפחות אחד מהם)', 'סוג תשלום וסכום'],
        optional: ['תאריך תשלום', 'אמצעי תשלום', 'תיאור'],
      }}
      mappingNote="חובה לבחור סוג תשלום, סכום, ולפחות שם דייר או מספר דירה."
      canImport={canImport}
      importIcon="payments"
      importLabel={excelData.length === 1 ? 'ייבוא תשלום אחד' : `ייבוא ${excelData.length} תשלומים`}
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
