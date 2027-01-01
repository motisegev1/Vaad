import React, { useState, useEffect } from 'react';
import { useParams } from 'react-router-dom';
import SearchableSelect from '../../components/ui/SearchableSelect';
import { Button, EmptyState, Icon, SpinnerBlock, inputBase } from '../../components/ui/kit';
import { Notice, SettingsCard } from '../Settings/SettingsCard';
import { apiError } from '../../utils/apiError';

// The server appends the note to the task description (1000 characters in the database) after a time stamp
const DESCRIPTION_LIMIT = 1000;
const NOTE_STAMP_LENGTH = 40;

const page = 'tw min-h-screen bg-light-background px-gutter-lg py-gutter-xl font-body text-light-on-surface';
const badge = 'px-gutter-sm py-[2px] rounded-full font-label text-label-md';
const NEUTRAL = 'bg-light-surface-container text-light-on-surface-variant';
const STATUS_STYLE = {
  'פתוח': 'bg-light-tertiary-container text-light-on-tertiary-container',
  'בטיפול': 'bg-light-primary-soft text-light-on-primary-soft',
  'הושלם': 'bg-light-positive-soft text-light-on-positive-soft',
};
const PRIORITY_STYLE = {
  'גבוה': 'bg-light-error-container text-light-on-error-container',
  'בינוני': 'bg-light-tertiary-container text-light-on-tertiary-container',
  'נמוך': 'bg-light-positive-soft text-light-on-positive-soft',
};

const Detail = ({ label, wide, children }) => (
  <div className={`min-w-0 flex flex-col gap-gutter-xs ${wide ? 'col-span-2' : ''}`}>
    <dt className="font-label text-label-md text-light-on-surface-variant">{label}</dt>
    <dd className="m-0 font-body text-body-md text-light-on-surface">{children}</dd>
  </div>
);

const ExternalTaskPage = () => {
  const { taskId, encryptedBuildingId } = useParams();
  const [task, setTask] = useState(null);
  const [building, setBuilding] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [locked, setLocked] = useState(false); // the building's subscription is over (402)
  const [updating, setUpdating] = useState(false);
  const [updateSuccess, setUpdateSuccess] = useState(false);
  
  // Form state
  const [formData, setFormData] = useState({
    status: '',
    taskUser: '',
    updateNote: ''
  });

  const API_URL = process.env.REACT_APP_API_URL || 'https://localhost:7204';

  // Load task data on component mount
  useEffect(() => {
    if (taskId && encryptedBuildingId) {
      loadTask();
    } else {
      setError('קישור לא תקין');
      setLoading(false);
    }
  }, [taskId, encryptedBuildingId]);

  useEffect(() => {
  },[task])

  const loadTask = async () => {
    try {
      setLoading(true);
      setError('');
      setLocked(false);

      const response = await fetch(`${API_URL}/api/ExternalTask/GetTask/${taskId}/${encryptedBuildingId}`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
        },
      });

      if (!response.ok) {
        throw await apiError(response, 'שגיאה בטעינת המשימה');
      }

      const data = await response.json();
      if (data.success) {

        setTask(data.task);
        setBuilding(data.building);
        setFormData({
          status: data.task.status || '',
          taskUser: data.task.taskUser || '',
          updateNote: ''
        });
      } else {
        setError(data.message || 'שגיאה בטעינת המשימה');
      }
    } catch (err) {
      setLocked(err.status === 402);
      setError(err.status ? err.message : 'שגיאה בחיבור לשרת');
    } finally {
      setLoading(false);
    }
  };

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: value
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    
    const taskUser = formData.taskUser.trim();
    const updateNote = formData.updateNote.trim();

    if (!formData.status && !taskUser && !updateNote) {
      setError('נדרש לפחות שדה אחד לעדכון');
      return;
    }

    if (taskUser.length > 100) {
      setError('שם האחראי: עד 100 תווים');
      return;
    }

    const noteRoom = Math.max(0, DESCRIPTION_LIMIT - NOTE_STAMP_LENGTH - (task.description || '').length);
    if (updateNote.length > noteRoom) {
      setError(noteRoom > 0
        ? `ההערה ארוכה מדי: ניתן להוסיף עד ${noteRoom} תווים`
        : 'תיאור המשימה מלא ולא ניתן להוסיף הערות. אפשר לעדכן סטטוס ואחראי.');
      return;
    }

    try {
      setUpdating(true);
      setError('');
      setUpdateSuccess(false);

      // Prepare update data - only send fields that have changed
      const updateData = {};
      
      // (never a blank status / assignee: the server would save it over the existing value)
      if (formData.status && formData.status !== task.status) {
        updateData.status = formData.status;
      }

      if (taskUser && taskUser !== task.taskUser) {
        updateData.taskUser = taskUser;
      }

      if (updateNote) {
        updateData.updateNote = updateNote;
      }

      // Check if there are actually changes to make
      if (Object.keys(updateData).length === 0) {
        setError('לא נמצאו שינויים לעדכון');
        return;
      }

      const response = await fetch(`${API_URL}/api/ExternalTask/UpdateTask/${taskId}/${encryptedBuildingId}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(updateData),
      });

      if (!response.ok) {
        throw await apiError(response, 'שגיאה בעדכון המשימה');
      }

      const data = await response.json();

      if (data.success) {
        setUpdateSuccess(true);
        setFormData(prev => ({ ...prev, updateNote: '' }));
        
        // Update task state with new values
        setTask(prev => ({
          ...prev,
          status: updateData.status || prev.status,
          taskUser: updateData.taskUser || prev.taskUser,
          // as the server appends it, so the room left for the next note is right
          description: updateNote
            ? `${prev.description || ''}\n\n[עדכון חיצוני - ${new Date().toLocaleString('he-IL', { dateStyle: 'short', timeStyle: 'short' })}]: ${updateNote}`
            : prev.description
        }));

        // Show success message and scroll to top
        window.scrollTo({ top: 0, behavior: 'smooth' });
        
        // Hide success message after 5 seconds
        setTimeout(() => setUpdateSuccess(false), 5000);
      } else {
        setError(data.message || 'שגיאה בעדכון המשימה');
      }
    } catch (err) {
      setLocked(err.status === 402);
      setError(err.status ? err.message : 'שגיאה בחיבור לשרת');
    } finally {
      setUpdating(false);
    }
  };

  const formatDate = (dateString) => {
    if (!dateString) return '';
    try {
      return new Date(dateString).toLocaleDateString('he-IL');
    } catch {
      return dateString;
    }
  };

  if (loading) {
    return (
      <div className={page} dir="rtl">
        <SpinnerBlock label="טוען פרטי משימה..." className="min-h-[60vh]" />
      </div>
    );
  }

  if (error && (!task || locked)) {
    return (
      <div className={page} dir="rtl">
        <div className="max-w-md mx-auto mt-section rounded-lg border border-light-outline-variant bg-light-surface-container-lowest">
          <EmptyState icon={locked ? 'lock' : 'error'} text={locked ? 'תוקף המנוי של הבניין פג' : 'שגיאה בטעינת המשימה'}>
            <p className="font-body text-body-md">{error}</p>
            <Button icon="refresh" onClick={loadTask}>נסה שוב</Button>
          </EmptyState>
        </div>
      </div>
    );
  }

  const labelClass = 'font-label text-label-lg text-light-on-surface';

  return (
    <div className={page} dir="rtl">
      <div className="max-w-3xl mx-auto flex flex-col gap-gutter-lg">
        <header className="flex items-center gap-gutter-md">
          <span className="w-11 h-11 shrink-0 rounded-md bg-light-primary-soft text-light-on-primary-soft flex items-center justify-center">
            <Icon name="assignment" className="text-[22px]" />
          </span>
          <div className="min-w-0">
            <h1 className="font-headline text-headline-md text-light-on-surface">עדכון משימה - ועד הבית</h1>
            <p className="flex items-center gap-gutter-xs font-body text-body-md text-light-on-surface-variant">
              <Icon name="apartment" className="text-[16px]" />
              {building?.Name || building?.Address}
            </p>
          </div>
        </header>

        {updateSuccess && (
          <div role="status" className="flex items-start gap-gutter-sm p-gutter-md rounded-md bg-light-positive-soft text-light-on-positive-soft">
            <Icon name="check_circle" className="text-[20px]" />
            <div>
              <p className="font-label text-label-lg">המשימה עודכנה בהצלחה</p>
              <p className="font-body text-body-md">השינויים נשמרו במערכת</p>
            </div>
          </div>
        )}

        {error && <Notice tone="error">{error}</Notice>}

        <SettingsCard
          title="פרטי המשימה"
          icon="task_alt"
          action={
            <div className="flex flex-wrap gap-gutter-xs">
              <span className={`${badge} ${STATUS_STYLE[task.status] || NEUTRAL}`}>{task.status}</span>
              <span className={`${badge} ${PRIORITY_STYLE[task.priority] || NEUTRAL}`}>{task.priority}</span>
            </div>
          }
        >
          <dl className="grid grid-cols-2 gap-gutter-lg">
            <Detail label="מספר משימה"><bdi className="font-mono tabular-nums">#{task.tasksID}</bdi></Detail>
            <Detail label="תאריך יעד"><bdi className="font-mono tabular-nums">{formatDate(task.date)}</bdi></Detail>
            <Detail label="תיאור המשימה" wide>
              {task.description?.split('\n').map((line, index) => (
                <p key={index} className="min-h-[1em] break-words">{line}</p>
              ))}
            </Detail>
            {task.TaskImageURL && (
              <Detail label="תמונה" wide>
                <img
                  src={task.taskImageURL}
                  alt="תמונת המשימה"
                  className="max-w-full max-h-96 rounded-md border border-light-outline-variant"
                  onError={(e) => {
                    e.target.style.display = 'none';
                  }}
                />
              </Detail>
            )}
          </dl>
        </SettingsCard>

        <SettingsCard title="עדכון המשימה" icon="edit" description="ניתן לעדכן את סטטוס המשימה, האחראי ולהוסיף הערות">
          <form onSubmit={handleSubmit} noValidate className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-lg">
            <div className="flex flex-col gap-gutter-xs">
              <label htmlFor="status" className={labelClass}>סטטוס משימה</label>
              <SearchableSelect
                id="status"
                name="status"
                value={formData.status}
                onChange={handleInputChange}
                disabled={updating}
                triggerClassName="min-h-[44px]"
              >
                <option value="פתוח">פתוח</option>
                <option value="בטיפול">בטיפול</option>
                <option value="הושלם">הושלם</option>
              </SearchableSelect>
            </div>

            <div className="flex flex-col gap-gutter-xs">
              <label htmlFor="taskUser" className={labelClass}>אחראי לביצוע</label>
              <input
                type="text"
                id="taskUser"
                name="taskUser"
                value={formData.taskUser}
                onChange={handleInputChange}
                placeholder="שם האחראי לביצוע המשימה"
                className={`${inputBase} min-h-[44px]`}
                disabled={updating}
              />
            </div>

            <div className="sm:col-span-2 flex flex-col gap-gutter-xs">
              <label htmlFor="updateNote" className={labelClass}>הערות עדכון</label>
              <textarea
                id="updateNote"
                name="updateNote"
                value={formData.updateNote}
                onChange={handleInputChange}
                placeholder="הוסף הערות על העדכון (אופציונלי)"
                rows="4"
                className={`${inputBase} resize-y`}
                disabled={updating}
              />
              <span className="font-label text-label-md text-light-on-surface-variant">ההערות יתווספו לתיאור המשימה עם חותמת זמן</span>
            </div>

            <div className="sm:col-span-2 flex flex-col-reverse sm:flex-row sm:justify-end gap-gutter-sm">
              <Button variant="outline" icon="refresh" className="w-full sm:w-auto" onClick={loadTask} disabled={updating}>רענן נתונים</Button>
              <Button type="submit" icon="save" className="w-full sm:w-auto" loading={updating} loadingText="מעדכן משימה...">עדכן משימה</Button>
            </div>
          </form>
        </SettingsCard>

        <footer className="text-center font-body text-body-md text-light-on-surface-variant">
          <p>מערכת ניהול ועד בית - עדכון חיצוני</p>
          <p>דף זה מאפשר עדכון מוגבל של המשימה ללא צורך בהרשמה למערכת</p>
        </footer>
      </div>
    </div>
  );
};

export default ExternalTaskPage;