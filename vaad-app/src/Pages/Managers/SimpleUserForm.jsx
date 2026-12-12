import React, { useState, useEffect } from 'react';
import { Icon, Dialog, Spinner, btnPrimary, btnOutline, inputBase } from '../../components/ui/kit';
import { addUserManager } from '../../Fetch/fetchUser';

const SimpleUserForm = ({ onSave, onCancel, forceManager = false }) => {
  const [formData, setFormData] = useState({
    FullName: '',
    Email: '',
    Phone: '',
    PasswordHash: '',
    IsManager: 'כן',  // Default to manager for new users
    IsVaad: 'לא',
    IsTenant: 'כן'     // Default to tenant for new users
  });

  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(false);

  // Force clear email field on component mount and after render to prevent autofill
  useEffect(() => {
    // Clear immediately
    setFormData(prev => ({
      ...prev,
      Email: ''
    }));

    // Also clear after a short delay to override browser autofill
    const timer = setTimeout(() => {
      setFormData(prev => ({
        ...prev,
        Email: ''
      }));
      
      // Also clear the DOM element directly
      const emailInput = document.getElementById('userEmailField');
      if (emailInput) {
        emailInput.value = '';
      }
    }, 100);

    return () => clearTimeout(timer);
  }, []);

  // Get building ID from localStorage
  const getBuildingId = () => {
    const userData = JSON.parse(localStorage.getItem('user'));
    return userData?.buildingId;
  };

  // Validate form
  const validateForm = () => {
    const newErrors = {};

    if (!formData.FullName?.trim()) {
      newErrors.FullName = 'שם מלא הוא שדה חובה';
    }

    if (!formData.Email?.trim()) {
      newErrors.Email = 'אימייל הוא שדה חובה';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.Email)) {
      newErrors.Email = 'אימייל לא תקין';
    }

    if (!formData.Phone?.trim()) {
      newErrors.Phone = 'טלפון הוא שדה חובה';
    } else if (!/^[0-9-]+$/.test(formData.Phone.replace(/\s/g, ''))) {
      newErrors.Phone = 'מספר טלפון לא תקין';
    }

    return newErrors;
  };

  // Handle input change
  const handleInputChange = (e) => {
    const { name, value, type, checked } = e.target;
    
    if (type === 'checkbox') {
      setFormData(prev => ({
        ...prev,
        [name]: checked ? 'כן' : 'לא'
      }));
    } else {
      setFormData(prev => ({
        ...prev,
        [name]: value
      }));
    }

    // Clear error for this field
    if (errors[name]) {
      setErrors(prev => ({
        ...prev,
        [name]: ''
      }));
    }
  };

  // Handle form submit
  const handleSubmit = async (e) => {
    e.preventDefault();

    const validationErrors = validateForm();
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    setLoading(true);

    try {
      const buildingId = getBuildingId();
      
      if (!buildingId) {
        alert('לא נמצא מזהה בניין');
        setLoading(false);
        return;
      }

      const payload = {
        ...formData,
        BuildingId: buildingId
      };

      // If password is empty, don't send it (backend will generate)
      if (!payload.PasswordHash) {
        delete payload.PasswordHash;
      }

      const data = await addUserManager(payload);

      // Show success message
      let successMessage = data.message || 'המשתמש נוסף בהצלחה';
      
      if (data.TemporaryPassword) {
        successMessage += `\n\nסיסמה זמנית: ${data.TemporaryPassword}\n\nאנא שמור את הסיסמה ושלח אותה למשתמש`;
      }

      alert(successMessage);

      // Trigger refresh event
      window.dispatchEvent(new Event('userDataChanged'));

      // Call parent callback
      onSave(data);

    } catch (error) {
      console.error('Error adding user:', error);
      alert(error.message || 'שגיאה בהוספת המשתמש');
    } finally {
      setLoading(false);
    }
  };

  // ESC closes the dialog
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape' && !loading) onCancel();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [loading, onCancel]);

  const fieldInput = (name) => `${inputBase} min-h-[44px] ${errors[name] ? '!border-light-error focus:!ring-light-error/20' : ''}`;
  const labelClass = 'font-label text-label-lg text-light-on-surface';
  const FieldError = ({ name }) => errors[name]
    ? <span id={`${name}-error`} className="font-label text-label-sm text-light-error">{errors[name]}</span>
    : null;

  return (
    <Dialog
      title="הוספת משתמש חדש לבניין"
      subtitle="משתמש עם הרשאת מנהל במערכת"
      icon="person_add"
      onClose={onCancel}
      closeDisabled={loading}
      size="sm:max-w-lg"
      footer={(
        <>
          <button type="button" onClick={onCancel} className={`${btnOutline} flex-1 sm:flex-none`} disabled={loading}>ביטול</button>
          <button type="submit" form="simple-user-form" className={`${btnPrimary} flex-1 sm:flex-none`} disabled={loading}>
            {loading ? <Spinner className="w-4 h-4 border-2 border-light-on-primary" /> : <Icon name="check" />}
            {loading ? 'שומר...' : 'הוסף משתמש'}
          </button>
        </>
      )}
    >
      <form id="simple-user-form" onSubmit={handleSubmit} className="flex flex-col gap-gutter-lg" noValidate>
        <div className="flex flex-col gap-gutter-xs">
          <label htmlFor="FullName" className={labelClass}>שם מלא <span className="text-light-error">*</span></label>
          <input type="text" id="FullName" name="FullName" value={formData.FullName} onChange={handleInputChange} placeholder="הכנס שם מלא" disabled={loading}
            aria-invalid={!!errors.FullName} aria-describedby={errors.FullName ? 'FullName-error' : undefined} className={fieldInput('FullName')} />
          <FieldError name="FullName" />
        </div>

        <div className="flex flex-col gap-gutter-xs">
          <label htmlFor="userEmailField" className={labelClass}>דואר אלקטרוני <span className="text-light-error">*</span></label>
          <input type="email" id="userEmailField" name="Email" value={formData.Email} onChange={handleInputChange} placeholder="example@email.com"
            autoComplete="new-password" data-form-type="other" data-lpignore="true" disabled={loading} dir="ltr"
            aria-invalid={!!errors.Email} aria-describedby={errors.Email ? 'Email-error' : undefined} className={`${fieldInput('Email')} text-right`} />
          <FieldError name="Email" />
        </div>

        <div className="flex flex-col gap-gutter-xs">
          <label htmlFor="Phone" className={labelClass}>טלפון <span className="text-light-error">*</span></label>
          <input type="tel" id="Phone" name="Phone" value={formData.Phone} onChange={handleInputChange} placeholder="050-1234567" disabled={loading} dir="ltr"
            aria-invalid={!!errors.Phone} aria-describedby={errors.Phone ? 'Phone-error' : undefined} className={`${fieldInput('Phone')} font-mono tabular-nums text-right`} />
          <FieldError name="Phone" />
        </div>

        <div className="flex flex-col gap-gutter-xs">
          <label htmlFor="PasswordHash" className={labelClass}>סיסמה (אופציונלי)</label>
          <input type="password" id="PasswordHash" name="PasswordHash" value={formData.PasswordHash} onChange={handleInputChange} placeholder="השאר ריק ליצירת סיסמה אוטומטית" disabled={loading}
            autoComplete="new-password" className={fieldInput('PasswordHash')} />
          <span className="font-label text-label-sm text-light-on-surface-variant">אם לא תוזן סיסמה, המערכת תיצור סיסמה זמנית אוטומטית</span>
        </div>

        <div className="p-gutter-md rounded-md bg-light-surface-container-low border border-light-outline-variant flex items-start gap-gutter-sm">
          <Icon name="admin_panel_settings" className="text-light-primary text-[20px]" />
          <div className="flex flex-col gap-[2px]">
            <span className="font-label text-label-lg text-light-on-surface">הרשאה: מנהל</span>
            <span className="font-label text-label-sm text-light-on-surface-variant">גישה מלאה למערכת הניהול של הבניין</span>
          </div>
        </div>
      </form>
    </Dialog>
  );
};

export default SimpleUserForm;
