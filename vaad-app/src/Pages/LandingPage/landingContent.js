/*
 * The landing page's content. Used twice, so the two never disagree:
 *   - LandingPage.jsx, the page people see
 *   - seo/home.js, which writes the same content into build/index.html for search engines and AI tools that do not run JavaScript
 * CommonJS, because seo/home.js runs in plain Node.
 */

const texts = {
  badge: 'מערכת ניהול מתקדמת לוועדי בתים וחברות ניהול',
  title: 'ניהול ועד בית שקוף, מסודר ובשליטה מלאה.',
  lead: 'גבייה חודשית בלי רדיפות, הוצאות ודוחות בנק בזמן אמת, פורטל אישי לכל דייר ומעקב תקלות מסודר — במקום קבוצות וואטסאפ וטבלאות אקסל.',
  featuresTitle: 'כל מה שהבניין צריך במקום אחד',
  featuresLead: 'ממשק ייעודי לוועד הבית וממשק שקוף ונפרד לדיירים',
  tenantTitle: 'כל דייר רואה את מה שחשוב לו',
  securityTitle: 'המידע של הבניין מוגן',
  pricingTitle: 'תמחור פשוט ושקוף לפי גודל הבניין',
  pricingLead: 'כל היכולות כלולות בכל המסלולים • 14 יום ניסיון חינם ללא כרטיס אשראי',
  pricingNote: 'המחירים כוללים מע״מ • ניתן לבטל בכל עת ללא התחייבות',
  installTitle: 'וועד AI כמו אפליקציה בטלפון',
  installLead: 'מוסיפים את וועד AI למסך הבית בחצי דקה, בלי חנות אפליקציות. צפו בסרטון או עקבו אחרי השלבים:',
  faqLead: 'כל מה שוועדי בית שואלים לפני שמתחילים',
};

// `id` as in config/subscriptionPlans.js: the sign-up form opens with the chosen plan.
// Plans and prices: shown in #pricing and quoted in the FAQ (and its JSON-LD), so they never disagree
const plans = [
  {
    id: 'small', name: 'בניין קטן', size: 'עד 16 דירות', price: 59,
    description: 'מתאים לבתים משותפים קטנים וועדים בתחילת הדרך.',
    points: ['גבייה חודשית וקבלות דיגיטליות', 'פורטל דיירים: כניסה בטלפון ות.ז., בלי סיסמה', 'מעקב הוצאות, בנק וקריאות שירות'],
  },
  {
    id: 'medium', name: 'בניין בינוני', size: '17–40 דירות', price: 89, featured: true,
    description: 'הבחירה המועדפת לבניינים משותפים סטנדרטיים.',
    points: ['כל היכולות של מסלול בניין קטן', 'דוחות מתקדמים ומעקב יתרות בנק', 'ניהול משימות, ספקים והודעות לדיירים'],
  },
  {
    id: 'large', name: 'בניין גדול / מגדל', size: '41–100 דירות', price: 149,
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
    a: 'לא. פורטל הדיירים נפתח בדפדפן של הטלפון, והכניסה היא עם מספר הטלפון הנייד, מספר תעודת הזהות וקוד חד-פעמי שנשלח למייל, בלי סיסמה. מי שרוצה יכול להוסיף את וועד AI למסך הבית של הטלפון ולפתוח אותו כמו אפליקציה. חברי הוועד נכנסים עם כתובת מייל וסיסמה.',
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

const features = [
  { icon: 'payments', title: 'גבייה וקבלות אוטומטיות', text: 'תיעוד תשלומים, תזכורות חכמות לחייבים והפקת קבלה דיגיטלית בלחיצה.' },
  { icon: 'person_pin', title: 'פורטל אישי לדייר', text: 'כניסה מהירה עם פלאפון ות.ז., צפייה בחודשים ששולמו ופתיחת קריאות שירות.' },
  { icon: 'account_balance', title: 'הוצאות וסטטוס בנק', text: 'תיעוד הוצאות עם חשבוניות, מעקב יתרות בנק ודוחות הכנסות מול הוצאות.' },
  { icon: 'ev_station', title: 'משימות ורכבים חשמליים', text: 'לוח משימות ותחזוקה משולב עם קריאות דיירים וניהול מוני טעינה בחניון.' },
];

const tenantPoints = [
  { icon: 'smartphone', text: 'כניסה עם מספר הנייד, תעודת הזהות וקוד למייל — בלי סיסמה לזכור' },
  { icon: 'calendar_month', text: 'מפת 12 חודשים: מה שולם ומה פתוח' },
  { icon: 'handyman', text: 'פתיחת קריאת שירות וקבלת מענה מהוועד' },
];

const securityPoints = [
  { icon: 'encrypted', title: 'ת.ז. מוצפנת', text: 'מספרי תעודת זהות נשמרים מגובבים בלבד ואינם נחשפים בשום מסך או דוח.' },
  { icon: 'admin_panel_settings', title: 'הפרדת הרשאות', text: 'חברי ועד, חברת ניהול ודיירים — כל אחד רואה רק את מה שמותר לו.' },
  { icon: 'receipt_long', title: 'שקיפות מלאה', text: 'כל תשלום והוצאה מתועדים עם קבלה, ודוחות זמינים לכל הדיירים.' },
];

// The same steps as in public/videos/install-app.mp4
const installGuides = [
  {
    name: 'באייפון',
    steps: ['פותחים בספארי את vaad-ai.co.il', 'לוחצים על כפתור השיתוף (לא רואים אותו? קודם לוחצים על שלוש הנקודות)', 'בוחרים "הוסף למסך הבית"', 'לוחצים "הוסף"'],
  },
  {
    name: 'באנדרואיד',
    steps: ['פותחים בכרום את vaad-ai.co.il', 'לוחצים על שלוש הנקודות', 'בוחרים "הוסף למסך הבית" או "התקן אפליקציה"', 'מאשרים'],
  },
];

module.exports = { installGuides, texts, plans, faqs, FAQ_JSON_LD, features, tenantPoints, securityPoints };
