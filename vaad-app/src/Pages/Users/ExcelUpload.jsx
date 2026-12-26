import React, { useState, useEffect } from 'react';
import { createUsersFromExcel, validateExcelUsersData } from '../../Fetch/fetchUser';
import { getListApartmensByBuildingId } from '../../Fetch/fetchapartment';
import ImportDialog, { Ltr } from '../../components/ui/ImportDialog';
import { useSpreadsheetImport, downloadCsv } from '../../components/ui/useSpreadsheetImport';
import { toast } from '../../components/ui/feedback';
import { isBlank, isValidEmail, isValidPhone, toInt } from '../../utils/formValidation';
import { messageFromBody } from '../../utils/apiError';

// Excel drops the leading 0 of a phone kept as a number (521234567 -> 0521234567)
const restoreLeadingZero = (phone) => (/^[2-9]\d{7,8}$/.test(phone) ? `0${phone}` : phone);

const FIELDS = [
  { key: 'tenantName', label: 'שם דייר' },
  { key: 'apartmentNumber', label: 'מספר דירה' },
  { key: 'tenantPhone', label: 'טלפון דייר', format: restoreLeadingZero, hint: 'לדוגמה 052-1234567' },
  { key: 'email', label: 'דוא"ל' },
  { key: 'floorNumber', label: 'מספר קומה', emptyText: 'ללא שינוי', hint: 'תא ריק: הקומה ודמי הוועד של הדירה לא ישתנו' },
  { key: 'relationshipType', label: 'סוג יחס', emptyText: 'בעלים', hint: '"בעלים" או "שוכר". ריק = בעלים' },
  { key: 'ownerName', label: 'שם בעלים', hint: 'רלוונטי לשוכרים' },
  { key: 'ownerPhone', label: 'טלפון בעלים', format: restoreLeadingZero, hint: 'רלוונטי לשוכרים' },
  { key: 'nationalId', label: 'תעודת זהות', hiddenInPreview: true, hint: 'לכניסה לפורטל הדיירים. נשמרת מוצפנת בלבד' },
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
  const imp = useSpreadsheetImport(FIELDS);
  const { excelData, rowNumbers, columnMapping, columnOf, setStep: setCurrentStep, setProgress, setResults } = imp;
  const [apartments, setApartments] = useState([]); // Store apartment data for ID lookup

  // Fetch apartments when component mounts
  useEffect(() => {
    const fetchApartments = async () => {
      try {
        const apartmentData = await getListApartmensByBuildingId(buildingId);
        setApartments(apartmentData || []);
      } catch (error) {
        console.error('❌ Failed to fetch apartments:', error);
        setApartments([]);
      }
    };

    if (buildingId) fetchApartments();
  }, [buildingId]);

  // Helper function to get apartment ID from apartment number
  const getApartmentIdByNumber = (apartmentNumber) => {
    const searchNum = String(apartmentNumber).trim();
    const apartment = apartments.find(apt =>
      [apt.apartmentNumber, apt.ApartmentNumber, apt.number, apt.Number].some(n => n && String(n).trim() === searchNum)
    );
    return apartment ? apartment.apartmentID || apartment.ApartmentID || apartment.id || apartment.ID : null;
  };

  const processUsers = async () => {
    // Require at least tenant name or apartment number
    if (!columnMapping.tenantName && !columnMapping.apartmentNumber) {
      toast.info('חובה לבחור עמודה עבור שם דייר או מספר דירה');
      return;
    }

    setCurrentStep(4); // Processing step
    setProgress({ current: 0, total: excelData.length });

    try {
      // Prepare data for bulk creation
      const usersToCreate = [];
      // Rows with a bad cell are reported one by one; the other rows are still imported
      const rowErrors = [];
      // Map Excel data to user objects
      const tenantNameIndex = columnOf('tenantName');
      const tenantPhoneIndex = columnOf('tenantPhone');
      const emailIndex = columnOf('email');
      const apartmentIndex = columnOf('apartmentNumber');
      const floorIndex = columnOf('floorNumber');
      const relationshipIndex = columnOf('relationshipType');
      const ownerNameIndex = columnOf('ownerName');
      const ownerPhoneIndex = columnOf('ownerPhone');
      const nationalIdIndex = columnOf('nationalId');

      // Process each row to create user data objects
      for (let i = 0; i < excelData.length; i++) {
        const row = excelData[i];
        
        // Update progress for every 5 rows to make it smoother
        if (i % 5 === 0 || i === excelData.length - 1) {
          setProgress({ current: i + 1, total: excelData.length });
          // Allow UI to update
          await new Promise(resolve => setTimeout(resolve, 0));
        }

        const tenantName = tenantNameIndex >= 0 ? row[tenantNameIndex]?.toString().trim() : '';
        const tenantPhone = tenantPhoneIndex >= 0 ? restoreLeadingZero(row[tenantPhoneIndex]?.toString().trim() || '') : '';
        const email = emailIndex >= 0 ? row[emailIndex]?.toString().trim() : '';
        const apartmentNumber = apartmentIndex >= 0 ? row[apartmentIndex]?.toString().trim() : null;
        // "קרקע" (ground floor) = 0; undefined = not in the file, so the apartment keeps its floor; null = not a whole number
        const floorText = floorIndex >= 0 ? (row[floorIndex]?.toString().trim() || '') : '';
        const floorNumber = isBlank(floorText) ? undefined : floorText === 'קרקע' || floorText === 'קומת קרקע' ? 0 : toInt(floorText);
        const relationshipType = relationshipIndex >= 0 ? row[relationshipIndex]?.toString().trim() : '';
        const ownerName = ownerNameIndex >= 0 ? row[ownerNameIndex]?.toString().trim() : '';
        const ownerPhone = ownerPhoneIndex >= 0 ? restoreLeadingZero(row[ownerPhoneIndex]?.toString().trim() || '') : '';
        // National ID: digits only, sent to the server which stores a hash (never logged here)
        const nationalId = nationalIdIndex >= 0 ? (row[nationalIdIndex]?.toString() || '').replace(/\D/g, '') : '';

        const problems = [];
        if (!tenantName && !apartmentNumber) problems.push('חסר שם דייר או מספר דירה');
        if (email && !isValidEmail(email)) problems.push(`כתובת דוא"ל לא תקינה: ${email}`);
        if (tenantPhone && !isValidPhone(tenantPhone)) problems.push(`מספר טלפון לא תקין: ${tenantPhone}`);
        if (floorNumber === null || floorNumber < -20 || floorNumber > 300) problems.push(`קומה חייבת להיות מספר שלם: ${floorText}`);
        if (problems.length > 0) {
          rowErrors.push({
            row: rowNumbers[i],
            fullName: tenantName || (apartmentNumber ? `דירה ${apartmentNumber}` : 'לא ידוע'),
            email: email || 'לא צוין',
            phone: tenantPhone || 'לא צוין',
            error: problems.join(' · ')
          });
          continue;
        }

        // Get apartment ID if apartment number is provided
        const apartmentId = apartmentNumber ? getApartmentIdByNumber(apartmentNumber) : null;

        const userData = {
          FullName: tenantName || `דייר דירה ${apartmentNumber}` || 'דייר',
          Email: email || '',
          Phone: tenantPhone || '', // This creates the user account phone
          IsManager: false,
          IsVaad: false,
          IsTenant: true,
          BuildingId: buildingId,
          // Only include apartment data if we have a valid apartment ID
          ...(apartmentNumber && { ApartmentNumber: apartmentNumber }),
          ...(apartmentId !== null && apartmentId !== undefined && { ApartmentID: apartmentId }),
          RelationshipType: relationshipType || 'בעלים',
          OwnerName: ownerName || '',
          OwnerPhone: ownerPhone || '',
          TenantName: tenantName || '', // This populates the apartment tenant field
          TenantPhone: tenantPhone || '', // This populates the apartment tenant phone field
          ...(nationalId && { NationalId: nationalId }),
          ...(floorNumber !== undefined && { FloorNumber: floorNumber }),
          // Add row index for error tracking
          _rowIndex: i,
          _originalRowNumber: rowNumbers[i]
        };

        usersToCreate.push(userData);
      }

      // No valid row: show the errors, nothing to send
      if (usersToCreate.length === 0) {
        setResults({ success: [], errors: rowErrors });
        setCurrentStep(5);
        return;
      }

      // Validate data before sending
      const validation = validateExcelUsersData(usersToCreate);
      if (!validation.isValid) {
        console.error('Validation errors:', validation.errors);
        const shownErrors = validation.errors.slice(0, 5);
        const moreErrors = validation.errors.length - shownErrors.length;
        toast.error('שגיאות בנתונים', shownErrors.join('\n') + (moreErrors > 0 ? `\nועוד ${moreErrors} שגיאות` : ''));
        setCurrentStep(3); // back to the mapping, not stuck on the progress screen
        return;
      }

      // Show that we're processing the data
      setProgress({ current: excelData.length, total: excelData.length + 1 }); // Show almost complete
      
      // Add small delay to show progress before API call
      await new Promise(resolve => setTimeout(resolve, 100));

      // Call the bulk API
      const result = await createUsersFromExcel(usersToCreate);

      // Update progress to show completion
      setProgress({ current: excelData.length + 1, total: excelData.length + 1 });

      // Process the results from the bulk API
      const successResults = [];
      const errorResults = [...rowErrors];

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
      setCurrentStep(5); // Results step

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

      setCurrentStep(5); // Results step

      toast.error('שגיאה ביצירת המשתמשים', errorMessage);
    }
  };

  // Download template - updated to focus on tenant information
  const downloadTemplate = () => {
    downloadCsv('template_users.csv', [
      ['שם דייר', 'טלפון דייר', 'דוא"ל (אופציונלי)', 'מספר דירה', 'מספר קומה', 'סוג יחס', 'שם בעלים', 'טלפון בעלים', 'תעודת זהות (אופציונלי)'],
      ['יוסי כהן', '052-1234567', 'yossi@example.com', '12', '3', 'בעלים', '', ''],
      ['רחל לוי', '054-9876543', '', '15', '4', 'שוכר', 'יוסי כהן', '052-1111111'],
      ['דוד ישראלי', '', 'david@example.com', '8', '2', 'בעלים', '', '']
    ]);
  };

  const canImport = !!(columnMapping.tenantName || columnMapping.apartmentNumber);

  return (
    <ImportDialog
      imp={imp}
      title="העלאת דיירים מקובץ Excel או CSV"
      fields={FIELDS}
      guide={{
        required: ['שורת כותרות בקובץ', 'שם דייר או מספר דירה (לפחות אחד מהם)'],
        optional: ['טלפון, דוא"ל ותעודת זהות', 'קומה וסוג יחס (בעלים / שוכר)', 'שם וטלפון הבעלים, לשוכרים'],
      }}
      mappingNote="חובה לבחור לפחות שם דייר או מספר דירה."
      canImport={canImport}
      importIcon="group_add"
      importLabel={excelData.length === 1 ? 'ייבוא דייר אחד' : `ייבוא ${excelData.length} דיירים`}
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
