import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import Login from './../Account/Login';
import Registry from './../Account/Registry';
import EmailVerification from './../Account/EmailVerification';
import Issue from '../Issues/Issue';
import { getBuildingSubscription } from '../../Fetch/fetchSubscription';
import { isTrialBypassUser } from '../../utils/trialBypass';
import { tenantSession } from '../../utils/tenantSession';
import { AUTH_IMAGE, AuthBackdrop } from '../../components/auth/AuthShell';
import BrandIcon from '../../components/ui/BrandIcon';
import { SpinnerBlock } from '../../components/ui/Spinner';
import InstallBanner from '../../pwa/InstallBanner';
import ChatWidget from '../../components/landing/ChatWidget';
import { track, trackScrollDepth } from '../../utils/siteAnalytics';

// Anonymous visit tracking per view (see utils/siteAnalytics.js): path shown in the admin's timeline, plus an action event
const VIEW_TRACKING = {
  main: { path: '/' },
  login: { path: '/login', action: 'login_open' },
  registry: { path: '/registry', action: 'register_open' },
  verification: { path: '/verification' },
  issue: { path: '/contact', action: 'contact_open' }
};

// Plans and prices: shown in #pricing and quoted in the FAQ (and its JSON-LD), so they never disagree
const plans = [
  {
    name: 'בניין קטן', size: 'עד 16 דירות', price: 59,
    description: 'מתאים לבתים משותפים קטנים וועדים בתחילת הדרך.',
    points: ['גבייה חודשית וקבלות דיגיטליות', 'פורטל דיירים: כניסה בטלפון ות.ז., בלי סיסמה', 'מעקב הוצאות, בנק וקריאות שירות'],
  },
  {
    name: 'בניין בינוני', size: '17–40 דירות', price: 89, featured: true,
    description: 'הבחירה המועדפת לבניינים משותפים סטנדרטיים.',
    points: ['כל היכולות של מסלול בניין קטן', 'דוחות מתקדמים ומעקב יתרות בנק', 'ניהול משימות, ספקים והודעות לדיירים'],
  },
  {
    name: 'בניין גדול / מגדל', size: '41+ דירות', price: 149,
    description: 'למגדלי מגורים וועדים עם פעילות מרובה.',
    // EV charging is in every plan (no plan check in the code): not listed here as if it were extra
    points: ['כל היכולות ללא הגבלת דיירים', 'מתאים למגדלים עם עמדות טעינה ופעילות מרובה', 'הרשאות מרובות ותמיכה בעדיפות'],
  },
];

// FAQ: the #faq accordion and the FAQPage JSON-LD in <head> both come from this list.
// Answers describe what the product really does (tenant login: TenantAuthController; reminders:
// PaymentReminderBackgroundService; trial: Subscription.TrialDays) - keep them true when the product changes.
const faqs = [
  {
    q: 'איך עובדת גביית דמי ועד בית במערכת?',
    // Tenants pay the committee directly (no card gateway in the product); the committee records it
    a: 'הוועד קובע את דמי הוועד החודשיים, והדיירים משלמים לוועד כרגיל: בהעברה בנקאית, באשראי, במזומן או בצ׳ק. הוועד רושם כל תשלום במערכת, או מייבא את כולם בבת אחת מקובץ אקסל, והדייר מקבל קבלה במייל ורואה את התשלום בפורטל האישי שלו. דיירים שטרם שילמו מקבלים תזכורת אוטומטית, והוועד רואה בכל רגע מי שילם על איזה חודש.',
  },
  {
    q: 'האם הדיירים צריכים להוריד אפליקציה או לזכור סיסמה?',
    a: 'לא. פורטל הדיירים נפתח בדפדפן של הטלפון, והכניסה היא עם מספר הטלפון הנייד ומספר תעודת הזהות, בלי סיסמה. מי שרוצה יכול להוסיף את וועד AI למסך הבית של הטלפון ולפתוח אותו כמו אפליקציה. חברי הוועד נכנסים עם כתובת מייל וסיסמה.',
  },
  {
    q: 'כמה עולה לנהל את ועד הבית ב-Vaad AI?',
    a: `המחיר נקבע לפי גודל הבניין: ${plans.map(p => `${p.name} (${p.size}) ${p.price} ₪ לחודש`).join(', ')}. המחירים כוללים מע״מ, כל מסלול מתחיל ב-14 יום ניסיון חינם ללא כרטיס אשראי, ואפשר לבטל בכל עת. מנהלים כמה בניינים? יש מסלול מיוחד לחברות ניהול.`,
  },
  {
    q: 'איך מתבצע מעקב הוצאות והתאמת תנועות בנק?',
    a: 'כל הוצאה נרשמת במערכת עם קטגוריה, אמצעי תשלום וחשבונית, או מיובאת בבת אחת מקובץ אקסל או CSV. בנוסף, הוועד מעדכן בכל חודש את יתרת חשבון הבנק, וכך אפשר להשוות בין ההכנסות וההוצאות שנרשמו לבין היתרה בפועל ולאתר פערים מהר. אין צורך לתת למערכת גישה לחשבון הבנק, והדיירים רואים את הוצאות הבניין בפורטל שלהם.',
  },
  {
    q: 'האם המערכת מתאימה גם לבניינים עם עמדות טעינה לרכב חשמלי?',
    a: 'כן. יש מודול ייעודי לעמדות טעינה: הוועד רושם את צריכת החשמל של כל דייר עם רכב חשמלי, והמערכת מציגה כמה כל אחד צריך לשלם, כמה שילם ומה היתרה. כך עלות הטעינה מחויבת לבעלי הרכבים ולא מתגלגלת על כל הבניין.',
  },
  {
    q: 'כמה זמן לוקח להקים בניין חדש ולהעביר את הנתונים?',
    a: 'הקמת בניין לוקחת כשתי דקות: נרשמים, מזינים את פרטי הבניין ומתחילים לעבוד. את רשימת הדיירים, התשלומים וההוצאות אפשר לייבא מקובצי אקסל קיימים במקום להקליד הכול מחדש, כך שרוב הוועדים עובדים במערכת כבר באותו יום.',
  },
];

const FAQ_JSON_LD = {
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: faqs.map(f => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
};

const LandingPage = ({
  setIsLoggedIn,
  setUserData,
  onLoginSuccess,
  isAuthenticated,
  userData,
  subscriptionExpiredMessage
}) => {
  const navigate = useNavigate();
  const location = useLocation();

  // Other screens can open a specific view: navigate('/', { state: { view: 'login' } })
  const requestedView = ['login', 'registry', 'issue'].includes(location.state?.view) ? location.state.view : null;
  const [currentView, setCurrentView] = useState(requestedView || 'main');
  const [showExpiredAlert, setShowExpiredAlert] = useState(false);
  const [alertMessage, setAlertMessage] = useState('');
  const [expiredBuildingId, setExpiredBuildingId] = useState(null);
  const [isRedirecting, setIsRedirecting] = useState(false);
  const redirectInitiated = useRef(false);

  useEffect(() => {
    if (requestedView) setCurrentView(requestedView);
  }, [requestedView, location.key]);

  // Site visits (anonymous): not for a logged-in user who is only passing through on the way to /app
  const trackVisits = !isAuthenticated;
  useEffect(() => {
    const view = VIEW_TRACKING[currentView];
    if (!trackVisits || !view) return;
    track('pageview', { path: view.path });
    if (view.action) track(view.action, { path: view.path });
  }, [currentView, trackVisits]);

  useEffect(() => {
    if (!trackVisits || currentView !== 'main') return undefined;
    return trackScrollDepth('/');
  }, [currentView, trackVisits]);

  // FAQPage structured data in <head> while the landing page is shown (Google reads JSON-LD added by script)
  useEffect(() => {
    if (currentView !== 'main') return undefined;
    const script = document.createElement('script');
    script.type = 'application/ld+json';
    script.id = 'faq-jsonld';
    script.textContent = JSON.stringify(FAQ_JSON_LD);
    document.getElementById('faq-jsonld')?.remove();
    document.head.appendChild(script);
    return () => script.remove();
  }, [currentView]);

  useEffect(() => {
    // Check for subscription expired message from App.js
    if (subscriptionExpiredMessage) {
      setShowExpiredAlert(true);
      setAlertMessage(subscriptionExpiredMessage);
    }

    // Check URL parameters for subscription expiry
    const urlParams = new URLSearchParams(location.search);
    const expired = urlParams.get('expired');
    const message = urlParams.get('message');

    if (expired === 'true') {
      setShowExpiredAlert(true);
      setAlertMessage(message || 'תקופת הניסיון הסתיימה. יש לבחור תוכנית תשלום כדי להמשיך.');
    }

    // Check for temporary user from failed login
    const tempUser = localStorage.getItem('tempUser');
    if (tempUser) {
      try {
        const userData = JSON.parse(tempUser);
        if (userData?.selectedBuilding?.buildingId) {
          setShowExpiredAlert(true);
          setAlertMessage('תקופת הניסיון הסתיימה עבור הבניין שלך. יש לבחור תוכנית תשלום כדי להמשיך.');
          setExpiredBuildingId(userData.selectedBuilding.buildingId);
        }
      } catch (error) {
        localStorage.removeItem('tempUser');
      }
    }
  }, [subscriptionExpiredMessage, location]);

  // A tenant who is already signed in goes straight to the tenant portal
  useEffect(() => {
    if (!isAuthenticated && tenantSession.isActive()) {
      navigate('/tenant', { replace: true });
    }
  }, [isAuthenticated, navigate]);

  // Fixed redirect logic with ref to prevent infinite loops
  useEffect(() => {
    const checkAuthAndSubscription = async () => {
      if (isAuthenticated && userData) {

        // Whitelisted emails always get in, regardless of trial/subscription status
        if (isTrialBypassUser(userData?.email)) {
          navigate('/app/dashboard', { replace: true });
          return;
        }

        // Check subscription status before redirecting to dashboard
        if (userData.buildingId) {
          try {
            const subscription = await getBuildingSubscription(userData.buildingId);

            let subscriptionData;
            if (subscription?.success && subscription.data) {
              subscriptionData = subscription.data;
            } else if (subscription?.trialEndDate) {
              subscriptionData = subscription;
            }

            if (subscriptionData) {
              const trialEndDate = new Date(subscriptionData.trialEndDate);
              const currentDate = new Date();
              const isExpired = currentDate > trialEndDate;

              if (isExpired) {
                // Don't redirect - let the App.js subscription monitoring handle it
                return;
              }
            }
          } catch (error) {
            // If we can't check subscription, still redirect (assume it's a network issue)
          }
        }

        // Only redirect if subscription is not expired
        navigate('/app/dashboard', { replace: true });
      }
    };

    // Add a small delay to prevent race conditions with App.js
    const timeout = setTimeout(() => {
      checkAuthAndSubscription();
    }, 300);

    return () => clearTimeout(timeout);
  }, [isAuthenticated, userData, navigate]);

  // Clear any authentication state on component mount if needed
  useEffect(() => {
    // If we're on the landing page and there's inconsistent auth state, clear it
    const storedUser = localStorage.getItem('user');
    const storedToken = localStorage.getItem('token');

    if ((!storedUser || !storedToken) && (isAuthenticated || userData)) {
      if (setIsLoggedIn) setIsLoggedIn(false);
      if (setUserData) setUserData(null);
      localStorage.removeItem('user');
      localStorage.removeItem('token');
      redirectInitiated.current = false;
      setIsRedirecting(false);
    }
  }, []);

  const showLogin = () => setCurrentView('login');
  const showRegistry = () => setCurrentView('registry');
  const showIssue = () => setCurrentView('issue');
  const showMain = () => {
    setCurrentView('main');
    // Clear subscription alerts when going back to main
    setShowExpiredAlert(false);
    setAlertMessage('');
  };

  // Handle navigation to payment page
  const handleGoToPayment = () => {
    // Check if we have temporary user data
    const tempUser = localStorage.getItem('tempUser');
    let buildingId = expiredBuildingId;

    if (tempUser && !buildingId) {
      try {
        const userData = JSON.parse(tempUser);
        buildingId = userData?.selectedBuilding?.buildingId;
      } catch (error) {
      }
    }

    if (buildingId) {
      // Navigate to SUBSCRIPTION payment page (not regular payments)
      navigate('/subscription-payment', {
        state: {
          buildingId,
          reason: 'trial_expired',
          returnTo: '/app/dashboard',
          tempUser: true
        }
      });
    } else {
      // Fallback: show login page with message
      setCurrentView('login');
      setAlertMessage('יש להתחבר כדי לגשת לדף התשלומים.');
    }
  };

  // Dismiss subscription alert
  const dismissAlert = () => {
    setShowExpiredAlert(false);
    setAlertMessage('');
    setExpiredBuildingId(null);
    localStorage.removeItem('tempUser');
  };

  // Enhanced login success handler
  const handleLoginSuccess = (user, email) => {
    // Clear any temporary data and alerts
    localStorage.removeItem('tempUser');
    setShowExpiredAlert(false);
    setAlertMessage('');
    setExpiredBuildingId(null);
    setIsRedirecting(false);
    redirectInitiated.current = false;

    // Call the original login success handler if provided
    if (onLoginSuccess) {
      onLoginSuccess(user, email);
    }
  };

  // Subscription Expired Alert (fixed banner)
  const SubscriptionExpiredAlert = () => {
    if (!showExpiredAlert || !alertMessage) return null;

    return (
      <div className="tw fixed top-4 inset-x-4 z-[1000] flex justify-center pointer-events-none" dir="rtl">
        <div role="alert" className="pointer-events-auto w-full max-w-lg rounded-lg border border-[#F5C26B] bg-[#FFF4E5] text-[#7A4B00] p-4 flex items-start gap-3 shadow-[0_8px_24px_rgba(11,28,48,0.12)]">
          <Icon name="warning" className="!text-[22px] mt-0.5 shrink-0" />
          <div className="min-w-0 flex-1">
            <h3 className="font-headline text-title-md">תקופת הניסיון הסתיימה</h3>
            <p className="mt-1 text-body-md">{alertMessage}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button onClick={handleGoToPayment} className="inline-flex items-center gap-1.5 px-3 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container">
                <Icon name="credit_card" />
                בחר תוכנית תשלום
              </button>
              <button onClick={dismissAlert} className="inline-flex items-center px-3 py-2 rounded border border-[#F5C26B] bg-white font-label text-label-lg">
                סגור
              </button>
            </div>
          </div>
          <button onClick={dismissAlert} aria-label="סגור" className="shrink-0 w-8 h-8 inline-flex items-center justify-center rounded hover:bg-black/5">
            <Icon name="close" />
          </button>
        </div>
      </div>
    );
  };

  // Show loading state during redirect to prevent flash
  if (isRedirecting) {
    return (
      <div className="tw min-h-screen flex items-center justify-center bg-light-surface" dir="rtl">
        <SpinnerBlock label="מפנה לדשבורד..." className="" />
      </div>
    );
  }

  // Login gets the full split-screen design
  if (currentView === 'login') {
    return (
      <>
        <SubscriptionExpiredAlert />
        <Login
          setIsLoggedIn={setIsLoggedIn}
          setUserData={setUserData}
          onLoginSuccess={handleLoginSuccess}
          setCurrentPage={setCurrentView}
          onBack={showMain}
        />
      </>
    );
  }

  // Registration gets the full split-screen design (Stitch vaad_10/11)
  if (currentView === 'registry') {
    return (
      <>
        <SubscriptionExpiredAlert />
        <Registry
          setIsLoggedIn={setIsLoggedIn}
          setUserData={setUserData}
          setCurrentPage={setCurrentView}
          onBack={showMain}
        />
      </>
    );
  }

  // Email verification (Stitch vaad_24/25)
  if (currentView === 'verification') {
    return (
      <>
        <SubscriptionExpiredAlert />
        <EmailVerification
          email={(() => {
            try {
              const pending = localStorage.getItem('pendingVerification');
              return pending ? JSON.parse(pending).email : '';
            } catch {
              return '';
            }
          })()}
          onVerificationComplete={(userData) => {
            // Check if this is coming from login flow or new registration
            const pendingVerification = localStorage.getItem('pendingVerification');
            let fromLogin = false;

            try {
              if (pendingVerification) {
                const pendingData = JSON.parse(pendingVerification);
                fromLogin = pendingData.fromLogin === true;
              }
            } catch {
              fromLogin = false;
            }

            if (fromLogin) {
              // Coming from login - just go back to login page
              setCurrentView('login');
            } else {
              // New registration - log them in
              setIsLoggedIn(true);
              setUserData(userData);
              if (onLoginSuccess) {
                onLoginSuccess();
              }
            }
          }}
          onBack={() => setCurrentView('login')}
          setCurrentPage={setCurrentView}
        />
      </>
    );
  }

  // Contact form keeps a clean shell
  if (currentView !== 'main') {
    const titles = { issue: 'השארת פרטים' };
    return (
      <div className="min-h-screen bg-[#F6F8FA]" dir="rtl">
        <SubscriptionExpiredAlert />
        <header className="tw sticky top-0 z-20 bg-light-surface-container-lowest border-b border-light-outline-variant">
          <div className="max-w-6xl mx-auto h-16 px-4 lg:px-6 flex items-center justify-between gap-3">
            <button type="button" onClick={showMain} className="flex items-center gap-3" aria-label="וועד AI - דף הבית">
              <BrandMark />
            </button>
            <span className="hidden sm:block font-headline text-title-md text-light-on-surface">{titles[currentView] || ''}</span>
            <button type="button" onClick={showMain} className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface-container-lowest font-label text-label-lg text-light-on-surface hover:bg-light-surface-container-low">
              <Icon name="arrow_forward" />
              חזרה לדף הבית
            </button>
          </div>
        </header>
        <div className="max-w-3xl mx-auto px-4 py-8">
          {currentView === 'issue' && <Issue />}
        </div>
      </div>
    );
  }

  // Design: Stitch vaad_23 (desktop) / vaad_22 (mobile)
  const features = [
    { icon: 'payments', title: 'גבייה וקבלות אוטומטיות', text: 'תיעוד תשלומים, תזכורות חכמות לחייבים והפקת קבלה דיגיטלית בלחיצה.' },
    { icon: 'person_pin', title: 'פורטל אישי לדייר', text: 'כניסה מהירה עם פלאפון ות.ז., צפייה בחודשים ששולמו ופתיחת קריאות שירות.' },
    { icon: 'account_balance', title: 'הוצאות וסטטוס בנק', text: 'תיעוד הוצאות עם חשבוניות, מעקב יתרות בנק ודוחות הכנסות מול הוצאות.' },
    { icon: 'ev_station', title: 'משימות ורכבים חשמליים', text: 'לוח משימות ותחזוקה משולב עם קריאות דיירים וניהול מוני טעינה בחניון.' },
  ];

  const tenantPoints = [
    { icon: 'smartphone', text: 'כניסה עם מספר הנייד ותעודת הזהות — בלי סיסמה לזכור' },
    { icon: 'calendar_month', text: 'מפת 12 חודשים: מה שולם ומה פתוח' },
    { icon: 'handyman', text: 'פתיחת קריאת שירות וקבלת מענה מהוועד' },
  ];

  const securityPoints = [
    { icon: 'encrypted', title: 'ת.ז. מוצפנת', text: 'מספרי תעודת זהות נשמרים מגובבים בלבד ואינם נחשפים בשום מסך או דוח.' },
    { icon: 'admin_panel_settings', title: 'הפרדת הרשאות', text: 'חברי ועד, חברת ניהול ודיירים — כל אחד רואה רק את מה שמותר לו.' },
    { icon: 'receipt_long', title: 'שקיפות מלאה', text: 'כל תשלום והוצאה מתועדים עם קבלה, ודוחות זמינים לכל הדיירים.' },
  ];


  const navLinks = [
    { id: 'features', label: 'יכולות המערכת' },
    { id: 'resident-portal', label: 'פורטל דיירים' },
    { id: 'security', label: 'שקיפות ואבטחה' },
    { id: 'pricing', label: 'תוכניות ומחירים' },
    { id: 'faq', label: 'שאלות נפוצות' },
  ];

  const scrollTo = (id) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  const primaryBtn = 'inline-flex items-center justify-center gap-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container transition-colors duration-state-change';
  const outlineBtn = 'inline-flex items-center justify-center gap-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-label text-label-lg hover:bg-light-surface-container-low transition-colors duration-state-change';

  return (
    <div className="tw min-h-screen flex flex-col bg-light-surface text-light-on-surface font-body antialiased" dir="rtl">
      <SubscriptionExpiredAlert />

      {/* Top site navigation (sticky) */}
      <header className="sticky top-0 z-30 bg-light-surface-container-lowest border-b border-light-outline-variant">
        <div className="max-w-7xl mx-auto px-gutter-lg lg:px-page-margin h-16 flex items-center justify-between gap-gutter-xl">
          <button type="button" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })} aria-label="וועד AI - לראש העמוד">
            <BrandMark />
          </button>
          {/* xl, not lg: six links do not fit next to the buttons below 1280px (they wrap to two lines) */}
          <nav aria-label="ניווט ראשי" className="hidden xl:flex items-center gap-gutter-xl whitespace-nowrap">
            {navLinks.map(l => (
              <button key={l.id} type="button" onClick={() => scrollTo(l.id)} className="font-label text-label-lg text-light-on-surface-variant hover:text-light-primary">
                {l.label}
              </button>
            ))}
            {/* A real page (static HTML from seo/build.js), not a section of this one */}
            <a href="/articles/" className="font-label text-label-lg text-light-on-surface-variant hover:text-light-primary">
              מדריכים ומאמרים
            </a>
          </nav>
          <div className="flex items-center gap-gutter-sm">
            <button type="button" onClick={showLogin} className={`${outlineBtn} px-gutter-md sm:px-gutter-lg py-gutter-sm`}>
              התחברות
            </button>
            <button type="button" onClick={showRegistry} className={`${primaryBtn} px-gutter-md sm:px-gutter-lg py-gutter-sm`}>
              <span className="sm:hidden">הרשמה</span>
              <span className="hidden sm:inline">הקמת בניין בחינם</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero */}
        <section className="max-w-7xl mx-auto px-gutter-lg lg:px-page-margin py-gutter-xl lg:py-section grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-center">
          <div className="lg:col-span-7 flex flex-col gap-gutter-xl">
            <div className="inline-flex items-center gap-gutter-xs self-start px-gutter-md py-gutter-xs rounded-full bg-light-primary-soft text-light-on-primary-soft">
              <Icon name="verified" className="!text-[16px]" />
              <span className="font-label text-label-md">מערכת ניהול מתקדמת לוועדי בתים וחברות ניהול</span>
            </div>
            <div className="flex flex-col gap-gutter-md">
              <h1 className="font-display text-display-lg-mobile lg:text-display-lg text-light-on-surface text-balance">ניהול ועד בית שקוף, מסודר ובשליטה מלאה.</h1>
              <p className="font-body text-body-lg text-light-on-surface-variant max-w-prose text-pretty">
                גבייה חודשית בלי רדיפות, הוצאות ודוחות בנק בזמן אמת, פורטל אישי לכל דייר ומעקב תקלות מסודר — במקום קבוצות וואטסאפ וטבלאות אקסל.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-gutter-md">
              <button type="button" onClick={showRegistry} className={`${primaryBtn} px-gutter-xl py-gutter-md`}>
                <span>התחל בחינם עכשיו</span>
                <Icon name="arrow_back" />
              </button>
              <button type="button" onClick={showLogin} className={`${outlineBtn} px-gutter-xl py-gutter-md`}>
                <Icon name="login" className="text-light-primary" />
                <span>כניסת דייר / וועד</span>
              </button>
            </div>
            {/* Trust strip — facts about the product, not marketing figures */}
            <dl className="grid grid-cols-3 gap-gutter-lg pt-gutter-lg border-t border-light-outline-variant">
              <div className="flex flex-col gap-gutter-xs">
                <dt className="order-2 font-label text-label-md text-light-on-surface-variant">ניסיון חינם, ללא התחייבות</dt>
                <dd className="order-1 font-headline text-title-lg sm:text-headline-md text-light-primary tabular-nums">14 יום</dd>
              </div>
              <div className="flex flex-col gap-gutter-xs">
                <dt className="order-2 font-label text-label-md text-light-on-surface-variant">להקמת בניין חדש</dt>
                <dd className="order-1 font-headline text-title-lg sm:text-headline-md text-light-on-surface tabular-nums">2 דקות</dd>
              </div>
              <div className="flex flex-col gap-gutter-xs">
                <dt className="order-2 font-label text-label-md text-light-on-surface-variant">אבטחת פרטיות מלאה</dt>
                <dd className="order-1 font-headline text-title-lg sm:text-headline-md text-light-on-surface">ת.ז. מוצפנת</dd>
              </div>
            </dl>
          </div>

          {/* Architectural visual showcase */}
          <figure className="lg:col-span-5 relative rounded-lg overflow-hidden border border-light-outline-variant bg-light-surface-container-lowest">
            <picture>
              <source srcSet={AUTH_IMAGE.webp} type="image/webp" />
              <img src={AUTH_IMAGE.jpg} alt="בניין מגורים מודרני" className="w-full h-[200px] sm:h-[320px] lg:h-[440px] object-cover" />
            </picture>
            <figcaption className="p-gutter-lg bg-light-surface-container-lowest border-t border-light-outline-variant flex items-center justify-between gap-gutter-md">
              <div className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md text-light-primary">תצוגת מערכת לדוגמה</span>
                <span className="font-body text-body-md text-light-on-surface-variant">75 מתוך 81 דירות שילמו החודש</span>
              </div>
              <span className="px-gutter-md py-gutter-xs rounded-full bg-light-primary-soft text-light-on-primary-soft font-mono text-mono-md tabular-nums" dir="ltr">93%</span>
            </figcaption>
          </figure>
        </section>

        {/* Core features */}
        <section id="features" className="scroll-mt-16 bg-light-surface-container-lowest border-y border-light-outline-variant py-gutter-xl lg:py-section">
          <div className="max-w-7xl mx-auto px-gutter-lg lg:px-page-margin flex flex-col gap-gutter-xl">
            <div className="flex flex-col gap-gutter-xs">
              <h2 className="font-headline text-headline-md lg:text-headline-lg text-light-on-surface">
                <span className="lg:hidden">היתרונות המרכזיים</span>
                <span className="hidden lg:inline">כל מה שהבניין צריך במקום אחד</span>
              </h2>
              <p className="font-body text-body-lg text-light-on-surface-variant">ממשק ייעודי לוועד הבית וממשק שקוף ונפרד לדיירים</p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-gutter-lg items-stretch">
              {features.map(f => (
                <article key={f.title} className="p-gutter-lg lg:p-gutter-xl rounded-md bg-light-surface border border-light-outline-variant flex flex-row lg:flex-col items-start gap-gutter-md">
                  <div className="w-10 h-10 shrink-0 rounded bg-light-primary-soft text-light-on-primary-soft flex items-center justify-center">
                    <Icon name={f.icon} className="!text-[20px]" />
                  </div>
                  <div className="flex flex-col gap-gutter-xs lg:gap-gutter-md">
                    <h3 className="font-headline text-title-md text-light-on-surface">{f.title}</h3>
                    <p className="font-body text-body-md text-light-on-surface-variant">{f.text}</p>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Resident portal + security */}
        <section className="max-w-7xl mx-auto px-gutter-lg lg:px-page-margin py-gutter-xl lg:py-section grid grid-cols-1 lg:grid-cols-2 gap-gutter-xl">
          <div id="resident-portal" className="scroll-mt-20 relative rounded-lg overflow-hidden bg-light-inverse-surface p-gutter-xl flex flex-col gap-gutter-lg">
            <AuthBackdrop overlay="bg-light-inverse-surface/85" />
            <div className="relative z-10 flex flex-col gap-gutter-xs">
              <span className="self-start px-gutter-md py-gutter-xs rounded-full bg-light-surface-container-lowest text-light-primary font-label text-label-md">פורטל דיירים</span>
              <h2 className="font-headline text-headline-md text-light-on-primary">כל דייר רואה את מה שחשוב לו</h2>
            </div>
            <ul className="relative z-10 flex flex-col gap-gutter-md">
              {tenantPoints.map(p => (
                <li key={p.text} className="flex items-center gap-gutter-sm font-body text-body-md text-light-inverse-on-surface">
                  <span className="w-8 h-8 shrink-0 rounded bg-light-surface-container-lowest/95 text-light-primary inline-flex items-center justify-center">
                    <Icon name={p.icon} />
                  </span>
                  {p.text}
                </li>
              ))}
            </ul>
            <button type="button" onClick={showLogin} className="relative z-10 self-start inline-flex items-center gap-gutter-sm px-gutter-lg py-gutter-sm rounded bg-light-surface-container-lowest text-light-primary font-label text-label-lg hover:bg-light-surface-container">
              כניסת דיירים
              <Icon name="arrow_back" />
            </button>
          </div>

          <div id="security" className="scroll-mt-20 rounded-lg border border-light-outline-variant bg-light-surface-container-lowest p-gutter-xl flex flex-col gap-gutter-lg">
            <div className="flex flex-col gap-gutter-xs">
              <span className="self-start px-gutter-md py-gutter-xs rounded-full bg-light-primary-soft text-light-on-primary-soft font-label text-label-md">שקיפות ואבטחה</span>
              <h2 className="font-headline text-headline-md text-light-on-surface">המידע של הבניין מוגן</h2>
            </div>
            <ul className="flex flex-col gap-gutter-lg">
              {securityPoints.map(p => (
                <li key={p.title} className="flex items-start gap-gutter-md">
                  <span className="w-10 h-10 shrink-0 rounded bg-light-primary-soft text-light-on-primary-soft inline-flex items-center justify-center">
                    <Icon name={p.icon} className="!text-[20px]" />
                  </span>
                  <div className="flex flex-col gap-gutter-xs">
                    <h3 className="font-headline text-title-md text-light-on-surface">{p.title}</h3>
                    <p className="font-body text-body-md text-light-on-surface-variant">{p.text}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* Plans & pricing */}
        <section id="pricing" className="scroll-mt-16 bg-light-surface-container-lowest border-y border-light-outline-variant py-gutter-xl lg:py-section">
          <div className="max-w-7xl mx-auto px-gutter-lg lg:px-page-margin flex flex-col gap-gutter-xl">
            <div className="flex flex-col gap-gutter-xs lg:items-center lg:text-center">
              <h2 className="font-headline text-headline-md lg:text-headline-lg text-light-on-surface text-balance">תמחור פשוט ושקוף לפי גודל הבניין</h2>
              <p className="font-body text-body-lg text-light-on-surface-variant text-pretty">כל היכולות כלולות בכל המסלולים • 14 יום ניסיון חינם ללא כרטיס אשראי</p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-lg items-stretch">
              {plans.map(p => (
                <article
                  key={p.name}
                  aria-label={`מסלול ${p.name}`}
                  className={`relative p-gutter-xl rounded-md bg-light-surface flex flex-col gap-gutter-lg ${p.featured ? 'border-2 border-light-primary' : 'border border-light-outline-variant'}`}
                >
                  {p.featured && (
                    <span className="absolute -top-3 right-gutter-xl px-gutter-md py-gutter-xs rounded-full bg-light-primary text-light-on-primary font-label text-label-md">הנפוץ ביותר</span>
                  )}
                  <div className="flex flex-col gap-gutter-sm">
                    <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                      <h3 className="font-headline text-title-lg text-light-on-surface">{p.name}</h3>
                      <span className="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-full bg-light-primary-soft text-light-on-primary-soft font-label text-label-md">
                        <Icon name="apartment" className="!text-[16px]" />
                        {p.size}
                      </span>
                    </div>
                    <p className="flex items-baseline gap-gutter-xs">
                      <span className="font-display text-display-lg text-light-on-surface tabular-nums" dir="ltr">₪{p.price}</span>
                      <span className="font-body text-body-md text-light-on-surface-variant">/ לחודש</span>
                    </p>
                    <p className="font-body text-body-md text-light-on-surface-variant">{p.description}</p>
                  </div>
                  <ul className="flex flex-col gap-gutter-sm pt-gutter-md border-t border-light-outline-variant">
                    {p.points.map(point => (
                      <li key={point} className="flex items-start gap-gutter-xs font-body text-body-md text-light-on-surface">
                        <Icon name="check_circle" className="text-light-primary shrink-0 !text-[20px]" />
                        <span>{point}</span>
                      </li>
                    ))}
                  </ul>
                  <button type="button" onClick={showRegistry} className={`mt-auto w-full py-gutter-sm min-h-[44px] ${p.featured ? primaryBtn : outlineBtn}`}>
                    התחל 14 יום ניסיון חינם
                  </button>
                </article>
              ))}
            </div>
            <p className="font-body text-body-md text-light-on-surface-variant text-center text-pretty">
              המחירים כוללים מע״מ • ניתן לבטל בכל עת ללא התחייבות • מנהלים כמה בניינים?{' '}
              <button type="button" onClick={showIssue} className="font-label text-label-lg text-light-primary hover:underline">דברו איתנו למסלול חברות ניהול</button>
            </p>
          </div>
        </section>

        {/* FAQ: native <details> accordion (works without JS, answers stay in the HTML for search engines) */}
        <section id="faq" aria-labelledby="faq-title" className="scroll-mt-16 max-w-3xl mx-auto px-gutter-lg lg:px-page-margin py-gutter-xl lg:py-section flex flex-col gap-gutter-xl">
          <div className="flex flex-col gap-gutter-xs lg:items-center lg:text-center">
            <h2 id="faq-title" className="font-headline text-headline-md lg:text-headline-lg text-light-on-surface text-balance">שאלות נפוצות</h2>
            <p className="font-body text-body-lg text-light-on-surface-variant text-pretty">כל מה שוועדי בית שואלים לפני שמתחילים</p>
          </div>
          <div className="flex flex-col gap-gutter-sm">
            {faqs.map((f, i) => (
              <details
                key={f.q}
                name="faq"
                open={i === 0}
                className="group rounded-md border border-light-outline-variant bg-light-surface-container-lowest open:border-light-primary transition-colors duration-state-change"
              >
                <summary className="flex items-center justify-between gap-gutter-md p-gutter-lg cursor-pointer list-none [&::-webkit-details-marker]:hidden font-headline text-title-md text-light-on-surface hover:text-light-primary">
                  <h3 className="font-headline text-title-md">{f.q}</h3>
                  <Icon name="expand_more" className="!text-[22px] shrink-0 text-light-primary transition-transform duration-state-change group-open:rotate-180" />
                </summary>
                <p className="px-gutter-lg pb-gutter-lg -mt-gutter-xs font-body text-body-lg text-light-on-surface-variant text-pretty">{f.a}</p>
              </details>
            ))}
          </div>
          <p className="font-body text-body-md text-light-on-surface-variant text-center">
            יש לכם שאלה אחרת?{' '}
            <button type="button" onClick={showIssue} className="font-label text-label-lg text-light-primary hover:underline">השאירו פרטים ונחזור אליכם</button>
          </p>
        </section>

        {/* Final CTA */}
        <section className="max-w-7xl mx-auto px-gutter-lg lg:px-page-margin py-gutter-xl lg:py-section">
          <div className="p-gutter-xl rounded-lg bg-light-primary text-light-on-primary flex flex-wrap items-center justify-between gap-gutter-lg">
            <div className="flex flex-col gap-gutter-xs">
              <h2 className="font-headline text-headline-md text-light-on-primary">מוכנים להכניס סדר ושקיפות לבניין?</h2>
              <p className="font-body text-body-lg text-light-on-primary-container">פתחו חשבון ועד תוך שתי דקות והתחילו לנהל את הבניין בצורה חכמה.</p>
            </div>
            <button type="button" onClick={showRegistry} className="px-gutter-xl py-gutter-md rounded bg-light-surface-container-lowest text-light-primary font-label text-label-lg hover:bg-light-surface-container-low">
              הקמת בניין בחינם
            </button>
          </div>
        </section>
      </main>

      {/* Mobile only: "add Vaad AI to the home screen", above the footer */}
      <InstallBanner storageKey="vaadai-install-banner-landing-dismissed" className="mx-gutter-lg mb-gutter-xl" />

      {/* Footer */}
      <footer className="bg-light-surface-container-lowest border-t border-light-outline-variant py-gutter-xl">
        <div className="max-w-7xl mx-auto px-gutter-lg lg:px-page-margin flex flex-wrap items-center justify-between gap-gutter-md">
          <BrandMark />
          <span className="font-label text-label-md text-light-on-surface-variant">© {new Date().getFullYear()} וועד AI — ניהול ועד בית חכם. כל הזכויות שמורות</span>
          <nav aria-label="קישורי תחתית" className="flex flex-wrap items-center gap-gutter-lg">
            <a href="/articles/" className="font-label text-label-md text-light-on-surface-variant hover:text-light-primary">מדריכים ומאמרים</a>
            <button type="button" onClick={showLogin} className="font-label text-label-md text-light-on-surface-variant hover:text-light-primary">כניסה למערכת</button>
            <button type="button" onClick={showRegistry} className="font-label text-label-md text-light-on-surface-variant hover:text-light-primary">הרשמה</button>
            {/* Static HTML pages from seo/build.js (seo/privacy.js, seo/terms.js), not React routes */}
            <a href="/privacy/" className="font-label text-label-md text-light-on-surface-variant hover:text-light-primary">מדיניות פרטיות</a>
            <a href="/terms/" className="font-label text-label-md text-light-on-surface-variant hover:text-light-primary">תנאי שימוש</a>
            <button type="button" onClick={showIssue} className="font-label text-label-md text-light-on-surface-variant hover:text-light-primary">צור קשר</button>
          </nav>
          <p className="w-full font-label text-label-sm text-light-on-surface-variant">
            האתר עושה שימוש בעוגיות ובכלי סטטיסטיקה, כולל Google Analytics, כדי להבין איך משתמשים בו ולשפר את השירות (למשל עמודים שנצפו, עומק גלילה, סוג מכשיר ועיר משוערת). הנתונים נאספים ללא שם, טלפון או כתובת מייל, ודפדפן עם הגדרת &quot;Do Not Track&quot; אינו נמדד.
          </p>
        </div>
      </footer>

      {/* Floating FAQ / lead chat (bottom-left) */}
      <ChatWidget />
    </div>
  );
};

const Icon = ({ name, className = '' }) => (
  <span className={`material-symbols-outlined text-[18px] ${className}`} aria-hidden="true">{name}</span>
);

const BrandMark = ({ small = false }) => (
  <span className="tw flex items-center gap-gutter-sm">
    <BrandIcon size={small ? 32 : 38} />
    <span className="flex flex-col items-start">
      <span className="font-headline text-title-md text-light-on-surface leading-none">וועד AI</span>
      {!small && <span className="font-label text-label-md text-light-on-surface-variant">ניהול ועד בית חכם</span>}
    </span>
  </span>
);

export default LandingPage;
