import React, { useState, useEffect } from 'react';
import { createManagementCompany, updateManagementCompany, validateManagementCompanyData } from '../../Fetch/fetchManagementCompany';
import ErrorPopup from '../../components/ErrorPopup/ErrorPopup';
import { Icon, Dialog, ToggleRow, Button, btnOutline, inputBase } from '../../components/ui/kit';
import { useApiWithErrorHandling } from '../../hooks/useApiWithErrorHandling';
import { messageFromBody } from '../../utils/apiError';

// onDelete (optional, edit mode): shows a delete button in the footer; the parent handles confirmation
const ManagementCompanyForm = ({ company, onSave, onCancel, buildingId, onDelete, deleting = false }) => {
  const [formData, setFormData] = useState({
    Name: '',
    ContactPerson: '',
    Phone: '',
    Email: '',
    Address: '',
    BuildingID: buildingId || null,
    IsActive: true // Add IsActive field with default true
  });

  const [fieldErrors, setFieldErrors] = useState({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [generalError, setGeneralError] = useState('');
  const [errorPopup, setErrorPopup] = useState({
    isOpen: false,
    title: '',
    message: ''
  });

  const { executeWithErrorHandling } = useApiWithErrorHandling();

  // Populate form when editing existing company
  useEffect(() => {
    if (company) {
      setFormData({
        ManagementCompanyID: company.ManagementCompanyID,
        Name: company.Name || '',
        ContactPerson: company.ContactPerson || '',
        Phone: company.Phone || '',
        Email: company.Email || '',
        Address: company.Address || '',
        BuildingID: company.BuildingID || buildingId,
        IsActive: company.IsActive !== undefined ? company.IsActive : true
      });
    } else {
      // Reset form for new company
      setFormData({
        Name: '',
        ContactPerson: '',
        Phone: '',
        Email: '',
        Address: '',
        BuildingID: buildingId || null,
        IsActive: true
      });
    }
  }, [company, buildingId]);

  // Clear errors when form data changes
  useEffect(() => {
    if (Object.keys(fieldErrors).length > 0) {
      setFieldErrors({});
    }
    if (generalError) {
      setGeneralError('');
    }
  }, [formData]);

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: value
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    
    if (isSubmitting) return;

    // Trimmed copy: the server rejects an e-mail with spaces around it
    const payload = Object.fromEntries(
      Object.entries(formData).map(([key, value]) => [key, typeof value === 'string' ? value.trim() : value])
    );

    // Validate form data
    const validation = validateManagementCompanyData(payload);
    
    if (!validation.isValid) {
      setGeneralError(validation.errors.join(', '));
      return;
    }

    setIsSubmitting(true);
    setGeneralError('');
    setFieldErrors({});

    try {

      let result;
      if (company) {
        // Update existing company
        result = await executeWithErrorHandling(
          () => updateManagementCompany(payload)
        );
      } else {
        // Create new company
        result = await executeWithErrorHandling(
          () => createManagementCompany(payload)
        );
      }


      // Extract the management company data from the API response
      let savedCompanyData;
      
      if (result.managementCompany) {
        // If API returns nested managementCompany object
        savedCompanyData = result.managementCompany;
      } else if (result.ManagementCompanyID || result.managementCompanyID) {
        // If API returns the company data directly
        savedCompanyData = result;
      } else {
        // Fallback: construct from form data + any returned IDs
        savedCompanyData = {
          ...formData,
          ManagementCompanyID: result.ManagementCompanyID || result.managementCompanyID || formData.ManagementCompanyID
        };
      }


      // Call the parent's onSave with the normalized data
      onSave(savedCompanyData);
      
    } catch (error) {
      
      // Handle non-network errors
      if (error.message !== 'NETWORK_ERROR') {
        // Handle specific field errors
        if (error.message.includes('email')) {
          setFieldErrors({ Email: 'כתובת דוא"ל לא תקינה או כבר קיימת במערכת' });
        } else if (error.message.includes('phone')) {
          setFieldErrors({ Phone: 'מספר טלפון לא תקין או כבר קיים במערכת' });
        } else if (error.message.includes('name')) {
          setFieldErrors({ Name: 'שם החברה כבר קיים במערכת' });
        } else if (error.message.includes('Building')) {
          setGeneralError('שגיאה בשדה Building - בדוק שהמודל מעודכן');
        } else {
          setGeneralError(messageFromBody(error.message, 0, 'שגיאה בשמירת חברת הניהול'));
        }
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCancel = () => {
    setFormData({
      Name: '',
      ContactPerson: '',
      Phone: '',
      Email: '',
      Address: '',
      BuildingID: buildingId || null,
      IsActive: true
    });
    setFieldErrors({});
    setGeneralError('');
    onCancel();
  };

  // ESC closes (unless a dropdown popover is open)
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('[data-ui-popover]') || isSubmitting || deleting) return;
      if (document.querySelectorAll('[role="dialog"]').length > 1) return; // a confirmation is open on top
      handleCancel();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });

  const fieldInput = (name) => `${inputBase} min-h-[44px] ${fieldErrors[name] ? '!border-light-error focus:!ring-light-error/20' : ''}`;
  const FieldError = ({ name }) => fieldErrors[name]
    ? <span id={`${name}-error`} className="font-label text-label-sm text-light-error">{fieldErrors[name]}</span>
    : null;
  const labelClass = 'font-label text-label-lg text-light-on-surface';

  return (
    <Dialog
      title={company ? 'עריכת חברת ניהול' : 'הוספת חברת ניהול חדשה'}
      subtitle={company ? company.Name : 'פרטי ההתקשרות עם חברת הניהול של הבניין'}
      icon={company ? 'edit' : 'shield_person'}
      onClose={handleCancel}
      closeDisabled={isSubmitting || deleting}
      size="sm:max-w-2xl"
      footer={(
        <>
          {company && onDelete && (
            <Button data-edit variant="danger" icon="delete" className="w-full sm:w-auto sm:me-auto" onClick={() => onDelete(company)} loading={deleting} loadingText="מוחק..." disabled={isSubmitting}>
              מחיקה
            </Button>
          )}
          <button type="button" className={`${btnOutline} flex-1 sm:flex-none`} onClick={handleCancel} disabled={isSubmitting || deleting}>ביטול</button>
          <Button data-edit
            type="submit"
            form="management-company-form"
            className="flex-1 sm:flex-none"
            icon="check"
            disabled={deleting}
            loading={isSubmitting}
            loadingText={company ? 'שומר שינויים...' : 'יוצר חברת ניהול...'}
          >
            {company ? 'עדכן' : 'שמור'}
          </Button>
        </>
      )}
    >
      <form id="management-company-form" onSubmit={handleSubmit} noValidate data-native-checks className="flex flex-col gap-gutter-lg">
        {generalError && (
          <div role="alert" className="p-gutter-md rounded-md bg-light-error-container text-light-on-error-container font-label text-label-lg flex items-start gap-gutter-sm">
            <Icon name="error" />
            <span>{generalError}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-lg">
          <div className="flex flex-col gap-gutter-xs">
            <label htmlFor="Name" className={labelClass}>שם החברה <span className="text-light-error">*</span></label>
            <input type="text" id="Name" name="Name" value={formData.Name} onChange={handleInputChange} required placeholder="הזן שם חברת הניהול" disabled={isSubmitting}
              aria-invalid={!!fieldErrors.Name} aria-describedby={fieldErrors.Name ? 'Name-error' : undefined} className={fieldInput('Name')} />
            <FieldError name="Name" />
          </div>
          <div className="flex flex-col gap-gutter-xs">
            <label htmlFor="ContactPerson" className={labelClass}>איש קשר</label>
            <input type="text" id="ContactPerson" name="ContactPerson" value={formData.ContactPerson} onChange={handleInputChange} placeholder="הזן שם איש הקשר" disabled={isSubmitting}
              aria-invalid={!!fieldErrors.ContactPerson} className={fieldInput('ContactPerson')} />
            <FieldError name="ContactPerson" />
          </div>
          <div className="flex flex-col gap-gutter-xs">
            <label htmlFor="Phone" className={labelClass}>טלפון</label>
            <input type="tel" id="Phone" name="Phone" value={formData.Phone} onChange={handleInputChange} placeholder="הזן מספר טלפון" disabled={isSubmitting}
              aria-invalid={!!fieldErrors.Phone} aria-describedby={fieldErrors.Phone ? 'Phone-error' : undefined} className={`${fieldInput('Phone')} font-mono tabular-nums`} />
            <FieldError name="Phone" />
          </div>
          <div className="flex flex-col gap-gutter-xs">
            <label htmlFor="Email" className={labelClass}>דוא"ל</label>
            <input type="email" id="Email" name="Email" value={formData.Email} onChange={handleInputChange} placeholder="הזן כתובת דוא״ל" disabled={isSubmitting} dir="ltr"
              aria-invalid={!!fieldErrors.Email} aria-describedby={fieldErrors.Email ? 'Email-error' : undefined} className={`${fieldInput('Email')} text-right`} />
            <FieldError name="Email" />
          </div>
          <div className="flex flex-col gap-gutter-xs sm:col-span-2">
            <label htmlFor="Address" className={labelClass}>כתובת</label>
            <textarea id="Address" name="Address" value={formData.Address} onChange={handleInputChange} placeholder="הזן כתובת חברת הניהול" disabled={isSubmitting} rows={3}
              aria-invalid={!!fieldErrors.Address} className={`${fieldInput('Address')} resize-y`} />
            <FieldError name="Address" />
          </div>
        </div>

        <ToggleRow
          checked={!!formData.IsActive}
          onChange={(e) => setFormData(prev => ({ ...prev, IsActive: e.target.checked }))}
          icon="verified"
          label="חברה פעילה"
          hint={formData.IsActive ? 'החברה מוצגת כחברת הניהול הפעילה של הבניין' : 'החברה תוצג תחת "לא פעילות"'}
        />
      </form>

      <ErrorPopup
        isOpen={errorPopup.isOpen}
        onClose={() => setErrorPopup({ isOpen: false, title: '', message: '' })}
        title={errorPopup.title}
        message={errorPopup.message}
      />
    </Dialog>
  );
};

export default ManagementCompanyForm;
