import React, { useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import styles from './ExpensesModal.module.css';
import { Plus, X, Upload, Camera, Trash, Eye, Check } from 'lucide-react';
import DatePicker from '../../components/ui/DatePicker';
import SearchableSelect from '../../components/ui/SearchableSelect';
import Spinner from '../../components/ui/Spinner';
import { toast } from '../../components/ui/feedback';

const ExpensesModal = ({
  isOpen,
  onClose,
  isEditing,
  expense,
  newExpense,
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
  formatFileSize,
  onViewInvoice
}) => {
  // Handle ESC key
  useEffect(() => {
    const handleEscKey = (event) => {
      if (event.key === 'Escape' && isOpen) {
        onClose();
      }
    };

    if (isOpen) {
      document.addEventListener('keydown', handleEscKey);
      document.body.classList.add(styles.noScroll);
    }

    return () => {
      document.removeEventListener('keydown', handleEscKey);
      document.body.classList.remove(styles.noScroll);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const currentExpense = isEditing ? expense : newExpense;

  return createPortal(
    <div className={styles.modalOverlay}>
      <div className={styles.modalContent}>
        {/* Modal Header */}
        <div className={styles.modalHeader}>
          <h3>{isEditing ? "עריכת הוצאה" : "הוספת הוצאה חדשה"}</h3>
          <button className={styles.closeButton} onClick={onClose} type="button">
            <X size={20} />
          </button>
        </div>

        {/* Error Message */}
        {error && (
          <div className={styles.errorMessage}>
            {error}
          </div>
        )}

        {/* Modal Body */}
        <div className={styles.modalBody}>
          <div className={styles.formGrid}>
            {/* Date Field */}
            <div className={styles.formGroup}>
              <label>תאריך: *</label>
              <DatePicker
                name="date"
                value={currentExpense.date || ''}
                onChange={onExpenseInputChange}
                disabled={currentExpense.paymentMethod === "צ'ק"}
                required
                invalid={!!validationErrors.date}
                aria-label="תאריך"
                inputClassName="min-h-[44px]"
              />
              {validationErrors.date && (
                <div className={styles.validationError}>
                  {validationErrors.date}
                </div>
              )}
            </div>

            {/* Description Field */}
            <div className={styles.formGroup}>
              <label>תיאור: *</label>
              <input
                type="text"
                name="description"
                value={currentExpense.description || ''}
                onChange={onExpenseInputChange}
                placeholder="תאר את ההוצאה"
                required
                className={validationErrors.description ? styles.invalid : ''}
              />
              {validationErrors.description && (
                <div className={styles.validationError}>
                  {validationErrors.description}
                </div>
              )}
            </div>

            {/* Amount Field */}
            <div className={styles.formGroup}>
              <label>סכום (₪): *</label>
              <input
                type="number"
                name="amount"
                value={currentExpense.amount || ''}
                onChange={onExpenseInputChange}
                placeholder="0.00"
                required
                className={validationErrors.amount ? styles.invalid : ''}
              />
              {validationErrors.amount && (
                <div className={styles.validationError}>
                  {validationErrors.amount}
                </div>
              )}
            </div>

            {/* Category Field */}
            <div className={styles.formGroup}>
              <label>קטגוריה:</label>
              <SearchableSelect
                name="category"
                value={currentExpense.category || 'תחזוקה שוטפת'}
                onChange={onExpenseInputChange}
                aria-label="קטגוריה"
                searchPlaceholder="חיפוש קטגוריה..."
                triggerClassName="min-h-[44px]"
              >
                {categories.map(category => (
                  <option key={category} value={category}>{category}</option>
                ))}
              </SearchableSelect>
            </div>

            {/* Expense Type Field */}
            <div className={styles.formGroup}>
              <label>סוג הוצאה:</label>
              <SearchableSelect
                name="expenseType"
                value={currentExpense.expenseType || 'משתנה'}
                onChange={onExpenseInputChange}
                aria-label="סוג הוצאה"
                triggerClassName="min-h-[44px]"
              >
                {expenseTypes.map(type => (
                  <option key={type} value={type}>{type}</option>
                ))}
              </SearchableSelect>
            </div>

            {/* Payment Method Field */}
            <div className={styles.formGroup}>
              <label>אמצעי תשלום:</label>
              <SearchableSelect
                name="paymentMethod"
                value={currentExpense.paymentMethod || 'מזומן'}
                onChange={onPaymentMethodChange}
                aria-label="אמצעי תשלום"
                searchPlaceholder="חיפוש אמצעי תשלום..."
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
            </div>

            {/* Check Payment Fields */}
            {currentExpense.paymentMethod === "צ'ק" && (
              <div className={styles.checkSection}>
                <div className={styles.checkHeader}>
                  <h4>פרטי צ'קים</h4>
                  <button
                    type="button"
                    className={styles.addCheckButton}
                    onClick={() => {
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

                      setChecks([...checks, { checkNumber: '', checkMaturityDate: newDate, amount: '' }]);
                    }}
                  >
                    <Plus size={16} />
                    הוסף צ'ק
                  </button>
                </div>

                {checks.map((check, index) => (
                  <div key={index} className={styles.checkRow}>
                    <div className={styles.checkFields}>
                      <div className={styles.formGroup}>
                        <label>מספר צ'ק: *</label>
                        <input
                          type="text"
                          value={check.checkNumber}
                          onChange={(e) => {
                            const newChecks = [...checks];
                            newChecks[index].checkNumber = e.target.value;
                            setChecks(newChecks);

                            if (validationErrors.checks?.[`check_${index}`]?.checkNumber) {
                              setValidationErrors(prev => {
                                const newErrors = { ...prev };
                                if (newErrors.checks?.[`check_${index}`]) {
                                  delete newErrors.checks[`check_${index}`].checkNumber;
                                  if (Object.keys(newErrors.checks[`check_${index}`]).length === 0) {
                                    delete newErrors.checks[`check_${index}`];
                                  }
                                }
                                return newErrors;
                              });
                            }
                          }}
                          placeholder="מספר צ'ק"
                          required
                          className={validationErrors.checks?.[`check_${index}`]?.checkNumber ? styles.invalid : ''}
                        />
                        {validationErrors.checks?.[`check_${index}`]?.checkNumber && (
                          <div className={styles.validationError}>
                            {validationErrors.checks[`check_${index}`].checkNumber}
                          </div>
                        )}
                      </div>

                      <div className={styles.formGroup}>
                        <label>תאריך פירעון: *</label>
                        <DatePicker
                          value={check.checkMaturityDate}
                          aria-label="תאריך פירעון"
                          inputClassName="min-h-[44px]"
                          onChange={(e) => {
                            const newChecks = [...checks];
                            newChecks[index].checkMaturityDate = e.target.value;
                            setChecks(newChecks);

                            if (validationErrors.checks?.[`check_${index}`]?.checkMaturityDate) {
                              setValidationErrors(prev => {
                                const newErrors = { ...prev };
                                if (newErrors.checks?.[`check_${index}`]) {
                                  delete newErrors.checks[`check_${index}`].checkMaturityDate;
                                  if (Object.keys(newErrors.checks[`check_${index}`]).length === 0) {
                                    delete newErrors.checks[`check_${index}`];
                                  }
                                }
                                return newErrors;
                              });
                            }
                          }}
                          required
                          invalid={!!validationErrors.checks?.[`check_${index}`]?.checkMaturityDate}
                        />
                        {validationErrors.checks?.[`check_${index}`]?.checkMaturityDate && (
                          <div className={styles.validationError}>
                            {validationErrors.checks[`check_${index}`].checkMaturityDate}
                          </div>
                        )}
                      </div>

                      <div className={styles.formGroup}>
                        <label>סכום (₪): *</label>
                        <input
                          type="number"
                          value={check.amount}
                          onChange={(e) => {
                            const newChecks = [...checks];
                            newChecks[index].amount = e.target.value;
                            setChecks(newChecks);

                            if (validationErrors.checks?.[`check_${index}`]?.amount) {
                              setValidationErrors(prev => {
                                const newErrors = { ...prev };
                                if (newErrors.checks?.[`check_${index}`]) {
                                  delete newErrors.checks[`check_${index}`].amount;
                                  if (Object.keys(newErrors.checks[`check_${index}`]).length === 0) {
                                    delete newErrors.checks[`check_${index}`];
                                  }
                                }
                                return newErrors;
                              });
                            }
                          }}
                          placeholder="0.00"
                          min="0"
                          step="0.01"
                          required
                          className={validationErrors.checks?.[`check_${index}`]?.amount ? styles.invalid : ''}
                        />
                        {validationErrors.checks?.[`check_${index}`]?.amount && (
                          <div className={styles.validationError}>
                            {validationErrors.checks[`check_${index}`].amount}
                          </div>
                        )}
                      </div>
                    </div>

                    {checks.length > 1 && (
                      <button
                        type="button"
                        className={styles.removeCheckButton}
                        onClick={() => {
                          const newChecks = checks.filter((_, i) => i !== index);
                          setChecks(newChecks);
                        }}
                        title="מחק צ'ק"
                      >
                        <X size={16} />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* Paid To Field */}
            <div className={styles.formGroup}>
              <label>תשלום ל-:</label>
              <input
                type="text"
                name="paidTo"
                value={currentExpense.paidTo || ''}
                onChange={onExpenseInputChange}
                placeholder="תשלום ל"
              />
            </div>

            {/* Vendor Field */}
            <div className={styles.formGroup}>
              <label>שם ספק:</label>
              <input
                type="text"
                name="vendor"
                value={currentExpense.vendor || ''}
                onChange={onExpenseInputChange}
                placeholder="שם הספק (אופציונלי)"
              />
            </div>

            {/* Invoice Number Field */}
            <div className={styles.formGroup}>
              <label>מספר חשבונית:</label>
              <input
                type="text"
                name="invoiceNumber"
                value={currentExpense.invoiceNumber || ''}
                onChange={onExpenseInputChange}
                placeholder="מספר חשבונית (אופציונלי)"
              />
            </div>
          </div>

          {/* File Upload Section */}
          <div className={styles.fileUploadSection}>
            <label className={styles.sectionLabel}>העלאת קובץ/תמונה:</label>
            <div className={styles.fileUploadContainer}>
              <input
                type="file"
                ref={fileInputRef}
                onChange={onFileUpload}
                accept="image/*,.pdf"
                style={{ display: 'none' }}
              />

              <input
                type="file"
                ref={cameraInputRef}
                onChange={onCameraCapture}
                accept="image/*"
                capture="environment"
                style={{ display: 'none' }}
              />

              <div className={styles.uploadButtons}>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className={styles.uploadButton}
                  disabled={isUploading}
                >
                  <Upload size={16} />
                  בחר קובץ
                </button>

                <button
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  className={styles.cameraButton}
                  disabled={isUploading}
                >
                  <Camera size={16} />
                  צלם תמונה
                </button>
              </div>

              {isUploading && (
                <div className={styles.uploadStatus} role="status">
                  <Spinner size="sm" decorative />
                  מעלה קובץ לשרת...
                </div>
              )}

              {currentExpense.uploadedFile && (
                <div className={styles.uploadedFileInfo}>
                  <div className={styles.fileDetails}>
                    <span className={styles.fileName}>📎 {currentExpense.uploadedFile.name}</span>
                    <span className={styles.fileSize}>({formatFileSize(currentExpense.uploadedFile.size)})</span>
                  </div>
                  <button
                    type="button"
                    onClick={onRemoveUploadedFile}
                    className={styles.removeFileButton}
                    title="הסר קובץ"
                  >
                    <Trash size={16} />
                  </button>
                </div>
              )}

              {currentExpense.receiptImageURL && !currentExpense.uploadedFile && (
                <div className={styles.existingFilePreview}>
                  <div
                    className={styles.filePreviewIcon}
                    onClick={() => onViewInvoice && onViewInvoice(currentExpense.receiptImageURL)}
                    title="לחץ לצפייה בקובץ"
                  >
                    <Eye size={24} />
                    <span>קובץ קיים</span>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Invoice Image Preview */}
          {currentExpense.invoiceImage && (
            <div className={styles.imagePreviewSection}>
              <label className={styles.sectionLabel}>תמונת חשבונית:</label>
              <div className={styles.invoiceImageContainer}>
                <img
                  src={currentExpense.invoiceImage}
                  alt="תמונת חשבונית"
                  className={styles.invoiceImagePreview}
                />
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className={styles.modalFooter}>
          <button
            className={styles.cancelButton}
            onClick={onClose}
            disabled={loading}
            type="button"
          >
            ביטול
          </button>
          <button
            className={`${styles.saveButton} ${isEditing ? styles.updateButton : ''}`}
            onClick={onSave}
            disabled={loading}
            aria-busy={loading || undefined}
            style={loading ? { cursor: 'wait' } : undefined}
            type="button"
          >
            {loading ? (
              <>
                <Spinner size="sm" tone="onPrimary" decorative />
                {isEditing ? 'שומר שינויים...' : 'מוסיף הוצאה...'}
              </>
            ) : isEditing ? (
              <>
                <Check size={20} />
                <span className={styles.buttonTextDesktop}>עדכן הוצאה</span>
              </>
            ) : 'הוסף הוצאה'}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default ExpensesModal;