import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import SearchableSelect from '../../components/ui/SearchableSelect';
import { Icon, Spinner } from '../../components/ui/kit';
import { createUserWithBuilding, updateUserBuildingRole, getCurrentProfile, getUserBuildings } from '../../Fetch/fetchUser';
import { getListApartmensByBuildingId } from '../../Fetch/fetchapartment';
import { isValidIsraeliId } from '../../utils/israeliId';

const fieldInput = (invalid, extra = '') =>
  `w-full min-h-[44px] px-gutter-md py-gutter-sm rounded border bg-light-surface-container-lowest font-body text-body-md text-light-on-surface placeholder:text-light-on-surface-variant placeholder:font-body placeholder:tracking-normal focus:outline-none focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 transition-colors duration-state-change disabled:opacity-60 ${
    invalid ? 'border-light-error' : 'border-light-outline-variant'
  } ${extra}`;

const fieldAction =
  'w-7 h-7 rounded inline-flex items-center justify-center text-light-on-surface-variant hover:text-light-primary hover:bg-light-surface-container';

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

const UserForm = ({ user, onSave, onCancel }) => {
  const [formData, setFormData] = useState({
    FullName: '',
    Email: '', // Will be auto-generated if empty
    Phone: '',
    PasswordHash: '', // Will be auto-generated
    IsManager: 'לא', // Default to 'לא' (No) for new users
    IsVaad: 'לא',
    IsTenant: 'כן', // Also default tenant to 'כן' for new users
    RelationshipType: 'שוכר',
    ApartmentNumber: '',
    FloorNumber: '',
    OwnerName: '', // New field for owner name when relationshipType is 'שוכר'
    OwnerPhone: '', // New field for owner phone when relationshipType is 'שוכר'
    TenantName: '', // New field for tenant name
    TenantPhone: '', // New field for tenant phone
    VaadMonthly: 0,
    BuildingId: null,
    ApartmentID: null,
    ParkingNumber: '', // Parking numbers as string (comma separated)
    ChargingStation: false, // Charging station yes/no
    NationalId: '', // Write-only: hashed by the server, never loaded back
    ClearNationalId: false
  });

  const [errors, setErrors] = useState({});
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [apartments, setApartments] = useState([]);
  const [isEmailGenerated, setIsEmailGenerated] = useState(false);
  const [isAutoFilling, setIsAutoFilling] = useState(false);
  const [previousEmail, setPreviousEmail] = useState('');
  
  // Aggressive autofill prevention for edit mode
  useEffect(() => {
    if (user) {
      const clearFieldsAggressively = () => {
        // Add multiple timeouts to catch different autofill timings
        const timeouts = [0, 50, 100, 200, 500, 1000];
        
        timeouts.forEach(delay => {
          setTimeout(() => {
            const emailField = document.querySelector('input[name="userEmail"]');
            const passwordField = document.querySelector('input[name="userPassword"]');
            
            // Only clear if email is temp email, not for regular user emails
            if (emailField && user.Email && user.Email.includes('@temp-vaad.com')) {
              emailField.value = '';
              console.log(`🔧 CLEARED temp email at ${delay}ms delay`);
            }
            
            // Only clear password for temp emails
            if (passwordField && user.Email && user.Email.includes('@temp-vaad.com')) {
              passwordField.value = '';
              console.log(`🔧 CLEARED password at ${delay}ms delay`);
            }
          }, delay);
        });
      };
      
      clearFieldsAggressively();
    }
  }, [user]);

  // Function to format phone number with dash
  const formatPhoneNumber = (value) => {
    // Remove all non-digits
    const phoneNumber = value.replace(/\D/g, '');
    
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
    return formattedPhone.replace(/\D/g, '');
  };

  // Function to generate a random password
  const generatePassword = () => {
    const length = 8;
    const charset = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%";
    let password = "";
    
    // Ensure at least one of each type
    password += "abcdefghijklmnopqrstuvwxyz"[Math.floor(Math.random() * 26)]; // lowercase
    password += "ABCDEFGHIJKLMNOPQRSTUVWXYZ"[Math.floor(Math.random() * 26)]; // uppercase
    password += "0123456789"[Math.floor(Math.random() * 10)]; // number
    password += "!@#$%"[Math.floor(Math.random() * 5)]; // special char
    
    // Fill the rest randomly
    for (let i = 4; i < length; i++) {
      password += charset[Math.floor(Math.random() * charset.length)];
    }
    
    // Shuffle the password
    return password.split('').sort(() => Math.random() - 0.5).join('');
  };

  // Function to generate temporary email based on phone number
  const generateTempEmail = (phone) => {
    if (!phone || phone.trim() === '') {
      // Generate random email if no phone
      const randomId = Math.random().toString(36).substring(7);
      return `temp_user_${randomId}@temp-vaad.com`;
    }
    
    // Clean phone number (remove spaces, dashes, etc.)
    const cleanPhone = getCleanPhoneNumber(phone);
    return `temp_${cleanPhone}@temp-vaad.com`;
  };

  // Function to check if email is a generated temp email
  const isTempEmail = (email) => {
    return email && email.includes('@temp-vaad.com');
  };

  // Get current building ID from localStorage
  const getCurrentBuildingId = () => {
    const userData = JSON.parse(localStorage.getItem('user'));
    return userData?.buildingId;
  };

  // Initialize form data
  useEffect(() => {
    console.log('🚀 UserForm useEffect triggered with user:', user);
    console.log('🔍 Is user truthy?', !!user);
    
    if (user) {
      // Editing existing user - preserve original password hash for updates
      console.log('🔧 Editing user data received:', {
        UserID: user.UserID,
        FullName: user.FullName,
        Email: user.Email,
        Phone: user.Phone,
        allFields: Object.keys(user)
      });
      
      // Check if this looks like logged-in user data vs selected user data
      const loggedInUser = JSON.parse(localStorage.getItem('user') || '{}');
      console.log('⚖️ Comparison - Received user vs Logged-in user:', {
        receivedEmail: user.Email,
        loggedInEmail: loggedInUser.email,
        receivedUserID: user.UserID,
        loggedInUserID: loggedInUser.userId,
        areEmailsSame: user.Email === loggedInUser.email
      });
      
      // CRITICAL: If we're receiving logged-in user data instead of selected user, log an error
      if (user.Email === loggedInUser.email && user.UserID === loggedInUser.userId) {
        console.error('❌ CRITICAL: UserForm received logged-in user data instead of selected user!');
        console.error('This means the editingUser state in UsersManagement is incorrect');
      }
      
      // CRITICAL DEBUG: Check exactly what email we're receiving
      console.log('🔍 DETAILED EMAIL ANALYSIS:');
      console.log('user.Email (raw):', user.Email);
      console.log('user.Email type:', typeof user.Email);
      console.log('user.Email || "" result:', user.Email || '');
      console.log('Is user.Email empty string?', user.Email === '');
      console.log('Is user.Email null?', user.Email === null);
      console.log('Is user.Email undefined?', user.Email === undefined);
      console.log('Is user.Email falsy?', !user.Email);
      
      // CRITICAL FIX: Check if the email is the same as logged-in user's email (reuse loggedInUser from above)
      const loggedInEmail = loggedInUser.email;
      const isLoggedInEmail = user.Email === loggedInEmail;
      console.log('🚨 Email comparison - Is user email same as logged-in?', isLoggedInEmail);
      
      // ONLY FORCE EMPTY FOR TEMP EMAILS, NOT FOR LOGGED-IN USER
      // The previous logic was wrong - we should show the actual email when editing any user
      const isTempEmailValue = user.Email && user.Email.includes('@temp-vaad.com');
      const shouldForceEmpty = isTempEmailValue; // Remove the isLoggedInEmail check
      const finalEmail = shouldForceEmpty ? '' : (user.Email || '');
      
      console.log('🔍 Additional checks:', {
        isTempEmail: isTempEmailValue,
        shouldForceEmpty: shouldForceEmpty
      });
      console.log('✅ Final email to use:', finalEmail || '(empty)');
      
      setFormData({
        UserID: user.UserID,
        FullName: user.FullName || '',
        Email: finalEmail, // Use the cleaned email
        Phone: formatPhoneNumber(user.Phone || ''), // Format existing phone
        PasswordHash: user.PasswordHash || '', // Preserve original password hash
        IsManager: user.IsManager || 'לא',
        IsVaad: user.IsVaad || 'לא',
        IsTenant: user.IsTenant || 'לא',
        RelationshipType: user.RelationshipType || 'שוכר',
        ParkingNumber: user.ParkingNumber || '',
        ChargingStation: user.ChargingStation || false,
        ApartmentNumber: user.ApartmentNumber || '',
        FloorNumber: user.FloorNumber || '',
        OwnerName: user.OwnerName || '',
        OwnerPhone: user.OwnerPhone || '',
        TenantName: user.TenantName || '',
        TenantPhone: user.TenantPhone || '',
        VaadMonthly: user.VaadMonthly || 0,
        // Make sure BuildingId is set - try user's BuildingId first, then fall back to localStorage
        BuildingId: user.BuildingId || getCurrentBuildingId(),
        ApartmentID: user.ApartmentID || null,
        NationalId: '',
        ClearNationalId: false
      });
      
      // AGGRESSIVE AUTOFILL PREVENTION: Force clear fields after state update
      setTimeout(() => {
        const emailInput = document.querySelector('input[name="userEmail"]');
        const passwordInput = document.querySelector('input[name="userPassword"]');
        
        if (emailInput && shouldForceEmpty) {
          emailInput.value = '';
          console.log('🔧 FORCE CLEARED email field via DOM');
        }
        if (passwordInput && shouldForceEmpty) {
          passwordInput.value = '';
          console.log('🔧 FORCE CLEARED password field via DOM');
        }
      }, 100);
      
      console.log('✅ Form data set with email:', finalEmail || '(empty)');
      setIsEmailGenerated(isTempEmail(finalEmail));
      console.log('✅ Form data initialized for editing:', {
        originalEmail: user.Email,
        finalEmail: finalEmail,
        phone: user.Phone,
        isEmailGenerated: isTempEmail(finalEmail)
      });
      
      // AGGRESSIVE FIX: Force clear fields after a short delay to override any browser auto-fill
      setTimeout(() => {
        if (finalEmail === '') {
          console.log('🔧 AGGRESSIVE FIX: Force clearing email field after delay');
          setFormData(prev => ({
            ...prev,
            Email: ''
          }));
        }
      }, 100);
    } else {
      // Creating new user
      const userData = JSON.parse(localStorage.getItem('user'));
      const generatedPassword = generatePassword();
      
      // Reset previous email for auto-fill
      setPreviousEmail('');
      
      setFormData({
        FullName: '',
        Email: '', // Start empty - will generate when phone is entered
        Phone: '',
        PasswordHash: generatedPassword,
        IsManager: 'לא', // Default to 'לא' (No) for new users
        IsVaad: 'לא',
        IsTenant: 'כן', // Default to 'כן' (Yes) for new users
        RelationshipType: 'שוכר',
        ApartmentNumber: '',
        FloorNumber: '',
        OwnerName: '',
        OwnerPhone: '',
        TenantName: '',
        TenantPhone: '',
        VaadMonthly: 0,
        BuildingId: userData?.buildingId,
        ApartmentID: null,
        ParkingNumber: '',
        ChargingStation: false
      });
      setIsEmailGenerated(false);
    }
  }, [user]);

  // Auto-generate email when phone changes (for new users)
  useEffect(() => {
    console.log('🔄 Email auto-generation useEffect triggered:', {
      user: !!user,
      phone: formData.Phone,
      currentEmail: formData.Email,
      isEmailGenerated,
      shouldSkip: !!user
    });
    
    if (!user && formData.Phone && formData.Phone.trim() !== '') {
      // Only auto-generate if current email is empty or already generated
      if (!formData.Email || isEmailGenerated) {
        console.log('📧 AUTO-GENERATING EMAIL for new user');
        const tempEmail = generateTempEmail(formData.Phone);
        setFormData(prev => ({
          ...prev,
          Email: tempEmail
        }));
        setIsEmailGenerated(true);
      } else {
        console.log('📧 Skipping email generation - email already exists and not generated');
      }
    } else if (user) {
      console.log('📧 Skipping email generation - editing existing user');
    } else {
      console.log('📧 Skipping email generation - no phone or new user without phone');
    }
  }, [formData.Phone, user, isEmailGenerated]);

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
        Floor: apt.floor || apt.Floor || apt.floorNumber || 1
      }));

      // If editing a user and they have an apartment that's not in the API data, add it
      if (user && user.ApartmentID) {
        const userApartmentExists = transformedApartments.some(apt => apt.ApartmentID === user.ApartmentID);
        
        if (!userApartmentExists) {
          // Add the user's current apartment to ensure it appears in the dropdown
          transformedApartments.push({
            ApartmentID: user.ApartmentID,
            Number: user.ApartmentNumber || `${user.ApartmentID}`,
            Floor: user.FloorNumber || 1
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
        return a.Number.localeCompare(b.Number);
      });

      setApartments(transformedApartments);
      
    } catch (error) {
      
      // Fallback: If there's an error and we're editing a user, at least include their apartment
      if (user && user.ApartmentID) {
        setApartments([{
          ApartmentID: user.ApartmentID,
          Number: user.ApartmentNumber || `${user.ApartmentID}`,
          Floor: user.FloorNumber || 1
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
      newErrors.FullName = 'שם מלא הוא שדה חובה';
    }

    if (!formData.Phone?.trim()) {
      newErrors.Phone = 'מספר טלפון הוא שדה חובה';
    }

    // Apartment validation - now required
    if (!formData.ApartmentID) {
      newErrors.ApartmentID = 'בחירת דירה היא שדה חובה';
    }

    // Email validation - always validate since we'll have temp email
    if (formData.Email?.trim()) {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(formData.Email.trim())) {
        newErrors.Email = 'כתובת דוא"ל לא תקינה';
      }
    }

    // National ID (optional) - Israeli check digit
    if (formData.NationalId?.trim() && !isValidIsraeliId(formData.NationalId)) {
      newErrors.NationalId = 'מספר תעודת זהות לא תקין';
    }

    // Phone validation - updated to work with formatted phone
    if (formData.Phone?.trim()) {
      const cleanPhone = getCleanPhoneNumber(formData.Phone);
      const phoneRegex = /^[0-9]{9,10}$/;
      if (!phoneRegex.test(cleanPhone)) {
        newErrors.Phone = 'מספר טלפון לא תקין (9-10 ספרות)';
      }
    }

    // Password validation for new users
    if (!user && !formData.PasswordHash?.trim()) {
      const newPassword = generatePassword();
      setFormData(prev => ({
        ...prev,
        PasswordHash: newPassword
      }));
    } else if (!user && formData.PasswordHash.length < 6) {
      newErrors.PasswordHash = 'סיסמה חייבת להכיל לפחות 6 תווים';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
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
      // Mark as manually entered if user types in email field
      setIsEmailGenerated(false);
    }
    // Special handling for relationship type change
    else if (name === 'RelationshipType') {
      setFormData(prev => {
        const newData = {
          ...prev,
          [name]: value
        };
        
        // If changing to 'בעלים', auto-fill tenant fields with user data
        if (value === 'בעלים') {
          newData.TenantName = prev.FullName || '';
          newData.TenantPhone = prev.Phone || '';
        }
        // If changing to 'שוכר', clear tenant fields
        else if (value === 'שוכר') {
          newData.TenantName = '';
          newData.TenantPhone = '';
        }
        
        return newData;
      });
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

  const handleGeneratePassword = () => {
    const newPassword = generatePassword();
    setFormData(prev => ({
      ...prev,
      PasswordHash: newPassword
    }));
    
    if (errors.PasswordHash) {
      setErrors(prev => ({
        ...prev,
        PasswordHash: ''
      }));
    }
  };

  const handleGenerateTempEmail = () => {
    console.log('🎯 handleGenerateTempEmail called manually');
    const tempEmail = generateTempEmail(formData.Phone);
    setFormData(prev => ({
      ...prev,
      Email: tempEmail
    }));
    setIsEmailGenerated(true);
    
    if (errors.Email) {
      setErrors(prev => ({
        ...prev,
        Email: ''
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
          alert(`המשתמש ${userData.fullName || userData.FullName} לא קשור לבניין הנוכחי`);
          return;
        }

        // Auto-fill the form with the fetched user data and building-specific roles
        setFormData(prev => ({
          ...prev,
          FullName: userData.fullName || userData.FullName || '',
          Phone: formatPhoneNumber(userData.phone || userData.Phone || ''),
          IsManager: currentBuildingData.isManager === 'כן' ? 'כן' : 'לא',
          IsVaad: currentBuildingData.isVaad === 'כן' ? 'כן' : 'לא',
          IsTenant: currentBuildingData.isTenant === 'כן' ? 'כן' : 'לא',
          RelationshipType: userData.relationshipType || userData.RelationshipType || 'שוכר',
          ApartmentNumber: userData.apartmentNumber || userData.ApartmentNumber || '',
          FloorNumber: userData.floorNumber || userData.FloorNumber || '',
          OwnerName: userData.ownerName || userData.OwnerName || '',
          OwnerPhone: userData.ownerPhone || userData.OwnerPhone || '',
          TenantName: userData.tenantName || userData.TenantName || '',
          TenantPhone: userData.tenantPhone || userData.TenantPhone || '',
          VaadMonthly: userData.vaadMonthly || userData.VaadMonthly || 0,
          ApartmentID: userData.apartmentID || userData.ApartmentID || null
        }));

        setIsEmailGenerated(false);
        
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
        
        alert(`נתוני המשתמש נטענו אוטומטית עבור: ${userData.fullName || userData.FullName} (${roleText})`);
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
      ApartmentID: apartmentId || null,
      ApartmentNumber: selectedApartment?.Number || '',
      FloorNumber: selectedApartment?.Floor || ''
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
const handleSubmit = async (e) => {
  e.preventDefault();
  
  // Ensure we have an email (generate temp if needed) - ONLY FOR NEW USERS
  let finalFormData = { ...formData };
  
  // Only auto-generate email for NEW users, not when editing existing users
  if (!user && (!finalFormData.Email || finalFormData.Email.trim() === '')) {
    finalFormData.Email = generateTempEmail(finalFormData.Phone);
    setIsEmailGenerated(true);
    console.log('📧 Auto-generated email for new user:', finalFormData.Email);
  } else if (user) {
    console.log('📧 Editing existing user - preserving email as is:', finalFormData.Email || '(empty)');
  }
  
  // Auto-generate password if empty for new users
  if (!user && !finalFormData.PasswordHash?.trim()) {
    finalFormData.PasswordHash = generatePassword();
  }
  
  // Update form data with generated values
  setFormData(finalFormData);
  
  if (!validateForm()) {
    return;
  }

  setLoading(true);
  try {
    // Clean phone number
    const cleanPhone = getCleanPhoneNumber(finalFormData.Phone);

    // Prepare user data with proper formatting for backend
    const userData = {
      // Core user fields
      FullName: finalFormData.FullName?.trim(),
      Email: finalFormData.Email?.trim(),
      Phone: cleanPhone,

      // Password (only for new users or when explicitly changed)
      ...((!user || finalFormData.PasswordHash?.trim()) && {
        PasswordHash: finalFormData.PasswordHash?.trim()
      }),

      // Building and apartment information
      BuildingId: finalFormData.BuildingId,
      ApartmentID: finalFormData.ApartmentID,
      ApartmentNumber: finalFormData.ApartmentNumber,
      FloorNumber: parseInt(finalFormData.FloorNumber) || null,

      // Parking and Charging Station
      ParkingNumber: finalFormData.ParkingNumber || '',
      ChargingStation: finalFormData.ChargingStation,

      // Relationship and financial info
      RelationshipType: finalFormData.RelationshipType,
      OwnerName: finalFormData.OwnerName || null,
      OwnerPhone: finalFormData.OwnerPhone || null,
      TenantName: finalFormData.TenantName || null,
      TenantPhone: finalFormData.TenantPhone || null,
      VaadMonthly: parseInt(finalFormData.VaadMonthly) || 0,

      // National ID - only sent when typed (or explicitly cleared); hashed server-side
      ...(finalFormData.NationalId?.trim() && { NationalId: finalFormData.NationalId.replace(/\D/g, '') }),
      ...(finalFormData.ClearNationalId && !finalFormData.NationalId?.trim() && { ClearNationalId: true }),

      // Role permissions - send as Hebrew strings (conversion handled in fetchUser)
      IsManager: finalFormData.IsManager, // Will be converted to Hebrew in fetchUser
      IsVaad: finalFormData.IsVaad,
      IsTenant: finalFormData.IsTenant,

      // Include UserID for updates
      ...(user && { UserID: user.UserID }),

      // Add empty _users array to satisfy backend requirement
      _users: []
    };

    // Remove undefined values (but keep null values and don't remove OwnerName/OwnerPhone/TenantName/TenantPhone)
    Object.keys(userData).forEach(key => {
      if (userData[key] === undefined || (userData[key] === '' && key !== 'Email' && key !== 'OwnerName' && key !== 'OwnerPhone' && key !== 'TenantName' && key !== 'TenantPhone')) {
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
    
    // Set user-friendly error messages
    let displayError = 'שגיאה בשמירת הדייר. אנא נסה שוב.';
    
    if (error.message) {
      // Check for specific error types
      if (error.message.includes('Email already exists') || error.message.includes('דוא"ל כבר קיים')) {
        displayError = 'דוא"ל זה כבר קיים במערכת. אנא השתמש בדוא"ל אחר.';
      } else if (error.message.includes('Phone already exists') || error.message.includes('טלפון כבר קיים')) {
        displayError = 'מספר טלפון זה כבר קיים במערכת. אנא השתמש במספר אחר.';
      } else if (error.message.includes('Network error') || error.message.includes('Failed to fetch')) {
        displayError = 'שגיאת רשת. אנא בדוק את החיבור לאינטרנט ונסה שוב.';
      } else if (error.message.includes('_users field is required')) {
        displayError = 'שגיאה בפורמט הנתונים. אנא נסה שוב.';
      } else if (error.message.includes('could not be converted to System.String')) {
        displayError = 'שגיאה בפורמט נתוני התפקידים. אנא נסה שוב.';
      } else {
        displayError = error.message;
      }
    }
    
    setErrors({ 
      general: displayError
    });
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
      case 'PasswordHash':
        return !user;
      default:
        return false;
    }
  };

  // ESC closes the dialog (unless a select / date popover is open) and the page behind is locked
  useEffect(() => {
    const handleEscKey = (event) => {
      if (event.key !== 'Escape' || loading) return;
      if (document.querySelector('[data-ui-popover]')) return;
      onCancel();
    };
    document.addEventListener('keydown', handleEscKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', handleEscKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [onCancel, loading]);

  const title = user ? 'עריכת דייר' : 'הוספת דייר חדש';
  const help = 'font-label text-label-sm text-light-on-surface-variant';
  const yesNo = (
    <>
      <option value="לא">לא</option>
      <option value="כן">כן</option>
    </>
  );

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
          <button
            type="button"
            onClick={onCancel}
            disabled={loading}
            aria-label="סגור חלון"
            className="w-9 h-9 shrink-0 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface-variant hover:text-light-on-surface hover:bg-light-surface-container-low inline-flex items-center justify-center disabled:opacity-50"
          >
            <Icon name="close" className="text-[20px]" />
          </button>
        </header>

        <form className="flex-1 min-h-0 flex flex-col" onSubmit={handleSubmit} autoComplete="off">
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
              <Field label="שם מלא" htmlFor="fullName" required={isFieldRequired('FullName')} error={errors.FullName} errorId="fullName-error">
                <input
                  id="fullName"
                  type="text"
                  name="FullName"
                  value={formData.FullName}
                  onChange={handleInputChange}
                  className={fieldInput(!!errors.FullName)}
                  placeholder="הכנס שם מלא"
                  required={isFieldRequired('FullName')}
                  aria-describedby={errors.FullName ? 'fullName-error' : undefined}
                />
              </Field>

              <Field label="טלפון נייד" htmlFor="phone" required={isFieldRequired('Phone')} error={errors.Phone} errorId="phone-error"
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
                label={`דוא"ל${isEmailGenerated ? ' (נוצר אוטומטית)' : ''}`}
                htmlFor="email"
                error={errors.Email}
                errorId="email-error"
                action={!user && (
                  <button type="button" onClick={handleGenerateTempEmail} className={fieldAction} aria-label="יצירת דוא״ל זמני" title="יצירת דוא״ל זמני חדש">
                    <Icon name="autorenew" className="text-[16px]" />
                  </button>
                )}
                help={(
                  <span id="email-help" className={help}>
                    {isEmailGenerated
                      ? 'דוא"ל זמני נוצר אוטומטית. ניתן לערוך או ליצור חדש.'
                      : user
                        ? 'הכנס דוא"ל אמיתי או השאר ריק ליצירת דוא"ל זמני'
                        : 'הכנס דוא"ל קיים לטעינה אוטומטית של נתוני המשתמש, או השאר ריק ליצירת דוא"ל זמני'}
                  </span>
                )}
              >
                <input
                  id="email"
                  type="email"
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

              <Field
                label={user ? 'סיסמה חדשה (אופציונלי)' : 'סיסמה'}
                htmlFor="password"
                required={isFieldRequired('PasswordHash')}
                error={errors.PasswordHash}
                errorId="password-error"
                action={(
                  <span className="flex items-center gap-gutter-xs">
                    <button type="button" onClick={() => setShowPassword(!showPassword)} className={fieldAction} aria-label={showPassword ? 'הסתר סיסמה' : 'הצג סיסמה'}>
                      <Icon name={showPassword ? 'visibility_off' : 'visibility'} className="text-[16px]" />
                    </button>
                    {!user && (
                      <button type="button" onClick={handleGeneratePassword} className={fieldAction} aria-label="יצירת סיסמה חדשה" title="יצירת סיסמה חדשה">
                        <Icon name="autorenew" className="text-[16px]" />
                      </button>
                    )}
                  </span>
                )}
                help={!user && <span className={help}>הסיסמה נוצרה אוטומטית. לחיצה על החץ המעגלי יוצרת סיסמה חדשה.</span>}
              >
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  name="PasswordHash"
                  dir="ltr"
                  data-form-type="other"
                  value={formData.PasswordHash}
                  onChange={handleInputChange}
                  className={fieldInput(!!errors.PasswordHash, 'font-mono text-mono-md text-right')}
                  placeholder={user ? 'השאר ריק כדי לא לשנות' : 'סיסמה נוצרה אוטומטית'}
                  required={isFieldRequired('PasswordHash')}
                  autoComplete="new-password"
                  autoCorrect="off"
                  autoCapitalize="off"
                  spellCheck="false"
                  minLength={!user ? 6 : undefined}
                  aria-describedby={errors.PasswordHash ? 'password-error' : undefined}
                />
              </Field>
            </Section>

            {/* Apartment details */}
            <Section icon="door_front" title="פרטי דירה">
              <Field label="דירה" htmlFor="apartment" required={isFieldRequired('ApartmentID')} error={errors.ApartmentID} errorId="apartment-error">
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
                  <Field label="שם בעלים" htmlFor="ownerName">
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
                  <Field label="טלפון בעלים" htmlFor="ownerPhone">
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

              {/* Tenant Information - Show only when RelationshipType is 'בעלים' */}
              {formData.RelationshipType === 'בעלים' && (
                <>
                  <Field label="שם דייר" htmlFor="tenantName" help={<span className={help}>מתמלא אוטומטית מפרטי המשתמש כשהוא בעלים</span>}>
                    <input
                      id="tenantName"
                      type="text"
                      name="TenantName"
                      value={formData.TenantName}
                      onChange={handleInputChange}
                      className={fieldInput(false)}
                      placeholder="שם מלא של הדייר"
                    />
                  </Field>
                  <Field label="טלפון דייר" htmlFor="tenantPhone" help={<span className={help}>מתמלא אוטומטית מפרטי המשתמש כשהוא בעלים</span>}>
                    <input
                      id="tenantPhone"
                      type="tel"
                      name="TenantPhone"
                      dir="ltr"
                      value={formData.TenantPhone}
                      onChange={handleInputChange}
                      className={fieldInput(false, 'font-mono text-mono-md text-right')}
                      placeholder="05X-XXX-XXXX"
                    />
                  </Field>
                </>
              )}

              <Field label="קומה" htmlFor="floorNumber">
                <input
                  id="floorNumber"
                  type="number"
                  name="FloorNumber"
                  dir="ltr"
                  value={formData.FloorNumber}
                  onChange={handleInputChange}
                  min="0"
                  max="50"
                  className={fieldInput(false, 'font-mono text-mono-md text-right tabular-nums')}
                  placeholder="מספר קומה"
                />
              </Field>

              <Field label="דמי ועד חודשיים (₪)" htmlFor="vaadMonthly">
                <input
                  id="vaadMonthly"
                  type="number"
                  name="VaadMonthly"
                  dir="ltr"
                  value={formData.VaadMonthly}
                  onChange={handleInputChange}
                  min="0"
                  step="10"
                  className={fieldInput(false, 'font-mono text-mono-md text-right tabular-nums')}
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
            </Section>

            {/* Permissions */}
            <Section icon="shield_person" title="הרשאות במערכת" columns="md:grid-cols-3">
              <Field label="מנהל" htmlFor="isManager">
                <SearchableSelect id="isManager" name="IsManager" value={formData.IsManager} onChange={handleInputChange} className="w-full" triggerClassName="min-h-[44px]">
                  {yesNo}
                </SearchableSelect>
              </Field>
              <Field label="חבר ועד" htmlFor="isVaad">
                <SearchableSelect id="isVaad" name="IsVaad" value={formData.IsVaad} onChange={handleInputChange} className="w-full" triggerClassName="min-h-[44px]">
                  {yesNo}
                </SearchableSelect>
              </Field>
              <Field label="דייר" htmlFor="isTenant">
                <SearchableSelect id="isTenant" name="IsTenant" value={formData.IsTenant} onChange={handleInputChange} className="w-full" triggerClassName="min-h-[44px]">
                  {yesNo}
                </SearchableSelect>
              </Field>
            </Section>

            {/* Contact summary */}
            {(formData.Phone?.trim() || formData.Email?.trim() || (!user && formData.PasswordHash)) && (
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
                    {isEmailGenerated && <span className="px-gutter-sm py-[2px] rounded-full bg-light-tertiary-container text-light-on-tertiary-container font-label text-label-sm">זמני</span>}
                  </span>
                )}
                {!user && formData.PasswordHash && (
                  <span className="flex items-center gap-gutter-xs font-label text-label-lg text-light-on-surface">
                    <Icon name="key" className="text-[16px] text-light-on-surface-variant" />
                    <span className="font-mono" dir="ltr">{showPassword ? formData.PasswordHash : '••••••••'}</span>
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
    </div>,
    document.body
  );
};

export default UserForm;