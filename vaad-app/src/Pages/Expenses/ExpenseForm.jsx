import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import DatePicker from '../../components/ui/DatePicker';
import SearchableSelect from '../../components/ui/SearchableSelect';
import { Icon, SheetHandle, Spinner } from '../../components/ui/kit';
import { toast } from '../../components/ui/feedback';

const inputClass = (invalid, extra = '') =>
  `w-full min-h-[44px] px-gutter-md py-gutter-sm rounded border bg-light-surface-container-lowest font-body text-body-md text-light-on-surface placeholder:text-light-on-surface-variant placeholder:font-body focus:outline-none focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 transition-colors duration-state-change ${
    invalid ? 'border-light-error' : 'border-light-outline-variant'
  } ${extra}`;

const Field = ({ label, htmlFor, required, error, errorId, children }) => (
  <div className="flex flex-col gap-gutter-xs min-w-0">
    <label htmlFor={htmlFor} className="font-label text-label-lg text-light-on-surface">
      {label}
      {required && <span className="text-light-error"> *</span>}
    </label>
    {children}
    {error && (
      <p id={errorId} role="alert" className="font-label text-label-md text-light-error flex items-center gap-gutter-xs">
        <Icon name="error" className="text-[16px]" />
        {error}
      </p>
    )}
  </div>
);

const sectionClass =
  'p-gutter-lg lg:p-gutter-xl rounded-md bg-light-surface-container-low/50 border border-light-outline-variant';

const outlineButton =
  'inline-flex items-center justify-center gap-gutter-xs px-gutter-lg py-gutter-sm min-h-[44px] rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-label text-label-lg hover:bg-light-surface-container-low transition-colors duration-state-change disabled:opacity-50 disabled:cursor-not-allowed';

const ExpenseForm = ({
  expense,
  newExpense,
  isEditing,
  categories,
  expenseTypes,
  paymentMethods,
  checks,
  setChecks,
  validationErrors,
  setValidationErrors,
  loading,
  error,
  isUploading,
  fileInputRef,
  cameraInputRef,
  onExpenseInputChange,
  onPaymentMethodChange,
  onFileUpload,
  onCameraCapture,
  onRemoveUploadedFile,
  onSave,
  onCancel,
  formatFileSize,
  onViewInvoice,
  onDelete,
  deleting = false
}) => {
  // Handle ESC key (ignored while a select / date popover is open — it closes itself first)
  useEffect(() => {
    const handleEscKey = (event) => {
      if (event.key !== 'Escape') return;
      if (event.defaultPrevented || document.querySelector('[data-ui-popover]')) return;
      onCancel();
    };

    document.addEventListener('keydown', handleEscKey);

    return () => {
      document.removeEventListener('keydown', handleEscKey);
    };
  }, [onCancel]);

  const [removingFile, setRemovingFile] = useState(false);
  const handleRemoveUploadedFile = async () => {
    setRemovingFile(true);
    try {
      await onRemoveUploadedFile();
    } finally {
      setRemovingFile(false);
    }
  };

  const currentExpense = isEditing ? expense : newExpense;
  const isCheck = currentExpense.paymentMethod === "צ'ק";

  const clearCheckError = (index, field) => {
    if (validationErrors.checks?.[`check_${index}`]?.[field]) {
      setValidationErrors(prev => {
        const newErrors = { ...prev };
        if (newErrors.checks?.[`check_${index}`]) {
          delete newErrors.checks[`check_${index}`][field];
          if (Object.keys(newErrors.checks[`check_${index}`]).length === 0) {
            delete newErrors.checks[`check_${index}`];
          }
        }
        return newErrors;
      });
    }
  };

  const updateCheck = (index, field, value) => {
    const newChecks = [...checks];
    newChecks[index][field] = value;
    setChecks(newChecks);
    clearCheckError(index, field);
  };

  const addCheck = () => {
    const hasEmptyChecks = checks.some(check =>
      !check.checkNumber || !check.checkMaturityDate || !check.amount
    );

    if (hasEmptyChecks) {
      toast.info('אנא מלא את כל פרטי הצ\'קים הקיימים לפני הוספת צ\'ק חדש');
      return;
    }

    let newDate = '';
    if (checks.length > 0 && checks[checks.length - 1].checkMaturityDate) {
      const lastDate = new Date(checks[checks.length - 1].checkMaturityDate);
      lastDate.setMonth(lastDate.getMonth() + 1);
      newDate = lastDate.toISOString().split('T')[0];
    }

    setChecks([...checks, { checkNumber: '', checkMaturityDate: newDate, amount: '', checkStatus: 'pending' }]);
  };

  const title = isEditing ? 'עריכת הוצאה' : 'הוספת הוצאה חדשה';

  return createPortal(
    <div
      className="tw fixed inset-0 z-[1000] flex items-end sm:items-center justify-center bg-light-inverse-surface/50 sm:p-gutter-lg"
      dir="rtl"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onCancel(); }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="expense-modal-title"
        data-expense-form=""
        className="w-full sm:max-w-3xl h-[95dvh] rounded-t-lg sm:h-auto sm:max-h-[92vh] bg-light-surface-container-lowest sm:rounded-lg sm:border border-light-outline-variant overflow-hidden flex flex-col font-body text-light-on-surface"
      >
        <SheetHandle onClose={onCancel} />
        {/* Header */}
        <header className="px-gutter-lg lg:px-section py-gutter-lg lg:py-gutter-xl border-b border-light-outline-variant flex items-center justify-between gap-gutter-md shrink-0">
          <div className="flex items-center gap-gutter-md min-w-0">
            <div className="w-10 h-10 rounded-md bg-light-primary-soft text-light-on-primary-soft flex items-center justify-center shrink-0">
              <Icon name={isEditing ? 'edit_note' : 'receipt_long'} className="text-[22px]" />
            </div>
            <div className="flex flex-col min-w-0">
              <h2 id="expense-modal-title" className="font-headline text-title-lg lg:text-headline-md text-light-on-surface">{title}</h2>
              <p className="font-body text-body-md text-light-on-surface-variant hidden sm:block">
                {isEditing ? 'עדכון פרטי ההוצאה והחשבונית המצורפת' : 'תיעוד הוצאה בקופת הבניין עם צירוף חשבונית'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="סגור חלון"
            className="w-9 h-9 shrink-0 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface-variant hover:text-light-on-surface hover:bg-light-surface-container-low inline-flex items-center justify-center"
          >
            <Icon name="close" className="text-[20px]" />
          </button>
        </header>

        <form
          noValidate
          data-native-checks
          className="flex-1 min-h-0 flex flex-col"
          onSubmit={(e) => { e.preventDefault(); onSave(); }}
        >
          <div className="flex-1 min-h-0 overflow-y-auto p-gutter-lg lg:p-section flex flex-col gap-gutter-lg lg:gap-gutter-xl">
            {error && (
              <div role="alert" className="p-gutter-md rounded-md bg-light-error-container text-light-on-error-container font-label text-label-lg flex items-start gap-gutter-sm">
                <Icon name="error" />
                <span>{error}</span>
              </div>
            )}

            {/* Section 1: core details */}
            <div className={`${sectionClass} grid grid-cols-1 md:grid-cols-2 gap-gutter-lg`}>
              <Field label="תאריך" htmlFor="expenseDate" required error={validationErrors.date} errorId="date-error">
                <DatePicker
                  id="expenseDate"
                  name="date"
                  value={currentExpense.date || ''}
                  onChange={onExpenseInputChange}
                  disabled={isCheck}
                  required
                  requiredMessage="שדה חובה — יש לבחור תאריך"
                  invalid={!!validationErrors.date}
                  aria-describedby={validationErrors.date ? 'date-error' : undefined}
                />
              </Field>

              <Field label="תיאור" htmlFor="expenseDescription" required error={validationErrors.description} errorId="description-error">
                <input
                  id="expenseDescription"
                  type="text"
                  name="description"
                  value={currentExpense.description || ''}
                  onChange={onExpenseInputChange}
                  placeholder="תאר את ההוצאה"
                  required
                  data-required-message="שדה חובה — יש למלא תיאור להוצאה"
                  className={inputClass(!!validationErrors.description)}
                  aria-describedby={validationErrors.description ? 'description-error' : undefined}
                />
              </Field>

              <Field label="סכום (₪)" htmlFor="expenseAmount" required error={validationErrors.amount} errorId="amount-error">
                <input
                  id="expenseAmount"
                  type="number"
                  name="amount"
                  dir="ltr"
                  step="0.01"
                  inputMode="decimal"
                  value={currentExpense.amount || ''}
                  onChange={onExpenseInputChange}
                  placeholder="0.00"
                  required
                  data-required-message="שדה חובה — יש להזין סכום"
                  className={inputClass(!!validationErrors.amount, 'font-mono text-mono-md text-left tabular-nums')}
                  aria-describedby={validationErrors.amount ? 'amount-error' : undefined}
                />
              </Field>

              <Field label="קטגוריה" htmlFor="expenseCategory">
                <SearchableSelect
                  id="expenseCategory"
                  name="category"
                  value={currentExpense.category || 'תחזוקה שוטפת'}
                  onChange={onExpenseInputChange}
                  searchPlaceholder="חיפוש קטגוריה..."
                  className="w-full"
                  triggerClassName="min-h-[44px]"
                >
                  {categories.map(category => (
                    <option key={category} value={category}>{category}</option>
                  ))}
                </SearchableSelect>
              </Field>

              <Field label="סוג הוצאה" htmlFor="expenseType">
                <SearchableSelect
                  id="expenseType"
                  name="expenseType"
                  value={currentExpense.expenseType || 'משתנה'}
                  onChange={onExpenseInputChange}
                  className="w-full"
                  triggerClassName="min-h-[44px]"
                >
                  {expenseTypes.map(type => (
                    <option key={type} value={type}>{type}</option>
                  ))}
                </SearchableSelect>
              </Field>

              <Field label="אמצעי תשלום" htmlFor="paymentMethod">
                <SearchableSelect
                  id="paymentMethod"
                  name="paymentMethod"
                  value={currentExpense.paymentMethod || 'מזומן'}
                  onChange={onPaymentMethodChange}
                  searchPlaceholder="חיפוש אמצעי תשלום..."
                  className="w-full"
                  triggerClassName="min-h-[44px]"
                >
                  {paymentMethods.map(method => (
                    <option
                      key={method}
                      value={method}
                      disabled={method === "צ'ק" && !currentExpense.date}
                    >
                      {method === "צ'ק" && !currentExpense.date ? "צ'ק (נדרש תאריך)" : method}
                    </option>
                  ))}
                </SearchableSelect>
              </Field>
            </div>

            {/* Checks */}
            {isCheck && (
              <div className={`${sectionClass} flex flex-col gap-gutter-md`}>
                <div className="flex items-center justify-between gap-gutter-md">
                  <h3 className="font-title text-title-md text-light-on-surface flex items-center gap-gutter-xs">
                    <Icon name="payments" className="text-light-primary" />
                    פרטי צ'קים
                  </h3>
                  {/* Editing: an expense is a single check (each check is saved as its own expense) */}
                  {!isEditing && (
                    <button type="button" onClick={addCheck} className={outlineButton}>
                      <Icon name="add" className="text-light-primary" />
                      הוסף צ'ק
                    </button>
                  )}
                </div>

                {checks.map((check, index) => {
                  const checkErrors = validationErrors.checks?.[`check_${index}`] || {};
                  return (
                    <div
                      key={index}
                      className="p-gutter-md rounded-md bg-light-surface-container-lowest border border-light-outline-variant flex items-start gap-gutter-sm"
                    >
                      <span className="mt-[30px] w-6 h-6 shrink-0 rounded-full bg-light-surface-container text-light-on-surface-variant font-mono text-label-sm inline-flex items-center justify-center tabular-nums">
                        {index + 1}
                      </span>
                      <div className="flex-1 min-w-0 grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                        <Field label="מספר צ'ק" htmlFor={`checkNumber-${index}`} required error={checkErrors.checkNumber}>
                          <input
                            id={`checkNumber-${index}`}
                            type="text"
                            value={check.checkNumber}
                            onChange={(e) => updateCheck(index, 'checkNumber', e.target.value)}
                            placeholder="מספר צ'ק"
                            required
                            className={inputClass(!!checkErrors.checkNumber, 'font-mono text-mono-md')}
                          />
                        </Field>

                        <Field label="תאריך פירעון" htmlFor={`checkMaturityDate-${index}`} required error={checkErrors.checkMaturityDate}>
                          <DatePicker
                            id={`checkMaturityDate-${index}`}
                            value={check.checkMaturityDate}
                            onChange={(e) => updateCheck(index, 'checkMaturityDate', e.target.value)}
                            required
                            invalid={!!checkErrors.checkMaturityDate}
                          />
                        </Field>

                        <Field label="סכום (₪)" htmlFor={`checkAmount-${index}`} required error={checkErrors.amount}>
                          <input
                            id={`checkAmount-${index}`}
                            type="number"
                            dir="ltr"
                            inputMode="decimal"
                            value={check.amount}
                            onChange={(e) => updateCheck(index, 'amount', e.target.value)}
                            placeholder="0.00"
                            min="0"
                            step="0.01"
                            required
                            className={inputClass(!!checkErrors.amount, 'font-mono text-mono-md text-left tabular-nums')}
                          />
                        </Field>

                        <Field label="סטטוס צ'ק" htmlFor={`checkStatus-${index}`}>
                          <SearchableSelect
                            id={`checkStatus-${index}`}
                            value={check.checkStatus === 'cleared' ? 'cleared' : 'pending'}
                            onChange={(e) => updateCheck(index, 'checkStatus', e.target.value)}
                            className="w-full"
                            triggerClassName="min-h-[44px]"
                          >
                            <option value="pending">לא נפרע</option>
                            <option value="cleared">נפרע</option>
                          </SearchableSelect>
                        </Field>
                      </div>

                      {!isEditing && checks.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setChecks(checks.filter((_, i) => i !== index))}
                          title="מחק צ'ק"
                          aria-label={`מחק צ'ק ${index + 1}`}
                          className="mt-[26px] w-9 h-9 shrink-0 rounded border border-light-outline-variant text-light-on-surface-variant hover:text-light-error hover:bg-light-error-container inline-flex items-center justify-center"
                        >
                          <Icon name="delete" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Section 2: vendor & invoice */}
            <div className={`${sectionClass} grid grid-cols-1 md:grid-cols-3 gap-gutter-lg`}>
              <Field label="תשלום ל-" htmlFor="paidTo">
                <input
                  id="paidTo"
                  type="text"
                  name="paidTo"
                  value={currentExpense.paidTo || ''}
                  onChange={onExpenseInputChange}
                  placeholder="שם המקבל"
                  className={inputClass(false)}
                />
              </Field>

              <Field label="שם ספק" htmlFor="vendor">
                <input
                  id="vendor"
                  type="text"
                  name="vendor"
                  value={currentExpense.vendor || ''}
                  onChange={onExpenseInputChange}
                  placeholder="שם הספק (אופציונלי)"
                  className={inputClass(false)}
                />
              </Field>

              <Field label="מספר חשבונית" htmlFor="invoiceNumber">
                <input
                  id="invoiceNumber"
                  type="text"
                  name="invoiceNumber"
                  value={currentExpense.invoiceNumber || ''}
                  onChange={onExpenseInputChange}
                  placeholder="אופציונלי"
                  className={inputClass(false, 'font-mono text-mono-md')}
                />
              </Field>
            </div>

            {/* Section 3: file upload */}
            <div className="flex flex-col gap-gutter-sm">
              <span className="font-label text-label-lg text-light-on-surface">העלאת קובץ / צילום חשבונית</span>

              <input
                type="file"
                ref={fileInputRef}
                onChange={onFileUpload}
                accept="image/*,.pdf"
                className="hidden"
              />
              <input
                type="file"
                ref={cameraInputRef}
                onChange={onCameraCapture}
                accept="image/*"
                capture="environment"
                className="hidden"
              />

              <div className="p-gutter-lg lg:p-gutter-xl rounded-md border border-dashed border-light-outline-variant bg-light-surface-container-low/30 flex flex-col items-center gap-gutter-md">
                <div className="flex flex-wrap items-center justify-center gap-gutter-md">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className={outlineButton}
                    disabled={isUploading}
                  >
                    <Icon name="upload_file" className="text-light-primary" />
                    בחר קובץ
                  </button>
                  <button
                    type="button"
                    onClick={() => cameraInputRef.current?.click()}
                    className={outlineButton}
                    disabled={isUploading}
                  >
                    <Icon name="photo_camera" className="text-light-primary" />
                    צלם תמונה
                  </button>
                </div>
                <p className="font-label text-label-md text-light-on-surface-variant">תמונה או PDF של החשבונית</p>

                {isUploading && (
                  <div role="status" className="flex items-center gap-gutter-sm font-label text-label-lg text-light-primary">
                    <Spinner size="sm" decorative />
                    מעלה קובץ לשרת...
                  </div>
                )}

                {currentExpense.uploadedFile && (
                  <div className="w-full max-w-md p-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-lowest flex items-center justify-between gap-gutter-sm">
                    <div className="flex items-center gap-gutter-sm min-w-0">
                      <Icon name="attach_file" className="text-light-primary" />
                      <span className="font-label text-label-lg text-light-on-surface truncate">{currentExpense.uploadedFile.name}</span>
                      <span className="font-mono text-label-sm text-light-on-surface-variant shrink-0" dir="ltr">
                        {formatFileSize(currentExpense.uploadedFile.size)}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={handleRemoveUploadedFile}
                      disabled={removingFile}
                      aria-busy={removingFile || undefined}
                      title={removingFile ? 'מסיר קובץ...' : 'הסר קובץ'}
                      aria-label={removingFile ? 'מסיר קובץ...' : 'הסר קובץ'}
                      className="w-8 h-8 shrink-0 rounded text-light-on-surface-variant hover:text-light-error hover:bg-light-error-container inline-flex items-center justify-center disabled:cursor-wait"
                    >
                      {removingFile ? <Spinner size="sm" tone="error" decorative /> : <Icon name="delete" />}
                    </button>
                  </div>
                )}

                {currentExpense.receiptImageURL && !currentExpense.uploadedFile && (
                  <button
                    type="button"
                    onClick={() => onViewInvoice && onViewInvoice(currentExpense.receiptImageURL)}
                    title="לחץ לצפייה בקובץ"
                    className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full bg-light-primary-soft text-light-on-primary-soft font-label text-label-md hover:bg-light-surface-container-high"
                  >
                    <Icon name="visibility" />
                    קובץ קיים — צפייה
                  </button>
                )}
              </div>

              {currentExpense.invoiceImage && (
                <div className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-md text-light-on-surface-variant">תמונת חשבונית:</span>
                  <img
                    src={currentExpense.invoiceImage}
                    alt="תמונת חשבונית"
                    className="max-h-64 w-auto self-start rounded-md border border-light-outline-variant object-contain bg-light-surface-container-low"
                  />
                </div>
              )}
            </div>
          </div>

          {/* Footer */}
          <div className="shrink-0 px-gutter-lg lg:px-section py-gutter-md lg:py-gutter-lg border-t border-light-outline-variant bg-light-surface-container-lowest flex items-center justify-end gap-gutter-md">
            {isEditing && onDelete && (
              <button data-edit
                type="button"
                onClick={onDelete}
                disabled={loading || deleting}
                aria-busy={deleting || undefined}
                title="מחיקת הוצאה"
                className="me-auto shrink-0 px-gutter-md py-gutter-sm min-h-[44px] rounded border border-light-error/40 text-light-error font-label text-label-lg inline-flex items-center justify-center gap-gutter-xs hover:bg-light-error-container disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {deleting ? <Spinner size="sm" tone="error" decorative /> : <Icon name="delete" />}
                <span className="hidden sm:inline">{deleting ? 'מוחק...' : 'מחיקה'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onCancel}
              disabled={loading}
              className="flex-1 sm:flex-none px-gutter-xl py-gutter-sm min-h-[44px] rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-label text-label-lg hover:bg-light-surface-container-low disabled:opacity-50"
            >
              ביטול
            </button>
            <button data-edit
              type="submit"
              disabled={loading}
              aria-busy={loading || undefined}
              className="flex-1 sm:flex-none px-gutter-xl py-gutter-sm min-h-[44px] rounded bg-light-primary text-light-on-primary font-label text-label-lg inline-flex items-center justify-center gap-gutter-xs hover:bg-light-primary-container transition-colors duration-state-change disabled:opacity-60 disabled:cursor-not-allowed [&[aria-busy=true]:disabled]:cursor-wait [&[aria-busy=true]:disabled]:opacity-90"
            >
              {loading ? (
                <>
                  <Spinner size="sm" tone="onPrimary" decorative />
                  {isEditing ? 'שומר שינויים...' : 'מוסיף הוצאה...'}
                </>
              ) : (
                <>
                  <Icon name="check" />
                  {isEditing ? 'עדכן הוצאה' : 'הוסף הוצאה'}
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
};

export default ExpenseForm;
