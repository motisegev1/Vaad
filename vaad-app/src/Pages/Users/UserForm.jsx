import { authStorage } from '../../utils/authStorage';
import React, { useState, useEffect, useRef } from 'react';
import { getDefaultVaadMonthly } from '../../Fetch/fetchBuildingSettings';
import { createPortal } from 'react-dom';
import SearchableSelect from '../../components/ui/SearchableSelect';
import { Button, Dialog, Icon, Spinner } from '../../components/ui/kit';
import { toast, confirmAction } from '../../components/ui/feedback';
import { createUserWithBuilding, updateUserBuildingRole, getCurrentProfile, getUserBuildings } from '../../Fetch/fetchUser';
import { getListApartmensByBuildingId } from '../../Fetch/fetchapartment';
import { isValidIsraeliId } from '../../utils/israeliId';
import { isValidEmail, isValidPhone, toInt, validateFields } from '../../utils/formValidation';
import { messageFromBody } from '../../utils/apiError';

const PLACEHOLDER_PHONE = '000-0000000';

// The apartment owner's details are asked only for a renter. Older records kept the renter as the owner: shown empty
const ownerFields = ({ relationship, name, phone, ownerName, ownerPhone }) => {
  const digits = (value) => (value || '').replace(/\D/g, '');
  const self = (ownerName || '').trim() === (name || '').trim() && digits(ownerPhone) === digits(phone);
  return relationship === 'שוכר' && !self
    ? { OwnerName: ownerName || '', OwnerPhone: ownerPhone || '' }
    : { OwnerName: '', OwnerPhone: '' };
};

const fieldInput = (invalid, extra = '') =>
  `w-full min-h-[44px] px-gutter-md py-gutter-sm rounded border bg-light-surface-container-lowest font-body text-body-md text-light-on-surface placeholder:text-light-on-surface-variant placeholder:font-body placeholder:tracking-normal focus:outline-none focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 transition-colors duration-state-change disabled:opacity-60 ${
    invalid ? 'border-light-error' : 'border-light-outline-variant'
  } ${extra}`;

const Field = ({ label, htmlFor, required, error, errorId, help, action, children }) => (
  <div className="flex flex-col gap-gutter-xs min-w-0">
    <div className="flex items-center justify-between gap-gutter-sm min-h-[28px]">
      <label htmlFor={htmlFor} className="font-label text-label-lg text-light-on-surface">
        {label}
        {required && <span className="text-light-error"> *</span>}
      </label>
      {action}
    </div>
    {children}
    {error ? (
      <p id={errorId} role="alert" className="font-label text-label-md text-light-error flex items-center gap-gutter-xs">
        <Icon name="error" className="text-[16px]" />
        {error}
      </p>
    ) : help}
  </div>
);

const Section = ({ icon, title, columns = 'md:grid-cols-2', children }) => (
  <section className="p-gutter-lg lg:p-gutter-xl rounded-md bg-light-surface-container-low/50 border border-light-outline-variant flex flex-col gap-gutter-lg">
    <h3 className="font-title text-title-md text-light-on-surface flex items-center gap-gutter-xs">
      <Icon name={icon} className="text-light-primary" />
      {title}
    </h3>
    <div className={`grid grid-cols-1 ${columns} gap-gutter-lg`}>{children}</div>
  </section>
);

// Manager and vaad member have the same rights (full management access); both log in with their e-mail.
const ROLE_OPTIONS = [
  { name: 'IsTenant', label: 'דייר', description: 'גישה לפורטל הדיירים בלבד' },
  { name: 'IsVaad', label: 'חבר ועד', description: 'גישה מלאה למערכת הניהול · נדרש דוא"ל' },
  { name: 'IsManager', label: 'מנהל', description: 'גישה מלאה למערכת הניהול · נדרש דוא"ל' },
];

// Header dropdown with secondary actions (remove from apartment, delete...) for an existing user
const MoreActionsMenu = ({ actions, disabled }) => {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (e) => { if (!wrapRef.current?.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); } };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [open]);

  return (
    <div ref={wrapRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        disabled={disabled}
        aria-haspopup="menu"
        aria-expanded={open}
        className="h-9 px-gutter-md rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-label text-label-lg inline-flex items-center gap-gutter-xs hover:bg-light-surface-container-low disabled:opacity-50"
      >
        <span className="whitespace-nowrap">פעולות נוספות</span>
        <Icon name={open ? 'expand_less' : 'expand_more'} className="text-[18px]" />
      </button>
      {open && (
        <div
          role="menu"
          data-ui-popover
          className="absolute top-full mt-gutter-xs end-0 z-10 min-w-[200px] py-gutter-xs rounded-md border border-light-outline-variant bg-light-surface-container-lowest shadow-lg flex flex-col"
        >
          {actions.map(action => (
            <button
              key={action.key}
              type="button"
              role="menuitem"
              onClick={() => { setOpen(false); action.onSelect(); }}
              className={`px-gutter-md py-gutter-sm min-h-[44px] text-start font-label text-label-lg inline-flex items-center gap-gutter-sm hover:bg-light-surface-container-low ${
                action.danger ? 'text-light-error' : 'text-light-on-surface'
              }`}
            >
              <Icon name={action.icon} className={`text-[20px] ${action.danger ? 'text-light-error' : 'text-light-primary'}`} />
              {action.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

// What belongs to the apartment and not to the resident; everyone who lives in it shares these
const apartmentFields = (apt) => ({
  ApartmentID: apt.ApartmentID,
  ApartmentNumber: apt.Number || '',
  FloorNumber: apt.Floor ?? '',
  ParkingNumber: apt.ParkingNumber || '',
  ChargingStation: !!apt.ChargingStation,
  VaadMonthly: apt.VaadMonthly || 0
});

// The phone / e-mail of a new resident already belongs to someone else (the server's "person_exists" answer)
const ExistingPersonDialog = ({ conflict, newName, onChoose, onCancel }) => {
  const byPhone = conflict.matchedBy === 'phone';
  return (
    <Dialog title={byPhone ? 'מספר הטלפון כבר קיים' : 'כתובת הדוא"ל כבר קיימת'} icon="group" onClose={onCancel} zClass="z-[1100]">
      <div className="flex flex-col gap-gutter-lg">
        <p className="text-body-lg">{conflict.message}.</p>
        <div className="flex flex-col gap-gutter-sm">
          {byPhone && <Button icon="person_add" onClick={() => onChoose('new')}>{newName} הוא דייר נוסף עם טלפון משותף</Button>}
          <Button variant={byPhone ? 'outline' : 'primary'} icon="person" onClick={() => onChoose('same')}>
            {conflict.existingName ? `זה אותו אדם, שייך את ${conflict.existingName} לדירה` : 'זה אותו אדם, שייך אותו לדירה'}
          </Button>
          <Button variant="outline" onClick={onCancel}>{byPhone ? 'חזרה לטופס' : 'חזרה לטופס לתיקון הדוא"ל'}</Button>
        </div>
      </div>
    </Dialog>
  );
};

/** initialApartmentId: a new resident for this apartment (its shared details are folded). */
const UserForm = ({ user, initialApartmentId = null, onSave, onCancel, moreActions = [] }) => {
  const [formData, setFormData] = useState({
    FullName: '',
    Email: '', // Will be auto-generated if empty
    Phone: '',
    IsManager: 'לא', // Default to 'לא' (No) for new users
    IsVaad: 'לא',
    IsTenant: 'כן', // Also default tenant to 'כן' for new users
    RelationshipType: 'בעלים', // default: owner
    ApartmentNumber: '',
    FloorNumber: '',
    OwnerName: '', // New field for owner name when relationshipType is 'שוכר'
    OwnerPhone: '', // New field for owner phone when relationshipType is 'שוכר'
    VaadMonthly: 0,
    BuildingId: null,
    ApartmentID: null,
    ParkingNumber: '', // Parking numbers as string (comma separated)
    ChargingStation: false, // Charging station yes/no
    NationalId: '', // Write-only: hashed by the server, never loaded back
    ClearNationalId: false
  });

  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(false);
  const [personConflict, setPersonConflict] = useState(null); // the server's "person_exists" answer
  const [showApartmentDetails, setShowApartmentDetails] = useState(!initialApartmentId);
  const [apartments, setApartments] = useState([]);
  const [isAutoFilling, setIsAutoFilling] = useState(false);
  const [previousEmail, setPreviousEmail] = useState('');

  // Managers and vaad members have the same (full) rights and log in with their e-mail
  const isStaff = formData.IsManager === 'כן' || formData.IsVaad === 'כן';

  // Role toggles; granting management access asks for confirmation first
  const toggleRole = async (name) => {
    const turningOn = formData[name] !== 'כן';
    if (turningOn && (name === 'IsManager' || name === 'IsVaad') && !isStaff) {
      const who = formData.FullName?.trim() || 'המשתמש';
      const ok = await confirmAction({
        tone: 'primary',
        icon: 'shield_person',
        title: name === 'IsManager' ? 'מתן הרשאת מנהל' : 'הגדרה כחבר ועד',
        message: `${who} יקבל גישה מלאה למערכת הניהול של הבניין: דיירים, תשלומים, הוצאות, ספקים ודוחות.\nהכניסה למערכת היא עם כתובת דוא"ל, ולכן יש להזין דוא"ל.`,
        confirmLabel: 'אישור הרשאה',
      });
      if (!ok) return;
    }
    setFormData(prev => ({ ...prev, [name]: turningOn ? 'כן' : 'לא' }));
    if (!turningOn && errors.Email) setErrors(prev => ({ ...prev, Email: '' }));
  };
  

  // Function to format phone number with dash
  const formatPhoneNumber = (value) => {
    // Remove all non-digits
    let phoneNumber = String(value ?? '').replace(/\D/g, '');
    // International format (+972 50...) becomes local, otherwise it would be cut to 10 wrong digits
    if (phoneNumber.length > 10 && phoneNumber.startsWith('972')) phoneNumber = `0${phoneNumber.slice(3).replace(/^0/, '')}`;

    // Apply formatting based on length
    if (phoneNumber.length <= 3) {
      return phoneNumber;
    } else if (phoneNumber.length <= 10) {
      return `${phoneNumber.slice(0, 3)}-${phoneNumber.slice(3)}`;
    } else {
      // Limit to 10 digits maximum
      return `${phoneNumber.slice(0, 3)}-${phoneNumber.slice(3, 10)}`;
    }
  };

  // Function to get clean phone number (digits only)
  const getCleanPhoneNumber = (formattedPhone) => {
    return String(formattedPhone ?? '').replace(/\D/g, '');
  };



  // Function to check if email is a generated temp email
  const isTempEmail = (email) => {
    return email && email.includes('@temp-vaad.com');
  };

  // Get current building ID from localStorage
  const getCurrentBuildingId = () => {
    const userData = JSON.parse(authStorage.getItem('user'));
    return userData?.buildingId;
  };

  // Initialize form data
  useEffect(() => {
    if (user) {
      setFormData({
        UserID: user.UserID,
        FullName: user.FullName || '',
        // Old auto-generated placeholder addresses (@temp-vaad.com) are shown as "no e-mail"
        Email: isTempEmail(user.Email) ? '' : (user.Email || ''),
        Phone: formatPhoneNumber(user.Phone || ''),
        IsManager: user.IsManager || 'לא',
        IsVaad: user.IsVaad || 'לא',
        IsTenant: user.IsTenant || 'לא',
        RelationshipType: user.RelationshipType || 'בעלים',
        ParkingNumber: user.ParkingNumber || '',
        ChargingStation: user.ChargingStation || false,
        ApartmentNumber: user.ApartmentNumber || '',
        // The list shows 'לא צוין' when there is no floor
        FloorNumber: toInt(user.FloorNumber) ?? '',
        ...ownerFields({ relationship: user.RelationshipType, name: user.FullName, phone: user.Phone, ownerName: user.OwnerName, ownerPhone: user.OwnerPhone }),
        VaadMonthly: user.VaadMonthly || 0,
        // Make sure BuildingId is set - try user's BuildingId first, then fall back to localStorage
        BuildingId: user.BuildingId || getCurrentBuildingId(),
        ApartmentID: user.ApartmentID || null,
        NationalId: '',
        ClearNationalId: false
      });
    } else {
      // Creating new user
      const userData = JSON.parse(authStorage.getItem('user'));
      
      // Reset previous email for auto-fill
      setPreviousEmail('');
      
      setFormData({
        FullName: '',
        Email: '', // Start empty - will generate when phone is entered
        Phone: '',
        IsManager: 'לא', // Default to 'לא' (No) for new users
        IsVaad: 'לא',
        IsTenant: 'כן', // Default to 'כן' (Yes) for new users
        RelationshipType: 'בעלים', // default: owner
        ApartmentNumber: '',
        FloorNumber: '',
        OwnerName: '',
        OwnerPhone: '',
        VaadMonthly: 0,
        BuildingId: userData?.buildingId,
        ApartmentID: null,
        ParkingNumber: '',
        ChargingStation: false,
        NationalId: '',
        ClearNationalId: false
      });
    }
  }, [user]);

  // New tenant: pre-fill the building's default monthly fee (הגדרות בניין ← גבייה ותשלומים)
  useEffect(() => {
    if (user) return undefined;
    let cancelled = false;
    let buildingId = null;
    try { buildingId = JSON.parse(authStorage.getItem('user') || '{}')?.buildingId; } catch { /* ignore */ }
    getDefaultVaadMonthly(buildingId).then((fee) => {
      if (!cancelled && fee) setFormData((prev) => (Number(prev.VaadMonthly) > 0 ? prev : { ...prev, VaadMonthly: fee }));
    });
    return () => { cancelled = true; };
  }, [user]);


  // Load apartments when building ID is available OR when user data changes
  useEffect(() => {
    if (formData.BuildingId) {
      loadApartments();
    }
  }, [formData.BuildingId, user]); // Add 'user' to dependencies

 
  
  const loadApartments = async () => {
    try {
      
      // Use your existing apartments API
      const apartmentsData = await getListApartmensByBuildingId(formData.BuildingId);
      
      // Transform the data to match what the form expects
      // You may need to adjust the property names based on your API response structure
      const transformedApartments = apartmentsData.map(apt => ({
        ApartmentID: apt.apartmentID || apt.ApartmentID || apt.id,
        Number: apt.number || apt.Number || apt.apartmentNumber,
        Floor: apt.floor ?? apt.Floor ?? apt.floorNumber ?? '',
        ParkingNumber: apt.parkingNumber,
        ChargingStation: apt.chargingStation,
        VaadMonthly: apt.vaadMonthly,
        Residents: apt.residents || []
      }));

      // If editing a user and they have an apartment that's not in the API data, add it
      if (user && user.ApartmentID) {
        const userApartmentExists = transformedApartments.some(apt => apt.ApartmentID === user.ApartmentID);
        
        if (!userApartmentExists) {
          // Add the user's current apartment to ensure it appears in the dropdown
          transformedApartments.push({
            ApartmentID: user.ApartmentID,
            Number: user.ApartmentNumber || `${user.ApartmentID}`,
            Floor: toInt(user.FloorNumber) ?? '',
            ParkingNumber: user.ParkingNumber,
            ChargingStation: user.ChargingStation,
            VaadMonthly: user.VaadMonthly,
            Residents: []
          });
        }
      }

      // Sort apartments by number
      transformedApartments.sort((a, b) => {
        const numA = parseInt(a.Number);
        const numB = parseInt(b.Number);
        if (!isNaN(numA) && !isNaN(numB)) {
          return numA - numB;
        }
        return String(a.Number ?? '').localeCompare(String(b.Number ?? ''));
      });

      setApartments(transformedApartments);

      const byId = (id) => transformedApartments.find(apt => String(apt.ApartmentID) === String(id));
      const initial = !user && initialApartmentId && byId(initialApartmentId);
      if (initial) setFormData(prev => (prev.ApartmentID ? prev : { ...prev, ...apartmentFields(initial) }));
      // A resident saved without a fee: show the apartment's, otherwise saving would erase it for everyone in the apartment
      const current = user?.ApartmentID && byId(user.ApartmentID);
      if (current?.VaadMonthly > 0) {
        setFormData(prev => (prev.ApartmentID === current.ApartmentID && !(Number(prev.VaadMonthly) > 0) ? { ...prev, VaadMonthly: current.VaadMonthly } : prev));
      }
      
    } catch (error) {
      
      // Fallback: If there's an error and we're editing a user, at least include their apartment
      if (user && user.ApartmentID) {
        setApartments([{
          ApartmentID: user.ApartmentID,
          Number: user.ApartmentNumber || `${user.ApartmentID}`,
          Floor: toInt(user.FloorNumber) ?? '',
          ParkingNumber: user.ParkingNumber,
          ChargingStation: user.ChargingStation,
          VaadMonthly: user.VaadMonthly,
          Residents: []
        }]);
      } else {
        setApartments([]);
      }
    }
  };
  

  const validateForm = () => {
    const newErrors = {};

    // Required fields
    if (!formData.FullName?.trim()) {
      newErrors.FullName = 'שדה חובה — יש למלא שם מלא';
    }

    if (!formData.Phone?.trim()) {
      newErrors.Phone = 'שדה חובה — יש להזין מספר טלפון';
    }

    // Apartment validation - now required
    if (!formData.ApartmentID) {
      newErrors.ApartmentID = 'שדה חובה — יש לבחור דירה';
    }

    // Email - optional for residents, required for managers / vaad members (they log in with it)
    if (!formData.Email?.trim() && isStaff) {
      newErrors.Email = 'חבר ועד או מנהל חייב כתובת דוא"ל לכניסה למערכת';
    } else if (formData.Email?.trim() && !isValidEmail(formData.Email)) {
      newErrors.Email = 'כתובת דוא"ל לא תקינה';
    }

    // National ID (optional) - Israeli check digit
    if (formData.NationalId?.trim() && !isValidIsraeliId(formData.NationalId)) {
      newErrors.NationalId = 'מספר תעודת זהות לא תקין';
    }

    // Phone validation - updated to work with formatted phone
    if (formData.Phone?.trim()) {
      const cleanPhone = getCleanPhoneNumber(formData.Phone);
      const phoneRegex = /^[0-9]{9,10}$/;
      // A stored phone in an old format (no leading 0) does not block saving the other fields
      const unchanged = user && cleanPhone === getCleanPhoneNumber(formatPhoneNumber(user.Phone));
      if (!phoneRegex.test(cleanPhone) || (!unchanged && !isValidPhone(cleanPhone))) {
        newErrors.Phone = 'מספר טלפון לא תקין (9-10 ספרות, מתחיל ב-0)';
      }
    }

    // Whole numbers only, same ranges as the server
    Object.assign(newErrors, validateFields(formData, {
      FloorNumber: { label: 'קומה', type: 'int', min: -20, max: 300 },
      VaadMonthly: { label: 'דמי ועד חודשיים', type: 'int', min: 0, max: 100000 },
    }).errors);

    setErrors(newErrors);
    const messages = Object.values(newErrors);
    // The field may be out of view in this long form
    if (messages.length > 0) toast.error('יש לתקן את הפרטים', messages[0]);
    return messages.length === 0;
  };

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    
    // Special handling for phone field with formatting
    if (name === 'Phone') {
      const formattedPhone = formatPhoneNumber(value);
      setFormData(prev => ({
        ...prev,
        [name]: formattedPhone
      }));
    }
    // Special handling for email field
    else if (name === 'Email') {
      setFormData(prev => ({
        ...prev,
        [name]: value
      }));
    }
    else {
      setFormData(prev => ({
        ...prev,
        [name]: value
      }));
    }

    // Clear error when user starts typing
    if (errors[name]) {
      setErrors(prev => ({
        ...prev,
        [name]: ''
      }));
    }
  };



  // Auto-fill user data when email is entered and focus leaves the field
  const handleEmailBlur = async () => {
    const email = formData.Email?.trim();
    
    // Don't auto-fill if we're editing a user, email is empty, is a temp email, or is the same as previous
    if (user || !email || isTempEmail(email) || email === previousEmail) {
      return;
    }

    // Basic email validation
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return;
    }

    setIsAutoFilling(true);
    setPreviousEmail(email);

    try {
      // First, get user basic info by email to get userId
      const userData = await getCurrentProfile(email);
      
      if (userData && (userData.userID || userData.userId)) {
        const userId = userData.userID || userData.userId;
        const currentBuildingId = getCurrentBuildingId();
        
        // Get user buildings to find role info for current building
        const userBuildings = await getUserBuildings(userId);
        
        // Find the current building in user's buildings
        const currentBuildingData = userBuildings.find(building => 
          building.buildingId === currentBuildingId
        );

        // If user is not associated with current building, don't auto-fill
        if (!currentBuildingData) {
          toast.info('המשתמש לא קשור לבניין הנוכחי', `${userData.fullName || userData.FullName || email} - הפרטים לא מולאו אוטומטית`);
          return;
        }

        // The apartment already chosen in the form stays; otherwise the one he lives in, with its own details
        const hisApartment = apartments.find(apt => apt.ApartmentID === (userData.apartmentID || userData.ApartmentID));

        // Auto-fill the form with the fetched user data and building-specific roles
        setFormData(prev => ({
          ...prev,
          FullName: userData.fullName || userData.FullName || '',
          Phone: formatPhoneNumber(userData.phone || userData.Phone || ''),
          IsManager: currentBuildingData.isManager === 'כן' ? 'כן' : 'לא',
          IsVaad: currentBuildingData.isVaad === 'כן' ? 'כן' : 'לא',
          IsTenant: currentBuildingData.isTenant === 'כן' ? 'כן' : 'לא',
          RelationshipType: userData.relationshipType || userData.RelationshipType || 'בעלים',
          ...ownerFields({
            relationship: userData.relationshipType || userData.RelationshipType,
            name: userData.fullName || userData.FullName,
            phone: userData.phone || userData.Phone,
            ownerName: userData.ownerName || userData.OwnerName,
            ownerPhone: userData.ownerPhone || userData.OwnerPhone
          }),
          ...(!prev.ApartmentID && hisApartment && apartmentFields(hisApartment))
        }));

        // Show success message with building-specific role info
        const roleText = currentBuildingData.isManager === 'כן' && currentBuildingData.isVaad === 'כן' 
          ? 'מנהל וחבר ועד' 
          : currentBuildingData.isManager === 'כן' 
            ? 'מנהל' 
            : currentBuildingData.isVaad === 'כן' 
              ? 'חבר ועד' 
              : currentBuildingData.isTenant === 'כן' 
                ? 'דייר' 
                : 'משתמש';
        
        toast.success('נתוני המשתמש נטענו אוטומטית', `${userData.fullName || userData.FullName} (${roleText})`);
      }
    } catch (error) {
      // Don't show error for user not found - this is expected for new users
      console.log('User not found for email:', email, error.message);
    } finally {
      setIsAutoFilling(false);
    }
  };

  const handleApartmentChange = (e) => {
    const apartmentId = parseInt(e.target.value);
    const selectedApartment = apartments.find(apt => apt.ApartmentID === apartmentId);
    
    
    setFormData(prev => ({
      ...prev,
      ...(selectedApartment ? apartmentFields(selectedApartment) : { ApartmentID: null, ApartmentNumber: '', FloorNumber: '' })
    }));

    // Clear apartment error when user selects an apartment
    if (errors.ApartmentID) {
      setErrors(prev => ({
        ...prev,
        ApartmentID: ''
      }));
    }
  };

 
  // Fixed handleSubmit function for UserForm.jsx
// Updated handleSubmit function for UserForm.jsx
// existingPerson: the user's answer in ExistingPersonDialog ('same' / 'new')
const handleSubmit = async (e, existingPerson) => {
  e?.preventDefault();
  setPersonConflict(null);
  
  // E-mail is optional for residents (required only for managers / vaad members - see validateForm)
  let finalFormData = { ...formData };

  
  // Update form data with generated values
  setFormData(finalFormData);
  
  if (!validateForm()) {
    return;
  }

  setLoading(true);
  try {
    // Clean phone number
    const digits = getCleanPhoneNumber(finalFormData.Phone);
    // The "no phone" placeholder must keep its exact format, the server compares it as text
    const cleanPhone = /^0+$/.test(digits) ? PLACEHOLDER_PHONE : digits;

    // Prepare user data with proper formatting for backend
    const userData = {
      // Core user fields
      FullName: finalFormData.FullName?.trim(),
      Email: finalFormData.Email?.trim(),
      Phone: cleanPhone,

      // No password: residents log in to the tenant portal with phone + national ID (the server stores a random
      // internal password for new users)

      // Building and apartment information
      BuildingId: finalFormData.BuildingId,
      ApartmentID: finalFormData.ApartmentID,
      ApartmentNumber: finalFormData.ApartmentNumber,
      FloorNumber: toInt(finalFormData.FloorNumber),

      // Parking and Charging Station
      ParkingNumber: finalFormData.ParkingNumber || '',
      ChargingStation: finalFormData.ChargingStation,

      // Relationship and financial info
      RelationshipType: finalFormData.RelationshipType,
      OwnerName: (finalFormData.RelationshipType === 'שוכר' && finalFormData.OwnerName) || null,
      OwnerPhone: (finalFormData.RelationshipType === 'שוכר' && finalFormData.OwnerPhone) || null,
      VaadMonthly: toInt(finalFormData.VaadMonthly) ?? 0,

      // National ID - only sent when typed (or explicitly cleared); hashed server-side
      ...(finalFormData.NationalId?.trim() && { NationalId: finalFormData.NationalId.replace(/\D/g, '') }),
      ...(finalFormData.ClearNationalId && !finalFormData.NationalId?.trim() && { ClearNationalId: true }),

      // Role permissions - send as Hebrew strings (conversion handled in fetchUser)
      IsManager: finalFormData.IsManager, // Will be converted to Hebrew in fetchUser
      IsVaad: finalFormData.IsVaad,
      IsTenant: finalFormData.IsTenant,

      ...(existingPerson && { ExistingPerson: existingPerson }),

      // Include UserID for updates
      ...(user && { UserID: user.UserID }),

      // Add empty _users array to satisfy backend requirement
      _users: []
    };

    // Remove undefined values (but keep null values and don't remove OwnerName/OwnerPhone)
    Object.keys(userData).forEach(key => {
      if (userData[key] === undefined || (userData[key] === '' && key !== 'Email' && key !== 'OwnerName' && key !== 'OwnerPhone')) {
        delete userData[key];
      }
    });



    let result;
    try {
      if (user) {
        // For updates, use the management-specific function
        result = await updateUserBuildingRole(userData);
      } else {
        // For new users, use createUserWithBuilding
        result = await createUserWithBuilding(userData);
      }
      
      
      // Check if the result indicates success
      if (result && (result.success !== false)) {
        onSave(result);
      } else {
        throw new Error(result?.message || 'שגיאה בשמירת הדייר');
      }
      
    } catch (apiError) {
      throw apiError; // Re-throw to be caught by outer catch
    }

  } catch (error) {
    if (error.code === 'person_exists') {
      setPersonConflict(error.body);
      return;
    }

    // Set user-friendly error messages
    let displayError = 'שגיאה בשמירת הדייר. אנא נסה שוב.';
    
    if (error.message) {
      // Check for specific error types
      if (error.message.includes('Email already exists') || error.message.includes('דוא"ל כבר קיים')) {
        displayError = 'דוא"ל זה כבר קיים במערכת. אנא השתמש בדוא"ל אחר.';
      } else if (error.message.includes('Phone already exists') || error.message.includes('טלפון כבר קיים')) {
        displayError = 'מספר טלפון זה כבר קיים במערכת. אנא השתמש במספר אחר.';
      } else if (error.name === 'TypeError' || error.message.includes('Network error') || error.message.includes('Failed to fetch')) {
        displayError = 'שגיאת רשת. אנא בדוק את החיבור לאינטרנט ונסה שוב.';
      } else if (error.message.includes('_users field is required')) {
        displayError = 'שגיאה בפורמט הנתונים. אנא נסה שוב.';
      } else if (error.message.includes('could not be converted to System.String')) {
        displayError = 'שגיאה בפורמט נתוני התפקידים. אנא נסה שוב.';
      } else {
        displayError = messageFromBody(error.message, 0, displayError);
      }
    }

    setErrors({
      general: displayError
    });
    // The inline message is at the top of the form, usually out of view next to the save button
    toast.error('שמירת הדייר נכשלה', displayError);
  } finally {
    setLoading(false);
  }
};

  // Helper function to check if field is required
  const isFieldRequired = (fieldName) => {
    switch (fieldName) {
      case 'FullName':
      case 'Phone':
      case 'ApartmentID':  // Added apartment as required field
        return true;
      case 'Email':
        return isStaff;
      default:
        return false;
    }
  };

  // ESC closes the dialog (unless a select / date popover is open) and the page behind is locked
  useEffect(() => {
    const handleEscKey = (event) => {
      if (event.key !== 'Escape' || loading) return;
      if (event.defaultPrevented || document.querySelector('[data-ui-popover]')) return;
      if (personConflict) setPersonConflict(null);
      else onCancel();
    };
    document.addEventListener('keydown', handleEscKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', handleEscKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [onCancel, loading, personConflict]);

  const apartment = apartments.find(apt => apt.ApartmentID === formData.ApartmentID);
  const neighbours = (apartment?.Residents || []).filter(r => r.userID !== user?.UserID);
  const addingToApartment = !user && !!initialApartmentId;
  // An invalid value is never hidden
  const apartmentDetailsOpen = showApartmentDetails || !!errors.FloorNumber || !!errors.VaadMonthly;
  const title = user ? 'עריכת דייר' : addingToApartment && formData.ApartmentNumber ? `הוספת דייר לדירה ${formData.ApartmentNumber}` : 'הוספת דייר חדש';
  const help = 'font-label text-label-sm text-light-on-surface-variant';

  return createPortal(
    <div
      className="tw fixed inset-0 z-[1000] flex items-stretch sm:items-center justify-center bg-light-inverse-surface/50 sm:p-gutter-lg"
      dir="rtl"
      onMouseDown={(e) => { if (e.target === e.currentTarget && !loading) onCancel(); }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="user-modal-title"
        className="w-full sm:max-w-3xl h-full sm:h-auto sm:max-h-[92vh] bg-light-surface-container-lowest sm:rounded-lg sm:border border-light-outline-variant overflow-hidden flex flex-col font-body text-light-on-surface"
      >
        {/* Header */}
        <header className="px-gutter-lg lg:px-section py-gutter-lg lg:py-gutter-xl border-b border-light-outline-variant flex items-center justify-between gap-gutter-md shrink-0">
          <div className="flex items-center gap-gutter-md min-w-0">
            <div className="w-10 h-10 rounded-md bg-light-primary-soft text-light-on-primary-soft flex items-center justify-center shrink-0">
              <Icon name={user ? 'manage_accounts' : 'person_add'} className="text-[22px]" />
            </div>
            <div className="flex flex-col min-w-0">
              <h2 id="user-modal-title" className="font-headline text-title-lg lg:text-headline-md text-light-on-surface">{title}</h2>
              <p className="font-body text-body-md text-light-on-surface-variant hidden sm:block">
                {user ? `${user.FullName || ''} · דירה ${user.ApartmentNumber || '-'}` : 'פרטי קשר, שיוך לדירה והרשאות במערכת'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-gutter-sm shrink-0">
          {user && moreActions.length > 0 && <MoreActionsMenu actions={moreActions} disabled={loading} />}
          <button
            type="button"
            onClick={onCancel}
            disabled={loading}
            aria-label="סגור חלון"
            className="w-9 h-9 shrink-0 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface-variant hover:text-light-on-surface hover:bg-light-surface-container-low inline-flex items-center justify-center disabled:opacity-50"
          >
            <Icon name="close" className="text-[20px]" />
          </button>
          </div>
        </header>

        <form className="flex-1 min-h-0 flex flex-col" onSubmit={handleSubmit} noValidate autoComplete="off">
          {/* Honeypot fields to confuse autofill */}
          <input
            type="email"
            name="email"
            tabIndex="-1"
            aria-hidden="true"
            style={{ position: 'absolute', left: '-9999px', opacity: 0, pointerEvents: 'none' }}
            autoComplete="email"
          />
          <input
            type="password"
            name="password"
            tabIndex="-1"
            aria-hidden="true"
            style={{ position: 'absolute', left: '-9999px', opacity: 0, pointerEvents: 'none' }}
            autoComplete="current-password"
          />

          <div className="flex-1 min-h-0 overflow-y-auto p-gutter-lg lg:p-section flex flex-col gap-gutter-lg lg:gap-gutter-xl">
            {errors.general && (
              <div role="alert" className="p-gutter-md rounded-md bg-light-error-container text-light-on-error-container font-label text-label-lg flex items-start gap-gutter-sm whitespace-pre-line">
                <Icon name="error" />
                <span>{errors.general}</span>
              </div>
            )}

            {/* Personal details */}
            <Section icon="person" title="פרטים אישיים">
              <Field label="שם הדייר" htmlFor="fullName" required={isFieldRequired('FullName')} error={errors.FullName} errorId="fullName-error">
                <input
                  id="fullName"
                  type="text"
                  name="FullName"
                  value={formData.FullName}
                  onChange={handleInputChange}
                  className={fieldInput(!!errors.FullName)}
                  placeholder="הכנס את שם הדייר"
                  required={isFieldRequired('FullName')}
                  aria-describedby={errors.FullName ? 'fullName-error' : undefined}
                />
              </Field>

              <Field label="טלפון הדייר" htmlFor="phone" required={isFieldRequired('Phone')} error={errors.Phone} errorId="phone-error"
                help={<span id="phone-help" className={help}>הפורמט מתווסף אוטומטית (050-1234567)</span>}
              >
                <input
                  id="phone"
                  type="tel"
                  name="Phone"
                  dir="ltr"
                  value={formData.Phone}
                  onChange={handleInputChange}
                  className={fieldInput(!!errors.Phone, 'font-mono text-mono-md text-right tabular-nums')}
                  placeholder="050-1234567"
                  required={isFieldRequired('Phone')}
                  aria-describedby={errors.Phone ? 'phone-error' : 'phone-help'}
                />
              </Field>

              {/* Permissions - right after name + phone */}
              <fieldset className="md:col-span-2 flex flex-col gap-gutter-sm min-w-0">
                <legend className="font-label text-label-lg text-light-on-surface flex items-center gap-gutter-xs mb-gutter-sm">
                  <Icon name="shield_person" className="text-[18px] text-light-primary" />
                  הרשאות במערכת
                </legend>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm">
                  {ROLE_OPTIONS.map(role => {
                    const on = formData[role.name] === 'כן';
                    return (
                      <label
                        key={role.name}
                        className={`flex items-start gap-gutter-sm p-gutter-md rounded-md border cursor-pointer transition-colors duration-state-change ${
                          on ? 'border-light-primary bg-light-primary-soft/40' : 'border-light-outline-variant bg-light-surface-container-lowest hover:bg-light-surface-container-low'
                        }`}
                      >
                        <input
                          type="checkbox"
                          name={role.name}
                          checked={on}
                          onChange={() => toggleRole(role.name)}
                          className="mt-[3px] w-4 h-4 shrink-0 accent-light-primary"
                        />
                        <span className="flex flex-col gap-[2px] min-w-0">
                          <span className="font-label text-label-lg text-light-on-surface">{role.label}</span>
                          <span className="font-label text-label-sm text-light-on-surface-variant">{role.description}</span>
                        </span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>

              <Field
                label="תעודת זהות (לכניסת דייר לפורטל)"
                htmlFor="nationalId"
                error={errors.NationalId}
                errorId="nationalId-error"
                help={(
                  <span id="nationalId-help" className={`${help} flex flex-wrap items-center gap-gutter-xs`}>
                    <Icon name="lock" className="text-[14px] text-light-primary" />
                    נשמרת מוצפנת בלבד ואינה מוצגת שוב.
                    {user?.HasNationalId && !formData.NationalId && (
                      <button
                        type="button"
                        onClick={() => setFormData(prev => ({ ...prev, ClearNationalId: !prev.ClearNationalId }))}
                        className="font-label text-label-sm text-light-error underline"
                      >
                        {formData.ClearNationalId ? 'בטל הסרה' : 'הסר תעודת זהות שמורה'}
                      </button>
                    )}
                  </span>
                )}
              >
                <input
                  id="nationalId"
                  type="text"
                  name="NationalId"
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={9}
                  dir="ltr"
                  value={formData.NationalId}
                  onChange={(e) => {
                    const digits = e.target.value.replace(/\D/g, '').slice(0, 9);
                    setFormData(prev => ({ ...prev, NationalId: digits, ClearNationalId: false }));
                    if (errors.NationalId) setErrors(prev => ({ ...prev, NationalId: '' }));
                  }}
                  className={fieldInput(!!errors.NationalId, 'font-mono text-mono-md text-right tabular-nums')}
                  placeholder={user?.HasNationalId && !formData.ClearNationalId ? 'שמורה במערכת — הקלד כדי להחליף' : 'לא חובה'}
                  aria-describedby={errors.NationalId ? 'nationalId-error' : 'nationalId-help'}
                />
              </Field>

              <Field
                label='דוא"ל'
                htmlFor="email"
                required={isFieldRequired('Email')}
                error={errors.Email}
                errorId="email-error"
                help={(
                  <span id="email-help" className={help}>
                    {isStaff
                      ? 'חובה לחבר ועד ולמנהל - משמש לכניסה למערכת הניהול'
                      : user
                        ? 'לא חובה לדייר, אבל בלי דוא"ל הדייר יתבקש להזין כתובת בכניסה לפורטל'
                        : 'לא חובה לדייר, אבל בלי דוא"ל הדייר יתבקש להזין כתובת בכניסה לפורטל. דוא"ל של משתמש קיים יטען את פרטיו אוטומטית'}
                  </span>
                )}
              >
                <input
                  id="email"
                  type="email"
                  required={isStaff}
                  data-required-message="שדה חובה — יש להזין דוא״ל לכניסה למערכת"
                  name="Email"
                  dir="ltr"
                  data-form-type="other"
                  value={formData.Email}
                  onChange={handleInputChange}
                  onBlur={handleEmailBlur}
                  className={fieldInput(!!errors.Email, 'text-right')}
                  placeholder="user@example.com"
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="off"
                  spellCheck="false"
                  aria-describedby={errors.Email ? 'email-error' : 'email-help'}
                  disabled={isAutoFilling}
                />
                {isAutoFilling && (
                  <span role="status" className="flex items-center gap-gutter-xs font-label text-label-md text-light-on-surface-variant">
                    <Spinner size="sm" decorative />
                    טוען נתוני משתמש...
                  </span>
                )}
              </Field>

            </Section>

            {/* Apartment details */}
            <Section icon="door_front" title="פרטי דירה">
              <Field label="דירה" htmlFor="apartment" required={isFieldRequired('ApartmentID')} error={errors.ApartmentID} errorId="apartment-error"
                help={neighbours.length > 0 && (
                  <span className={help}>
                    {user ? 'דיירים נוספים בדירה: ' : 'גרים בדירה: '}
                    {neighbours.map(r => `${r.fullName} (${r.relationshipType})`).join(', ')}
                  </span>
                )}
              >
                <SearchableSelect
                  id="apartment"
                  name="ApartmentID"
                  value={formData.ApartmentID || ''}
                  onChange={handleApartmentChange}
                  invalid={!!errors.ApartmentID}
                  required={isFieldRequired('ApartmentID')}
                  searchPlaceholder="חיפוש דירה..."
                  className="w-full"
                  triggerClassName="min-h-[44px]"
                  aria-describedby={errors.ApartmentID ? 'apartment-error' : undefined}
                >
                  <option value="">בחר דירה</option>
                  {apartments.map(apt => (
                    <option key={apt.ApartmentID} value={apt.ApartmentID}>
                      דירה {apt.Number}
                      {formData.ApartmentID === apt.ApartmentID && ' (נוכחי)'}
                    </option>
                  ))}
                </SearchableSelect>
              </Field>

              <Field label="סוג קשר לדירה" htmlFor="relationshipType">
                <SearchableSelect
                  id="relationshipType"
                  name="RelationshipType"
                  value={formData.RelationshipType}
                  onChange={handleInputChange}
                  className="w-full"
                  triggerClassName="min-h-[44px]"
                >
                  <option value="בעלים">בעלים</option>
                  <option value="שוכר">שוכר</option>
                </SearchableSelect>
              </Field>

              {/* Owner Information - Show only when RelationshipType is 'שוכר' */}
              {formData.RelationshipType === 'שוכר' && (
                <>
                  <Field label="שם בעל הדירה" htmlFor="ownerName">
                    <input
                      id="ownerName"
                      type="text"
                      name="OwnerName"
                      value={formData.OwnerName}
                      onChange={handleInputChange}
                      className={fieldInput(false)}
                      placeholder="שם מלא של הבעלים"
                    />
                  </Field>
                  <Field label="טלפון בעל הדירה" htmlFor="ownerPhone">
                    <input
                      id="ownerPhone"
                      type="tel"
                      name="OwnerPhone"
                      dir="ltr"
                      value={formData.OwnerPhone}
                      onChange={handleInputChange}
                      className={fieldInput(false, 'font-mono text-mono-md text-right')}
                      placeholder="05X-XXX-XXXX"
                    />
                  </Field>
                </>
              )}

              {addingToApartment && (
                <button
                  type="button"
                  onClick={() => setShowApartmentDetails(!apartmentDetailsOpen)}
                  aria-expanded={apartmentDetailsOpen}
                  className="md:col-span-2 justify-self-start inline-flex items-center gap-gutter-xs min-h-[32px] rounded font-label text-label-lg text-light-primary hover:underline focus-visible:ring-2 focus-visible:ring-light-primary/40"
                >
                  <Icon name={apartmentDetailsOpen ? 'expand_less' : 'expand_more'} />
                  קומה, דמי ועד, חניה וטעינה של הדירה
                </button>
              )}

              {apartmentDetailsOpen && (
              <>
              <Field label="קומה" htmlFor="floorNumber" error={errors.FloorNumber} errorId="floorNumber-error">
                <input
                  id="floorNumber"
                  type="number"
                  name="FloorNumber"
                  dir="ltr"
                  value={formData.FloorNumber}
                  onChange={handleInputChange}
                  min="-20"
                  max="300"
                  className={fieldInput(!!errors.FloorNumber, 'font-mono text-mono-md text-right tabular-nums')}
                  placeholder="מספר קומה"
                />
              </Field>

              <Field label="דמי ועד חודשיים (₪)" htmlFor="vaadMonthly" error={errors.VaadMonthly} errorId="vaadMonthly-error"
                help={neighbours.length > 0 && <span className={help}>הסכום הוא לדירה כולה ויתעדכן לכל הדיירים בה</span>}
              >
                <input
                  id="vaadMonthly"
                  type="number"
                  name="VaadMonthly"
                  dir="ltr"
                  value={formData.VaadMonthly}
                  onChange={handleInputChange}
                  min="0"
                  max="100000"
                  step="1"
                  className={fieldInput(!!errors.VaadMonthly, 'font-mono text-mono-md text-right tabular-nums')}
                  placeholder="0"
                />
              </Field>

              <Field label="מספרי חניה" htmlFor="parkingNumber" help={<span className={help}>ניתן להזין כמה חניות מופרדות בפסיק</span>}>
                <input
                  id="parkingNumber"
                  type="text"
                  name="ParkingNumber"
                  value={formData.ParkingNumber}
                  onChange={handleInputChange}
                  className={fieldInput(false, 'font-mono text-mono-md')}
                  placeholder="למשל: 1, 2, 3"
                />
              </Field>

              <Field label="עמדת טעינה" htmlFor="chargingStation">
                <SearchableSelect
                  id="chargingStation"
                  name="ChargingStation"
                  value={formData.ChargingStation ? 'true' : 'false'}
                  className="w-full"
                  triggerClassName="min-h-[44px]"
                  onChange={(e) => {
                    setFormData(prev => ({
                      ...prev,
                      ChargingStation: e.target.value === 'true'
                    }));
                  }}
                >
                  <option value="false">לא</option>
                  <option value="true">כן</option>
                </SearchableSelect>
              </Field>
              </>
              )}
            </Section>

            {/* Contact summary */}
            {(formData.Phone?.trim() || formData.Email?.trim()) && (
              <div className="p-gutter-md rounded-md border border-light-outline-variant bg-light-surface-container-low flex flex-col gap-gutter-xs">
                <h4 className="font-label text-label-md text-light-on-surface-variant">סיכום פרטי הכניסה של הדייר</h4>
                {formData.Phone?.trim() && (
                  <span className="flex items-center gap-gutter-xs font-label text-label-lg text-light-on-surface">
                    <Icon name="call" className="text-[16px] text-light-on-surface-variant" />
                    <span className="font-mono tabular-nums" dir="ltr">{formData.Phone}</span>
                  </span>
                )}
                {formData.Email?.trim() && (
                  <span className="flex items-center gap-gutter-xs font-label text-label-lg text-light-on-surface">
                    <Icon name="mail" className="text-[16px] text-light-on-surface-variant" />
                    <span dir="ltr">{formData.Email}</span>
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="shrink-0 px-gutter-lg lg:px-section py-gutter-md lg:py-gutter-lg border-t border-light-outline-variant bg-light-surface-container-lowest flex items-center justify-end gap-gutter-md">
            <button
              type="button"
              onClick={onCancel}
              disabled={loading}
              className="flex-1 sm:flex-none px-gutter-xl py-gutter-sm min-h-[44px] rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-label text-label-lg hover:bg-light-surface-container-low disabled:opacity-50"
            >
              ביטול
            </button>
            <button
              type="submit"
              disabled={loading}
              aria-busy={loading || undefined}
              className="flex-1 sm:flex-none px-gutter-xl py-gutter-sm min-h-[44px] rounded bg-light-primary text-light-on-primary font-label text-label-lg inline-flex items-center justify-center gap-gutter-xs hover:bg-light-primary-container transition-colors duration-state-change disabled:opacity-60 disabled:cursor-not-allowed [&[aria-busy=true]:disabled]:cursor-wait [&[aria-busy=true]:disabled]:opacity-90"
            >
              {loading ? (
                <>
                  <Spinner size="sm" tone="onPrimary" decorative />
                  {user ? 'שומר שינויים...' : 'יוצר דייר...'}
                </>
              ) : (
                <>
                  <Icon name={user ? 'check' : 'person_add'} />
                  {user ? 'עדכן דייר' : 'צור דייר'}
                </>
              )}
            </button>
          </div>
        </form>
      </div>
      {personConflict && (
        <ExistingPersonDialog
          conflict={personConflict}
          newName={formData.FullName.trim()}
          onChoose={(answer) => handleSubmit(null, answer)}
          onCancel={() => setPersonConflict(null)}
        />
      )}
    </div>,
    document.body
  );
};

export default UserForm;