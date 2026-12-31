import { authStorage } from '../../utils/authStorage';
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { addBuildingForUser } from '../../Fetch/fetchBuilding';
import { fetchCity, fetchStreets, searchStreets } from '../../Fetch/fetchAddress';
import { useNavigate } from 'react-router-dom';
import _ from 'lodash';
import Spinner from '../../components/ui/Spinner';
import { Button, Icon, inputBase, menuItem } from '../../components/ui/kit';
import { Notice, SettingsCard } from '../Settings/SettingsCard';
import { toInt, validateFields } from '../../utils/formValidation';
import { MAX_APARTMENTS, TOO_MANY_APARTMENTS_TEXT, getPlanByApartmentCount, roomInPlan } from '../../config/subscriptionPlans';
import { messageFromBody } from '../../utils/apiError';

// Same limits as the server (Building model)
const BUILDING_RULES = {
    city: { label: 'עיר', required: true, maxLength: 100 },
    address: { label: 'רחוב', required: true, maxLength: 200 },
    addressNumber: { label: 'מספר בית', required: true, maxLength: 10 },
    numFloors: { label: 'מספר קומות', type: 'int', min: 0, max: 200 },
    numApartments: { label: 'מספר דירות', type: 'int', required: true, min: 1, max: MAX_APARTMENTS, maxMessage: TOO_MANY_APARTMENTS_TEXT },
};

export default function AddBuilding() {
    const navigate = useNavigate();
    
    const [formData, setFormData] = useState({
        city: '',
        address: '',
        addressNumber: '',
        numFloors: '',
        numApartments: '',
    });

    const [error, setError] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const [successMessage, setSuccessMessage] = useState('');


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

    // Get user data from localStorage
    const [userData, setUserData] = useState(null);

    useEffect(() => {
        const storedUser = authStorage.getItem('user');
        if (storedUser) {
            const user = JSON.parse(storedUser);
            setUserData(user);
        } else {
            setError('משתמש לא מחובר');
            navigate('/login');
        }
    }, [navigate]);

    // Simple error handling function
    const logError = (message, error) => {
        console.log(message, error);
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

        setFormData(prevState => ({
            ...prevState,
            [name]: value
        }));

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

    const handleSubmit = async (e) => {
        e.preventDefault();
        setIsLoading(true);
        setError('');
        setSuccessMessage('');

        // Validate form fields
        const { isValid, firstError } = validateFields(formData, BUILDING_RULES);
        if (!isValid) {
            setError(firstError);
            setIsLoading(false);
            return;
        }

        try {
            if (!userData) {
                setError('משתמש לא מחובר');
                setIsLoading(false);
                return;
            }

            // Prepare building data for the new endpoint
            const buildingData = {
                city: formData.city.trim(),
                address: formData.address.trim(),
                addressNumber: formData.addressNumber.trim(),
                numApartments: toInt(formData.numApartments),
                numFloors: toInt(formData.numFloors)
            };

            // Call the new building API endpoint
            const result = await addBuildingForUser(buildingData);

            // Set success message
            setSuccessMessage(result?.message || 'הבניין נוסף בהצלחה!');

            // Dispatch event to notify Layout to refresh building list
            window.dispatchEvent(new CustomEvent('buildingAdded', {
                detail: { newBuilding: result?.building }
            }));
            
            // Navigate back to dashboard after a moment
            setTimeout(() => {
                navigate('/app/dashboard');
            }, 2000);

        } catch (error) {
            setError(messageFromBody(error.message, 0, 'שגיאה בהוספת הבניין. בדוק את החיבור לאינטרנט ונסה שוב.'));
        } finally {
            setIsLoading(false);
        }
    };


    const handleBackClick = () => {
        navigate(-1);
    };


    // The list under the city / street field
    const suggestions = ({ boxRef, items, searching, field, addLabel, onClose }) => (
        <div ref={boxRef} className="absolute z-20 top-full mt-gutter-xs inset-x-0 rounded-md border border-light-outline-variant bg-light-surface-container-lowest shadow-lg overflow-hidden">
            <div className="max-h-52 overflow-y-auto scroll-thin p-gutter-xs">
                {searching ? (
                    <div className="flex items-center justify-center gap-gutter-sm p-gutter-md font-body text-body-md text-light-on-surface-variant" role="status">
                        <Spinner size="sm" decorative />
                        מחפש...
                    </div>
                ) : items?.length > 0 ? (
                    items.map((name, index) => (
                        <button key={index} type="button" className={menuItem} onClick={() => handleSuggestionClick(field, name)}>
                            {name}
                        </button>
                    ))
                ) : (
                    <p className="p-gutter-md text-center font-body text-body-md text-light-on-surface-variant">לא נמצאו תוצאות</p>
                )}
            </div>
            <div className="flex gap-gutter-sm p-gutter-sm border-t border-light-outline-variant bg-light-surface-container-low">
                <Button variant="outline" icon="add" className="flex-1" onClick={() => handleAddNew(field)}>{addLabel}</Button>
                <Button variant="outline" onClick={onClose}>סגור</Button>
            </div>
        </div>
    );

    const field = 'relative flex flex-col gap-gutter-xs min-w-0';
    const labelClass = 'font-label text-label-lg text-light-on-surface';
    const chosenPlan = roomInPlan(formData.numApartments) && getPlanByApartmentCount(Number(formData.numApartments));

    return (
        <div className="tw max-w-xl mx-auto flex flex-col gap-gutter-lg font-body text-light-on-surface" dir="rtl">
            <Button variant="outline" icon="arrow_forward" className="self-start" onClick={handleBackClick}>חזרה</Button>

            {error && <Notice tone="error">{error}</Notice>}
            {successMessage && (
                <p role="status" className="flex items-center gap-gutter-sm p-gutter-md rounded-md bg-light-positive-soft text-light-on-positive-soft font-label text-label-lg">
                    <Icon name="check_circle" />
                    {successMessage}
                </p>
            )}

            <SettingsCard
                title="הוספת בניין חדש"
                icon="apartment"
                description="אנא מלא את פרטי הבניין החדש"
                action={<span className="px-gutter-sm py-[2px] rounded-full bg-light-positive-soft text-light-on-positive-soft font-label text-label-md">14 ימי ניסיון</span>}
            >
                <form onSubmit={handleSubmit} noValidate data-native-checks autoComplete="off" className="flex flex-col gap-gutter-lg">
                    <div className={field}>
                        <label htmlFor="city" className={labelClass}>עיר</label>
                        <input
                            type="text"
                            id="city"
                            name="city"
                            className={inputBase}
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
                            required
                        />
                        {showCitySuggestions && !newCityMode && suggestions({
                            boxRef: citySuggestionsRef, items: citySuggestions, field: 'city',
                            addLabel: 'הוסף עיר חדשה', onClose: () => setShowCitySuggestions(false),
                        })}
                    </div>

                    <div className={field}>
                        <label htmlFor="address" className={labelClass}>רחוב</label>
                        <input
                            type="text"
                            id="address"
                            name="address"
                            className={inputBase}
                            placeholder="הזן רחוב"
                            value={formData.address}
                            onChange={handleChange}
                            onFocus={() => {
                                if (formData.address.trim() && !newAddressMode) {
                                    debouncedSearchStreets(formData.address.trim());
                                }
                            }}
                            required
                        />
                        {showAddressSuggestions && !newAddressMode && suggestions({
                            boxRef: addressSuggestionsRef, items: addressSuggestions, searching: isAddressSearching, field: 'address',
                            addLabel: 'הוסף רחוב חדש', onClose: () => setShowAddressSuggestions(false),
                        })}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-lg">
                        <div className={field}>
                            <label htmlFor="addressNumber" className={labelClass}>מספר בית</label>
                            <input
                                type="text"
                                id="addressNumber"
                                name="addressNumber"
                                className={inputBase}
                                placeholder="הזן מספר"
                                value={formData.addressNumber}
                                onChange={handleChange}
                                required
                            />
                        </div>
                        <div className={field}>
                            <label htmlFor="numFloors" className={labelClass}>מספר קומות</label>
                            <input
                                type="number"
                                id="numFloors"
                                name="numFloors"
                                className={inputBase}
                                placeholder="הזן מספר"
                                value={formData.numFloors}
                                onChange={handleChange}
                                min="0"
                                required
                            />
                        </div>
                        <div className={field}>
                            <label htmlFor="numApartments" className={labelClass}>מספר דירות</label>
                            <input
                                type="number"
                                id="numApartments"
                                name="numApartments"
                                className={inputBase}
                                placeholder="הזן מספר"
                                value={formData.numApartments}
                                onChange={handleChange}
                                min="1"
                                max={MAX_APARTMENTS}
                                required
                            />
                        </div>
                    </div>

                    {chosenPlan && (
                        <p role="status" className="p-gutter-md rounded-md bg-light-primary-soft font-body text-body-md text-light-on-surface">
                            {chosenPlan.name}, <span className="font-mono tabular-nums">{chosenPlan.price}</span> ₪ לחודש. {roomInPlan(formData.numApartments)}
                        </p>
                    )}

                    <Button type="submit" icon="add" className="w-full" loading={isLoading} loadingText="מוסיף בניין..." disabled={!!successMessage}>
                        הוסף בניין
                    </Button>
                </form>
            </SettingsCard>
        </div>
    );
}
