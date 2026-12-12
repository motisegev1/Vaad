import React, { useState } from 'react';
import DatePicker from '../../components/ui/DatePicker';
import SearchableSelect from '../../components/ui/SearchableSelect';
import ExpenseForm from '../Expenses/ExpenseForm';

const TENANTS = [
  'לינוי לוי (לוי יצחק) — דירה 1',
  'שיר אזרזר (ערוסי) — דירה 2',
  'פינחס מיופה כח — דירה 3',
  'לימור ויניב גורי — דירה 4',
  'סימה פיטי — דירה 5',
  'ויוי גרוס — דירה 6',
  'אבי ודנה כהן — דירה 7',
  'משה רביבו — דירה 8',
];

/** Development-only page (route /#/dev/ui) for checking the shared form components. */
export default function UiPreview() {
  const [form, setForm] = useState({ dueDate: '', paymentDate: '2026-12-11', tenant: '', method: 'מזומן', year: '2026' });
  const onChange = (e) => setForm((f) => ({ ...f, [e.target.name]: e.target.value }));

  // Real legacy ExpenseForm with sample data, to check the components inside an old form.
  const [showExpense, setShowExpense] = useState(false);
  const [expense, setExpense] = useState({ date: '2026-12-01', description: 'ניקיון חדר מדרגות', amount: 450, category: 'ניקיון', expenseType: 'קבועה', paymentMethod: 'מזומן' });
  const [checks, setChecks] = useState([]);
  const [validationErrors, setValidationErrors] = useState({});
  const onExpenseChange = (e) => setExpense((x) => ({ ...x, [e.target.name]: e.target.value }));

  const field = 'flex flex-col gap-gutter-xs';
  const label = 'font-label text-label-lg text-light-on-surface dark:text-dark-on-surface';

  return (
    <div dir="rtl" className="tw min-h-screen bg-light-surface p-page-margin font-body dark:bg-dark-surface">
      <div className="max-w-3xl mx-auto flex flex-col gap-section">
        <h1 className="font-headline text-headline-lg text-light-on-surface dark:text-dark-on-surface">תצוגת רכיבים</h1>

        <section className="p-gutter-xl rounded-lg border border-light-outline-variant bg-light-surface-container-lowest grid grid-cols-1 sm:grid-cols-2 gap-gutter-lg dark:border-dark-outline-variant dark:bg-dark-surface-container-lowest">
          <h2 className="sm:col-span-2 font-headline text-title-lg text-light-on-surface dark:text-dark-on-surface">בורר תאריך</h2>
          <div className={field}>
            <label htmlFor="dueDate" className={label}>תאריך יעד:</label>
            <DatePicker id="dueDate" name="dueDate" value={form.dueDate} onChange={onChange} />
          </div>
          <div className={field}>
            <label htmlFor="paymentDate" className={label}>תאריך תשלום (עד היום בלבד):</label>
            <DatePicker id="paymentDate" name="paymentDate" value={form.paymentDate} onChange={onChange} max="2026-12-11" />
          </div>
          <div className={field}>
            <label htmlFor="invalidDate" className={label}>שדה במצב שגיאה:</label>
            <DatePicker id="invalidDate" value="" onChange={() => {}} invalid />
          </div>
          <div className={field}>
            <label htmlFor="disabledDate" className={label}>שדה מושבת:</label>
            <DatePicker id="disabledDate" value="2026-01-15" onChange={() => {}} disabled />
          </div>
        </section>

        <section className="p-gutter-xl rounded-lg border border-light-outline-variant bg-light-surface-container-lowest grid grid-cols-1 sm:grid-cols-2 gap-gutter-lg dark:border-dark-outline-variant dark:bg-dark-surface-container-lowest">
          <h2 className="sm:col-span-2 font-headline text-title-lg text-light-on-surface dark:text-dark-on-surface">רשימות בחירה</h2>
          <div className={field}>
            <span id="tenantLabel" className={label}>בחר דייר (8 אפשרויות, עם חיפוש)</span>
            <SearchableSelect name="tenant" value={form.tenant} onChange={onChange} aria-labelledby="tenantLabel" searchPlaceholder="חיפוש דייר או דירה...">
              <option value="">בחר דייר...</option>
              {TENANTS.map((t, i) => (
                <option key={t} value={i + 1}>{t}</option>
              ))}
            </SearchableSelect>
          </div>
          <div className={field}>
            <span id="methodLabel" className={label}>אמצעי תשלום (3 אפשרויות, בלי חיפוש)</span>
            <SearchableSelect name="method" value={form.method} onChange={onChange} aria-labelledby="methodLabel">
              <option value="מזומן">מזומן</option>
              <option value="העברה בנקאית">העברה בנקאית</option>
              <option value="צ׳ק">צ׳ק</option>
            </SearchableSelect>
          </div>
          <div className={field}>
            <span id="yearLabel" className={label}>שנה (חיפוש מאולץ, מספרים)</span>
            <SearchableSelect name="year" value={form.year} onChange={onChange} aria-labelledby="yearLabel" searchable mono searchPlaceholder="חיפוש שנה...">
              {[2027, 2026, 2025, 2024].map((y) => (
                <option key={y} value={y}>{y}</option>
              ))}
            </SearchableSelect>
          </div>
          <div className={field}>
            <span id="invalidSelectLabel" className={label}>שדה במצב שגיאה</span>
            <SearchableSelect value="" onChange={() => {}} invalid aria-labelledby="invalidSelectLabel">
              <option value="">בחר...</option>
              <option value="a">אפשרות א׳</option>
            </SearchableSelect>
          </div>
        </section>

        <button
          type="button"
          onClick={() => setShowExpense(true)}
          className="self-start px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-lg"
        >
          פתח טופס הוצאה קיים (ExpenseForm)
        </button>
        {showExpense && (
          <ExpenseForm
            expense={expense}
            newExpense={expense}
            isEditing={false}
            categories={['תחזוקה שוטפת', 'ניקיון', 'חשמל', 'מים', 'גינון', 'מעלית', 'ביטוח', 'שיפוצים']}
            expenseTypes={['קבועה', 'משתנה']}
            paymentMethods={['מזומן', 'העברה בנקאית', "צ'ק", 'אשראי']}
            checks={checks}
            setChecks={setChecks}
            validationErrors={validationErrors}
            setValidationErrors={setValidationErrors}
            loading={false}
            error={null}
            isUploading={false}
            fileInputRef={{ current: null }}
            cameraInputRef={{ current: null }}
            onExpenseInputChange={onExpenseChange}
            onPaymentMethodChange={onExpenseChange}
            onFileUpload={() => {}}
            onCameraCapture={() => {}}
            onRemoveUploadedFile={() => {}}
            onSave={(e) => { e?.preventDefault?.(); setValidationErrors({ date: 'שדה חובה (דוגמה)' }); }}
            onCancel={() => setShowExpense(false)}
            formatFileSize={(n) => `${n}`}
            onViewInvoice={() => {}}
          />
        )}

        <pre dir="ltr" className="p-gutter-lg rounded-md bg-light-surface-container-low font-mono text-mono-md text-light-on-surface dark:bg-dark-surface-container-low dark:text-dark-on-surface">
          {JSON.stringify(form, null, 2)}
        </pre>
      </div>
    </div>
  );
}
