// Hebrew labels for the change history (AuditLogs). Same file in vaad-admin/src/lib/auditLabels.js - keep both in sync.

export const AUDIT_ACTIONS = {
  Created: { label: 'נוצר', filter: 'נוצרו', icon: 'add_circle', className: 'bg-light-primary-soft text-light-on-primary-soft' },
  Updated: { label: 'עודכן', filter: 'עודכנו', icon: 'edit', className: 'bg-light-tertiary-container text-light-on-tertiary-container' },
  Deleted: { label: 'נמחק', filter: 'נמחקו', icon: 'delete', className: 'bg-light-error-container text-light-on-error-container' },
  // A resident removed from an apartment / building: the link is kept but inactive
  Removed: { label: 'הוסר', filter: 'הוסרו', icon: 'person_remove', className: 'bg-light-error-container text-light-on-error-container' },
  Restored: { label: 'שוחזר', filter: 'שוחזרו', icon: 'restore', className: 'bg-light-surface-container-high text-light-on-surface-variant' },
};

export const ACTION_FILTERS = [
  { value: '', label: 'הכל' },
  ...Object.entries(AUDIT_ACTIONS).map(([value, a]) => ({ value, label: a.filter })),
];

// Same keys as EntityLabels in Vaad_Api/Controllers/AuditLogController.cs
export const ENTITY_TYPES = [
  { value: 'Users', label: 'משתמש' },
  { value: 'UserBuilding', label: 'שיוך לבניין' },
  { value: 'UserApartment', label: 'שיוך לדירה' },
  { value: 'Apartment', label: 'דירה' },
  { value: 'Building', label: 'בניין' },
  { value: 'Payment', label: 'תשלום ועד' },
  { value: 'OneTimeCollection', label: 'גבייה חד־פעמית' },
  { value: 'Expense', label: 'הוצאה' },
  { value: 'Tasks', label: 'משימה' },
  { value: 'Supplier', label: 'ספק' },
  { value: 'ManagementCompanys', label: 'חברת ניהול' },
  { value: 'Announcement', label: 'הודעה' },
  { value: 'Event', label: 'אירוע' },
  { value: 'VaadsMessages', label: 'הודעת ועד' },
  { value: 'ServiceCall', label: 'קריאת שירות' },
  { value: 'Meeting', label: 'ישיבת ועד' },
  { value: 'Bank', label: 'חשבון בנק' },
  { value: 'BuildingPayment', label: 'תשלום מנוי' },
  { value: 'ElectricVehicleConsumption', label: 'צריכת טעינה' },
  { value: 'PersonalInformation', label: 'כספת מידע לבניין' },
  { value: 'BuildingInsurance', label: 'ביטוח מבנה' },
];

const FIELD_LABELS = {
  FullName: 'שם מלא',
  Name: 'שם',
  Phone: 'טלפון',
  Email: 'דוא״ל',
  Amount: 'סכום',
  Description: 'תיאור',
  Date: 'תאריך',
  PaymentMonth: 'חודש',
  PaymentYear: 'שנה',
  PaymentMethod: 'אמצעי תשלום',
  PaymentType: 'סוג תשלום',
  PaymentDate: 'תאריך תשלום',
  IsPaid: 'שולם',
  CheckNumber: 'מספר צ׳ק',
  ReferenceNumber: 'אסמכתא',
  AdditionalDetails: 'פרטים נוספים',
  Category: 'קטגוריה',
  SupplierName: 'ספק',
  SupplierID: 'מזהה ספק',
  InvoiceNumber: 'מספר חשבונית',
  Status: 'סטטוס',
  Priority: 'עדיפות',
  DueDate: 'תאריך יעד',
  Number: 'מספר',
  Floor: 'קומה',
  FloorNumber: 'קומה',
  ApartmentNumber: 'מספר דירה',
  ApartmentID: 'מזהה דירה',
  BuildingID: 'מזהה בניין',
  BuildingId: 'מזהה בניין',
  UserID: 'מזהה משתמש',
  IsManager: 'מנהל',
  IsVaad: 'חבר ועד',
  IsTenant: 'דייר',
  ViewOnly: 'צפייה בלבד',
  IsActive: 'פעיל',
  RelationshipType: 'סוג קשר',
  VaadMonthly: 'דמי ועד חודשיים',
  OwnerName: 'שם בעלים',
  OwnerPhone: 'טלפון בעלים',
  TenantName: 'שם דייר',
  TenantPhone: 'טלפון דייר',
  StartDate: 'תאריך התחלה',
  EndDate: 'תאריך סיום',
  Address: 'רחוב',
  AddressNumber: 'מספר בית',
  City: 'עיר',
  NumFloors: 'מספר קומות',
  NumApartments: 'מספר דירות',
  ZipCode: 'מיקוד',
  BankName: 'שם בנק',
  BankNumber: 'סניף',
  AccountNumber: 'מספר חשבון',
  BankAccountName: 'שם בעל החשבון',
  InsuranceType: 'סוג ביטוח',
  InsurerName: 'חברת ביטוח',
  PolicyNumber: 'מספר פוליסה',
  ExpiryDate: 'תאריך תוקף',
  ReminderDaysBefore: 'ימי התראה לפני סיום',
  ContactPerson: 'איש קשר',
  Title: 'כותרת',
  Content: 'תוכן',
  Subject: 'נושא',
  StartsAt: 'מועד',
  LocationMode: 'אופן קיום',
  Summary: 'סיכום',
  MainDecision: 'החלטה מרכזית',
  SummarySentAt: 'הפצת הסיכום',
  InvitedAt: 'שליחת זימון',
  ReminderEnabled: 'תזכורת אוטומטית',
  ReminderSentAt: 'שליחת תזכורת',
  EndedAt: 'הסתיים בתאריך',
  Message: 'הודעה',
  Urgency: 'דחיפות',
  CreatedAt: 'נוצר בתאריך',
  CreateDate: 'תאריך יצירה',
  UpdatedAt: 'עודכן בתאריך',
  ClosedAt: 'נסגר בתאריך',
  ParkingNumber: 'חניות',
  ChargingStation: 'עמדת טעינה',
  ServiceType: 'סוג שירות',
  Notes: 'הערות',
  IsEmailVerified: 'דוא״ל מאומת',
  ProfilePicture: 'תמונת פרופיל',
};

export const fieldLabel = (field) => FIELD_LABELS[field] || field;

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/;

// Values come from the API as strings ("true", "2026-12-20T00:00:00", "120.5", ...)
export const formatValue = (value) => {
  if (value === null || value === undefined || value === '') return '—';
  if (value === 'true') return 'כן';
  if (value === 'false') return 'לא';
  const m = ISO_DATE.exec(value);
  if (m) {
    const [, y, mo, d, h, mi] = m;
    if (Number(y) <= 1970) return '—';
    return h === '00' && mi === '00' ? `${d}/${mo}/${y}` : `${d}/${mo}/${y} ${h}:${mi}`;
  }
  return value;
};

export const formatWhen = (iso) => {
  if (!iso) return '';
  const d = new Date(/Z|[+-]\d\d:\d\d$/.test(iso) ? iso : `${iso}Z`);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('he-IL', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
};

// One-line description of what changed (table column / mobile card)
export const changeSummary = (item) => {
  const changes = item.changes || [];
  if (item.action === 'Updated') {
    const names = changes.map((c) => fieldLabel(c.field));
    if (names.length === 0) return 'עודכן';
    return names.length <= 3 ? names.join(', ') : `${names.slice(0, 3).join(', ')} ועוד ${names.length - 3}`;
  }
  if (item.action === 'Created') return 'רשומה חדשה';
  if (item.action === 'Removed') return `${item.entityType === 'UserApartment' ? 'הוסר מהדירה' : 'הוסר מהבניין'}${item.canRestore ? ' · ניתן לשחזר' : ''}`;
  if (item.action === 'Deleted') return item.canRestore ? 'ניתן לשחזר' : 'נמחק';
  return (item.changes || []).length > 0 ? 'שוחזר מהסרה' : 'שוחזר מהמחיקה';
};
