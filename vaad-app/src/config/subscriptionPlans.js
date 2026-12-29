// תצורת חבילות המנוי והמגבלות שלהן
export const SUBSCRIPTION_PLANS = {
  SMALL: {
    id: 'small',
    name: 'בניין קטן',
    price: 59,
    maxApartments: 16,
    features: {
      // פיצ'רים בסיסיים - זמינים לכולם
      tenants: {
        enabled: true,
        maxTenants: 32, // 2 דיירים בממוצע לדירה
        features: {
          view: true,
          add: true,
          edit: true,
          delete: true,
          sendMessage: false, // לא זמין בחבילה קטנה
          bulkActions: false
        }
      },
      
      payments: {
        enabled: true,
        features: {
          view: true,
          add: true,
          edit: true,
          monthlyReports: false, // לא זמין בחבילה קטנה
          exportToExcel: false,
          automaticReminders: false
        }
      },
      
      notifications: {
        enabled: true,
        maxPerMonth: 50,
        features: {
          basicNotifications: true,
          customTemplates: false,
          scheduledMessages: false,
          attachments: false
        }
      },
      
      reports: {
        enabled: true,
        features: {
          basicReports: true,
          advancedReports: false,
          customReports: false,
          exportToPDF: false
        }
      },
      
      expenses: {
        enabled: true,
        maxPerMonth: 20,
        features: {
          view: true,
          add: true,
          edit: true,
          categories: false,
          attachReceipts: false
        }
      },
      
      tasks: {
        enabled: false, // לא זמין בחבילה קטנה
        maxOpen: 0
      },
      
      suppliers: {
        enabled: false, // לא זמין בחבילה קטנה
        maxSuppliers: 0
      },
      
      calendar: {
        enabled: false, // לא זמין בחבילה קטנה
      },
      
      documents: {
        enabled: false, // לא זמין בחבילה קטנה
        maxStorageMB: 0
      },
      
      voting: {
        enabled: false // לא זמין בחבילה קטנה
      }
    }
  },
  
  MEDIUM: {
    id: 'medium',
    name: 'בניין בינוני',
    price: 89,
    minApartments: 17,
    maxApartments: 40,
    features: {
      tenants: {
        enabled: true,
        maxTenants: 200,
        features: {
          view: true,
          add: true,
          edit: true,
          delete: true,
          sendMessage: true,
          bulkActions: true
        }
      },
      
      payments: {
        enabled: true,
        features: {
          view: true,
          add: true,
          edit: true,
          monthlyReports: true,
          exportToExcel: true,
          automaticReminders: true
        }
      },
      
      notifications: {
        enabled: true,
        maxPerMonth: 200,
        features: {
          basicNotifications: true,
          customTemplates: true,
          scheduledMessages: true,
          attachments: false
        }
      },
      
      reports: {
        enabled: true,
        features: {
          basicReports: true,
          advancedReports: true,
          customReports: false,
          exportToPDF: true
        }
      },
      
      expenses: {
        enabled: true,
        maxPerMonth: 100,
        features: {
          view: true,
          add: true,
          edit: true,
          categories: true,
          attachReceipts: true
        }
      },
      
      tasks: {
        enabled: true,
        maxOpen: 50,
        features: {
          assignToTenant: true,
          priorities: true,
          deadlines: true,
          recurring: false
        }
      },
      
      suppliers: {
        enabled: true,
        maxSuppliers: 20,
        features: {
          contactInfo: true,
          ratings: true,
          documents: false
        }
      },
      
      calendar: {
        enabled: true,
        features: {
          reminders: true,
          sharedCalendar: true,
          export: false
        }
      },
      
      documents: {
        enabled: true,
        maxStorageMB: 500,
        features: {
          upload: true,
          share: true,
          folders: false
        }
      },
      
      voting: {
        enabled: false // לא זמין בחבילה בינונית
      }
    }
  },
  
  LARGE: {
    id: 'large',
    name: 'בניין גדול',
    price: 149,
    minApartments: 41,
    maxApartments: null, // ללא הגבלה
    features: {
      tenants: {
        enabled: true,
        maxTenants: null, // ללא הגבלה
        features: {
          view: true,
          add: true,
          edit: true,
          delete: true,
          sendMessage: true,
          bulkActions: true,
          importExport: true,
          customFields: true
        }
      },
      
      payments: {
        enabled: true,
        features: {
          view: true,
          add: true,
          edit: true,
          monthlyReports: true,
          exportToExcel: true,
          automaticReminders: true,
          paymentGateway: true,
          creditCardPayments: true,
          recurringPayments: true
        }
      },
      
      notifications: {
        enabled: true,
        maxPerMonth: null, // ללא הגבלה
        features: {
          basicNotifications: true,
          customTemplates: true,
          scheduledMessages: true,
          attachments: true,
          smsNotifications: true,
          emailNotifications: true
        }
      },
      
      reports: {
        enabled: true,
        features: {
          basicReports: true,
          advancedReports: true,
          customReports: true,
          exportToPDF: true,
          scheduledReports: true,
          dashboards: true
        }
      },
      
      expenses: {
        enabled: true,
        maxPerMonth: null, // ללא הגבלה
        features: {
          view: true,
          add: true,
          edit: true,
          categories: true,
          attachReceipts: true,
          approval: true,
          budgets: true
        }
      },
      
      tasks: {
        enabled: true,
        maxOpen: null, // ללא הגבלה
        features: {
          assignToTenant: true,
          priorities: true,
          deadlines: true,
          recurring: true,
          subtasks: true,
          comments: true,
          attachments: true
        }
      },
      
      suppliers: {
        enabled: true,
        maxSuppliers: null, // ללא הגבלה
        features: {
          contactInfo: true,
          ratings: true,
          documents: true,
          contracts: true,
          performanceTracking: true
        }
      },
      
      calendar: {
        enabled: true,
        features: {
          reminders: true,
          sharedCalendar: true,
          export: true,
          sync: true,
          roomBooking: true
        }
      },
      
      documents: {
        enabled: true,
        maxStorageMB: 5000, // 5GB
        features: {
          upload: true,
          share: true,
          folders: true,
          versioning: true,
          permissions: true
        }
      },
      
      voting: {
        enabled: true,
        features: {
          createPolls: true,
          anonymousVoting: true,
          resultsAnalytics: true,
          quorum: true
        }
      },
      
      // פיצ'רים נוספים רק לחבילה גדולה
      multiBuilding: {
        enabled: true,
        maxBuildings: 5
      },
      
      api: {
        enabled: true,
        rateLimit: 10000 // בקשות ליום
      },
      
      customization: {
        enabled: true,
        features: {
          logo: true,
          colors: true,
          customDomain: true
        }
      },
      
      support: {
        priority: 'high',
        responseTime: '24/7',
        dedicated: true,
        training: true
      }
    }
  }
};

// A new building can have up to this many apartments. The server enforces it (InputRules.MaxNewBuildingApartments).
// Existing larger buildings keep the LARGE plan.
export const MAX_NEW_BUILDING_APARTMENTS = 100;
export const TOO_MANY_APARTMENTS_TEXT = `וועד AI תומכת בבניינים של עד ${MAX_NEW_BUILDING_APARTMENTS} דירות. לא ניתן לרשום בניין גדול יותר.`;

// פונקציה לקבלת חבילה לפי מספר דירות
export const getPlanByApartmentCount = (apartmentCount) => {
  if (apartmentCount <= 16) {
    return SUBSCRIPTION_PLANS.SMALL;
  } else if (apartmentCount <= 40) {
    return SUBSCRIPTION_PLANS.MEDIUM;
  } else {
    return SUBSCRIPTION_PLANS.LARGE;
  }
};

// פונקציה לבדיקת האם פיצ'ר זמין
export const isFeatureEnabled = (plan, featurePath) => {
  const pathParts = featurePath.split('.');
  let current = plan.features;
  
  for (const part of pathParts) {
    if (current[part] === undefined) {
      return false;
    }
    if (typeof current[part] === 'boolean') {
      return current[part];
    }
    current = current[part];
  }
  
  return current?.enabled || false;
};

// פונקציה לקבלת מגבלה מספרית
export const getFeatureLimit = (plan, limitPath) => {
  const pathParts = limitPath.split('.');
  let current = plan.features;
  
  for (const part of pathParts) {
    if (current[part] === undefined) {
      return 0;
    }
    current = current[part];
  }
  
  return current;
};

// רשימת כל הפיצ'רים להצגה בדף התמחור
export const ALL_FEATURES = [
  { key: 'tenants', name: 'ניהול דיירים', category: 'basic' },
  { key: 'payments', name: 'ניהול תשלומים', category: 'basic' },
  { key: 'notifications', name: 'הודעות והתראות', category: 'basic' },
  { key: 'reports', name: 'דוחות', category: 'basic' },
  { key: 'expenses', name: 'ניהול הוצאות', category: 'basic' },
  { key: 'tasks', name: 'משימות', category: 'advanced' },
  { key: 'suppliers', name: 'ניהול ספקים', category: 'advanced' },
  { key: 'calendar', name: 'לוח שנה', category: 'advanced' },
  { key: 'documents', name: 'ניהול מסמכים', category: 'advanced' },
  { key: 'voting', name: 'הצבעות', category: 'advanced' },
  { key: 'multiBuilding', name: 'ניהול מרובה בניינים', category: 'premium' },
  { key: 'api', name: 'גישת API', category: 'premium' },
  { key: 'customization', name: 'התאמה אישית', category: 'premium' }
];