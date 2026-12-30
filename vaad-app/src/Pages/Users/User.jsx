import { authStorage } from '../../utils/authStorage';
import React, { useState, useEffect } from 'react';
import { ArrowLeft, Save, User as UserIcon, Building, Lock, Edit3 } from 'lucide-react';
import { updateUserProfile, getCurrentProfile } from '../../Fetch/fetchUser';

import styles from './User.module.css';
import Spinner from '../../components/ui/Spinner';
import SearchableSelect from '../../components/ui/SearchableSelect';

const User = ({ onBack, userData, setUserData }) => {
  const [formData, setFormData] = useState({
    FullName: userData?.name || '',
    Email: userData?.email || '',
    Phone: userData?.phone || '',
    CurrentPassword: '',
    NewPassword: '',
    ConfirmPassword: '',
    NumApartments: userData?.numApartments || '',
    IsTenant: userData?.isTenant || '',
    IsVaad: userData?.isVaad || '',
  });

  const [loading, setLoading] = useState(false);
  const [showPasswordSection, setShowPasswordSection] = useState(false);
  const [errors, setErrors] = useState({});
  const [successMessage, setSuccessMessage] = useState('');
  const [activeTab, setActiveTab] = useState('personal');

  // Load current user data on component mount
  useEffect(() => {
    loadUserData();
  }, []);

  const loadUserData = async () => {
    try {
      const currentUser = await getCurrentProfile();
      if (currentUser) {
        setFormData(prev => ({
          ...prev,
          FullName: currentUser.FullName || prev.FullName,
          Email: currentUser.Email || prev.Email,
          Phone: currentUser.Phone || prev.Phone,
          City: currentUser.City || prev.City,
          StreetName: currentUser.StreetName || prev.StreetName,
          StreetNumber: currentUser.StreetNumber || prev.StreetNumber,
          NumFloors: currentUser.NumFloors || prev.NumFloors,
          NumApartments: currentUser.NumApartments || prev.NumApartments
        }));
      }
    } catch (error) {
    }
  };

  const validateForm = () => {
    const newErrors = {};

    // Personal info validation
    if (!formData.FullName.trim()) {
      newErrors.FullName = 'שם מלא חובה';
    }

    if (!formData.Email.trim()) {
      newErrors.Email = 'דוא"ל חובה';
    } else {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(formData.Email)) {
        newErrors.Email = 'דוא"ל לא תקין';
      }
    }

    // Password validation (only if changing password)
    if (showPasswordSection) {
      if (!formData.CurrentPassword) {
        newErrors.CurrentPassword = 'נדרשת סיסמה נוכחית';
      }

      if (!formData.NewPassword) {
        newErrors.NewPassword = 'נדרשת סיסמה חדשה';
      } else if (formData.NewPassword.length < 6) {
        newErrors.NewPassword = 'סיסמה חדשה חייבת להכיל לפחות 6 תווים';
      }

      if (formData.NewPassword !== formData.ConfirmPassword) {
        newErrors.ConfirmPassword = 'סיסמאות לא תואמות';
      }
    }

    // Phone validation (Israeli phone number)
    if (formData.Phone) {
      const phoneRegex = /^0[2-9]\d{7,8}$/;
      if (!phoneRegex.test(formData.Phone.replace(/[-\s]/g, ''))) {
        newErrors.Phone = 'מספר טלפון לא תקין';
      }
    }

    // Building info validation (optional fields)
    if (formData.NumFloors && (formData.NumFloors < 1 || formData.NumFloors > 50)) {
      newErrors.NumFloors = 'מספר קומות חייב להיות בין 1-50';
    }

    if (formData.NumApartments && (formData.NumApartments < 1 || formData.NumApartments > 200)) {
      newErrors.NumApartments = 'מספר דירות חייב להיות בין 1-200';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!validateForm()) return;

    setLoading(true);
    setSuccessMessage('');
    

    try {
      const updateData = {
        FullName: formData.FullName,
        Email: formData.Email,
        Phone: formData.Phone,
        NumApartments: formData.NumApartments ? Number(formData.NumApartments) : null
      };

      // Add password fields if changing password
      if (showPasswordSection && formData.NewPassword) {
        updateData.CurrentPassword = formData.CurrentPassword;
        updateData.NewPassword = formData.NewPassword;
      }

      const result = await updateUserProfile(updateData);

      // Update local user data
      setUserData(prev => ({
        ...prev,
        name: formData.FullName,
        email: formData.Email,
        phone: formData.Phone,
        numApartments: formData.NumApartments
      }));

      // Update localStorage
      const updatedUser = {
        name: formData.FullName,
        email: formData.Email,
        phone: formData.Phone,
        numApartments: formData.NumApartments
      };
      authStorage.setItem('user', JSON.stringify(updatedUser));

      setSuccessMessage('הפרטים עודכנו בהצלחה!');

      // Reset password fields
      if (showPasswordSection) {
        setFormData(prev => ({
          ...prev,
          CurrentPassword: '',
          NewPassword: '',
          ConfirmPassword: ''
        }));
        setShowPasswordSection(false);
      }

    } catch (error) {
      setErrors({ general: error.message || 'שגיאה בעדכון הפרטים' });
    } finally {
      setLoading(false);
    }
  };

  const handleInputChange = (e) => {
    const { name, value, type } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: type === 'number' ? (value ? Number(value) : '') : value
    }));

    // Clear error when user starts typing
    if (errors[name]) {
      setErrors(prev => ({ ...prev, [name]: '' }));
    }
  };

  const handleTabChange = (tab) => {
    setActiveTab(tab);
    setErrors({});
  };

  return (
    <div className={styles.userProfileContainer}>
      <div className={styles.profileHeader}>
        <button className={styles.backButton} onClick={onBack}>
          <ArrowLeft size={20} />
        </button>
        <h1 className={styles.profileTitle}>הגדרות פרופיל</h1>
      </div>

      {/* Success Message */}
      {successMessage && (
        <div className={styles.successMessage}>
          {successMessage}
        </div>
      )}

      {/* Error Message */}
      {errors.general && (
        <div className={styles.errorMessage}>
          {errors.general}
        </div>
      )}

      {/* Tabs */}
      <div className={styles.tabs}>
        <button
          className={`${styles.tab} ${activeTab === 'personal' ? styles.active : ''}`}
          onClick={() => handleTabChange('personal')}
        >
          <UserIcon size={18} />
          פרטים אישיים
        </button>
        <button
          className={`${styles.tab} ${activeTab === 'building' ? styles.active : ''}`}
          onClick={() => handleTabChange('building')}
        >
          <Building size={18} />
          פרטי בניין
        </button>
        <button
          className={`${styles.tab} ${activeTab === 'security' ? styles.active : ''}`}
          onClick={() => handleTabChange('security')}
        >
          <Lock size={18} />
          אבטחה
        </button>
      </div>

      <form onSubmit={handleSubmit} noValidate className={styles.profileForm}>
        {/* Personal Information Tab */}
        {activeTab === 'personal' && (
          <div className={styles.formSection}>
            <div className={styles.sectionHeader}>
              <h2>פרטים אישיים</h2>
              <p>עדכן את הפרטים האישיים שלך</p>
            </div>

            <div className={styles.formRow}>
              <div className={styles.formGroup}>
                <label htmlFor="FullName">שם מלא *</label>
                <input
                  type="text"
                  id="FullName"
                  name="FullName"
                  value={formData.FullName}
                  onChange={handleInputChange}
                  className={errors.FullName ? styles.error : ''}
                  placeholder="הכנס שם מלא"
                />
                {errors.FullName && <span className={styles.fieldError}>{errors.FullName}</span>}
              </div>
              <div className={styles.formGroup}>
                <label htmlFor="Email">דוא"ל *</label>
                <input
                  type="email"
                  id="Email"
                  name="Email"
                  value={formData.Email}
                  onChange={handleInputChange}
                  className={errors.Email ? styles.error : ''}
                  placeholder="example@domain.com"
                />
                {errors.Email && <span className={styles.fieldError}>{errors.Email}</span>}
              </div>
            </div>
            <div className={styles.formRow}>
              <div className={styles.formGroup}>
                <label htmlFor="Phone">טלפון</label>
                <input
                  type="tel"
                  id="Phone"
                  name="Phone"
                  value={formData.Phone}
                  onChange={handleInputChange}
                  className={errors.Phone ? styles.error : ''}
                  placeholder="050-1234567"
                />
                {errors.Phone && <span className={styles.fieldError}>{errors.Phone}</span>}
              </div>
              <div className={styles.formGroup}>
                {/* Empty for spacing */}
              </div>
            </div>
            <div className={styles.formRow}>
              <div className={styles.formGroup}>
                <label htmlFor="IsVaad">שוכר?</label>
                <SearchableSelect
                  id="IsVaad"
                  value={formData.IsTenant}
                  onChange={handleInputChange}
                  invalid={!!errors.IsTenant}
                  triggerClassName="min-h-[44px]"
                >
                  <option value="">בחר</option>
                  <option value="yes">כן</option>
                  <option value="no">לא</option>
                </SearchableSelect>
                {errors.Phone && <span className={styles.fieldError}>{errors.Phone}</span>}
              </div>
              <div className={styles.formGroup}>
                {/* Empty for spacing */}
              </div>
            </div>
            <div className={styles.formRow}>
              <div className={styles.formGroup}>
                <label htmlFor="IsVaad">וועד?</label>
                <SearchableSelect
                  id="IsVaad"
                  value={formData.IsVaad}
                  onChange={handleInputChange}
                  invalid={!!errors.IsVaad}
                  triggerClassName="min-h-[44px]"
                >
                  <option value="">בחר</option>
                  <option value="yes">כן</option>
                  <option value="no">לא</option>
                </SearchableSelect>
                {errors.Phone && <span className={styles.fieldError}>{errors.Phone}</span>}
              </div>
              <div className={styles.formGroup}>
                {/* Empty for spacing */}
              </div>
            </div>
          </div>
        )}

        {/* Building Information Tab */}
        {activeTab === 'building' && (
          <div className={styles.formSection}>
            <div className={styles.sectionHeader}>
              <h2>פרטי בניין</h2>
              <p>הוסף או עדכן פרטי בניין (אופציונלי)</p>
            </div>

            <div className={styles.formRow}>
              <div className={styles.formGroup}>
                <label htmlFor="City">עיר</label>
                <input
                  type="text"
                  id="City"
                  name="City"
                  value={formData.City}
                  onChange={handleInputChange}
                  placeholder="תל אביב"
                />
              </div>

              <div className={styles.formGroup}>
                <label htmlFor="StreetName">שם רחוב</label>
                <input
                  type="text"
                  id="StreetName"
                  name="StreetName"
                  value={formData.StreetName}
                  onChange={handleInputChange}
                  placeholder="רחוב הרצל"
                />
              </div>
            </div>
            <div className={styles.formRow}>
              <div className={styles.formGroup}>
                <label htmlFor="NumApartments">מספר דירות</label>
                <input
                  type="number"
                  id="NumApartments"
                  name="NumApartments"
                  value={formData.NumApartments}
                  onChange={handleInputChange}
                  min="1"
                  max="200"
                  placeholder="20"
                  className={errors.NumApartments ? styles.error : ''}
                />
                {errors.NumApartments && <span className={styles.fieldError}>{errors.NumApartments}</span>}
              </div>
            </div>
          </div>
        )}

        {/* Security Tab */}
        {activeTab === 'security' && (
          <div className={styles.formSection}>
            <div className={styles.sectionHeader}>
              <h2>הגדרות אבטחה</h2>
              <p>שנה את הסיסמה שלך</p>
            </div>

            <div className={styles.passwordToggle}>
              <button
                type="button"
                className={styles.toggleButton}
                onClick={() => setShowPasswordSection(!showPasswordSection)}
              >
                <Edit3 size={18} />
                {showPasswordSection ? 'ביטול שינוי סיסמה' : 'שנה סיסמה'}
              </button>
            </div>

            {showPasswordSection && (
              <>
                <div className={styles.formRow}>
                  <div className={styles.formGroup}>
                    <label htmlFor="CurrentPassword">סיסמה נוכחית *</label>
                    <input
                      type="password"
                      id="CurrentPassword"
                      name="CurrentPassword"
                      value={formData.CurrentPassword}
                      onChange={handleInputChange}
                      className={errors.CurrentPassword ? styles.error : ''}
                      placeholder="הכנס סיסמה נוכחית"
                    />
                    {errors.CurrentPassword && <span className={styles.fieldError}>{errors.CurrentPassword}</span>}
                  </div>
                  <div className={styles.formGroup}>
                    {/* Empty for spacing */}
                  </div>
                </div>

                <div className={styles.formRow}>
                  <div className={styles.formGroup}>
                    <label htmlFor="NewPassword">סיסמה חדשה *</label>
                    <input
                      type="password"
                      id="NewPassword"
                      name="NewPassword"
                      value={formData.NewPassword}
                      onChange={handleInputChange}
                      className={errors.NewPassword ? styles.error : ''}
                      placeholder="הכנס סיסמה חדשה"
                    />
                    {errors.NewPassword && <span className={styles.fieldError}>{errors.NewPassword}</span>}
                  </div>

                  <div className={styles.formGroup}>
                    <label htmlFor="ConfirmPassword">אימות סיסמה חדשה *</label>
                    <input
                      type="password"
                      id="ConfirmPassword"
                      name="ConfirmPassword"
                      value={formData.ConfirmPassword}
                      onChange={handleInputChange}
                      className={errors.ConfirmPassword ? styles.error : ''}
                      placeholder="הכנס שוב סיסמה חדשה"
                    />
                    {errors.ConfirmPassword && <span className={styles.fieldError}>{errors.ConfirmPassword}</span>}
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {/* Form Actions */}
        <div className={styles.formActions}>
          <button type="button" className={styles.cancelButton} onClick={onBack}>
            ביטול
          </button>
          <button type="submit" className={`${styles.saveButton} [&[aria-busy=true]:disabled]:cursor-wait`} disabled={loading} aria-busy={loading || undefined}>
            {loading ? (
              <span className="w-[18px] h-[18px] inline-flex items-center justify-center shrink-0"><Spinner size="sm" tone="onPrimary" decorative /></span>
            ) : (
              <Save size={18} />
            )}
            {loading ? 'שומר שינויים...' : 'שמור שינויים'}
          </button>
        </div>
      </form>
    </div>
  );
};

export default User;