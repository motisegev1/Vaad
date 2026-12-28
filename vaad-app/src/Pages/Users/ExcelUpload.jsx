import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createUsersFromExcel } from '../../Fetch/fetchUser';
import { getListApartmensByBuildingId } from '../../Fetch/fetchapartment';
import ImportDialog, { Ltr } from '../../components/ui/ImportDialog';
import { useSpreadsheetImport, downloadCsv } from '../../components/ui/useSpreadsheetImport';
import { toast } from '../../components/ui/feedback';
import { isValidEmail, isValidPhone, toInt } from '../../utils/formValidation';
import { isValidIsraeliId, normalizeIsraeliId } from '../../utils/israeliId';
import { messageFromBody } from '../../utils/apiError';

/** Phone as the server saves it: 052-1234567 / 03-1234567; null when it is not a phone.
 *  Excel drops the leading 0 of a phone kept as a number (521234567). */
export const formatPhone = (text) => {
  const withZero = /^[2-9]\d{7,8}$/.test(text) ? `0${text}` : text;
  if (!isValidPhone(withZero)) return null;
  const digits = withZero.replace(/\D/g, '').replace(/^9720?/, '0');
  const prefix = digits.length === 10 ? 3 : 2;
  return `${digits.slice(0, prefix)}-${digits.slice(prefix)}`;
};

const readPhone = (text) => {
  const value = formatPhone(text);
  return value ? { value } : { error: `מספר טלפון לא תקין: ${text}` };
};
const readFloor = (text) => {
  const value = text === 'קרקע' || text === 'קומת קרקע' ? 0 : toInt(text);
  return value === null || value < -20 || value > 300 ? { error: `קומה חייבת להיות מספר שלם: ${text}` } : { value };
};
const readNationalId = (text) => (isValidIsraeliId(text) ? { value: normalizeIsraeliId(text) } : { error: 'תעודת זהות לא תקינה' });

export const TENANT_FIELDS = [
  { key: 'tenantName', label: 'שם דייר', required: true, hint: 'שם מלא', aliases: ['שם מלא', '=שם', 'דייר', 'שם שוכר', 'שם משפחה', 'full name', 'tenant name', 'resident name', 'tenant', 'resident', '=name'] },
  { key: 'floorNumber', label: 'מספר קומה', emptyText: 'ללא שינוי', hint: 'מספר שלם או "קרקע"', read: readFloor, aliases: ['קומה', 'floor', 'floor number'] },
  { key: 'apartmentNumber', label: 'מספר דירה', required: true, hint: 'כפי שהיא רשומה בבניין', aliases: ['דירה', "מס' דירה", 'apartment', 'apartment number', 'apt', 'unit'] },
  { key: 'tenantPhone', label: 'טלפון נייד', hint: 'לדוגמה 052-1234567', read: readPhone, aliases: ['טלפון', 'נייד', 'טלפון דייר', 'מספר טלפון', 'סלולרי', 'פלאפון', 'phone', 'mobile', 'cell'] },
  { key: 'email', label: 'דוא״ל', hint: 'לדוגמה name@example.com', read: (text) => (isValidEmail(text) ? { value: text } : { error: `כתובת דוא"ל לא תקינה: ${text}` }), aliases: ['מייל', 'אימייל', 'דואר אלקטרוני', 'כתובת מייל', 'email', 'e-mail', 'mail'] },
  { key: 'relationshipType', label: 'סוג יחס', emptyText: 'בעלים', emptyValue: 'בעלים', hint: 'בעלים או שוכר. כל ערך אחר יישמר כבעלים', read: (text) => ({ value: /שוכר|שכיר|tenant|rent/i.test(text) ? 'שוכר' : 'בעלים' }), aliases: ['בעלים / שוכר', 'שוכר / בעלים', 'סוג דייר', 'יחס', 'סטטוס דייר', 'relationship', 'relationship type', 'tenant type', '=type'] },
  { key: 'ownerName', label: 'שם בעלים', extra: true, hint: 'רלוונטי לשוכרים', aliases: ['שם בעל דירה', 'בעל דירה', '=בעלים', 'owner name', 'owner'] },
  { key: 'ownerPhone', label: 'טלפון בעלים', extra: true, hint: 'רלוונטי לשוכרים', read: (text) => ({ value: formatPhone(text) || text }), aliases: ['טלפון בעל דירה', 'נייד בעלים', 'owner phone', 'owner mobile'] },
  { key: 'nationalId', label: 'תעודת זהות', extra: true, sensitive: true, hint: 'לכניסה לפורטל הדיירים. נשמרת מוצפנת בלבד', read: readNationalId, aliases: ['=תז', 'מספר זהות', 'מספר תעודת זהות', 'national id', 'id number', '=id'] },
];

const contactLine = ({ phone, email }) => {
  const parts = [phone, email].filter((v) => v && v !== 'לא צוין' && v !== '000-0000000');
  return parts.length > 0 && (
    <span className="flex flex-wrap gap-x-gutter-md">
      {parts.map((v) => <bdi key={v} dir="ltr" className="max-w-full truncate">{v}</bdi>)}
    </span>
  );
};

const ExcelUpload = ({ onClose, onUsersCreated, buildingId }) => {
  const [apartments, setApartments] = useState(null); // The building's apartments, null until loaded
  const apartmentIds = useMemo(
    () => apartments && new Map(apartments.map((apt) => [String(apt.number ?? apt.Number ?? '').trim(), apt.apartmentID ?? apt.ApartmentID])),
    [apartments]
  );
  // The server saves such a resident without an apartment
  const checkRow = useCallback(
    ({ apartmentNumber }) => (apartmentIds && !apartmentIds.has(apartmentNumber)
      ? { warning: `דירה ${apartmentNumber} לא קיימת בבניין. הדייר יישמר ללא דירה` }
      : null),
    [apartmentIds]
  );
  const imp = useSpreadsheetImport(TENANT_FIELDS, { checkRow });
  const { records, setStep, setProgress, setResults } = imp;

  // Fetch apartments when component mounts
  useEffect(() => {
    const fetchApartments = async () => {
      try {
        const apartmentData = await getListApartmensByBuildingId(buildingId);
        setApartments(apartmentData || []);
      } catch (error) {
        console.error('❌ Failed to fetch apartments:', error);
      }
    };

    if (buildingId) fetchApartments();
  }, [buildingId]);

  const processUsers = async () => {
    const valid = records.filter((r) => !r.error);
    const errorResults = records.filter((r) => r.error).map(({ row, cells, error }) => ({
      row,
      fullName: cells.tenantName.shown || (cells.apartmentNumber.shown ? `דירה ${cells.apartmentNumber.shown}` : 'לא ידוע'),
      email: cells.email.shown,
      phone: cells.tenantPhone.shown,
      error
    }));

    setProgress({ current: 0, total: valid.length });
    setStep('importing');

    try {
      const usersToCreate = valid.map(({ row, values }) => {
        const apartmentId = apartmentIds?.get(values.apartmentNumber);
        return {
          FullName: values.tenantName,
          Email: values.email,
          Phone: values.tenantPhone,
          IsManager: false,
          IsVaad: false,
          IsTenant: true,
          BuildingId: buildingId,
          ApartmentNumber: values.apartmentNumber,
          ...(apartmentId != null && { ApartmentID: apartmentId }),
          RelationshipType: values.relationshipType,
          OwnerName: values.ownerName,
          OwnerPhone: values.ownerPhone,
          ...(values.nationalId && { NationalId: values.nationalId }),
          ...(values.floorNumber !== '' && { FloorNumber: values.floorNumber }),
          _originalRowNumber: row // for the results screen
        };
      });

      const result = await createUsersFromExcel(usersToCreate);

      // Process the results from the bulk API
      const successResults = [];

      // Handle success results
      if (result.successes && Array.isArray(result.successes)) {
        result.successes.forEach(success => {
          const originalUser = usersToCreate[success.userIndex - 1];
          successResults.push({
            row: originalUser?._originalRowNumber || success.userIndex,
            fullName: success.FullName ?? success.fullName,
            email: success.Email ?? success.email,
            phone: success.Phone ?? success.phone,
            apartmentNumber: success.ApartmentNumber || success.apartmentNumber || 'לא צוין',
            floorNumber: success.FloorNumber ?? success.floorNumber,
            relationshipType: success.RelationshipType || success.relationshipType || 'בעלים',
            ownerName: success.OwnerName || success.ownerName || 'לא צוין',
            ownerPhone: success.OwnerPhone || success.ownerPhone || 'לא צוין',
            message: 'נוצר בהצלחה'
          });
        });
      }

      // Handle error results
      if (result.errors && Array.isArray(result.errors)) {
        result.errors.forEach(error => {
          errorResults.push({
            row: usersToCreate[error.userIndex - 1]?._originalRowNumber || error.userIndex,
            fullName: error.fullName || 'לא ידוע',
            email: error.email || 'לא צוין',
            phone: error.phone || 'לא צוין',
            error: messageFromBody(error.error, 0, 'שמירת השורה נכשלה')
          });
        });
      }
      errorResults.sort((a, b) => a.row - b.row);

      // If the API returned a generic error but some users were processed
      if (!result.successes && !result.errors && result.successCount !== undefined) {
        // Handle case where detailed results aren't available
        for (let i = 0; i < result.successCount; i++) {
          const user = usersToCreate[i];
          successResults.push({
            row: user._originalRowNumber,
            fullName: user.FullName,
            email: user.Email || 'נוצר זמני',
            phone: user.Phone || 'נוצר זמני',
            apartmentNumber: user.ApartmentNumber || 'לא צוין',
            floorNumber: user.FloorNumber,
            relationshipType: user.RelationshipType || 'בעלים',
            ownerName: user.OwnerName || 'לא צוין',
            ownerPhone: user.OwnerPhone || 'לא צוין',
            message: 'נוצר בהצלחה'
          });
        }
      }

      setResults({ success: successResults, errors: errorResults });
      setStep('results');

      // Notify parent component to refresh users list
      if (successResults.length > 0) {
        onUsersCreated();
      }

    } catch (error) {
      console.error('Bulk user creation error:', error);

      // Handle the error appropriately
      const errorMessage = messageFromBody(error.message, 0, 'שגיאה ביצירת המשתמשים. בדוק את החיבור לאינטרנט ונסה שוב.');

      setResults({
        success: [],
        errors: [{
          row: 'כללי',
          fullName: 'שגיאה כללית',
          email: '',
          phone: '',
          error: errorMessage
        }]
      });

      setStep('results');

      toast.error('שגיאה ביצירת המשתמשים', errorMessage);
    }
  };

  // Download template
  const downloadTemplate = () => {
    downloadCsv('template_users.csv', [
      ['שם דייר', 'מספר קומה', 'מספר דירה', 'טלפון נייד', 'דוא"ל', 'סוג יחס', 'שם בעלים', 'טלפון בעלים', 'תעודת זהות'],
      ['יוסי כהן', '3', '12', '052-1234567', 'yossi@example.com', 'בעלים', '', '', ''],
      ['רחל לוי', '4', '15', '054-9876543', '', 'שוכר', 'יוסי כהן', '052-1111111', ''],
      ['דוד ישראלי', '2', '8', '', 'david@example.com', 'בעלים', '', '', '']
    ]);
  };

  return (
    <ImportDialog
      imp={imp}
      title="ייבוא דיירים מקובץ Excel או CSV"
      fields={TENANT_FIELDS}
      importIcon="group_add"
      importLabel={(count) => (count === 1 ? 'ייבא דייר אחד למערכת' : `ייבא ${count} דיירים למערכת`)}
      importingLabel="יוצר משתמשים..."
      onImport={processUsers}
      onTemplate={downloadTemplate}
      onClose={onClose}
      createdTitle="משתמשים שנוצרו"
      renderSuccess={(r) => ({
        title: r.fullName,
        lines: [
          contactLine(r),
          <>
            {[
              r.apartmentNumber !== 'לא צוין' && `דירה ${r.apartmentNumber}`,
              r.floorNumber != null && `קומה ${r.floorNumber}`,
              r.relationshipType,
              r.relationshipType === 'שוכר' && r.ownerName !== 'לא צוין' && `בעלים: ${r.ownerName}`,
            ].filter(Boolean).join(' · ')}
            {r.relationshipType === 'שוכר' && r.ownerPhone !== 'לא צוין' && <> <Ltr>{r.ownerPhone}</Ltr></>}
          </>,
        ],
      })}
      renderError={(e) => ({ title: e.row === 'כללי' ? e.fullName : `שורה ${e.row}: ${e.fullName}`, lines: [contactLine(e)] })}
    />
  );
};

export default ExcelUpload;
