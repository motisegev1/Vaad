import { authStorage } from '../utils/authStorage';
import { useState, useEffect, useMemo } from 'react';
import { 
  SUBSCRIPTION_PLANS, 
  getPlanByApartmentCount, 
  isFeatureEnabled, 
  getFeatureLimit 
} from '../config/subscriptionPlans';

/**
 * Hook לניהול הרשאות ומגבלות לפי חבילת המנוי
 */
export const useSubscriptionFeatures = () => {
  const [currentPlan, setCurrentPlan] = useState(null);
  const [apartmentCount, setApartmentCount] = useState(0);
  const [loading, setLoading] = useState(true);

  // טעינת נתוני המנוי מהשרת או מהלוקל סטורג'
  useEffect(() => {
    const loadSubscriptionData = async () => {
      try {
        // קבלת נתוני המשתמש מהלוקל סטורג'
        const userData = JSON.parse(authStorage.getItem('user') || '{}');
        const buildingData = userData.selectedBuilding || userData.building || {};
        
        // בפיתוח - אפשר להגדיר ידנית
        const apartmentCount = buildingData.apartmentCount || 
                              buildingData.numberOfApartments || 
                              20; // ברירת מחדל לבדיקות
        
        setApartmentCount(apartmentCount);
        
        // קביעת החבילה לפי מספר הדירות
        const plan = getPlanByApartmentCount(apartmentCount);
        setCurrentPlan(plan);
        
        setLoading(false);
      } catch (error) {
        console.error('Error loading subscription data:', error);
        // במקרה של שגיאה - נותנים את החבילה הבסיסית
        setCurrentPlan(SUBSCRIPTION_PLANS.SMALL);
        setLoading(false);
      }
    };

    loadSubscriptionData();
  }, []);

  // פונקציות עזר לבדיקת הרשאות
  const features = useMemo(() => {
    if (!currentPlan) return {};

    return {
      // בדיקת האם פיצ'ר מופעל
      isEnabled: (featurePath) => isFeatureEnabled(currentPlan, featurePath),
      
      // קבלת מגבלה מספרית
      getLimit: (limitPath) => getFeatureLimit(currentPlan, limitPath),
      
      // בדיקת האם הגענו למגבלה
      checkLimit: (limitPath, currentCount) => {
        const limit = getFeatureLimit(currentPlan, limitPath);
        if (limit === null) return true; // אין מגבלה
        return currentCount < limit;
      },
      
      // קבלת פרטי החבילה הנוכחית
      getPlanDetails: () => ({
        name: currentPlan?.name,
        price: currentPlan?.price,
        id: currentPlan?.id,
        apartmentCount
      }),
      
      // בדיקת האם זו החבילה הגדולה ביותר
      isMaxPlan: () => currentPlan?.id === 'large',
      
      // קבלת רשימת הפיצ'רים הזמינים
      getAvailableFeatures: () => {
        if (!currentPlan) return [];
        
        const available = [];
        Object.keys(currentPlan.features).forEach(key => {
          if (currentPlan.features[key].enabled) {
            available.push(key);
          }
        });
        return available;
      }
    };
  }, [currentPlan, apartmentCount]);

  return {
    ...features,
    currentPlan,
    loading,
    apartmentCount
  };
};

/**
 * Component wrapper להגבלת גישה לפיצ'רים
 */
export const FeatureGate = ({ feature, children, fallback = null }) => {
  const { isEnabled } = useSubscriptionFeatures();
  
  if (!isEnabled(feature)) {
    return fallback || <FeatureUpgradeMessage feature={feature} />;
  }
  
  return children;
};

/**
 * הודעת שדרוג לפיצ'ר לא זמין
 */
const FeatureUpgradeMessage = ({ feature }) => {
  const { getPlanDetails } = useSubscriptionFeatures();
  const planDetails = getPlanDetails();
  
  // מיפוי שמות פיצ'רים להודעות ידידותיות
  const featureMessages = {
    tasks: 'ניהול משימות',
    suppliers: 'ניהול ספקים',
    calendar: 'לוח שנה משותף',
    documents: 'ניהול מסמכים',
    voting: 'מערכת הצבעות',
    'notifications.features.customTemplates': 'תבניות הודעות מותאמות אישית',
    'payments.features.exportToExcel': 'ייצוא לאקסל',
    'reports.features.advancedReports': 'דוחות מתקדמים'
  };
  
  const featureName = featureMessages[feature] || 'פיצ\'ר זה';
  
  return (
    <div style={{
      padding: '40px 20px',
      textAlign: 'center',
      backgroundColor: '#f8f9fa',
      borderRadius: '12px',
      margin: '20px',
      boxShadow: '0 2px 8px rgba(0,0,0,0.1)'
    }}>
      <div style={{ fontSize: '48px', marginBottom: '20px' }}>🔒</div>
      <h3 style={{ color: '#333', marginBottom: '10px' }}>
        {featureName} אינו זמין בחבילה שלך
      </h3>
      <p style={{ color: '#666', marginBottom: '20px' }}>
        אתה נמצא כרגע בחבילת "{planDetails.name}"
      </p>
      <button
        onClick={() => { window.location.hash = '#/subscription-payment'; }}
        style={{
          backgroundColor: '#047857',
          color: 'white',
          padding: '12px 24px',
          border: 'none',
          borderRadius: '8px',
          fontSize: '16px',
          fontWeight: '600',
          cursor: 'pointer',
          transition: 'all 0.3s ease'
        }}
        onMouseOver={(e) => e.target.style.backgroundColor = '#059669'}
        onMouseOut={(e) => e.target.style.backgroundColor = '#047857'}
      >
        שדרג את החבילה שלך
      </button>
    </div>
  );
};

/**
 * Hook לבדיקת מגבלות מספריות
 */
export const useFeatureLimit = (limitPath) => {
  const { getLimit, checkLimit } = useSubscriptionFeatures();
  const [currentCount, setCurrentCount] = useState(0);
  
  const limit = getLimit(limitPath);
  const hasSpace = checkLimit(limitPath, currentCount);
  const remaining = limit === null ? null : Math.max(0, limit - currentCount);
  
  return {
    limit,
    currentCount,
    setCurrentCount,
    hasSpace,
    remaining,
    percentUsed: limit ? (currentCount / limit) * 100 : 0
  };
};

/**
 * Component להצגת מגבלת השימוש
 */
export const UsageIndicator = ({ limitPath, currentCount, label }) => {
  const { getLimit } = useSubscriptionFeatures();
  const limit = getLimit(limitPath);
  
  if (limit === null) return null; // אין מגבלה
  
  const percentage = (currentCount / limit) * 100;
  const isNearLimit = percentage >= 80;
  const isAtLimit = percentage >= 100;
  
  return (
    <div style={{
      padding: '12px',
      backgroundColor: isAtLimit ? '#fee2e2' : isNearLimit ? '#fef3c7' : '#f0f9ff',
      borderRadius: '8px',
      marginBottom: '16px',
      border: `1px solid ${isAtLimit ? '#fca5a5' : isNearLimit ? '#fbbf24' : '#93c5fd'}`
    }}>
      <div style={{ 
        display: 'flex', 
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: '8px'
      }}>
        <span style={{ fontWeight: '500', color: '#374151' }}>{label}</span>
        <span style={{ 
          fontSize: '14px',
          color: isAtLimit ? '#dc2626' : isNearLimit ? '#f59e0b' : '#3b82f6'
        }}>
          {currentCount} / {limit}
        </span>
      </div>
      <div style={{
        width: '100%',
        height: '8px',
        backgroundColor: '#e5e7eb',
        borderRadius: '4px',
        overflow: 'hidden'
      }}>
        <div style={{
          width: `${Math.min(percentage, 100)}%`,
          height: '100%',
          backgroundColor: isAtLimit ? '#dc2626' : isNearLimit ? '#f59e0b' : '#3b82f6',
          transition: 'width 0.3s ease'
        }} />
      </div>
      {isAtLimit && (
        <p style={{ 
          marginTop: '8px', 
          fontSize: '12px', 
          color: '#dc2626',
          textAlign: 'center'
        }}>
          הגעת למגבלה המקסימלית. שדרג את החבילה שלך להמשך שימוש.
        </p>
      )}
    </div>
  );
};