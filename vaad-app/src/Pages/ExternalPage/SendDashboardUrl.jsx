import { authStorage } from '../../utils/authStorage';
import { useState } from 'react';
import { Mail, Send, AlertCircle, CheckCircle } from 'lucide-react';
import SearchableSelect from '../../components/ui/SearchableSelect';
import Spinner from '../../components/ui/Spinner';
import { confirmAction } from '../../components/ui/feedback';
import { apiError } from '../../utils/apiError';
import { dashboardReadHeaders } from '../../utils/dashboardToken';
import { isValidEmail } from '../../utils/formValidation';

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


// Function to send dashboard URL via email
const sendDashboardUrl = async (buildingId, email, recipientName, expirationHours = 720) => {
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
        expirationHours: expirationHours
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

const SendDashboardUrlComponent = ({ buildingId, buildingAddress }) => {
  const [email, setEmail] = useState('');
  const [recipientName, setRecipientName] = useState('');
  const [expirationDays, setExpirationDays] = useState(30);
  const [isLoading, setIsLoading] = useState(false);
  const [isRevoking, setIsRevoking] = useState(false);
  const [status, setStatus] = useState(null); // 'success', 'error', null
  const [message, setMessage] = useState('');

  const handleSendUrl = async (e) => {
    e.preventDefault();
    
    // Validate inputs
    if (!email.trim()) {
      setStatus('error');
      setMessage('כתובת אימייל נדרשת');
      return;
    }

    if (!isValidEmail(email)) {
      setStatus('error');
      setMessage('כתובת האימייל אינה תקינה');
      return;
    }

    if (!buildingId) {
      setStatus('error');
      setMessage('לא נמצא מזהה בניין');
      return;
    }

    setIsLoading(true);
    setStatus(null);
    setMessage('');

    try {
      const result = await sendDashboardUrl(
        buildingId,
        email.trim(),
        recipientName.trim() || 'מנהל הבניין',
        expirationDays * 24 // Convert days to hours
      );

      if (result.success) {
        setStatus('success');
        setMessage('קישור לוח הבקרה נשלח בהצלחה לאימייל!');
        
        // Clear form after success
        setEmail('');
        setRecipientName('');
        
        // Clear success message after 5 seconds
        setTimeout(() => {
          setStatus(null);
          setMessage('');
        }, 5000);
      } else {
        setStatus('error');
        setMessage(result.message || 'שגיאה בשליחת האימייל');
      }
    } catch (error) {
      setStatus('error');
      setMessage(`שגיאה בשליחת האימייל: ${error.message}`);
    } finally {
      setIsLoading(false);
    }
  };

  const handleRevoke = async () => {
    const confirmed = await confirmAction({
      title: 'ביטול כל הקישורים',
      message: 'כל הקישורים שנשלחו עד עכשיו לבניין הזה יפסיקו לעבוד, גם במסכים שכבר מותקנים. כדי להפעיל אותם שוב יהיה צורך לשלוח קישור חדש.',
      confirmLabel: 'בטל את הקישורים'
    });
    if (!confirmed) return;

    setIsRevoking(true);
    setStatus(null);
    try {
      await revokeDashboardLinks(buildingId);
      setStatus('success');
      setMessage('כל הקישורים הקודמים בוטלו. אפשר לשלוח קישור חדש.');
    } catch (error) {
      setStatus('error');
      setMessage(error.message);
    } finally {
      setIsRevoking(false);
    }
  };

  const styles = {
    container: {
      backgroundColor: 'white',
      borderRadius: '0.5rem',
      boxShadow: '0 1px 3px rgba(0, 0, 0, 0.12), 0 1px 2px rgba(0, 0, 0, 0.24)',
      padding: '1.5rem',
      margin: '1rem 0'
    },
    header: {
      display: 'flex',
      alignItems: 'center',
      marginBottom: '1rem',
      paddingBottom: '1rem',
      borderBottom: '1px solid #e5e7eb'
    },
    title: {
      fontSize: '1.25rem',
      fontWeight: '700',
      margin: 0,
      color: '#3730A3'
    },
    icon: {
      width: '1.5rem',
      height: '1.5rem',
      marginLeft: '0.5rem',
      color: '#3730A3'
    },
    form: {
      display: 'flex',
      flexDirection: 'column',
      gap: '1rem'
    },
    inputGroup: {
      display: 'flex',
      flexDirection: 'column',
      gap: '0.5rem'
    },
    label: {
      fontWeight: '600',
      fontSize: '0.875rem',
      color: '#374151'
    },
    input: {
      padding: '0.75rem',
      border: '1px solid #d1d5db',
      borderRadius: '0.375rem',
      fontSize: '1rem',
      direction: 'ltr',
      textAlign: 'left'
    },
    inputRtl: {
      padding: '0.75rem',
      border: '1px solid #d1d5db',
      borderRadius: '0.375rem',
      fontSize: '1rem',
      direction: 'rtl',
      textAlign: 'right'
    },
    select: {
      padding: '0.75rem',
      border: '1px solid #d1d5db',
      borderRadius: '0.375rem',
      fontSize: '1rem',
      backgroundColor: 'white',
      cursor: 'pointer'
    },
    button: {
      padding: '0.75rem 1.5rem',
      backgroundColor: '#3730A3',
      color: 'white',
      border: 'none',
      borderRadius: '0.375rem',
      fontSize: '1rem',
      fontWeight: '600',
      cursor: 'pointer',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      gap: '0.5rem',
      transition: 'background-color 0.2s'
    },
    buttonDisabled: {
      backgroundColor: '#9ca3af',
      cursor: 'wait'
    },
    statusMessage: {
      padding: '0.75rem',
      borderRadius: '0.375rem',
      display: 'flex',
      alignItems: 'center',
      gap: '0.5rem'
    },
    successMessage: {
      backgroundColor: '#ECFDF5',
      color: '#065F46',
      border: '1px solid #86efac'
    },
    errorMessage: {
      backgroundColor: '#FFF1F2',
      color: '#BE123C',
      border: '1px solid #FDA4AF'
    },
    buildingInfo: {
      backgroundColor: '#f3f4f6',
      padding: '1rem',
      borderRadius: '0.375rem',
      marginBottom: '1rem'
    },
    buildingInfoText: {
      margin: 0,
      color: '#4b5563',
      fontSize: '0.875rem'
    },
    row: {
      gap: '1rem'
    },
    column: {
      flex: 1
    }
  };

  return (
    <div style={styles.container} dir="rtl">
      <div style={styles.header}>
        <Mail style={styles.icon} />
        <h3 style={styles.title}>שליחת קישור לוח בקרה חיצוני</h3>
      </div>

      {buildingAddress && (
        <div style={styles.buildingInfo}>
          <p style={styles.buildingInfoText}>
            <strong>בניין:</strong> {buildingAddress}
          </p>
        </div>
      )}

      <form noValidate data-native-checks style={styles.form} onSubmit={handleSendUrl}>
        <div style={styles.row}>
          <div style={{ ...styles.inputGroup, ...styles.column }}>
            <label style={styles.label}>כתובת אימייל *</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="example@email.com"
              style={styles.input}
              required
              data-required-message="שדה חובה — יש להזין כתובת אימייל"
              disabled={isLoading}
            />
          </div>
          <div style={{ ...styles.inputGroup, ...styles.column }}>
            <label style={styles.label}>שם הנמען (אופציונלי)</label>
            <input
              type="text"
              value={recipientName}
              onChange={(e) => setRecipientName(e.target.value)}
              placeholder="מנהל הבניין"
              style={styles.inputRtl}
              disabled={isLoading}
            />
          </div>
        </div>

        <div style={styles.inputGroup}>
          <label style={styles.label}>תקופת תוקף הקישור</label>
          <SearchableSelect
            value={expirationDays}
            onChange={(e) => setExpirationDays(parseInt(e.target.value))}
            disabled={isLoading}
            aria-label="תקופת תוקף הקישור"
            triggerClassName="min-h-[50px]"
          >
            <option value={1}>יום אחד</option>
            <option value={7}>שבוע</option>
            <option value={30}>חודש (ברירת מחדל)</option>
            <option value={90}>3 חודשים</option>
            <option value={365}>שנה</option>
          </SearchableSelect>
        </div>

        {/* Status Messages */}
        {status === 'success' && (
          <div style={{ ...styles.statusMessage, ...styles.successMessage }}>
            <CheckCircle size={20} />
            <span>{message}</span>
          </div>
        )}

        {status === 'error' && (
          <div style={{ ...styles.statusMessage, ...styles.errorMessage }}>
            <AlertCircle size={20} />
            <span>{message}</span>
          </div>
        )}

        <button
          type="submit"
          style={{
            ...styles.button,
            ...(isLoading ? styles.buttonDisabled : {})
          }}
          disabled={isLoading}
          aria-busy={isLoading || undefined}
        >
          {isLoading ? (
            <>
              <Spinner size="sm" tone="onPrimary" decorative />
              שולח...
            </>
          ) : (
            <>
              <Send size={20} />
              שלח קישור לוח בקרה
            </>
          )}
        </button>
      </form>

      <div style={{
        marginTop: '1rem',
        padding: '1rem',
        backgroundColor: '#fef9c3',
        borderRadius: '0.375rem',
        border: '1px solid #fde047'
      }}>
        <p style={{
          margin: 0,
          fontSize: '0.875rem',
          color: '#a16207'
        }}>
          <strong>הערה:</strong> הקישור מיועד למסכי טלוויזיה חיצוניים ולא דורש כניסה למערכת. 
          הקישור יהיה תקף למשך הזמן שנבחר ויאפשר צפייה בנתוני הבניין בלבד.
          למסך קבוע כדאי לבחור תוקף של שנה.
        </p>
      </div>

      <button
        type="button"
        data-edit
        onClick={handleRevoke}
        disabled={isRevoking || !buildingId}
        aria-busy={isRevoking || undefined}
        style={{ ...styles.button, width: '100%', marginTop: '1rem', backgroundColor: 'white', color: '#BE123C', border: '1px solid #FDA4AF' }}
      >
        {isRevoking ? 'מבטל...' : 'ביטול כל הקישורים שנשלחו'}
      </button>
    </div>
  );
};

// Export both the component and the helper function for use in ExtDashboard
export { getBuildingDataExternal };
export default SendDashboardUrlComponent;