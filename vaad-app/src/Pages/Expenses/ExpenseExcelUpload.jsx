import React, { useState } from 'react';
import { addExpenses } from '../../Fetch/fetchExpenses';
import ImportDialog, { Ltr } from '../../components/ui/ImportDialog';
import { useSpreadsheetImport, downloadCsv } from '../../components/ui/useSpreadsheetImport';
import { toast } from '../../components/ui/feedback';
import { isBlank, toInt, MAX_AMOUNT } from '../../utils/formValidation';
import { parseExcelAmount, parseExcelDate } from '../Payments/PaymentExcelUpload';

const FIELDS = [
  { key: 'description', label: 'תיאור', required: true },
  { key: 'amount', label: 'סכום', required: true },
  { key: 'date', label: 'תאריך', emptyText: 'היום', hint: 'לדוגמה 31/01/2026. ריק = היום' },
  { key: 'category', label: 'קטגוריה', emptyText: 'תחזוקה שוטפת', hint: 'תחזוקה שוטפת, תיקונים, חשבונות, ביטוח, שיפוצים, ניקיון. ערך לא מוכר = אחר, ריק = תחזוקה שוטפת' },
  { key: 'paymentMethod', label: 'אמצעי תשלום', emptyText: 'מזומן', hint: 'מזומן, צ\'ק, העברה בנקאית או ביט. כל ערך אחר = מזומן' },
  { key: 'vendor', label: 'ספק' },
  { key: 'invoiceNumber', label: 'מספר חשבונית' },
  { key: 'paidTo', label: 'תשלום ל' },
];

const ExpenseExcelUpload = ({ onClose, onExpensesCreated, buildingId }) => {
  const imp = useSpreadsheetImport(FIELDS);
  const { excelData, rowNumbers, columnMapping, columnOf, setStep: setCurrentStep, setProgress, setResults } = imp;
  const [hasCreated, setHasCreated] = useState(false); // Expenses were saved, the list must be refreshed on close
  // onExpensesCreated also closes this dialog, so with row errors it waits until the user has seen them
  const handleClose = () => (hasCreated && onExpensesCreated ? onExpensesCreated() : onClose());

  // Categories for validation
  const categories = [
    'תחזוקה שוטפת',
    'תיקונים',
    'חשבונות',
    'ביטוח',
    'שיפוצים',
    'ניקיון', // Added missing category
    'אחר'
  ];

  // Payment methods for validation - NEW
  const paymentMethods = [
    'מזומן',
    'צ\'ק',
    'העברה בנקאית',
    'ביט'
  ];

  // Process ALL expenses
  const processExpenses = async () => {
    if (!columnMapping.description || !columnMapping.amount) {
      toast.info('חובה לבחור עמודות עבור תיאור וסכום');
      return;
    }

    setCurrentStep(4);
    setProgress({ current: 0, total: excelData.length });

    const successResults = [];
    const errorResults = [];


    // Process ALL rows
    for (let rowIndex = 0; rowIndex < excelData.length; rowIndex++) {
      const row = excelData[rowIndex];


      try {
        // Update progress
        setProgress({ current: rowIndex + 1, total: excelData.length });

        // Get column indexes
        const dateIndex = columnOf('date');
        const descriptionIndex = columnOf('description');
        const amountIndex = columnOf('amount');
        const categoryIndex = columnOf('category');
        const vendorIndex = columnOf('vendor');
        const invoiceNumberIndex = columnOf('invoiceNumber');
        const paidToIndex = columnOf('paidTo');
        const paymentMethodIndex = columnOf('paymentMethod');

        // Extract and clean values
        const rawDateValue = dateIndex >= 0 ? row[dateIndex] : null;
        const description = row[descriptionIndex] ? String(row[descriptionIndex]).trim() : '';
        const amountValue = row[amountIndex] ? String(row[amountIndex]).trim() : '';
        const category = categoryIndex >= 0 && row[categoryIndex] ? String(row[categoryIndex]).trim() : '';
        const vendor = vendorIndex >= 0 && row[vendorIndex] ? String(row[vendorIndex]).trim() : '';
        const invoiceNumber = invoiceNumberIndex >= 0 && row[invoiceNumberIndex] ? String(row[invoiceNumberIndex]).trim() : '';
        const paidTo = paidToIndex >= 0 && row[paidToIndex] ? String(row[paidToIndex]).trim() : '';
        const paymentMethod = paymentMethodIndex >= 0 && row[paymentMethodIndex] ? String(row[paymentMethodIndex]).trim() : '';

        // Validate required fields
        if (!description || description.length === 0) {
          throw new Error('תיאור חסר');
        }

        const finalAmount = parseExcelAmount(amountValue);
        if (!(finalAmount > 0 && finalAmount <= MAX_AMOUNT)) {
          throw new Error(amountValue ? `סכום לא תקין: "${amountValue}"` : 'סכום חסר');
        }

        // An empty date is sent as null (the server uses today); an unreadable one fails the row
        const isEmptyDate = isBlank(rawDateValue) || /^(null|undefined)$/i.test(String(rawDateValue).trim());
        const finalDate = isEmptyDate ? null : parseExcelDate(rawDateValue);
        if (!isEmptyDate && !finalDate) {
          throw new Error(`תאריך לא תקין: "${rawDateValue}"`);
        }

        // Process category
        let finalCategory = 'תחזוקה שוטפת';
        if (category && category.length > 0) {
          finalCategory = categories.includes(category) ? category : 'אחר';
        }

        // Process payment method
        let finalPaymentMethod = 'מזומן';
        if (paymentMethod && paymentMethod.length > 0) {
          const method = paymentMethod.replace(/[׳’`]/g, "'"); // צ׳ק = צ'ק
          finalPaymentMethod = paymentMethods.includes(method) ? method : 'מזומן';
        }

        // Create the expense object matching the API structure from Expenses.jsx
        const expenseData = {
          BuildingID: toInt(buildingId),
          Date: finalDate,
          Description: description,
          Amount: finalAmount,
          Category: finalCategory,
          ExpenseType: 'קבועה',          // Use Hebrew like in Expenses.jsx
          PaymentMethod: finalPaymentMethod,
          PaidTo: paidTo || '',          // Always include PaidTo, empty string if not provided
          Vendor: vendor || '',          // Always include Vendor, empty string if not provided
          InvoiceNumber: invoiceNumber || '', // Always include InvoiceNumber, empty string if not provided
          ReceiptImageURL: '',           // Empty string instead of 'none'
          SupplierID: null,              // Set to null like in Expenses.jsx
          InvoiceImage: ''               // Empty string for Excel uploads (no image)
        };

        if (!expenseData.BuildingID) {
          throw new Error('מזהה בניין חסר');
        }

        // Call the API with the validated data
        await addExpenses(expenseData);

        // Add to success results
        successResults.push({
          row: rowIndex + 1,
          description: description,
          amount: finalAmount,
          category: finalCategory,
          paymentMethod: finalPaymentMethod,
          vendor: vendor || 'לא צוין'
        });


      } catch (error) {

        // Add to error results
        errorResults.push({
          row: rowNumbers[rowIndex],
          description: row[columnOf('description')] || 'לא זמין',
          amount: row[columnOf('amount')] || 'לא זמין',
          error: error.message
        });
      }

      // Small delay to prevent overwhelming the server
      await new Promise(resolve => setTimeout(resolve, 100));
    }

    // Update results
    setResults({ success: successResults, errors: errorResults });

    setCurrentStep(5);

    // Refresh the expenses table if any were created (the callback closes this dialog: with row errors, only on close)
    if (successResults.length > 0) {
      setHasCreated(true);
      if (errorResults.length === 0 && onExpensesCreated) onExpensesCreated();
    }

  };

  // Download template
  const downloadTemplate = () => {
    downloadCsv('template_expenses.csv', [
      ['תיאור', 'סכום', 'תאריך', 'קטגוריה', 'אמצעי תשלום', 'ספק', 'מספר חשבונית', 'תשלום ל'], // Reordered to put payment method earlier
      ['תיקון מעלית', '1500', '2024-01-15', 'תחזוקה שוטפת', 'העברה בנקאית', 'חברת מעליות אבג', 'INV-001', 'חברת מעליות אבג'],
      ['חשבון חשמל', '800', '2024-01-16', 'חשבונות', 'מזומן', 'חברת החשמל', 'ELE-12345', 'חברת החשמל'],
      ['שיפוץ חדר מדרגות', '3200', '2024-01-17', 'שיפוצים', 'ביט', 'בניין ושיפוצים בעמ', 'REF-789', 'בניין ושיפוצים בעמ'],
      ['ניקיון חדר מדרגות', '450', '2024-01-18', 'ניקיון', 'מזומן', 'חברת ניקיון', 'CLN-123', 'חברת ניקיון']
    ]);
  };

  const canImport = !!(columnMapping.description && columnMapping.amount);

  return (
    <ImportDialog
      imp={imp}
      title="העלאת הוצאות מקובץ Excel או CSV"
      fields={FIELDS}
      guide={{
        required: ['שורת כותרות בקובץ', 'תיאור ההוצאה', 'סכום'],
        optional: ['תאריך וקטגוריה', 'ספק ומספר חשבונית', 'תשלום ל ואמצעי תשלום'],
      }}
      mappingNote="חובה לבחור תיאור וסכום."
      canImport={canImport}
      importIcon="receipt_long"
      importLabel={excelData.length === 1 ? 'ייבוא הוצאה אחת' : `ייבוא ${excelData.length} הוצאות`}
      importingLabel="יוצר הוצאות..."
      onImport={processExpenses}
      onTemplate={downloadTemplate}
      onClose={handleClose}
      createdTitle="הוצאות שנוצרו"
      renderSuccess={(r) => ({
        title: <>{r.description} · <Ltr>₪{r.amount.toLocaleString('he-IL')}</Ltr></>,
        lines: [[r.category, r.vendor !== 'לא צוין' && `ספק: ${r.vendor}`, r.paymentMethod].filter(Boolean).join(' · ')],
      })}
      renderError={(e) => ({ title: `שורה ${e.row}: ${e.description}` })}
    />
  );
};

export default ExpenseExcelUpload;
