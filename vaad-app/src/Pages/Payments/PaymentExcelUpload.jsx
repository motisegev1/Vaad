import React, { useState, useCallback, useEffect } from 'react';
import { Upload, FileSpreadsheet, X, Download, DollarSign, AlertCircle, CheckCircle, XCircle } from 'lucide-react';
import { createPaymentsFromExcel, getUsersForExcelUpload } from '../../Fetch/fetchPayment';
import styles from './PaymentExcelUpload.module.css';
import SearchableSelect from '../../components/ui/SearchableSelect';
import Spinner from '../../components/ui/Spinner';
import { toast } from '../../components/ui/feedback';
import { toInt, toNumber, isBlank, MAX_AMOUNT } from '../../utils/formValidation';
import * as XLSX from 'xlsx';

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
  const [file, setFile] = useState(null);
  const [rawData, setRawData] = useState([]); // Store all raw data
  const [excelData, setExcelData] = useState([]);
  const [headers, setHeaders] = useState([]);
  const [headerRowIndex, setHeaderRowIndex] = useState(0); // Header row selection
  const [columnMapping, setColumnMapping] = useState({
    tenantName: '', // Tenant name
    apartmentNumber: '', // Apartment number
    paymentType: '',
    amount: '',
    paymentDate: '',
    paymentMethod: '',
    description: ''
  });
  const [isProcessing, setIsProcessing] = useState(false);
  const [isReadingFile, setIsReadingFile] = useState(false);
  const [progress, setProgress] = useState({ current: 0, total: 0 });
  const [results, setResults] = useState({ success: [], errors: [] });
  const [currentStep, setCurrentStep] = useState(1); // 1: Upload, 2: Header Selection, 3: Mapping, 4: Processing, 5: Results
  const [users, setUsers] = useState([]); // Store users data for ID lookup
  const [rowNumbers, setRowNumbers] = useState([]); // The file's row number of each excelData row
  const [hasCreated, setHasCreated] = useState(false); // Payments were saved, the list must be refreshed on close
  // onPaymentsCreated also closes this dialog, so with row errors it waits until the user has seen them
  const handleClose = () => (hasCreated ? onPaymentsCreated() : onClose());

  // Fetch users when component mounts
  useEffect(() => {
    const fetchUsers = async () => {
      try {
        console.log('🔄 Fetching users for building:', buildingId);
        const usersData = await getUsersForExcelUpload(buildingId);
        console.log('✅ Fetched users data:', usersData);
        setUsers(usersData || []);
        
        // Make users available for debugging
        window.debugUsersData = usersData;
        window.debugUsers = () => {
          console.log('=== USERS DEBUG INFO ===');
          console.log('Users array:', usersData);
          console.log('Users count:', usersData?.length || 0);
          
          if (usersData && usersData.length > 0) {
            console.log('First user structure:', usersData[0]);
            console.log('Available properties:', Object.keys(usersData[0]));
            
            console.log('All users:');
            usersData.forEach((user, index) => {
              console.log(`${index + 1}. Name: ${user.fullName}, Apartment: ${user.apartmentNumber}, ID: ${user.userId}`);
            });
          } else {
            console.log('No users found');
          }
          console.log('=== END DEBUG ===');
        };
        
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
    console.log('🔍 getUserId called with:', { tenantName, apartmentNumber });
    console.log('🔍 Users array length:', users.length);
    
    if (users.length === 0) {
      console.log('❌ No users loaded');
      return null;
    }

    let user = null;

    // Try exact match first (both name and apartment)
    if (tenantName && apartmentNumber) {
      user = users.find(u => {
        const nameMatch = u.fullName === tenantName;
        const apartmentMatch = String(u.apartmentNumber) === String(apartmentNumber) ||
                              String(u.number) === String(apartmentNumber);
        
        console.log('🔍 Checking user:', {
          userName: u.fullName,
          userApartment: u.apartmentNumber || u.number,
          nameMatch,
          apartmentMatch
        });
        
        return nameMatch && apartmentMatch;
      });
      
      if (user) {
        console.log('✅ Found exact match:', user);
        return user.userId;
      }
    }

    // Try name match only
    if (tenantName) {
      user = users.find(u => u.fullName === tenantName);
      
      if (user) {
        console.log('✅ Found name match:', user);
        return user.userId;
      }
    }

    // Try apartment match only
    if (apartmentNumber) {
      user = users.find(u => 
        String(u.apartmentNumber) === String(apartmentNumber) ||
        String(u.number) === String(apartmentNumber)
      );
      
      if (user) {
        console.log('✅ Found apartment match:', user);
        return user.userId;
      }
    }

    console.log('❌ No user found for:', { tenantName, apartmentNumber });
    console.log('📋 Available users:', users.map(u => ({
      name: u.fullName,
      apartment: u.apartmentNumber,
      id: u.userId
    })));
    
    return null;
  };

  // Update headers and data when header row selection changes
  const updateHeadersAndData = useCallback((data, headerIndex) => {
    if (data.length <= headerIndex) return;

    // Array.from: empty cells are holes in the row, map() would keep them undefined
    const headerRow = Array.from(data[headerIndex] || [], header =>
      header ? String(header).trim() : ''
    );

    const dataRows = data.slice(headerIndex + 1)
      .map((row, index) => ({
        number: headerIndex + index + 2,
        cells: Array.from(row || [], cell => (cell !== undefined && cell !== null ? String(cell).trim() : ''))
      }))
      .filter(row => row.cells.some(cell => cell !== ''));

    setHeaders(headerRow);
    setExcelData(dataRows.map(row => row.cells));
    setRowNumbers(dataRows.map(row => row.number));
  }, []);

  // Handle header row selection change
  const handleHeaderRowChange = (newHeaderIndex) => {
    setHeaderRowIndex(newHeaderIndex);
    updateHeadersAndData(rawData, newHeaderIndex);
    // Reset column mapping when header row changes
    setColumnMapping({
      tenantName: '',
      apartmentNumber: '',
      paymentType: '',
      amount: '',
      paymentDate: '',
      paymentMethod: '',
      description: ''
    });
  };

  // Handle file upload
  const handleFileUpload = useCallback(async (event) => {
    const uploadedFile = event.target.files[0];
    if (!uploadedFile) return;

    if (!uploadedFile.name.match(/\.(xlsx|xls|csv)$/)) {
      toast.info('סוג קובץ לא נתמך', 'אנא בחר קובץ Excel (.xlsx, .xls) או CSV (.csv)');
      return;
    }

    setFile(uploadedFile);
    setIsReadingFile(true);

    try {
      let processedData = [];

      if (uploadedFile.name.match(/\.csv$/)) {
        // Handle CSV files
        // (parsed by xlsx: a plain split(',') breaks a quoted "1,500" into two cells; raw keeps the text as typed)
        const workbook = XLSX.read(await uploadedFile.text(), { type: 'string', raw: true });
        processedData = XLSX.utils.sheet_to_json(workbook.Sheets[workbook.SheetNames[0]], { header: 1 });

        if (processedData.length < 2) {
          toast.info('הקובץ ריק', 'הקובץ חייב להכיל לפחות שורת כותרת ושורת נתונים אחת');
          return;
        }

      } else if (uploadedFile.name.match(/\.xlsx?$/)) {
        // Handle Excel files using xlsx library
        try {
          const arrayBuffer = await uploadedFile.arrayBuffer();
          const workbook = XLSX.read(arrayBuffer, { type: 'array' });

          // Get the first worksheet
          const firstSheetName = workbook.SheetNames[0];
          const worksheet = workbook.Sheets[firstSheetName];

          // Convert to JSON array
          const jsonData = XLSX.utils.sheet_to_json(worksheet, { header: 1 });

          if (jsonData.length < 2) {
            toast.info('הקובץ ריק', 'הקובץ חייב להכיל לפחות שורת כותרת ושורת נתונים אחת');
            return;
          }

          processedData = jsonData;

        } catch (error) {
          toast.error('שגיאה בקריאת קובץ ה-Excel', 'אנא בדוק שהקובץ תקין');
          return;
        }
      }

      // Store raw data and initialize with first row as header
      setRawData(processedData);
      setHeaderRowIndex(0);
      updateHeadersAndData(processedData, 0);
      setCurrentStep(2); // Go to header selection step

    } catch (error) {
      toast.error('שגיאה בקריאת הקובץ', error?.message);
    } finally {
      setIsReadingFile(false);
    }
  }, [updateHeadersAndData]);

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

    setIsProcessing(true);
    setCurrentStep(4); // Processing step
    const totalRows = excelData.length;
    setProgress({ current: 0, total: totalRows });

    try {
      // Prepare data for bulk creation
      const paymentsToCreate = [];
      let processedCount = 0;

      // Map Excel data to payment objects
      const tenantNameIndex = columnMapping.tenantName ?
        headers.findIndex(h => h === columnMapping.tenantName) : -1;
      const apartmentIndex = columnMapping.apartmentNumber ?
        headers.findIndex(h => h === columnMapping.apartmentNumber) : -1;
      const typeIndex = headers.findIndex(h => h === columnMapping.paymentType);
      const amountIndex = headers.findIndex(h => h === columnMapping.amount);
      const dateIndex = columnMapping.paymentDate ?
        headers.findIndex(h => h === columnMapping.paymentDate) : -1;
      const methodIndex = columnMapping.paymentMethod ?
        headers.findIndex(h => h === columnMapping.paymentMethod) : -1;
      const descriptionIndex = columnMapping.description ?
        headers.findIndex(h => h === columnMapping.description) : -1;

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
          console.warn(`🔧 Auto-fixing January payment with Dec 2024 date to Jan 2025`);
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

        // Log payment data for debugging
        console.log(`💳 Row ${i + 1} payment:`, {
          user: paymentData._userValue,
          amount: paymentData.Amount,
          type: paymentData.PaymentType,
          originalDate: paymentDate,
          parsedDate: parsedPaymentDate,
          dateMonth: new Date(parsedPaymentDate).getMonth() + 1,
          dateYear: new Date(parsedPaymentDate).getFullYear()
        });

        paymentsToCreate.push(paymentData);
      }

      console.log('Payments to create:', paymentsToCreate);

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
        setIsProcessing(false);
        setCurrentStep(5);
        return;
      }

      // Show that we're processing the data
      setProgress({ current: totalRows, total: totalRows + 1 }); // Show almost complete
      
      // Add small delay to show progress before API call
      await new Promise(resolve => setTimeout(resolve, 100));

      // Call the bulk API (temporarily use old format until backend supports new structure)
      const result = await createPaymentsFromExcel(validPayments);

      console.log('Bulk creation result:', result);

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
      setIsProcessing(false);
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

      setIsProcessing(false);
      setCurrentStep(5); // Results step

      toast.error('שגיאה ביצירת התשלומים', errorMessage);
    }
  };

  // Download template
  const downloadTemplate = () => {
    const csvContent = [
      ['שם דייר', 'מספר דירה', 'סוג תשלום', 'סכום', 'תאריך תשלום', 'אמצעי תשלום', 'תיאור'],
      ['יוסי כהן', '12', 'ועד בית', '350', '01/01/2024', 'מזומן', 'תשלום ינואר'],
      ['רחל לוי', '15', 'תיקונים', '150', '15/01/2024', 'העברה בנקאית', 'השתתפות בתיקון מעלית'],
      ['דוד ישראלי', '8', 'ועד בית', '350', '01/01/2024', 'צ\'ק', 'תשלום ינואר']
    ].map(row => row.join(',')).join('\n');

    const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.setAttribute('href', url);
    link.setAttribute('download', 'template_payments.csv');
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const resetUpload = () => {
    setFile(null);
    setRawData([]);
    setExcelData([]);
    setHeaders([]);
    setHeaderRowIndex(0);
    setColumnMapping({
      tenantName: '',
      apartmentNumber: '',
      paymentType: '',
      amount: '',
      paymentDate: '',
      paymentMethod: '',
      description: ''
    });
    setCurrentStep(1);
    setResults({ success: [], errors: [] });
  };

  return (
    <div className={styles.overlay}>
      <div className={styles.modal}>
        <div className={styles.header}>
          <h2>
            <FileSpreadsheet size={24} />
            העלאת תשלומים מקובץ Excel או CSV
          </h2>
          <button className={styles.closeButton} onClick={handleClose}>
            <X size={20} />
          </button>
        </div>

        {/* Debug info in development */}
        {process.env.NODE_ENV === 'development' && currentStep === 3 && (
          <div style={{ background: '#f0f0f0', padding: '10px', margin: '10px', borderRadius: '5px' }}>
            <h4>🔧 Debug Info:</h4>
            <p>Users loaded: {users.length}</p>
            <p>Building ID: {buildingId}</p>
            <button 
              onClick={() => window.debugUsers && window.debugUsers()} 
              style={{ background: '#007bff', color: 'white', padding: '5px', border: 'none', borderRadius: '3px' }}
            >
              🔍 Debug Users in Console
            </button>
          </div>
        )}

        {/* Rest of your JSX remains the same - Step 1: File Upload */}
        {currentStep === 1 && (
          <div className={styles.content}>
            <div className={styles.uploadSection}>
              <div className={styles.instructions}>
                <h3>הוראות:</h3>
                <ul>
                  <li>קובץ CSV או Excel חייב להכיל שורת כותרות</li>
                  <li>חובה: סוג תשלום, סכום</li>
                  <li>חובה (לפחות אחד): שם דייר או מספר דירה (או שניהם)</li>
                  <li>אופציונלי: תאריך תשלום, אמצעי תשלום, תיאור</li>
                  <li>סוגי תשלום: "ועד בית", "תיקונים", "אחר"</li>
                  <li>אמצעי תשלום: "מזומן", "צ'ק", "העברה בנקאית", "כרטיס אשראי"</li>
                  <li>תאריך: בפורמט DD/MM/YYYY או DD-MM-YYYY</li>
                  <li>אם לא צוין תאריך, ישתמש בתאריך היום</li>
                  <li>אם לא צוין אמצעי תשלום, ברירת המחדל היא "מזומן"</li>
                  <li>אם צוינו גם שם דייר וגם מספר דירה, המערכת תנסה להתאים בדיוק</li>
                </ul>
              </div>

              <div className={styles.uploadArea}>
                <input
                  type="file"
                  accept=".csv,.xlsx,.xls"
                  onChange={handleFileUpload}
                  className={styles.fileInput}
                  id="payment-excel-upload"
                  disabled={isReadingFile}
                />
                <label htmlFor="payment-excel-upload" className={styles.uploadLabel} aria-busy={isReadingFile || undefined} style={isReadingFile ? { cursor: 'wait' } : undefined}>
                  {isReadingFile ? <Spinner size="lg" decorative /> : <Upload size={48} />}
                  <span>{isReadingFile ? 'מעלה קובץ...' : 'לחץ לבחירת קובץ CSV או Excel'}</span>
                  <small>קבצים נתמכים: .csv, .xlsx, .xls</small>
                </label>
              </div>

              <div className={styles.templateSection}>
                <button className={styles.templateButton} onClick={downloadTemplate}>
                  <Download size={16} />
                  הורד תבנית CSV לדוגמה
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Step 2: Header Row Selection */}
        {currentStep === 2 && (
          <div className={styles.content}>
            <div className={styles.headerSelection}>
              <h3>בחר שורת כותרות</h3>
              <div className={styles.fileInfo}>
                <strong>קובץ:</strong> {file?.name} | <strong>סה"כ שורות:</strong> {rawData.length}
              </div>

              <div className={styles.headerRowSelector}>
                <label>שורת כותרות (מתחילה מ-1):</label>
                <SearchableSelect
                  value={headerRowIndex + 1}
                  onChange={(e) => handleHeaderRowChange(parseInt(e.target.value) - 1)}
                  aria-label="שורת כותרות"
                  className="w-[140px]"
                  searchPlaceholder="חיפוש שורה..."
                >
                  {rawData.map((_, index) => (
                    <option key={index} value={index + 1}>
                      שורה {index + 1}
                    </option>
                  ))}
                </SearchableSelect>
              </div>

              {/* Preview of selected header row and data */}
              <div className={styles.headerPreview}>
                <h4>תצוגה מקדימה של הקובץ:</h4>
                <div className={styles.previewContainer}>
                  <div className={styles.previewTable}>
                    <table>
                      <tbody>
                        {rawData.slice(0, Math.min(10, rawData.length)).map((row, rowIndex) => (
                          <tr key={rowIndex} className={rowIndex === headerRowIndex ? styles.headerRow : ''}>
                            <td className={styles.rowNumber}>
                              {rowIndex + 1}
                              {rowIndex === headerRowIndex && <span className={styles.headerIndicator}> (כותרות)</span>}
                            </td>
                            {row.slice(0, 8).map((cell, cellIndex) => (
                              <td key={cellIndex} className={rowIndex === headerRowIndex ? styles.headerCell : ''}>
                                {cell || '(ריק)'}
                              </td>
                            ))}
                            {row.length > 8 && <td>...</td>}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {headers.length > 0 && (
                  <div className={styles.selectedHeaders}>
                    <h4>כותרות שנבחרו:</h4>
                    <div className={styles.headersList}>
                      {headers.map((header, index) => (
                        <span key={index} className={styles.headerTag}>
                          {header || `עמודה ${index + 1}`}
                        </span>
                      ))}
                    </div>
                    <p className={styles.dataInfo}>
                      <strong>שורות נתונים זמינות:</strong> {excelData.length}
                    </p>
                  </div>
                )}
              </div>

              <div className={styles.actions}>
                <button className={styles.backButton} onClick={resetUpload}>
                  חזור
                </button>
                <button
                  className={styles.processButton}
                  onClick={() => setCurrentStep(3)}
                  disabled={headers.length === 0 || excelData.length === 0}
                >
                  המשך להתאמת עמודות
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Step 3: Column Mapping */}
        {currentStep === 3 && (
          <div className={styles.content}>
            <div className={styles.mappingSection}>
              <h3>בחר התאמת עמודות</h3>
              <div className={styles.fileInfo}>
                <strong>קובץ:</strong> {file?.name} |
                <strong> שורת כותרות:</strong> {headerRowIndex + 1} |
                <strong> שורות נתונים:</strong> {excelData.length}
              </div>

              <div className={styles.mappingGrid}>
                <div className={styles.mappingRow}>
                  <label>שם דייר (אופציונלי):</label>
                  <SearchableSelect
                    value={columnMapping.tenantName}
                    onChange={(e) => setColumnMapping(prev => ({ ...prev, tenantName: e.target.value }))}
                    aria-label="שם דייר"
                    searchPlaceholder="חיפוש עמודה..."
                  >
                    <option value="">בחר עמודה</option>
                    {headers.map((header, index) => (
                      <option key={index} value={header}>{header || `עמודה ${index + 1}`}</option>
                    ))}
                  </SearchableSelect>
                </div>

                <div className={styles.mappingRow}>
                  <label>מספר דירה (אופציונלי):</label>
                  <SearchableSelect
                    value={columnMapping.apartmentNumber}
                    onChange={(e) => setColumnMapping(prev => ({ ...prev, apartmentNumber: e.target.value }))}
                    aria-label="מספר דירה"
                    searchPlaceholder="חיפוש עמודה..."
                  >
                    <option value="">בחר עמודה</option>
                    {headers.map((header, index) => (
                      <option key={index} value={header}>{header || `עמודה ${index + 1}`}</option>
                    ))}
                  </SearchableSelect>
                </div>

                <div className={styles.mappingRow}>
                  <label className={styles.required}>סוג תשלום (חובה):</label>
                  <SearchableSelect
                    value={columnMapping.paymentType}
                    onChange={(e) => setColumnMapping(prev => ({ ...prev, paymentType: e.target.value }))}
                    aria-label="סוג תשלום"
                    searchPlaceholder="חיפוש עמודה..."
                  >
                    <option value="">בחר עמודה</option>
                    {headers.map((header, index) => (
                      <option key={index} value={header}>{header || `עמודה ${index + 1}`}</option>
                    ))}
                  </SearchableSelect>
                </div>

                <div className={styles.mappingRow}>
                  <label className={styles.required}>סכום (חובה):</label>
                  <SearchableSelect
                    value={columnMapping.amount}
                    onChange={(e) => setColumnMapping(prev => ({ ...prev, amount: e.target.value }))}
                    aria-label="סכום"
                    searchPlaceholder="חיפוש עמודה..."
                  >
                    <option value="">בחר עמודה</option>
                    {headers.map((header, index) => (
                      <option key={index} value={header}>{header || `עמודה ${index + 1}`}</option>
                    ))}
                  </SearchableSelect>
                </div>

                <div className={styles.mappingRow}>
                  <label>תאריך תשלום (אופציונלי):</label>
                  <SearchableSelect
                    value={columnMapping.paymentDate}
                    onChange={(e) => setColumnMapping(prev => ({ ...prev, paymentDate: e.target.value }))}
                    aria-label="תאריך תשלום"
                    searchPlaceholder="חיפוש עמודה..."
                  >
                    <option value="">בחר עמודה</option>
                    {headers.map((header, index) => (
                      <option key={index} value={header}>{header || `עמודה ${index + 1}`}</option>
                    ))}
                  </SearchableSelect>
                </div>

                <div className={styles.mappingRow}>
                  <label>אמצעי תשלום (אופציונלי):</label>
                  <SearchableSelect
                    value={columnMapping.paymentMethod}
                    onChange={(e) => setColumnMapping(prev => ({ ...prev, paymentMethod: e.target.value }))}
                    aria-label="אמצעי תשלום"
                    searchPlaceholder="חיפוש עמודה..."
                  >
                    <option value="">בחר עמודה</option>
                    {headers.map((header, index) => (
                      <option key={index} value={header}>{header || `עמודה ${index + 1}`}</option>
                    ))}
                  </SearchableSelect>
                </div>

                <div className={styles.mappingRow}>
                  <label>תיאור (אופציונלי):</label>
                  <SearchableSelect
                    value={columnMapping.description}
                    onChange={(e) => setColumnMapping(prev => ({ ...prev, description: e.target.value }))}
                    aria-label="תיאור"
                    searchPlaceholder="חיפוש עמודה..."
                  >
                    <option value="">בחר עמודה</option>
                    {headers.map((header, index) => (
                      <option key={index} value={header}>{header || `עמודה ${index + 1}`}</option>
                    ))}
                  </SearchableSelect>
                </div>

              </div>

              {/* Preview */}
              <div className={styles.preview}>
                <h4>תצוגה מקדימה (3 שורות ראשונות):</h4>
                <div className={styles.previewTable}>
                  <table>
                    <thead>
                      <tr>
                        <th>שם דייר</th>
                        <th>מספר דירה</th>
                        <th>סוג תשלום</th>
                        <th>סכום</th>
                        <th>תאריך</th>
                        <th>אמצעי</th>
                        <th>תיאור</th>
                      </tr>
                    </thead>
                    <tbody>
                      {excelData.slice(0, 3).map((row, index) => {
                        const tenantIdx = columnMapping.tenantName ?
                          headers.findIndex(h => h === columnMapping.tenantName) : -1;
                        const apartmentIdx = columnMapping.apartmentNumber ?
                          headers.findIndex(h => h === columnMapping.apartmentNumber) : -1;
                        const typeIdx = headers.findIndex(h => h === columnMapping.paymentType);
                        const amountIdx = headers.findIndex(h => h === columnMapping.amount);
                        const dateIdx = columnMapping.paymentDate ?
                          headers.findIndex(h => h === columnMapping.paymentDate) : -1;
                        const methodIdx = columnMapping.paymentMethod ?
                          headers.findIndex(h => h === columnMapping.paymentMethod) : -1;
                        const descIdx = columnMapping.description ?
                          headers.findIndex(h => h === columnMapping.description) : -1;

                        return (
                          <tr key={index}>
                            <td>{tenantIdx >= 0 ? (row[tenantIdx] || 'ריק') : 'לא נבחר'}</td>
                            <td>{apartmentIdx >= 0 ? (row[apartmentIdx] || 'ריק') : 'לא נבחר'}</td>
                            <td>{typeIdx >= 0 ? row[typeIdx] || 'חסר' : 'לא נבחר'}</td>
                            <td>{amountIdx >= 0 ? row[amountIdx] || 'חסר' : 'לא נבחר'}</td>
                            <td>{dateIdx >= 0 ? (row[dateIdx] || 'היום') : 'היום'}</td>
                            <td>{methodIdx >= 0 ? (row[methodIdx] || 'מזומן') : 'מזומן'}</td>
                            <td>{descIdx >= 0 ? (row[descIdx] || 'ריק') : 'לא נבחר'}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            <div className={styles.actions}>
              <button className={styles.backButton} onClick={() => setCurrentStep(2)}>
                חזור
              </button>
              <button
                className={styles.processButton}
                onClick={processPayments}
                disabled={isProcessing || (!columnMapping.tenantName && !columnMapping.apartmentNumber) || !columnMapping.paymentType || !columnMapping.amount}
                aria-busy={isProcessing || undefined}
              >
                {isProcessing ? <Spinner size="sm" tone="onPrimary" decorative /> : <DollarSign size={16} />}
                {isProcessing ? 'יוצר תשלומים...' : <>יצירת {excelData.length} תשלומים</>}
              </button>
            </div>
          </div>
        )}

        {/* Step 4: Processing */}
        {currentStep === 4 && (
          <div className={styles.content}>
            <div className={styles.processing}>
              <div className={styles.progressSection}>
                <h3 style={{ display: 'flex', alignItems: 'center', gap: '8px' }} role="status">
                  <Spinner size="md" decorative />
                  יוצר תשלומים...
                </h3>
                <div className={styles.progressBar}>
                  <div
                    className={styles.progressFill}
                    style={{ width: `${(progress.current / progress.total) * 100}%` }}
                  ></div>
                </div>
                <div className={styles.progressText}>
                  {progress.current === progress.total && progress.total > 0 
                    ? 'שולח לשרת...' 
                    : `מעבד ${progress.current} מתוך ${progress.total} שורות`}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Step 5: Results */}
        {currentStep === 5 && (
          <div className={styles.content}>
            <div className={styles.results}>
              <h3>תוצאות העלאה</h3>

              <div className={styles.resultsSummary}>
                <div className={`${styles.summaryCard} ${styles.success}`}>
                  <CheckCircle size={20} />
                  <span>נוצרו בהצלחה: {results.success.length}</span>
                </div>
                <div className={`${styles.summaryCard} ${styles.error}`}>
                  <XCircle size={20} />
                  <span>שגיאות: {results.errors.length}</span>
                </div>
              </div>

              {/* Success results section */}
              <div className={styles.successResults}>
                <h4>
                  <CheckCircle size={16} />
                  תשלומים שנוצרו בהצלחה ({results.success.length})
                </h4>
                <div className={styles.resultsList}>
                  {results.success.length > 0 ? (
                    results.success.map((result, index) => (
                      <div key={index} className={styles.resultItem}>
                        <span>{result.user} - {result.paymentType}: ₪{result.amount}</span>
                        <small>
                          {result.paymentMethod}, {new Date(result.paymentDate).toLocaleDateString('he-IL')}
                        </small>
                      </div>
                    ))
                  ) : (
                    <div className={styles.resultItem}>
                      <span style={{ color: '#999', fontStyle: 'italic' }}>לא נוצרו תשלומים</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Errors section */}
              <div className={styles.errorResults}>
                <h4>
                  <AlertCircle size={16} />
                  שגיאות ({results.errors.length})
                </h4>
                <div className={styles.resultsList}>
                  {results.errors.length > 0 ? (
                    results.errors.map((error, index) => (
                      <div key={index} className={styles.resultItem}>
                        <span>שורה {error.row}: {error.user}</span>
                        <small className={styles.errorMessage}>{error.error}</small>
                      </div>
                    ))
                  ) : (
                    <div className={styles.resultItem}>
                      <span style={{ color: '#28a745', fontStyle: 'italic' }}>אין שגיאות - כל התשלומים נוצרו בהצלחה!</span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className={styles.actions}>
              <button className={styles.backButton} onClick={resetUpload}>
                העלאה חדשה
              </button>
              <button className={styles.closeButton} onClick={handleClose}>
                סגור
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default PaymentExcelUpload;