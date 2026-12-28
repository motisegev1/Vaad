import { authStorage } from '../../utils/authStorage';
import React, { useState, useEffect } from 'react';
import { Icon, Dialog, Button, btnOutline, inputBase } from '../../components/ui/kit';
import { addUserManager } from '../../Fetch/fetchUser';
import { toast } from '../../components/ui/feedback';
import { isValidEmail, isValidPhone } from '../../utils/formValidation';
import { messageFromBody } from '../../utils/apiError';

const SimpleUserForm = ({ onSave, onCancel, forceManager = false }) => {
  const [formData, setFormData] = useState({
    FullName: '',
    Email: '',
    Phone: '',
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
    const userData = JSON.parse(authStorage.getItem('user'));
    return userData?.buildingId;
  };

  // Validate form
  const validateForm = () => {
    const newErrors = {};

    if (!formData.FullName?.trim()) {
      newErrors.FullName = 'שדה חובה — יש למלא שם מלא';
    }

    if (!formData.Email?.trim()) {
      newErrors.Email = 'שדה חובה — יש להזין אימייל';
    } else if (!isValidEmail(formData.Email)) {
      newErrors.Email = 'אימייל לא תקין';
    }

    if (!formData.Phone?.trim()) {
      newErrors.Phone = 'שדה חובה — יש להזין טלפון';
    } else if (!isValidPhone(formData.Phone)) {
      newErrors.Phone = 'מספר טלפון לא תקין (9-10 ספרות)';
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
        toast.error('לא נמצא מזהה בניין');
        setLoading(false);
        return;
      }

      const payload = {
        ...formData,
        FullName: formData.FullName.trim(),
        Email: formData.Email.trim(),
        Phone: formData.Phone.trim(),
        BuildingId: buildingId
      };

      const data = await addUserManager(payload);

      // Show success message
      const successMessage = data?.message || data?.Message || 'המשתמש נוסף בהצלחה';

      // No password: a new manager / vaad member sets one through "שכחתי סיסמה" (explained in the welcome e-mail)
      toast.success(successMessage, 'כדי להיכנס, המשתמש יגדיר סיסמה דרך "שכחתי סיסמה" בדף הכניסה');

      // Trigger refresh event
      window.dispatchEvent(new Event('userDataChanged'));

      // Call parent callback
      onSave(data);

    } catch (error) {
      console.error('Error adding user:', error);
      toast.error('שגיאה בהוספת המשתמש', messageFromBody(error.message, 0, 'בדוק את החיבור לאינטרנט ונסה שוב.'));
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
          <Button type="submit" form="simple-user-form" className="flex-1 sm:flex-none" icon="check" loading={loading} loadingText="מוסיף משתמש...">
            הוסף משתמש
          </Button>
        </>
      )}
    >
      <form id="simple-user-form" onSubmit={handleSubmit} className="flex flex-col gap-gutter-lg" noValidate>
        <div className="flex flex-col gap-gutter-xs">
          <label htmlFor="FullName" className={labelClass}>שם מלא <span className="text-light-error">*</span></label>
          <input type="text" id="FullName" name="FullName" value={formData.FullName} onChange={handleInputChange} placeholder="הכנס שם מלא" disabled={loading} required
            aria-invalid={!!errors.FullName} aria-describedby={errors.FullName ? 'FullName-error' : undefined} className={fieldInput('FullName')} />
          <FieldError name="FullName" />
        </div>

        <div className="flex flex-col gap-gutter-xs">
          <label htmlFor="userEmailField" className={labelClass}>דואר אלקטרוני <span className="text-light-error">*</span></label>
          <input type="email" id="userEmailField" name="Email" value={formData.Email} onChange={handleInputChange} placeholder="example@email.com"
            autoComplete="new-password" data-form-type="other" data-lpignore="true" disabled={loading} dir="ltr" required
            aria-invalid={!!errors.Email} aria-describedby={errors.Email ? 'Email-error' : undefined} className={`${fieldInput('Email')} text-right`} />
          <FieldError name="Email" />
        </div>

        <div className="flex flex-col gap-gutter-xs">
          <label htmlFor="Phone" className={labelClass}>טלפון <span className="text-light-error">*</span></label>
          <input type="tel" id="Phone" name="Phone" value={formData.Phone} onChange={handleInputChange} placeholder="050-1234567" disabled={loading} dir="ltr" required
            aria-invalid={!!errors.Phone} aria-describedby={errors.Phone ? 'Phone-error' : undefined} className={`${fieldInput('Phone')} font-mono tabular-nums text-right`} />
          <FieldError name="Phone" />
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
