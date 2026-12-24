using System.Text.RegularExpressions;

namespace Vaad_Api.Validation
{
    /// <summary>Hebrew names of DTO / entity fields, used in every validation message shown to the user.</summary>
    public static class FieldNames
    {
        private static readonly Dictionary<string, string> Names = new(StringComparer.OrdinalIgnoreCase)
        {
            ["FullName"] = "שם מלא", ["Name"] = "שם", ["UserName"] = "שם משתמש", ["TenantName"] = "שם הדייר", ["OwnerName"] = "שם הבעלים",
            ["Email"] = "דואר אלקטרוני", ["TenantEmail"] = "דואר אלקטרוני", ["Password"] = "סיסמה", ["PasswordHash"] = "סיסמה",
            ["NewPassword"] = "סיסמה חדשה", ["Code"] = "קוד אימות",
            ["Phone"] = "טלפון", ["PhoneNumber"] = "טלפון", ["TenantPhone"] = "טלפון הדייר", ["OwnerPhone"] = "טלפון הבעלים",
            ["NationalId"] = "תעודת זהות", ["ContactPerson"] = "איש קשר",
            ["City"] = "עיר", ["Address"] = "כתובת", ["AddressNumber"] = "מספר בית", ["ZipCode"] = "מיקוד",
            ["NumApartments"] = "מספר דירות", ["NumFloors"] = "מספר קומות", ["FloorNumber"] = "קומה", ["Floor"] = "קומה",
            ["ApartmentNumber"] = "מספר דירה", ["ApartmentID"] = "דירה", ["Number"] = "מספר דירה",
            ["ParkingNumber"] = "מספר חניה", ["ChargingStation"] = "עמדת טעינה", ["RelationshipType"] = "סוג דייר",
            ["VaadMonthly"] = "דמי ועד חודשיים", ["DefaultVaadMonthly"] = "דמי ועד חודשיים", ["BillingDay"] = "יום חיוב",
            ["ReminderDaysAfter"] = "ימי המתנה לתזכורת", ["PreReminderDaysBefore"] = "ימים לתזכורת מוקדמת",
            ["BankName"] = "שם הבנק", ["BankNumber"] = "מספר סניף", ["AccountNumber"] = "מספר חשבון", ["BankAccountName"] = "שם בעל החשבון",
            ["MoneyLeft"] = "יתרה", ["Money"] = "סכום", ["Amount"] = "סכום", ["CheckAmount"] = "סכום הצ'ק",
            ["CheckNumber"] = "מספר צ'ק", ["CheckStatus"] = "סטטוס הצ'ק", ["CheckMaturityDate"] = "תאריך פירעון", ["DueDate"] = "תאריך פירעון",
            ["Year"] = "שנה", ["Month"] = "חודש", ["PaymentYear"] = "שנת תשלום", ["PaymentMonth"] = "חודש תשלום", ["SelectedMonths"] = "חודשים",
            ["PaymentMethod"] = "אמצעי תשלום", ["PaymentType"] = "סוג תשלום", ["PaymentDate"] = "תאריך תשלום", ["PaidThrough"] = "בתוקף עד",
            ["NextPaymentDue"] = "מועד התשלום הבא", ["ReferenceNumber"] = "מספר אסמכתא", ["Reference"] = "אסמכתא",
            ["AdditionalDetails"] = "פרטים נוספים", ["Date"] = "תאריך", ["ExpenseDate"] = "תאריך", ["Time"] = "שעה",
            ["CreateDate"] = "תאריך יצירה", ["StartDate"] = "תאריך התחלה", ["ExpiryDate"] = "תאריך תוקף", ["DateCharged"] = "תאריך חיוב",
            ["Category"] = "קטגוריה", ["Description"] = "תיאור", ["PaidTo"] = "שולם ל", ["Vendor"] = "ספק", ["SupplierID"] = "ספק",
            ["ExpenseType"] = "סוג הוצאה", ["InvoiceNumber"] = "מספר חשבונית", ["ReceiptImageURL"] = "קישור לקבלה",
            ["ServiceType"] = "סוג שירות", ["Priority"] = "עדיפות", ["Status"] = "סטטוס", ["Urgency"] = "דחיפות",
            ["TaskUser"] = "אחראי", ["TaskImageURL"] = "תמונת המשימה", ["UpdateNote"] = "הערת עדכון",
            ["Title"] = "כותרת", ["HeaderMessage"] = "כותרת", ["Content"] = "תוכן", ["Body"] = "תוכן ההודעה", ["AnswerText"] = "תשובה",
            ["Subject"] = "נושא", ["Text"] = "תוכן", ["LongDetail"] = "פירוט", ["Notes"] = "הערות",
            ["Location"] = "מיקום", ["Value"] = "ערך", ["CreatedBy"] = "נוצר על ידי", ["ConfirmUsersNumber"] = "מספר מאשרי הגעה",
            ["TopicsDiscussed"] = "נושאים לדיון", ["Decisions"] = "החלטות", ["EventName"] = "שם האירוע",
            ["InsuranceType"] = "סוג הביטוח", ["InsurerName"] = "חברת הביטוח", ["PolicyNumber"] = "מספר פוליסה",
            ["ReminderDaysBefore"] = "ימי התראה מראש",
            ["Counter"] = "קריאת מונה", ["PowerConsumption"] = "צריכת חשמל", ["TotalPowerConsumptionPerMonth"] = "צריכה חודשית",
            ["TotalMoneyNeedPay"] = "סכום לתשלום", ["TotalMoneyPaid"] = "סכום ששולם",
            ["BuildingID"] = "בניין", ["UserID"] = "משתמש", ["PostedByUserID"] = "משתמש", ["TenantId"] = "דייר",
            ["IsVaad"] = "תפקיד", ["IsManager"] = "תפקיד", ["File"] = "קובץ", ["Attachment"] = "קובץ מצורף",
        };

        /// <summary>The Hebrew name, or null for a field users never see (ids, technical flags).</summary>
        public static string? Find(string? field) => field != null && Names.TryGetValue(field, out var name) ? name : null;

        public static string Get(string? field) => Find(field) ?? "אחד השדות";

        /// <summary>"$[2].vaadMonthly" / "request.VaadMonthly" -> field "vaadMonthly", row 3 (1-based; null outside a list).</summary>
        public static (string Field, int? Row) ParsePath(string path)
        {
            var row = Regex.Match(path, @"^\$?\[(\d{1,8})\]");
            var segments = Regex.Replace(path, @"\[[^\]]*\]", "").Split('.', StringSplitOptions.RemoveEmptyEntries);
            var field = segments.Length == 0 ? "" : segments[^1];
            return (field == "$" ? "" : field, row.Success ? int.Parse(row.Groups[1].Value) + 1 : null);
        }
    }
}
