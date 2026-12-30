// Form validation and payload cleanup, copied from vaad-app (Fetch/fetchBuilding.jsx, Fetch/fetchSupplier.jsx)
// so the admin app validates exactly like the old screen did.

export const validateBuilding = (buildingData) => {
    const errors = {};
    
    if (!buildingData.address || buildingData.address.trim().length === 0) {
        errors.address = 'כתובת חובה';
    } else if (buildingData.address.length > 200) {
        errors.address = 'כתובת לא יכולה להיות יותר מ-200 תווים';
    }
    
    if (!buildingData.city || buildingData.city.trim().length === 0) {
        errors.city = 'עיר חובה';
    } else if (buildingData.city.length > 100) {
        errors.city = 'עיר לא יכולה להיות יותר מ-100 תווים';
    }
    
    // Text on the server: "12א" is a valid house number
    const addressNumber = String(buildingData.addressNumber ?? '').trim();
    if (!addressNumber) {
        errors.addressNumber = 'מספר בית חובה';
    } else if (addressNumber.length > 10) {
        errors.addressNumber = 'מספר בית לא יכול להיות יותר מ-10 תווים';
    }

    const numFloors = Number(buildingData.numFloors ?? 0);
    if (!Number.isInteger(numFloors) || numFloors < 0 || numFloors > 200) {
        errors.numFloors = 'מספר קומות חייב להיות מספר שלם בין 0 ל-200';
    }

    const numApartments = Number(buildingData.numApartments);
    if (!Number.isInteger(numApartments) || numApartments < 1 || numApartments > MAX_APARTMENTS) {
        errors.numApartments = `מספר דירות חייב להיות מספר שלם בין 1 ל-${MAX_APARTMENTS}`;
    }
    
    if (buildingData.zipCode && buildingData.zipCode.length > 10) {
        errors.zipCode = 'מיקוד לא יכול להיות יותר מ-10 תווים';
    }

    // Validate CreateDate
    if (!buildingData.createDate) {
        errors.createDate = 'תאריך יצירת הבניין חובה';
    } else {
        const createDate = new Date(buildingData.createDate);
        const today = new Date();
        today.setHours(23, 59, 59, 999); // Set to end of today
        
        if (createDate > today) {
            errors.createDate = 'תאריך יצירת הבניין לא יכול להיות בעתיד';
        }
        
        // Check if date is too far in the past (optional - adjust as needed)
        const hundredYearsAgo = new Date();
        hundredYearsAgo.setFullYear(hundredYearsAgo.getFullYear() - 100);
        
        if (createDate < hundredYearsAgo) {
            errors.createDate = 'תאריך יצירת הבניין לא יכול להיות יותר מ-100 שנים בעבר';
        }
    }

    // Validate Bank Account Properties (optional fields)
    if (buildingData.accountNumber && buildingData.accountNumber.length > 20) {
        errors.accountNumber = 'מספר חשבון לא יכול להיות יותר מ-20 תווים';
    }

    if (buildingData.bankNumber && (buildingData.bankNumber.length !== 3 || !/^\d{3}$/.test(buildingData.bankNumber))) {
        errors.bankNumber = 'מספר סניף חייב להיות בדיוק 3 ספרות';
    }

    if (buildingData.bankName && buildingData.bankName.length > 100) {
        errors.bankName = 'שם הבנק לא יכול להיות יותר מ-100 תווים';
    }

    if (buildingData.bankAccountName && buildingData.bankAccountName.length > 100) {
        errors.bankAccountName = 'שם בעל החשבון לא יכול להיות יותר מ-100 תווים';
    }

    // Validate account number format (Israeli bank account - typically 6-7 digits)
    if (buildingData.accountNumber && !/^\d{6,20}$/.test(buildingData.accountNumber)) {
        errors.accountNumber = 'מספר חשבון חייב להכיל רק ספרות (6-20 ספרות)';
    }
    
    return {
        isValid: Object.keys(errors).length === 0,
        errors
    };
};

export const validateSupplier = (supplierData) => {
    const errors = {};
    
    if (!supplierData.name || supplierData.name.trim().length === 0) {
        errors.name = 'שם הספק חובה';
    } else if (supplierData.name.length > 200) {
        errors.name = 'שם הספק לא יכול להיות יותר מ-200 תווים';
    }
    
    if (supplierData.contactPerson && supplierData.contactPerson.length > 200) {
        errors.contactPerson = 'שם איש הקשר לא יכול להיות יותר מ-200 תווים';
    }
    
    if (supplierData.phone && supplierData.phone.length > 20) {
        errors.phone = 'מספר הטלפון לא יכול להיות יותר מ-20 תווים';
    }
    
    // EMAIL IS NOW TRULY OPTIONAL - Only validate if not empty
    if (supplierData.email && supplierData.email.trim() !== '') {
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailRegex.test(supplierData.email.trim())) {
            errors.email = 'כתובת האימייל לא תקינה';
        } else if (supplierData.email.length > 200) {
            errors.email = 'כתובת האימייל לא יכולה להיות יותר מ-200 תווים';
        }
    }
    
    if (supplierData.serviceType && supplierData.serviceType.length > 100) {
        errors.serviceType = 'סוג השירות לא יכול להיות יותר מ-100 תווים';
    }

    // Priority validation
    if (supplierData.priority !== undefined && supplierData.priority !== null) {
        const priority = parseInt(supplierData.priority);
        if (isNaN(priority) || priority < 1 || priority > 99) {
            errors.priority = 'עדיפות חייבת להיות מספר בין 1 ל-99';
        }
    }
    
    return {
        isValid: Object.keys(errors).length === 0,
        errors
    };
};

export const cleanSupplierData = (supplierData) => {
    const cleaned = { ...supplierData };
    
    // Completely remove email field if it's empty to avoid server validation
    if (!cleaned.email || cleaned.email.trim() === '') {
        delete cleaned.email;
    } else {
        cleaned.email = cleaned.email.trim();
    }
    
    // Clean other string fields
    if (cleaned.name) cleaned.name = cleaned.name.trim();
    if (cleaned.contactPerson) cleaned.contactPerson = cleaned.contactPerson.trim();
    if (cleaned.phone) cleaned.phone = cleaned.phone.trim();
    if (cleaned.serviceType) cleaned.serviceType = cleaned.serviceType.trim();
    
    // Ensure priority is a number
    if (cleaned.priority) {
        cleaned.priority = parseInt(cleaned.priority);
    }
    
    return cleaned;
};

export const commonServiceTypes = [
    'אינסטלציה',
    'חשמל',
    'ניקיון',
    'גינון',
    'אבטחה',
    'תחזוקה כללית',
    'מעליות',
    'מעלית',
    'אינטרקום',
    'מזגנים',
    'מצלמה',
    'מצלמות',
    'צביעה',
    'נקיון חדרי מדרגות',
    'אחר'
];


// Largest building the service accepts (SubscriptionPricing.MaxApartments on the server)
export const MAX_APARTMENTS = 100;

// Subscription price by building size (same table as the old admin screen and PaymentAppForm).
export const getSubscriptionPrice = (numApartments) => {
  const count = parseInt(numApartments, 10);
  if (!numApartments || Number.isNaN(count)) return { price: 0, plan: 'לא זמין' };
  if (count <= 16) return { price: 59, plan: 'בניין קטן' };
  if (count <= 40) return { price: 89, plan: 'בניין בינוני' };
  return { price: 149, plan: 'בניין גדול' };
};
