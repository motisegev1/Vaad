import { authStorage } from '../../utils/authStorage';
import React, { useState, useEffect } from 'react';
import { Dialog, Button, btnOutline } from '../../components/ui/kit';
import { addUserManager } from '../../Fetch/fetchUser';
import { toast } from '../../components/ui/feedback';
import { PermissionPicker, TextField, footerColumns, validateUser } from './UserFields';
import ExistingPersonDialog from '../Users/ExistingPersonDialog';
import { messageFromBody } from '../../utils/apiError';

/** What to tell after adding: a new user sets a password; an existing one keeps his login and details. */
const loginNote = (data) => {
  if (!data?.isExistingUser) return 'כדי להיכנס, המשתמש יגדיר סיסמה דרך "שכחתי סיסמה" בדף הכניסה';
  const kept = data.keptDetails?.length ? `נשמרו הפרטים שכבר היו לו, ולא מה שהוקלד: ${data.keptDetails.join(', ')}. ` : '';
  return `${kept}הכניסה עם ${data.email} והסיסמה הקיימת שלו. אם אין לו סיסמה, יגדיר אותה דרך "שכחתי סיסמה".`;
};

const cleanName = (name) => (name || '').trim().replace(/\s+/g, ' ');

const SimpleUserForm = ({ onSave, onCancel, forceManager = false }) => {
  const [formData, setFormData] = useState({
    FullName: '',
    Email: '',
    Phone: '',
    IsManager: 'כן',  // Default to manager for new users
    IsVaad: 'לא',
    IsTenant: 'כן',    // Default to tenant for new users
    ViewOnly: false    // true = may see the building but not add, edit or delete
  });

  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(false);
  const [personConflict, setPersonConflict] = useState(null); // the server's "person_exists" answer: the phone is someone's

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

  const field = (name) => ({
    name, value: formData[name], error: errors[name], disabled: loading,
    onChange: (e) => {
      const { value } = e.target;
      setFormData(prev => ({ ...prev, [name]: value }));
      if (errors[name]) setErrors(prev => ({ ...prev, [name]: '' }));
    },
  });

  // existingPerson: the answer in ExistingPersonDialog ('same' / 'new')
  const handleSubmit = async (e, existingPerson, useNewEmail = false) => {
    e?.preventDefault();
    setPersonConflict(null);

    const validationErrors = validateUser(formData);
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
        BuildingId: buildingId,
        ...(existingPerson && { ExistingPerson: existingPerson, UseNewEmail: useNewEmail })
      };

      const data = await addUserManager(payload);

      // Show success message
      const successMessage = data?.message || data?.Message || 'המשתמש נוסף בהצלחה';

      toast.success(successMessage, loginNote(data));

      // Trigger refresh event
      window.dispatchEvent(new Event('userDataChanged'));

      // Call parent callback
      onSave(data);

    } catch (error) {
      if (error.code === 'person_exists') {
        setPersonConflict(error.body);
        return;
      }
      console.error('Error adding user:', error);
      toast.error('שגיאה בהוספת המשתמש', messageFromBody(error.message, 0, 'בדוק את החיבור לאינטרנט ונסה שוב.'));
    } finally {
      setLoading(false);
    }
  };

  // ESC closes the dialog
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== 'Escape' || loading) return;
      if (personConflict) setPersonConflict(null);
      else onCancel();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [loading, onCancel, personConflict]);

  return (
    <>
    <Dialog
      sheet
      title="הוספת משתמש חדש לבניין"
      subtitle="פרטי המשתמש וסוג ההרשאה שלו"
      icon="person_add"
      onClose={onCancel}
      closeDisabled={loading}
      size="sm:max-w-lg"
      footer={(
        <div className={footerColumns}>
          <button type="button" onClick={onCancel} className={btnOutline} disabled={loading}>ביטול</button>
          <Button data-edit type="submit" form="simple-user-form" icon="check" loading={loading} loadingText="מוסיף...">הוסף משתמש</Button>
        </div>
      )}
    >
      <form id="simple-user-form" onSubmit={handleSubmit} className="flex flex-col gap-gutter-lg" noValidate>
        <TextField id="FullName" label="שם מלא" type="text" placeholder="הכנס שם מלא" {...field('FullName')} />
        <TextField id="userEmailField" label="דואר אלקטרוני" type="email" placeholder="example@email.com" dir="ltr" className="text-right"
          autoComplete="new-password" data-form-type="other" data-lpignore="true" {...field('Email')} />
        <TextField id="Phone" label="טלפון" type="tel" placeholder="050-1234567" dir="ltr" className="font-mono tabular-nums text-right" {...field('Phone')} />
        <PermissionPicker value={formData.ViewOnly} onChange={(ViewOnly) => setFormData(prev => ({ ...prev, ViewOnly }))} disabled={loading} />
      </form>
    </Dialog>
    {personConflict && (
      <ExistingPersonDialog
        conflict={personConflict}
        newLabel="זה אדם אחר – ליצור משתמש חדש"
        sameLabel="זה אותו אדם – לתת לו הרשאה"
        samePrimary={!!personConflict.existingName && cleanName(personConflict.existingName) === cleanName(formData.FullName)}
        newEmail={formData.Email.trim()}
        onChoose={(answer, useNewEmail) => handleSubmit(null, answer, useNewEmail)}
        onCancel={() => setPersonConflict(null)}
      />
    )}
    </>
  );
};

export default SimpleUserForm;
