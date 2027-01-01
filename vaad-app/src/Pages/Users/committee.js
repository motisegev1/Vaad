/**
 * A resident's role in the vaad, one choice instead of the separate "vaad member" and "manager" roles (the server gives
 * both the same rights; only ViewOnly limits them). Older records with either role and no limit are 'manager'.
 */
export const COMMITTEE_LEVELS = [
  {
    level: 'viewer', label: 'חבר ועד (צפייה בלבד)', icon: 'visibility',
    description: 'רואה את כל נתוני הבניין, בלי לשנות · נדרש דוא"ל',
    confirm: 'יוכל להיכנס למערכת הניהול ולראות את כל נתוני הבניין: דיירים, תשלומים, הוצאות, ספקים ודוחות, בלי אפשרות לשנות.',
    fields: { IsVaad: 'כן', IsManager: 'לא', ViewOnly: true },
  },
  {
    level: 'manager', label: 'חבר ועד (מנהל)', icon: 'admin_panel_settings',
    description: 'גישה מלאה: צפייה, הוספה, עריכה ומחיקה · נדרש דוא"ל',
    confirm: 'יקבל גישה מלאה למערכת הניהול של הבניין: דיירים, תשלומים, הוצאות, ספקים ודוחות, כולל הוספה, עריכה ומחיקה.',
    fields: { IsVaad: 'כן', IsManager: 'כן', ViewOnly: false },
  },
];
export const NO_COMMITTEE = { IsVaad: 'לא', IsManager: 'לא', ViewOnly: false };

/** The resident's entry of COMMITTEE_LEVELS, or undefined */
export const committeeOf = (user) => (user.IsManager === 'כן' || user.IsVaad === 'כן'
  ? COMMITTEE_LEVELS.find((c) => c.level === (user.ViewOnly === true ? 'viewer' : 'manager'))
  : undefined);
