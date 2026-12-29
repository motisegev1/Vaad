import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useLocation } from 'react-router-dom';
import SearchableSelect from '../../components/ui/SearchableSelect';
import AuthShell, { AuthIcon, AuthFieldIcon, AuthNotice, AuthHero, AuthPrimaryButton, AuthPasswordToggle, PasswordRules, authInputClass } from '../../components/auth/AuthShell';
import { registerUser } from '../../Fetch/fetchUser';
import { fetchCity, fetchStreets, searchStreets } from '../../Fetch/fetchAddress';
import EmailVerification from './EmailVerification'; // Import the verification component
import _ from 'lodash'; // Make sure lodash is installed
import Spinner from '../../components/ui/Spinner';
import { validateFields, isValidEmail, toInt } from '../../utils/formValidation';
import { verificationResend } from '../../utils/verificationResend';
import { MAX_NEW_BUILDING_APARTMENTS, SUBSCRIPTION_PLANS, TOO_MANY_APARTMENTS_TEXT, getPlanByApartmentCount } from '../../config/subscriptionPlans';

// Same limits as the server (Vaad_Api/Validation/InputRules.cs)
const REGISTRATION_RULES = {
    fullName: { label: 'שם מלא', required: true, minLength: 2, maxLength: 100 },
    email: { label: 'דואר אלקטרוני', type: 'email', required: true, maxLength: 255 },
    phone: { label: 'טלפון', type: 'phone', required: true },
    isVaad: { label: 'תפקיד', required: true },
    city: { label: 'עיר', required: true, maxLength: 100 },
    address: { label: 'רחוב', required: true, maxLength: 200 },
    addressNumber: { label: 'מספר רחוב', required: true, maxLength: 10 },
    numApartments: { label: 'מספר דירות', type: 'int', required: true, min: 1, max: MAX_NEW_BUILDING_APARTMENTS, maxMessage: TOO_MANY_APARTMENTS_TEXT },
    numFloors: { label: 'מספר קומות', type: 'int', min: 0, max: 200 },
};

export default function Registry({ 
    setIsLoggedIn, 
    setUserData, 
    setCurrentPage, 
    showBackButton = false, 
    onBack 
}) {
    const location = useLocation();
    const [formData, setFormData] = useState({
        fullName: '',
        email: '',
        password: '',
        confirmPassword: '',
        phone: '',
        city: '',
        createDate: new Date().toISOString().split('T')[0], // Automatically set to today
        address: '',
        addressNumber: '',
        numApartments: '',
        numFloors: '',
        apartmentNumber: '',
        isVaad: '',
    });

    const [error, setError] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    
    // Password validation states
    const [passwordErrors, setPasswordErrors] = useState([]);
    const [showPassword, setShowPassword] = useState(false);
    const [showConfirmPassword, setShowConfirmPassword] = useState(false);

    // Email verification states
    const [verificationStep, setVerificationStep] = useState('form'); // 'form', 'verification', 'success'
    const [pendingEmail, setPendingEmail] = useState('');

    // City autocomplete state
    const [citySuggestions, setCitySuggestions] = useState([]);
    const [showCitySuggestions, setShowCitySuggestions] = useState(false);
    const [newCityMode, setNewCityMode] = useState(false);
    const citySuggestionsRef = useRef(null);
    const [isCitySearching, setIsCitySearching] = useState(false);

    // Address autocomplete state
    const [addressSuggestions, setAddressSuggestions] = useState([]);
    const [showAddressSuggestions, setShowAddressSuggestions] = useState(false);
    const [newAddressMode, setNewAddressMode] = useState(false);
    const [isAddressSearching, setIsAddressSearching] = useState(false);
    const addressSuggestionsRef = useRef(null);

    // Store data
    const [israeliCities, setIsraeliCities] = useState([]);
    const [popularStreets, setPopularStreets] = useState([]);

    // Check if we should show verification immediately (from login navigation)
    useEffect(() => {
        if (location.state?.showVerification && location.state?.email) {
            setVerificationStep('verification');
            setPendingEmail(location.state.email);
        }
    }, [location.state]);

    // Password validation function
    const validatePassword = (password) => {
        const errors = [];
        
        if (password.length < 8) {
            errors.push('הסיסמה חייבת להכיל לפחות 8 תווים');
        }

        if (password.length > 100) {
            errors.push('הסיסמה ארוכה מדי (עד 100 תווים)');
        }
        
        if (!/[a-z]/.test(password)) {
            errors.push('הסיסמה חייבת להכיל לפחות אות קטנה באנגלית');
        }
        
        if (!/[0-9]/.test(password)) {
            errors.push('הסיסמה חייבת להכיל לפחות ספרה אחת');
        }
        
        return errors;
    };

    // Function to format phone number with dash
    const formatPhoneNumber = (value) => {
        // Digits only; an autofilled +972 number becomes a local one
        const phoneNumber = value.replace(/\D/g, '').replace(/^9720?/, '0');
        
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

    // Simple error handling function
    const logError = (message, error) => {
    };

    // Debounced search function for streets
    const debouncedSearchStreets = useCallback(
        _.debounce(async (searchQuery) => {
            if (searchQuery?.length < 2) {
                setAddressSuggestions([]);
                setShowAddressSuggestions(false);
                setIsAddressSearching(false);
                return;
            }

            setIsAddressSearching(true);
            try {
                const results = await searchStreets(searchQuery);
                setAddressSuggestions(Array.isArray(results) ? results : []);
                setShowAddressSuggestions(true);
            } catch (error) {
                // Fallback to local filtering if API fails
                const filtered = popularStreets.filter(street =>
                    typeof street === 'string' &&
                    street.toLowerCase().includes(searchQuery.toLowerCase())
                );
                setAddressSuggestions(filtered);
                setShowAddressSuggestions(filtered?.length > 0);
            } finally {
                setIsAddressSearching(false);
            }
        }, 300),
        [popularStreets]
    );

    // Load cities and streets on component mount
    useEffect(() => {
        const loadCitiesAndStreets = async () => {
            try {
                // Fetch cities
                const citiesResponse = await fetchCity();

                if (Array.isArray(citiesResponse)) {
                    const cityNames = [];
                    citiesResponse.forEach(city => {
                        if (typeof city === 'string') {
                            cityNames.push(city);
                        } else if (city && typeof city === 'object') {
                            const name = city.name || city.cityName;
                            if (name) cityNames.push(name);
                        }
                    });
                    setIsraeliCities(cityNames);
                } else {
                    setIsraeliCities(['תל אביב', 'ירושלים', 'חיפה', 'באר שבע', 'ראשון לציון']);
                }

                // Fetch streets
                const streetsResponse = await fetchStreets();

                if (Array.isArray(streetsResponse)) {
                    const streetNames = [];
                    streetsResponse.forEach(street => {
                        if (typeof street === 'string') {
                            streetNames.push(street);
                        } else if (street && typeof street === 'object') {
                            const name = street.name || street.streetName;
                            if (name) streetNames.push(name);
                        }
                    });
                    setPopularStreets(streetNames);
                } else {
                    setPopularStreets(['הרצל', 'ביאליק', 'ויצמן', 'אלנבי', 'בן גוריון']);
                }
            } catch (error) {
                logError('Error loading initial data:', error);
                setIsraeliCities(['תל אביב', 'ירושלים', 'חיפה', 'באר שבע', 'ראשון לציון']);
                setPopularStreets(['הרצל', 'ביאליק', 'ויצמן', 'אלנבי', 'בן גוריון']);
            }
        };

        loadCitiesAndStreets();
    }, []);

    // Handle click outside to close dropdowns
    useEffect(() => {
        const handleClickOutside = (event) => {
            if (citySuggestionsRef.current && !citySuggestionsRef.current.contains(event.target)) {
                setShowCitySuggestions(false);
            }
            if (addressSuggestionsRef.current && !addressSuggestionsRef.current.contains(event.target)) {
                setShowAddressSuggestions(false);
            }
        };

        document.addEventListener('mousedown', handleClickOutside);
        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
        };
    }, []);

    const handleChange = (e) => {
        const { name, value } = e.target;

        // Special handling for phone field with formatting
        if (name === 'phone') {
            const formattedPhone = formatPhoneNumber(value);
            setFormData(prevState => ({
                ...prevState,
                [name]: formattedPhone
            }));
        } else {
            setFormData(prevState => ({
                ...prevState,
                [name]: value
            }));
        }

        // Password validation
        if (name === 'password') {
            const errors = validatePassword(value);
            setPasswordErrors(errors);
        }

        // City autocomplete
        if (name === 'city' && !newCityMode) {
            if (value.trim()) {
                const filtered = israeliCities.filter(city =>
                    typeof city === 'string' && city.toLowerCase().includes(value.toLowerCase())
                );
                setCitySuggestions(filtered);
                setShowCitySuggestions(filtered?.length > 0);
            } else {
                setCitySuggestions([]);
                setShowCitySuggestions(false);
            }
        }

        // Address autocomplete
        if (name === 'address' && !newAddressMode) {
            if (value.trim()) {
                debouncedSearchStreets(value.trim());
            } else {
                setAddressSuggestions([]);
                setShowAddressSuggestions(false);
            }
        }
    };

    const handleSuggestionClick = (name, value) => {
        setFormData(prevState => ({
            ...prevState,
            [name]: value
        }));

        if (name === 'city') {
            setShowCitySuggestions(false);
        } else if (name === 'address') {
            setShowAddressSuggestions(false);
        }
    };

    const handleAddNew = (type) => {
        if (type === 'city') {
            setNewCityMode(true);
            setShowCitySuggestions(false);
        } else if (type === 'address') {
            setNewAddressMode(true);
            setShowAddressSuggestions(false);
        }
    };

    // Saves the registration under this address and sends the verification e-mail to it
    const sendRegistration = async (email) => {
        const data = await registerUser({
            ...formData,
            fullName: formData.fullName.trim(),
            email,
            city: formData.city.trim(),
            address: formData.address.trim(),
            addressNumber: formData.addressNumber.trim(),
            phone: getCleanPhoneNumber(formData.phone)
        });

        verificationResend.save(email, data.resendSeconds);
        setPendingEmail(email);
        localStorage.setItem('pendingVerification', JSON.stringify({
            email,
            timestamp: Date.now()
        }));
    };

    // "טעות במייל? עדכן" on the verification screen: the same registration, sent again to the corrected address
    const handleChangeEmail = async (email) => {
        await sendRegistration(email);
        setFormData(prevState => ({ ...prevState, email }));
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setIsLoading(true);
        setError('');

        // Validate passwords match
        if (formData.password !== formData.confirmPassword) {
            setError('הסיסמאות אינן תואמות');
            setIsLoading(false);
            return;
        }

        // Validate password strength
        const passwordValidationErrors = validatePassword(formData.password);
        if (passwordValidationErrors.length > 0) {
            setError('הסיסמה לא עומדת בדרישות הבטיחות');
            setPasswordErrors(passwordValidationErrors);
            setIsLoading(false);
            return;
        }

        const { isValid, firstError } = validateFields(formData, REGISTRATION_RULES);
        if (!isValid) {
            setError(firstError);
            setIsLoading(false);
            return;
        }

        try {
            // Trimmed values and a digits-only phone for the backend
            await sendRegistration(formData.email.trim());

            // Move to verification step
            setVerificationStep('verification');

        } catch (error) {
            setError(error.message === 'NETWORK_ERROR'
                ? 'אין חיבור לשרת. בדוק את החיבור לאינטרנט ונסה שוב.'
                : error.message || 'שגיאה בתהליך ההרשמה. אנא נסה שוב.');
        } finally {
            setIsLoading(false);
        }
    };

    const handleVerificationComplete = (result) => {
        // Clear pending verification
        localStorage.removeItem('pendingVerification');

        // Set success message and redirect to login
        localStorage.setItem('registrationSuccess', 'ההרשמה הושלמה בהצלחה! אנא התחבר למערכת.');
        setCurrentPage('login');
    };

    const handleBackToForm = () => {
        setVerificationStep('form');
        setPendingEmail('');
        localStorage.removeItem('pendingVerification');
    };

    const handleBackClick = () => {
        if (onBack) {
            onBack();
        } else if (setCurrentPage) {
            setCurrentPage('main');
        }
    };

    const handleLoginClick = (e) => {
        e.preventDefault();
        setCurrentPage('login');
    };

    // Show verification component if in verification step (full-screen, its own shell)
    if (verificationStep === 'verification') {
        return (
            <EmailVerification
                email={pendingEmail}
                onVerificationComplete={handleVerificationComplete}
                onBack={handleBackToForm}
                // Opened from the login screen there is no form to send again: the link goes back to registration
                onChangeEmail={formData.password ? handleChangeEmail : undefined}
                setCurrentPage={setCurrentPage}
            />
        );
    }

    const confirmMismatch = !!formData.confirmPassword && formData.password !== formData.confirmPassword;
    const confirmMatch = !!formData.confirmPassword && formData.password === formData.confirmPassword;
    const goHome = (onBack || setCurrentPage) ? handleBackClick : undefined;

    // Main registration form (design: Stitch vaad_10 desktop / vaad_11 mobile)
    return (
        <AuthShell
            chip="הקמת בניין חדש"
            mobileSubtitle="הרשמה למערכת"
            width="max-w-lg"
            onBrandClick={goHome}
            topAction={goHome ? { label: 'חזרה לדף הבית', mobileLabel: 'דף הבית', onClick: goHome } : undefined}
            showcase={{
                chip: 'הקמה מהירה תוך דקה',
                title: 'ניהול שקוף ומסודר לבניין שלך, מהיום הראשון.',
                text: 'פתחו חשבון ועד בית, הגדירו את הדירות והתחילו לעקוב אחרי גבייה, הוצאות ותקלות בצורה פשוטה וברורה.',
                features: [
                    { icon: 'verified_user', label: 'הצפנת ת.ז. מלאה' },
                    { icon: 'receipt_long', label: 'קבלות אוטומטיות' },
                    { icon: 'smartphone', label: 'פורטל ייעודי לדיירים' },
                ],
            }}
        >
            <AuthHero
                title="הרשמה למערכת ניהול ועד בית"
                text="אנא מלא את הפרטים הבאים כדי להקים את חשבון הבניין שלך"
            />

            <form onSubmit={handleSubmit} autoComplete="off" className="flex flex-col gap-gutter-lg">
                <p className="font-body text-body-md text-light-on-surface-variant">שדות המסומנים ב-<span className="text-light-error">*</span> הם שדות חובה</p>
                {error && <AuthNotice tone="error" icon="error">{error}</AuthNotice>}

                {/* Full name & email */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                    <Field id="fullName" label="שם מלא" required>
                        <div className="relative">
                            <AuthFieldIcon name="person" />
                            <input type="text" id="fullName" name="fullName" className={authInputClass(false)} placeholder="ישראל ישראלי" value={formData.fullName} onChange={handleChange} autoComplete="name" required />
                        </div>
                    </Field>
                    <Field id="email" label="דואר אלקטרוני" required>
                        <div className="relative">
                            <AuthFieldIcon name="mail" />
                            <input type="email" id="email" name="email" dir="ltr" className={`${authInputClass(false)} text-left`} placeholder="name@example.com" value={formData.email} onChange={handleChange} required autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck="false" />
                        </div>
                    </Field>
                </div>

                {/* Phone & role */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                    <Field id="phone" label="טלפון" required hint="הקלד מספר טלפון — המקף יתווסף אוטומטית">
                        <div className="relative">
                            <AuthFieldIcon name="call" />
                            <input type="tel" id="phone" name="phone" dir="ltr" inputMode="tel" className={`${authInputClass(false, { mono: true })} text-left tabular-nums`} placeholder="050-1234567" value={formData.phone} onChange={handleChange} aria-describedby="phone-hint" autoComplete="tel" required />
                        </div>
                    </Field>
                    <Field id="isvaad" label="תפקיד" required>
                        <SearchableSelect
                            id="isvaad"
                            name="isvaad"
                            triggerClassName="min-h-[42px]"
                            value={formData.isVaad}
                            onChange={(e) => setFormData({ ...formData, isVaad: e.target.value })}
                            required
                        >
                            <option value="">בחר אפשרות</option>
                            <option value="כן">חבר וועד / מנהל בניין</option>
                            <option value="לא">חברת ניהול</option>
                        </SearchableSelect>
                    </Field>
                </div>

                {/* Building address */}
                <fieldset className="m-0 min-w-0 p-gutter-lg rounded-md bg-light-surface-container-low border border-light-outline-variant flex flex-col gap-gutter-md">
                    <legend className="sr-only">פרטי הבניין</legend>
                    <span className="font-label text-label-md text-light-primary" aria-hidden="true">פרטי הבניין</span>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                        <Field id="city" label="עיר" small required>
                            <div className="relative">
                                <AuthFieldIcon name="location_city" />
                                <input
                                    type="text"
                                    id="city"
                                    name="city"
                                    className={authInputClass(false)}
                                    placeholder="הזן עיר"
                                    value={formData.city}
                                    onChange={handleChange}
                                    onFocus={() => {
                                        if (formData.city.trim() && !newCityMode) {
                                            const filtered = israeliCities.filter(city =>
                                                typeof city === 'string' &&
                                                city.toLowerCase().includes(formData.city.toLowerCase())
                                            );
                                            setCitySuggestions(filtered);
                                            setShowCitySuggestions(filtered?.length > 0);
                                        }
                                    }}
                                    autoComplete="off"
                                    required
                                />
                                {showCitySuggestions && !newCityMode && (
                                    <Suggestions
                                        innerRef={citySuggestionsRef}
                                        items={citySuggestions}
                                        loading={false}
                                        onPick={(v) => handleSuggestionClick('city', v)}
                                        addLabel="הוסף עיר חדשה"
                                        onAdd={() => handleAddNew('city')}
                                        onClose={() => setShowCitySuggestions(false)}
                                    />
                                )}
                            </div>
                        </Field>
                        <Field id="address" label="רחוב" small required>
                            <div className="relative">
                                <AuthFieldIcon name="signpost" />
                                <input
                                    type="text"
                                    id="address"
                                    name="address"
                                    className={authInputClass(false)}
                                    placeholder="הזן רחוב"
                                    value={formData.address}
                                    onChange={handleChange}
                                    onFocus={() => {
                                        if (formData.address.trim() && !newAddressMode) {
                                            debouncedSearchStreets(formData.address.trim());
                                        }
                                    }}
                                    autoComplete="off"
                                    required
                                />
                                {showAddressSuggestions && !newAddressMode && (
                                    <Suggestions
                                        innerRef={addressSuggestionsRef}
                                        items={addressSuggestions}
                                        loading={isAddressSearching}
                                        onPick={(v) => handleSuggestionClick('address', v)}
                                        addLabel="הוסף רחוב חדש"
                                        onAdd={() => handleAddNew('address')}
                                        onClose={() => setShowAddressSuggestions(false)}
                                    />
                                )}
                            </div>
                        </Field>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-gutter-md sm:gap-gutter-sm items-end">
                        <Field id="addressNumber" label="מספר רחוב" small required>
                            <input type="text" id="addressNumber" name="addressNumber" inputMode="numeric" className={`${authInputClass(false, { icon: false, mono: true })} tabular-nums`} placeholder="הזן מספר" value={formData.addressNumber} onChange={handleChange} required />
                        </Field>
                        <Field id="numFloors" label="קומות (אופציונלי)" small>
                            <input type="text" id="numFloors" name="numFloors" inputMode="numeric" className={`${authInputClass(false, { icon: false, mono: true })} tabular-nums`} placeholder="הזן מספר" value={formData.numFloors} onChange={handleChange} autoComplete="off" />
                        </Field>
                        <div className="col-span-2 sm:col-span-1">
                            <Field id="numApartments" label="כמה דירות בבניין?" small required>
                                <input type="text" id="numApartments" name="numApartments" inputMode="numeric" className={`${authInputClass(false, { icon: false, mono: true })} tabular-nums`} placeholder="הזן מספר" value={formData.numApartments} onChange={handleChange} aria-describedby="plan-status" autoComplete="off" required />
                            </Field>
                        </div>
                    </div>
                    <PlanCards apartments={toInt(formData.numApartments)} />
                </fieldset>

                {/* Password & confirm */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                    <Field id="password" label="סיסמה" required>
                        <div className="relative">
                            <AuthFieldIcon name="lock" />
                            <input type={showPassword ? 'text' : 'password'} id="password" name="password" dir="ltr" placeholder="••••••••" className={`${authInputClass(passwordErrors.length > 0 && !!formData.password, { toggle: true, mono: true })} text-left`} value={formData.password} onChange={handleChange} required aria-describedby="password-rules" autoComplete="new-password" autoCorrect="off" autoCapitalize="off" spellCheck="false" />
                            <AuthPasswordToggle shown={showPassword} onToggle={() => setShowPassword(!showPassword)} />
                        </div>
                    </Field>
                    <Field id="confirmPassword" label="אימות סיסמה" required>
                        <div className="relative">
                            <AuthFieldIcon name="lock" />
                            <input type={showConfirmPassword ? 'text' : 'password'} id="confirmPassword" name="confirmPassword" dir="ltr" placeholder="••••••••" className={`${authInputClass(confirmMismatch, { toggle: true, mono: true })} text-left`} value={formData.confirmPassword} onChange={handleChange} required autoComplete="new-password" autoCorrect="off" autoCapitalize="off" spellCheck="false" aria-invalid={confirmMismatch} />
                            <AuthPasswordToggle shown={showConfirmPassword} onToggle={() => setShowConfirmPassword(!showConfirmPassword)} />
                        </div>
                        {confirmMismatch && (
                            <p className="flex items-center gap-gutter-xs font-label text-label-md text-light-error"><AuthIcon name="error" className="!text-[16px]" />הסיסמאות אינן תואמות</p>
                        )}
                        {confirmMatch && (
                            <p className="flex items-center gap-gutter-xs font-label text-label-md text-light-primary"><AuthIcon name="check_circle" className="!text-[16px]" />הסיסמאות תואמות</p>
                        )}
                    </Field>
                </div>

                <PasswordRules id="password-rules" password={formData.password} />

                <AuthPrimaryButton icon="person_add" loading={isLoading} loadingText="נרשם..." disabled={isLoading}>
                    הרשם
                </AuthPrimaryButton>

                <p className="-mt-gutter-sm flex items-start justify-center gap-gutter-xs font-body text-body-md text-light-on-surface-variant">
                    <AuthIcon name="mark_email_read" className="mt-px shrink-0 text-light-primary" />
                    <span className="min-w-0">
                        {isValidEmail(formData.email)
                            ? <>לאחר ההרשמה יישלח מייל אימות לכתובת <span dir="ltr" className="font-mono text-mono-md text-light-on-surface break-all">{formData.email.trim()}</span></>
                            : 'לאחר ההרשמה יישלח מייל אימות לכתובת שהזנת'}
                    </span>
                </p>

                <div className="text-center pt-gutter-xs">
                    <span className="font-body text-body-md text-light-on-surface-variant">כבר יש לך חשבון? </span>
                    <button type="button" onClick={handleLoginClick} className="font-label text-label-lg text-light-primary hover:underline">התחבר עכשיו</button>
                </div>
            </form>
        </AuthShell>
    );
}

/* ---------- local helpers (module level so inputs keep focus) ---------- */

function Field({ id, label, hint, small, required, children }) {
    return (
        <div className="flex flex-col gap-gutter-xs min-w-0">
            <label htmlFor={id} className={`font-label ${small ? 'text-label-md' : 'text-label-lg'} text-light-on-surface`}>
                {label}
                {required && <span className="text-light-error" aria-hidden="true"> *</span>}
            </label>
            {children}
            {hint && <span id={`${id}-hint`} className="font-label text-label-sm text-light-on-surface-variant">{hint}</span>}
        </div>
    );
}

// Prices come from the plans config (same as the server's SubscriptionPricing). The plan follows the number of
// apartments, so the cards only show it and are not buttons.
const PLAN_CARDS = [
    { ...SUBSCRIPTION_PLANS.SMALL, size: 'עד 16 דירות' },
    { ...SUBSCRIPTION_PLANS.MEDIUM, size: '17–40 דירות' },
    { ...SUBSCRIPTION_PLANS.LARGE, size: '41–100 דירות' },
];

function PlanCards({ apartments }) {
    const tooMany = apartments > MAX_NEW_BUILDING_APARTMENTS;
    const current = apartments > 0 && !tooMany ? getPlanByApartmentCount(apartments) : null;
    return (
        <div className="flex flex-col gap-gutter-sm">
            <ul className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm" aria-label="תוכניות לפי גודל הבניין">
                {PLAN_CARDS.map(p => {
                    const active = current?.id === p.id;
                    return (
                        <li
                            key={p.id}
                            aria-current={active || undefined}
                            className={`p-gutter-md rounded-md border flex sm:flex-col items-center sm:items-start justify-between gap-gutter-xs transition-colors duration-state-change ${active ? 'border-light-primary ring-1 ring-light-primary bg-light-primary-soft' : 'border-light-outline-variant bg-light-surface-container-lowest'}`}
                        >
                            <div className="min-w-0 flex flex-col">
                                <span className={`inline-flex items-center gap-gutter-xs font-label text-label-lg ${active ? 'text-light-on-primary-soft' : 'text-light-on-surface'}`}>
                                    {p.name}
                                    {active && <AuthIcon name="check_circle" className="!text-[16px]" />}
                                </span>
                                <span className="font-body text-body-md text-light-on-surface-variant">{p.size}</span>
                            </div>
                            <span className="font-body text-body-md text-light-on-surface-variant whitespace-nowrap">
                                <span className="font-headline text-title-md text-light-on-surface tabular-nums" dir="ltr">₪{p.price}</span> לחודש
                            </span>
                        </li>
                    );
                })}
            </ul>
            <p id="plan-status" aria-live="polite" className={`font-body text-body-md ${tooMany ? 'text-light-error' : 'text-light-on-surface-variant'}`}>
                {tooMany
                    ? TOO_MANY_APARTMENTS_TEXT
                    : !current
                        ? 'הזינו את מספר הדירות והתוכנית המתאימה תסומן אוטומטית.'
                        : `ל-${apartments} דירות מתאימה תוכנית ${current.name}.`}
            </p>
        </div>
    );
}

function Suggestions({ innerRef, items, loading, onPick, addLabel, onAdd, onClose }) {
    return (
        <div ref={innerRef} className="absolute z-30 top-full mt-1 inset-x-0 bg-light-surface-container-lowest border border-light-outline-variant rounded-md shadow-lg overflow-hidden">
            <ul className="max-h-56 overflow-y-auto py-gutter-xs" role="listbox">
                {loading ? (
                    <li className="px-gutter-md py-gutter-sm flex items-center gap-gutter-sm font-body text-body-md text-light-on-surface-variant">
                        <Spinner size="sm" decorative />
                        מחפש...
                    </li>
                ) : items?.length > 0 ? (
                    items.map((item, index) => (
                        <li key={index} role="option" aria-selected="false">
                            <button type="button" onClick={() => onPick(item)} className="w-full text-right px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface hover:bg-light-surface-container-low">
                                {item}
                            </button>
                        </li>
                    ))
                ) : (
                    <li className="px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface-variant">לא נמצאו תוצאות</li>
                )}
            </ul>
            <div className="flex items-center justify-between gap-gutter-sm px-gutter-sm py-gutter-sm border-t border-light-outline-variant bg-light-surface-container-low">
                <button type="button" onClick={onAdd} className="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded font-label text-label-md text-light-primary hover:bg-light-surface-container">
                    <AuthIcon name="add" />
                    {addLabel}
                </button>
                <button type="button" onClick={onClose} className="px-gutter-sm py-gutter-xs rounded font-label text-label-md text-light-on-surface-variant hover:bg-light-surface-container">
                    סגור
                </button>
            </div>
        </div>
    );
}
