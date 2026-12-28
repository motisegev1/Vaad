import React, { useState } from 'react';
import { addExpenses } from '../../Fetch/fetchExpenses';
import ImportDialog, { Ltr } from '../../components/ui/ImportDialog';
import { useSpreadsheetImport, downloadCsv } from '../../components/ui/useSpreadsheetImport';
import { toInt } from '../../utils/formValidation';
import { readAmount, readDate } from '../Payments/PaymentExcelUpload';

const CATEGORIES = ['תחזוקה שוטפת', 'תיקונים', 'חשבונות', 'ביטוח', 'שיפוצים', 'ניקיון', 'אחר'];
const PAYMENT_METHODS = ['מזומן', "צ'ק", 'העברה בנקאית', 'ביט'];

const readPaymentMethod = (text) => {
  const method = text.replace(/[׳’`]/g, "'"); // צ׳ק = צ'ק
  return { value: PAYMENT_METHODS.includes(method) ? method : 'מזומן' };
};

export const EXPENSE_FIELDS = [
  { key: 'date', label: 'תאריך הוצאה', required: true, hint: 'לדוגמה 31/01/2026', read: readDate, aliases: ['תאריך', 'תאריך תשלום', 'תאריך חשבונית', 'expense date', 'payment date', 'invoice date', 'date'] },
  { key: 'description', label: 'תיאור ההוצאה', required: true, hint: 'מה שולם, למשל תיקון מעלית', aliases: ['תיאור', 'פירוט', 'פרטים', 'שם הוצאה', '=הוצאה', 'description', 'details', 'expense'] },
  { key: 'amount', label: 'סכום', required: true, hint: 'בשקלים, גדול מאפס', read: readAmount, aliases: ['סכום הוצאה', 'סהכ', 'מחיר', 'עלות', 'amount', 'sum', 'total', 'price', 'cost'] },
  { key: 'category', label: 'קטגוריה', emptyText: 'תחזוקה שוטפת', emptyValue: 'תחזוקה שוטפת', hint: 'קטגוריה שאינה מוכרת תישמר כ"אחר"', read: (text) => ({ value: CATEGORIES.includes(text) ? text : 'אחר' }), aliases: ['סוג הוצאה', '=סוג', 'category', 'expense type', '=type'] },
  { key: 'vendor', label: 'שם ספק', hint: 'מי סיפק את השירות', aliases: ['ספק', 'שם חברה', 'בית עסק', 'vendor', 'supplier', 'vendor name', 'supplier name'] },
  { key: 'paymentMethod', label: 'אמצעי תשלום', emptyText: 'מזומן', emptyValue: 'מזומן', hint: "מזומן, צ'ק, העברה בנקאית או ביט. אחר יישמר כמזומן", read: readPaymentMethod, aliases: ['אופן תשלום', 'צורת תשלום', 'שיטת תשלום', 'סוג תשלום', 'payment method', 'method'] },
  { key: 'invoiceNumber', label: 'מספר חשבונית', extra: true, aliases: ["מס' חשבונית", '=חשבונית', 'אסמכתא', 'invoice number', 'invoice no', '=invoice'] },
  { key: 'paidTo', label: 'תשלום ל', extra: true, hint: 'למי שולם, אם לא לספק', aliases: ['שולם ל', 'מוטב', 'paid to', 'payee'] },
];

const ExpenseExcelUpload = ({ onClose, onExpensesCreated, buildingId }) => {
  const imp = useSpreadsheetImport(EXPENSE_FIELDS);
  const { records, setStep, setProgress, setResults } = imp;
  const [hasCreated, setHasCreated] = useState(false); // Expenses were saved, the list must be refreshed on close
  // onExpensesCreated also closes this dialog, so with row errors it waits until the user has seen them
  const handleClose = () => (hasCreated && onExpensesCreated ? onExpensesCreated() : onClose());

  const processExpenses = async () => {
    const valid = records.filter((r) => !r.error);
    const successResults = [];
    const errorResults = records.filter((r) => r.error).map(({ row, cells, error }) => ({ row, description: cells.description.shown || 'לא זמין', error }));

    setProgress({ current: 0, total: valid.length });
    setStep('importing');

    for (let i = 0; i < valid.length; i++) {
      const { row, values } = valid[i];
      try {
        // Same structure as in Expenses.jsx
        await addExpenses({
          BuildingID: toInt(buildingId),
          Date: values.date,
          Description: values.description,
          Amount: values.amount,
          Category: values.category,
          ExpenseType: 'קבועה',
          PaymentMethod: values.paymentMethod,
          PaidTo: values.paidTo,
          Vendor: values.vendor,
          InvoiceNumber: values.invoiceNumber,
          ReceiptImageURL: '',
          SupplierID: null,
          InvoiceImage: ''
        });
        successResults.push(values);
      } catch (error) {
        errorResults.push({ row, description: values.description, error: error.message });
      }
      setProgress({ current: i + 1, total: valid.length });
      // Small delay to prevent overwhelming the server
      await new Promise(resolve => setTimeout(resolve, 100));
    }

    errorResults.sort((a, b) => a.row - b.row);
    setResults({ success: successResults, errors: errorResults });
    setStep('results');

    // Refresh the expenses table if any were created (the callback closes this dialog: with row errors, only on close)
    if (successResults.length > 0) {
      setHasCreated(true);
      if (errorResults.length === 0 && onExpensesCreated) onExpensesCreated();
    }
  };

  // Download template
  const downloadTemplate = () => {
    downloadCsv('template_expenses.csv', [
      ['תאריך הוצאה', 'תיאור ההוצאה', 'סכום', 'קטגוריה', 'שם ספק', 'אמצעי תשלום', 'מספר חשבונית', 'תשלום ל'],
      ['15/01/2026', 'תיקון מעלית', '1500', 'תחזוקה שוטפת', 'חברת מעליות אבג', 'העברה בנקאית', 'INV-001', 'חברת מעליות אבג'],
      ['16/01/2026', 'חשבון חשמל', '800', 'חשבונות', 'חברת החשמל', 'מזומן', 'ELE-12345', 'חברת החשמל'],
      ['17/01/2026', 'שיפוץ חדר מדרגות', '3200', 'שיפוצים', 'בניין ושיפוצים בעמ', 'ביט', 'REF-789', 'בניין ושיפוצים בעמ'],
      ['18/01/2026', 'ניקיון חדר מדרגות', '450', 'ניקיון', 'חברת ניקיון', 'מזומן', 'CLN-123', 'חברת ניקיון']
    ]);
  };

  return (
    <ImportDialog
      imp={imp}
      title="ייבוא הוצאות מקובץ Excel או CSV"
      fields={EXPENSE_FIELDS}
      importIcon="receipt_long"
      importLabel={(count) => (count === 1 ? 'ייבא הוצאה אחת למערכת' : `ייבא ${count} הוצאות למערכת`)}
      importingLabel="יוצר הוצאות..."
      onImport={processExpenses}
      onTemplate={downloadTemplate}
      onClose={handleClose}
      createdTitle="הוצאות שנוצרו"
      renderSuccess={(r) => ({
        title: <>{r.description} · <Ltr>₪{r.amount.toLocaleString('he-IL')}</Ltr></>,
        lines: [[r.category, r.vendor && `ספק: ${r.vendor}`, r.paymentMethod].filter(Boolean).join(' · ')],
      })}
      renderError={(e) => ({ title: `שורה ${e.row}: ${e.description}` })}
    />
  );
};

export default ExpenseExcelUpload;
