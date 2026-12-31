import { authStorage } from '../../utils/authStorage';
import { useEffect, useId, useRef, useState } from 'react';
import SearchableSelect from '../../components/ui/SearchableSelect';
import { Button, Dialog, Icon, btnOutline, inputBase } from '../../components/ui/kit';
import { confirmAction } from '../../components/ui/feedback';
import { apiError, NETWORK_MESSAGE } from '../../utils/apiError';
import { dashboardReadHeaders } from '../../utils/dashboardToken';
import { isValidEmail } from '../../utils/formValidation';
import { Notice } from '../Settings/SettingsCard';

// Function to get the API base URL
const getApiBaseUrl = () => {
  // Check if we're in development or production
  if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') {
    // Development - use the backend port
    return 'https://localhost:7204';
  }
  
  // Production - the API address the build was made for (.env.production), as everywhere else
  return process.env.REACT_APP_API_URL || 'https://api.vaad-ai.co.il';
};


// Sends the dashboard link by e-mail
const sendDashboardUrl = async (buildingId, email, recipientName, expirationDays) => {
  try {
    const apiBaseUrl = getApiBaseUrl();
    const response = await fetch(`${apiBaseUrl}/api/ExternalDashboard/send-dashboard-url`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        Authorization: `Bearer ${authStorage.getItem('token')}`,
      },
      body: JSON.stringify({
        buildingId: buildingId,
        email: email,
        recipientName: recipientName,
        expirationHours: expirationDays * 24
      }),
    });

    if (!response.ok) {
      throw await apiError(response);
    }

    const data = await response.json();
    return data;
  } catch (error) {
    throw error;
  }
};

// Cancels every dashboard link sent for the building so far
const revokeDashboardLinks = async (buildingId) => {
  const response = await fetch(`${getApiBaseUrl()}/api/ExternalDashboard/revoke-links/${buildingId}`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${authStorage.getItem('token')}`,
    },
  });
  if (!response.ok) throw await apiError(response, 'שגיאה בביטול הקישורים');
  return response.json();
};

// Building data for the external dashboard. The link's token (setDashboardToken) goes in a header, not in the URL,
// so it is not written to web server logs. A refused link throws an error with .status 400.
const getBuildingDataExternal = async () => {
  try {
    const apiBaseUrl = getApiBaseUrl();
    
    const response = await fetch(`${apiBaseUrl}/api/ExternalDashboard/get-building-data`, {
      method: 'GET',
      headers: dashboardReadHeaders(),
    });


    if (!response.ok) {
      throw await apiError(response, 'שגיאה בטעינת נתוני הבניין');
    }

    const data = await response.json();
    return data;
  } catch (error) {
    throw error;
  }
};

const EXPIRATION_OPTIONS = [
  { value: '1', label: 'יום אחד' },
  { value: '7', label: 'שבוע' },
  { value: '30', label: 'חודש (ברירת מחדל)' },
  { value: '90', label: '3 חודשים' },
  { value: '365', label: 'שנה' },
];

const fieldLabel = 'font-label text-label-md text-light-on-surface-variant';

// Settings -> external dashboard -> "send link". Centered dialog on desktop, bottom sheet with a drag handle on phones.
export default function SendDashboardUrlDialog({ buildingId, buildingAddress, onClose }) {
  const id = useId();
  const [email, setEmail] = useState('');
  const [recipientName, setRecipientName] = useState('');
  const [expiration, setExpiration] = useState('30');
  const [emailError, setEmailError] = useState('');
  const [sending, setSending] = useState(false);
  const [revoking, setRevoking] = useState(false);
  const [notice, setNotice] = useState(null); // { tone: 'success' | 'error', text, email? }
  const busy = sending || revoking;

  // The message is at the top of the form: bring it into view when the form was scrolled down (phones)
  const formRef = useRef(null);
  useEffect(() => {
    if (notice) formRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }, [notice]);

  const send = async (e) => {
    e.preventDefault();
    if (busy) return;
    const to = email.trim();
    const error = !to ? 'שדה חובה — יש להזין כתובת אימייל' : !isValidEmail(to) ? 'כתובת האימייל אינה תקינה' : '';
    setEmailError(error);
    setNotice(null);
    if (error) {
      document.getElementById(`${id}-email`)?.focus();
      return;
    }

    setSending(true);
    try {
      await sendDashboardUrl(buildingId, to, recipientName.trim() || 'מנהל הבניין', Number(expiration));
      setNotice({ tone: 'success', text: 'הקישור נשלח בהצלחה אל', email: to });
      setEmail('');
      setRecipientName('');
    } catch (err) {
      setNotice({ tone: 'error', text: err.status ? err.message : NETWORK_MESSAGE });
    } finally {
      setSending(false);
    }
  };

  const revoke = async () => {
    const confirmed = await confirmAction({
      title: 'ביטול כל הקישורים',
      icon: 'link_off',
      confirmIcon: 'link_off',
      message: 'כל הקישורים שנשלחו עד עכשיו לבניין הזה יפסיקו לעבוד, גם במסכים שכבר מותקנים. כדי להפעיל אותם שוב יהיה צורך לשלוח קישור חדש.',
      confirmLabel: 'בטל את הקישורים',
      cancelLabel: 'חזרה'
    });
    if (!confirmed) return;

    setRevoking(true);
    setNotice(null);
    try {
      await revokeDashboardLinks(buildingId);
      setNotice({ tone: 'success', text: 'כל הקישורים הקודמים בוטלו. אפשר לשלוח קישור חדש.' });
    } catch (err) {
      setNotice({ tone: 'error', text: err.status ? err.message : NETWORK_MESSAGE });
    } finally {
      setRevoking(false);
    }
  };

  return (
    <Dialog
      sheet
      title="שליחת קישור לוח בקרה חיצוני"
      subtitle="גישה לקריאה בלבד עבור מסך תצוגה בבניין"
      icon="tv"
      size="sm:max-w-lg"
      onClose={onClose}
      closeDisabled={busy}
      footer={
        <div className="w-full flex flex-col sm:flex-row-reverse sm:justify-start gap-gutter-sm">
          <Button type="submit" form={`${id}-form`} data-edit icon="send" loading={sending} loadingText="שולח..." disabled={revoking || !buildingId} className="w-full sm:w-auto !min-h-[44px] sm:!min-h-[40px]">
            שלח קישור לוח בקרה
          </Button>
          <button type="button" onClick={onClose} disabled={busy} className={`${btnOutline} w-full sm:w-auto !min-h-[44px] sm:!min-h-[40px]`}>
            {notice?.email ? 'סגור' : 'ביטול'}
          </button>
        </div>
      }
    >
      <form ref={formRef} id={`${id}-form`} noValidate onSubmit={send} className="flex flex-col gap-gutter-lg">
        {notice && (notice.tone === 'error' ? <Notice tone="error">{notice.text}</Notice> : (
          <div role="status" className="flex items-start gap-gutter-sm p-gutter-md rounded-md border border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46] font-label text-label-lg">
            <Icon name="check_circle" />
            <span className="flex-1 min-w-0">
              {notice.text}
              {notice.email && <> <bdi dir="ltr" className="inline-block max-w-full font-bold break-all">{notice.email}</bdi></>}
            </span>
          </div>
        ))}

        <div className="flex items-center justify-between gap-gutter-md px-gutter-md py-gutter-sm rounded-md border border-light-outline-variant bg-light-surface-container-low">
          <span className="flex items-center gap-gutter-sm min-w-0">
            <Icon name="apartment" className="shrink-0 text-light-on-surface-variant" />
            <span className="min-w-0 break-words font-label text-label-lg text-light-on-surface">
              <span className="text-light-on-surface-variant">בניין: </span>{buildingAddress}
            </span>
          </span>
          <span className="shrink-0 px-gutter-sm py-[2px] rounded-full bg-light-primary-soft text-light-on-primary-soft font-label text-label-sm">צפייה בלבד</span>
        </div>

        <div className="flex flex-col gap-gutter-xs">
          <label htmlFor={`${id}-email`} className={fieldLabel}>
            כתובת אימייל<span className="text-light-error" aria-hidden="true"> *</span>
          </label>
          <input
            id={`${id}-email`}
            type="email"
            inputMode="email"
            autoComplete="email"
            dir="ltr"
            value={email}
            onChange={(e) => { setEmail(e.target.value); setEmailError(''); }}
            placeholder="example@email.com"
            aria-required="true"
            aria-invalid={emailError ? true : undefined}
            aria-describedby={emailError ? `${id}-email-error` : undefined}
            disabled={busy}
            className={`${inputBase} text-left ${emailError ? 'border-light-error focus:border-light-error focus:ring-light-error/20' : ''}`}
          />
          {emailError && <span id={`${id}-email-error`} role="alert" className="font-label text-label-md text-light-error">{emailError}</span>}
        </div>

        <div className="flex flex-col gap-gutter-xs">
          <label htmlFor={`${id}-name`} className={fieldLabel}>שם הנמען (אופציונלי)</label>
          <input
            id={`${id}-name`}
            type="text"
            value={recipientName}
            onChange={(e) => setRecipientName(e.target.value)}
            placeholder="מסך לובי ראשי / מנהל הבניין"
            disabled={busy}
            className={inputBase}
          />
        </div>

        <div className="flex flex-col gap-gutter-xs">
          <label htmlFor={`${id}-expiration`} className={fieldLabel}>תקופת תוקף הקישור</label>
          <SearchableSelect
            id={`${id}-expiration`}
            value={expiration}
            onValueChange={setExpiration}
            searchable={false}
            disabled={busy}
            aria-label="תקופת תוקף הקישור"
            options={EXPIRATION_OPTIONS}
          />
        </div>

        <div className="flex items-start gap-gutter-sm p-gutter-md rounded-md border border-light-outline-variant bg-light-surface-container-low font-body text-body-md text-light-on-surface">
          <Icon name="info" className="shrink-0 mt-[2px] text-light-primary" />
          <p>הקישור מיועד למסכי טלוויזיה חיצוניים, אינו דורש כניסה למערכת, ומאפשר צפייה בנתוני הבניין בלבד למשך התקופה שנבחרה.</p>
        </div>

        <button
          type="button"
          data-edit
          onClick={revoke}
          disabled={busy || !buildingId}
          aria-busy={revoking || undefined}
          className="self-start inline-flex items-center gap-gutter-xs min-h-[32px] font-label text-label-md text-light-error hover:underline disabled:opacity-50"
        >
          <Icon name="link_off" />
          {revoking ? 'מבטל...' : 'ביטול כל הקישורים שנשלחו'}
        </button>
      </form>
    </Dialog>
  );
}

// Also used by ExtDashboard
export { getBuildingDataExternal };
