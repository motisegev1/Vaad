import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import SearchableSelect from '../../components/ui/SearchableSelect';
import { Icon, Dialog, ToggleRow, Spinner, KpiCard, EmptyState, btnPrimary, btnOutline, btnDanger, iconButton, inputBase, menuItem } from '../../components/ui/kit';
import {
  getListUsers,
  getUsersWithCustomColumns,
  getUserDeletionOptions,
  executeUserDeletionAction,
  removeUserFromApartment,
  removeManagerRole,
  updateVaadMonthlyForBuilding
} from '../../Fetch/fetchUser';
import { getRelatedTablesSchema } from '../../Fetch/fetchTableSchema';
import UserForm from './UserForm';
import ExcelUpload from './ExcelUpload';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const getRoleList = (user) => {
  const roles = [];
  if (user.IsManager === 'כן') roles.push('מנהל');
  if (user.IsVaad === 'כן') roles.push('חבר ועד');
  if (user.IsTenant === 'כן') roles.push('דייר');
  return roles;
};

const formatMoney = (value) => `₪${(parseFloat(value) || 0).toLocaleString('he-IL', { maximumFractionDigits: 2 })}`;

const RelationshipPill = ({ type }) => (
  <span className={`inline-flex px-gutter-sm py-[2px] rounded-full font-label text-label-sm whitespace-nowrap ${
    type === 'בעלים'
      ? 'bg-light-surface-container text-light-secondary'
      : 'bg-light-surface-container-low border border-light-outline-variant text-light-on-surface-variant'
  }`}>
    {type === 'בעלים' ? 'בעלים' : type || 'לא צוין'}
  </span>
);

const RolePills = ({ user }) => {
  const roles = getRoleList(user).filter(r => r !== 'דייר');
  if (roles.length === 0) return <span className="font-label text-label-sm text-light-on-surface-variant">דייר</span>;
  return (
    <span className="inline-flex flex-wrap gap-gutter-xs">
      {roles.map(role => (
        <span key={role} className="inline-flex items-center gap-[2px] px-gutter-sm py-[2px] rounded-full bg-light-surface-container text-light-primary font-label text-label-sm whitespace-nowrap">
          <Icon name={role === 'מנהל' ? 'admin_panel_settings' : 'shield_person'} className="text-[14px]" />
          {role}
        </span>
      ))}
    </span>
  );
};

// Portal-login ID status: never shows digits — the server stores only a hash.
const IdStatus = ({ hasId, compact = false }) => (
  <span
    className={`inline-flex items-center gap-[2px] font-label text-label-sm whitespace-nowrap ${hasId ? 'text-light-primary' : 'text-light-on-surface-variant'}`}
    title={hasId ? 'תעודת זהות שמורה מוצפנת — הדייר יכול להיכנס לפורטל' : 'לא הוזנה תעודת זהות — הדייר לא יוכל להיכנס לפורטל'}
  >
    <Icon name={hasId ? 'lock' : 'lock_open'} className="text-[14px]" />
    {hasId ? (compact ? 'ת.ז. מוצפנת' : 'מוצפנת') : (compact ? 'ללא ת.ז.' : 'לא הוזנה')}
  </span>
);

const DetailRow = ({ icon, label, value, mono = false, dir }) => (
  <div className="flex items-center justify-between gap-gutter-md py-gutter-sm border-b border-light-outline-variant last:border-b-0">
    <span className="flex items-center gap-gutter-sm text-light-on-surface-variant font-label text-label-md">
      <Icon name={icon} className="text-[16px]" />
      {label}
    </span>
    <span className={`text-light-on-surface text-left ${mono ? 'font-mono text-mono-md tabular-nums' : 'font-label text-label-lg'}`} dir={dir}>{value}</span>
  </div>
);

const DetailSection = ({ title, children }) => (
  <section className="flex flex-col">
    <h4 className="font-label text-label-md text-light-on-surface-variant mb-gutter-xs">{title}</h4>
    <div className="px-gutter-md rounded-md border border-light-outline-variant bg-light-surface-container-lowest">{children}</div>
  </section>
);

// User Details Modal Component
const UserDetailsModal = ({ isOpen, onClose, user, onEdit }) => {
  if (!isOpen || !user) return null;

  const roles = getRoleList(user);

  return (
    <Dialog
      title={user.FullName || 'פרטי דייר'}
      subtitle={`דירה ${user.ApartmentNumber || '-'} · ${roles.length ? roles.join(', ') : 'לא מוגדר'}`}
      icon="person"
      onClose={onClose}
      size="sm:max-w-lg"
      footer={(
        <>
          <button type="button" onClick={onClose} className={btnOutline}>סגור</button>
          {onEdit && (
            <button type="button" onClick={() => { onClose(); onEdit(user); }} className={btnPrimary}>
              <Icon name="edit" />
              עריכת דייר
            </button>
          )}
        </>
      )}
    >
      <div className="flex flex-col gap-gutter-lg">
        <DetailSection title="פרטי התקשרות">
          <DetailRow icon="call" label="טלפון" value={user.Phone || 'לא צוין'} mono dir="ltr" />
          <DetailRow icon="mail" label='דוא"ל' value={user.Email || 'לא צוין'} dir="ltr" />
          <DetailRow icon="badge" label="ת.ז. לכניסה לפורטל" value={<IdStatus hasId={user.HasNationalId} />} />
        </DetailSection>

        <DetailSection title="פרטי הדירה">
          <DetailRow icon="door_front" label="מספר דירה" value={user.ApartmentNumber || 'לא צוין'} mono />
          <DetailRow icon="stairs" label="קומה" value={user.FloorNumber || 'לא צוין'} mono />
          <DetailRow icon="key" label="סוג קשר" value={<RelationshipPill type={user.RelationshipType} />} />
          <DetailRow icon="payments" label="דמי ועד חודשיים" value={formatMoney(user.VaadMonthly)} mono dir="ltr" />
          {user.ParkingNumber && <DetailRow icon="local_parking" label="חניות" value={user.ParkingNumber} mono />}
          {user.ChargingStation !== undefined && user.ChargingStation !== null && (
            <DetailRow icon="ev_station" label="עמדת טעינה" value={user.ChargingStation ? 'כן' : 'לא'} />
          )}
        </DetailSection>

        {user.RelationshipType === 'שוכר' && (user.OwnerName || user.OwnerPhone) && (
          <DetailSection title="פרטי בעלים">
            {user.OwnerName && <DetailRow icon="person" label="שם בעלים" value={user.OwnerName} />}
            {user.OwnerPhone && <DetailRow icon="call" label="טלפון בעלים" value={user.OwnerPhone} mono dir="ltr" />}
          </DetailSection>
        )}

        <DetailSection title="מידע מערכת">
          <DetailRow icon="tag" label="מזהה משתמש" value={user.UserID || 'לא צוין'} mono />
          <DetailRow icon="home" label="מזהה דירה" value={user.ApartmentID || 'לא צוין'} mono />
          <DetailRow icon="location_city" label="עיר" value={user.City || 'לא צוין'} />
        </DetailSection>
      </div>
    </Dialog>
  );
};

const SEVERITY_STYLE = {
  low: { icon: 'check_circle', box: 'border-light-outline-variant hover:bg-light-surface-container-low', iconColor: 'text-light-primary' },
  medium: { icon: 'info', box: 'border-light-outline-variant hover:bg-light-surface-container-low', iconColor: 'text-light-tertiary' },
  high: { icon: 'warning', box: 'border-light-error/40 hover:bg-light-error-container/40', iconColor: 'text-light-error' },
  critical: { icon: 'delete_forever', box: 'border-light-error hover:bg-light-error-container/60', iconColor: 'text-light-error' }
};

// Enhanced Smart Deletion Modal
const SmartDeletionModal = ({ isOpen, onClose, user, buildingId, apartmentId, onSuccess }) => {
  const [deletionOptions, setDeletionOptions] = useState([]);
  const [selectedAction, setSelectedAction] = useState(null);
  const [loading, setLoading] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const [showConfirmation, setShowConfirmation] = useState(false);

  useEffect(() => {
    if (isOpen && user) {
      loadDeletionOptions();
    }
  }, [isOpen, user, buildingId, apartmentId]);

  const loadDeletionOptions = async () => {
    try {
      setLoading(true);
      const options = await getUserDeletionOptions(user, buildingId, apartmentId);
      setDeletionOptions(options.options || []);
    } catch (error) {
      console.error('Error loading deletion options:', error);
      alert('שגיאה בטעינת אפשרויות המחיקה: ' + error.message);
    } finally {
      setLoading(false);
    }
  };

  const handleActionSelect = (action) => {
    setSelectedAction(action);

    // Show confirmation for high-severity actions
    if (action.severity === 'critical' || action.severity === 'high') {
      setShowConfirmation(true);
      setConfirmText('');
    } else {
      executeAction(action);
    }
  };

  const executeAction = async (action) => {
    try {
      setLoading(true);

      const result = await executeUserDeletionAction(
        action.action,
        user.UserID,
        buildingId,
        apartmentId
      );

      onSuccess?.(result, action);
      onClose?.();

    } catch (error) {
      console.error('Error executing deletion action:', error);
      alert('שגיאה בביצוע הפעולה: ' + error.message);
    } finally {
      setLoading(false);
      setShowConfirmation(false);
    }
  };

  if (!isOpen) return null;

  if (showConfirmation) {
    const critical = selectedAction?.severity === 'critical';
    return (
      <Dialog
        title="אישור פעולה"
        icon="warning"
        iconTone="error"
        onClose={onClose}
        closeDisabled={loading}
        footer={(
          <>
            <button
              type="button"
              onClick={() => {
                setShowConfirmation(false);
                setConfirmText('');
              }}
              className={btnOutline}
              disabled={loading}
            >
              ביטול
            </button>
            <button
              type="button"
              onClick={() => executeAction(selectedAction)}
              disabled={loading || (critical && confirmText !== 'מחק')}
              className={btnDanger}
            >
              {loading ? <Spinner className="w-4 h-4 border-2 border-light-on-error" /> : <Icon name="check" />}
              {loading ? 'מבצע...' : 'אישור'}
            </button>
          </>
        )}
      >
        <div className="flex flex-col gap-gutter-md">
          <p className="font-body text-body-lg text-light-on-surface">
            האם אתה בטוח שברצונך לבצע: <strong>{selectedAction?.label}</strong>?
          </p>
          {selectedAction?.description && (
            <p className="font-body text-body-md text-light-on-surface-variant">{selectedAction.description}</p>
          )}
          {critical && (
            <div className="flex flex-col gap-gutter-xs">
              <label htmlFor="confirm-delete-text" className="font-label text-label-lg text-light-on-surface">הקלד "מחק" לאישור:</label>
              <input
                id="confirm-delete-text"
                type="text"
                value={confirmText}
                onChange={(e) => setConfirmText(e.target.value)}
                placeholder="מחק"
                className={inputBase}
              />
            </div>
          )}
        </div>
      </Dialog>
    );
  }

  return (
    <Dialog
      title={`הסרת משתמש: ${user?.FullName || ''}`}
      subtitle="בחר את סוג ההסרה המתאים"
      icon="person_remove"
      iconTone="error"
      onClose={onClose}
      closeDisabled={loading}
      size="sm:max-w-lg"
      footer={(
        <button type="button" onClick={onClose} className={btnOutline} disabled={loading}>ביטול</button>
      )}
    >
      {loading && deletionOptions.length === 0 ? (
        <div role="status" className="flex flex-col items-center gap-gutter-sm py-gutter-xl text-light-on-surface-variant">
          <Spinner />
          <p className="font-label text-label-lg">טוען אפשרויות...</p>
        </div>
      ) : (
        <div className="flex flex-col gap-gutter-sm">
          {deletionOptions.map((option, index) => {
            const tone = SEVERITY_STYLE[option.severity] || SEVERITY_STYLE.medium;
            return (
              <button
                key={index}
                type="button"
                onClick={() => handleActionSelect(option)}
                disabled={option.disabled || loading}
                className={`w-full text-right p-gutter-md rounded-md border bg-light-surface-container-lowest flex items-start gap-gutter-sm transition-colors duration-state-change disabled:opacity-50 disabled:cursor-not-allowed ${tone.box}`}
              >
                <Icon name={tone.icon} className={`text-[20px] mt-[2px] ${tone.iconColor}`} />
                <span className="flex flex-col gap-[2px] min-w-0">
                  <span className="font-label text-label-lg text-light-on-surface">{option.label}</span>
                  {option.description && <span className="font-body text-body-md text-light-on-surface-variant">{option.description}</span>}
                </span>
              </button>
            );
          })}
          {deletionOptions.length === 0 && <EmptyState icon="info" text="אין אפשרויות הסרה זמינות" />}
        </div>
      )}
    </Dialog>
  );
};

// Row actions: edit + "more" sheet (remove from apartment / remove management / removal options)
const ActionMenu = ({ user, buildingId, apartmentId, onEdit, onDelete, loading, compact = false }) => {
  const [isOpen, setIsOpen] = useState(false);

  // Quick actions for common operations
  const handleQuickRemoveFromApartment = async () => {
    try {
      await removeUserFromApartment(user.UserID, buildingId, apartmentId);
      alert('המשתמש הוסר מהדירה בהצלחה');
      window.dispatchEvent(new Event('userDataChanged'));
    } catch (error) {
      alert(`שגיאה: ${error.message}`);
    }
  };

  const handleQuickRemoveManagerRole = async () => {
    try {
      await removeManagerRole(user.UserID, buildingId);
      alert('הרשאות הניהול הוסרו בהצלחה');
      window.dispatchEvent(new Event('userDataChanged'));
    } catch (error) {
      alert(`שגיאה: ${error.message}`);
    }
  };

  const isManager = user.IsManager === 'כן';
  const actions = [
    { label: 'עריכת דייר', icon: 'edit', onClick: () => onEdit(user), disabled: loading }
  ];

  // Add context-specific quick actions
  if (apartmentId) {
    actions.push({ label: 'הסר מהדירה', icon: 'person_remove', onClick: handleQuickRemoveFromApartment, disabled: loading });
  }

  if (isManager) {
    actions.push({ label: 'הסר הרשאות ניהול', icon: 'remove_moderator', onClick: handleQuickRemoveManagerRole, disabled: loading });
  }

  // Add smart deletion option
  actions.push({ label: 'אפשרויות הסרה', icon: 'delete', onClick: () => onDelete(user), disabled: loading, isDanger: true });

  const handleActionClick = (action) => {
    if (!action.disabled) {
      action.onClick();
      setIsOpen(false);
    }
  };

  return (
    <>
      <div className="flex items-center gap-gutter-xs">
        {!compact && (
          <button type="button" className={iconButton} onClick={() => onEdit(user)} disabled={loading} aria-label="ערוך דייר" title="עריכה">
            <Icon name="edit" />
          </button>
        )}
        <button type="button" className={iconButton} onClick={() => setIsOpen(true)} disabled={loading} aria-label="פתח תפריט פעולות" title="פעולות נוספות">
          <Icon name="more_vert" />
        </button>
      </div>

      {isOpen && (
        <Dialog title={user.FullName || 'פעולות'} subtitle={`דירה ${user.ApartmentNumber || '-'}`} icon="manage_accounts" onClose={() => setIsOpen(false)}>
          <div className="flex flex-col gap-gutter-xs">
            {actions.map((action, index) => (
              <button
                key={index}
                type="button"
                onClick={() => handleActionClick(action)}
                disabled={action.disabled}
                className={`${menuItem} py-gutter-md ${action.isDanger ? '!text-light-error hover:!bg-light-error-container' : ''}`}
              >
                <Icon name={action.icon} className={action.isDanger ? 'text-light-error' : 'text-light-primary'} />
                {action.label}
              </button>
            ))}
          </div>
        </Dialog>
      )}
    </>
  );
};

// Mobile resident card (vaad_15)
const UserCard = ({ user, buildingId, onOpen, onEdit, onDelete }) => (
  <article className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant flex items-stretch">
    <button
      type="button"
      onClick={() => onOpen(user)}
      className="flex-1 min-w-0 text-right p-gutter-md flex flex-col gap-gutter-xs active:bg-light-surface-container-low rounded-r-md"
      aria-label={`פרטי ${user.FullName || 'דייר'}`}
    >
      <div className="flex items-center justify-between gap-gutter-sm w-full">
        <span className="font-label text-label-lg text-light-on-surface truncate">
          דירה {user.ApartmentNumber || '-'} • {user.FullName}
        </span>
        <span className="font-mono text-mono-md text-light-on-surface tabular-nums shrink-0" dir="ltr">{formatMoney(user.VaadMonthly)}</span>
      </div>
      <div className="flex items-center justify-between gap-gutter-sm w-full text-light-on-surface-variant">
        <span className="font-mono text-label-sm tabular-nums" dir="ltr">{user.Phone || '-'}</span>
        <span className="flex items-center gap-gutter-xs font-label text-label-sm">
          {user.RelationshipType || 'לא צוין'}
          <span aria-hidden="true">•</span>
          <IdStatus hasId={user.HasNationalId} compact />
        </span>
      </div>
      {(user.IsManager === 'כן' || user.IsVaad === 'כן') && <RolePills user={user} />}
    </button>
    <div className="flex items-center px-gutter-sm border-r border-light-outline-variant">
      <ActionMenu
        user={user}
        buildingId={buildingId}
        apartmentId={user.ApartmentID}
        onEdit={onEdit}
        onDelete={onDelete}
        loading={false}
        compact
      />
    </div>
  </article>
);

// Related Tables Modal Component
const RelatedTablesModal = ({ isOpen, onClose, onAddColumn, customColumns = [] }) => {
  const [relatedTables, setRelatedTables] = React.useState([]);
  const [loading, setLoading] = React.useState(true);
  const [expandedTable, setExpandedTable] = React.useState(null);
  const [error, setError] = React.useState(null);

  React.useEffect(() => {
    if (isOpen) {
      loadRelatedTables();
      setExpandedTable(null); // Reset expanded state when modal opens
    }
  }, [isOpen]);

  const loadRelatedTables = async () => {
    try {
      setLoading(true);
      setError(null);
      const response = await getRelatedTablesSchema('Users');
      setRelatedTables(response.tables || []);
    } catch (err) {
      console.error('Error loading related tables:', err);
      if (err.message.includes('401')) {
        setError('שגיאת הרשאה. אנא וודא שה-Backend API פועל ושאתה מחובר למערכת.');
      } else if (err.message.includes('Failed to fetch')) {
        setError('לא ניתן להתחבר ל-API. אנא וודא שה-Backend פועל על https://localhost:7204');
      } else {
        setError('שגיאה בטעינת הטבלאות. אנא נסה שנית.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleAddColumn = (tableName, column) => {
    onAddColumn(tableName, column);
    // Don't close the modal - let user close it manually with the סגור button
  };

  const toggleTable = (index) => {
    setExpandedTable(expandedTable === index ? null : index);
  };

  if (!isOpen) return null;

  return (
    <Dialog
      title="הוסף עמודות מטבלאות קשורות"
      subtitle="בחר עמודות מטבלאות שקשורות למשתמשים"
      icon="database"
      onClose={onClose}
      size="sm:max-w-xl"
      footer={<button type="button" onClick={onClose} className={btnPrimary}>סגור</button>}
    >
      {loading ? (
        <div role="status" className="flex flex-col items-center gap-gutter-sm py-gutter-xl text-light-on-surface-variant">
          <Spinner />
          <p className="font-label text-label-lg">טוען טבלאות...</p>
        </div>
      ) : error ? (
        <EmptyState icon="error" text={error}>
          <button type="button" onClick={loadRelatedTables} className={btnOutline}>
            <Icon name="refresh" />
            נסה שנית
          </button>
        </EmptyState>
      ) : relatedTables.length === 0 ? (
        <EmptyState icon="database" text="לא נמצאו טבלאות קשורות" />
      ) : (
        <div className="flex flex-col gap-gutter-sm">
          {relatedTables.map((table, index) => {
            const isExpanded = expandedTable === index;
            return (
              <div key={index} className="rounded-md border border-light-outline-variant overflow-hidden">
                <button
                  type="button"
                  onClick={() => toggleTable(index)}
                  aria-expanded={isExpanded}
                  className="w-full flex items-center gap-gutter-sm px-gutter-md py-gutter-sm text-right bg-light-surface-container-low hover:bg-light-surface-container"
                >
                  <Icon name="table" className="text-light-primary" />
                  <span className="flex-1 font-label text-label-lg text-light-on-surface">{table.displayName}</span>
                  <span className="px-gutter-sm py-[2px] rounded-full bg-light-surface-container-lowest border border-light-outline-variant font-label text-label-sm text-light-on-surface-variant">{table.relationshipType}</span>
                  <Icon name={isExpanded ? 'expand_less' : 'expand_more'} />
                </button>
                {isExpanded && (
                  <div className="divide-y divide-light-outline-variant">
                    {(table.columns || []).map((column, colIndex) => {
                      const columnKey = `${table.tableName.toLowerCase()}_${column.name.toLowerCase()}`;
                      const isAdded = customColumns.some(col => col.key === columnKey);

                      return (
                        <div key={colIndex} className="flex items-center justify-between gap-gutter-sm px-gutter-md py-gutter-sm">
                          <span className="flex flex-col min-w-0">
                            <span className="font-label text-label-lg text-light-on-surface">{column.displayName}</span>
                            <span className="font-mono text-label-sm text-light-on-surface-variant">{column.type}</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => handleAddColumn(table.tableName, column)}
                            className={iconButton}
                            title={isAdded ? 'העמודה כבר נוספה' : `הוסף ${column.displayName}`}
                            aria-label={isAdded ? 'העמודה כבר נוספה' : `הוסף ${column.displayName}`}
                            disabled={isAdded}
                          >
                            <Icon name={isAdded ? 'check' : 'add'} />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </Dialog>
  );
};

const COLUMN_ICONS = {
  name: 'person',
  phone: 'call',
  floor: 'stairs',
  apartment: 'door_front',
  relationshipType: 'key',
  monthlyAmount: 'payments',
  permissions: 'shield_person',
  actions: 'more_horiz'
};

// Column Settings Modal Component
const ColumnSettingsModal = ({ isOpen, onClose, visibleColumns, toggleColumn, resetColumns, isDragEnabled, toggleDragEnabled, onOpenRelatedTables, customColumns, onRemoveCustomColumn }) => {
  if (!isOpen) return null;

  const columnOptions = [
    { key: 'name', label: 'שם' },
    { key: 'phone', label: 'טלפון' },
    { key: 'floor', label: 'קומה' },
    { key: 'apartment', label: 'דירה' },
    { key: 'relationshipType', label: 'סוג קשר' },
    { key: 'monthlyAmount', label: 'סכום חודשי' },
    { key: 'permissions', label: 'הרשאות משתמש' },
    { key: 'actions', label: 'פעולות' }
  ];

  return (
    <Dialog
      title="הגדרות עמודות"
      subtitle="בחר אילו עמודות להציג בטבלה"
      icon="view_column"
      onClose={onClose}
      footer={(
        <>
          <button type="button" onClick={resetColumns} className={btnOutline} title="איפוס להגדרות ברירת המחדל">
            <Icon name="restart_alt" />
            איפוס
          </button>
          <button type="button" onClick={onClose} className={btnPrimary}>
            <Icon name="check" />
            סגור
          </button>
        </>
      )}
    >
      <div className="flex flex-col gap-gutter-md">
        <ToggleRow
          checked={isDragEnabled}
          onChange={toggleDragEnabled}
          icon="drag_indicator"
          label="שינוי סדר עמודות"
          hint={isDragEnabled ? 'מאופשר — גרור כותרות עמודות לשינוי הסדר' : 'כבוי'}
        />

        <button
          type="button"
          onClick={onOpenRelatedTables}
          className="w-full flex items-center gap-gutter-sm px-gutter-md py-gutter-sm rounded-md border border-dashed border-light-primary/50 text-light-primary font-label text-label-lg hover:bg-light-surface-container-low"
          title="הוסף עמודות מטבלאות קשורות"
        >
          <Icon name="database" />
          <span className="flex-1 text-right">הוסף עמודות מטבלאות קשורות</span>
          <Icon name="add" />
        </button>

        {customColumns && customColumns.length > 0 && (
          <div className="flex flex-col gap-gutter-xs">
            <h4 className="font-label text-label-md text-light-on-surface-variant">עמודות מותאמות אישית</h4>
            {customColumns.map(col => (
              <div key={col.key} className="flex items-center gap-gutter-sm px-gutter-md py-gutter-sm rounded-md bg-light-surface-container-low">
                <Icon name="database" className="text-light-on-surface-variant" />
                <span className="flex-1 min-w-0 flex flex-col">
                  <span className="font-label text-label-lg text-light-on-surface">{col.label}</span>
                  <span className="font-label text-label-sm text-light-on-surface-variant">מ{col.tableName}</span>
                </span>
                <button
                  type="button"
                  onClick={() => onRemoveCustomColumn(col.key)}
                  className={iconButton}
                  title="הסר עמודה מותאמת אישית"
                  aria-label={`הסר עמודה ${col.label}`}
                >
                  <Icon name="close" />
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="flex flex-col gap-gutter-xs">
          {columnOptions.map(({ key, label }) => (
            <ToggleRow
              key={key}
              checked={!!visibleColumns[key]}
              onChange={() => toggleColumn(key)}
              icon={COLUMN_ICONS[key]}
              label={label}
            />
          ))}
        </div>
      </div>
    </Dialog>
  );
};

// Summary Modal Component
const SummaryModal = ({ isOpen, columnLabel, data, onClose }) => {
  if (!isOpen) return null;

  const totalOccurrences = data.reduce((sum, item) => sum + item.count, 0);

  return (
    <Dialog
      title={`סיכום מופעים — ${columnLabel}`}
      icon="bar_chart"
      onClose={onClose}
      size="sm:max-w-lg"
      footer={<button type="button" onClick={onClose} className={btnPrimary}>סגור</button>}
    >
      <div className="flex flex-col gap-gutter-md">
        <div className="grid grid-cols-2 gap-gutter-sm">
          <div className="p-gutter-md rounded-md bg-light-surface-container-low flex flex-col gap-[2px]">
            <span className="font-label text-label-sm text-light-on-surface-variant">סה"כ רשומות</span>
            <span className="font-headline text-title-lg text-light-on-surface tabular-nums">{totalOccurrences}</span>
          </div>
          <div className="p-gutter-md rounded-md bg-light-surface-container-low flex flex-col gap-[2px]">
            <span className="font-label text-label-sm text-light-on-surface-variant">ערכים ייחודיים</span>
            <span className="font-headline text-title-lg text-light-on-surface tabular-nums">{data.length}</span>
          </div>
        </div>

        <div className="rounded-md border border-light-outline-variant overflow-hidden">
          <table className="w-full text-right border-collapse">
            <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
              <tr>
                {['#', 'ערך', 'מופעים', 'אחוז'].map(h => (
                  <th key={h} className="px-gutter-md py-gutter-sm font-label text-label-md text-light-on-surface-variant">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant">
              {data.map((item, index) => {
                const pct = totalOccurrences ? (item.count / totalOccurrences) * 100 : 0;
                return (
                  <tr key={index}>
                    <td className="px-gutter-md py-gutter-sm font-mono text-label-md text-light-on-surface-variant tabular-nums">{index + 1}</td>
                    <td className="px-gutter-md py-gutter-sm font-label text-label-lg text-light-on-surface">{item.value}</td>
                    <td className="px-gutter-md py-gutter-sm font-mono text-mono-md text-light-on-surface tabular-nums">{item.count}</td>
                    <td className="px-gutter-md py-gutter-sm">
                      <div className="flex items-center gap-gutter-sm">
                        <span className="h-1.5 w-16 rounded-full bg-light-surface-container overflow-hidden">
                          <span className="block h-full bg-light-primary" style={{ width: `${pct}%` }} />
                        </span>
                        <span className="font-mono text-label-sm text-light-on-surface-variant tabular-nums">{pct.toFixed(1)}%</span>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </Dialog>
  );
};

// Sort Menu Component
const SortMenu = ({ isOpen, columnKey, columnLabel, sortKey, position, onClose, onSort, onAddSecondarySort, onClearSort, sortLevels, columnSum, isNumericColumn, onShowSummary }) => {
  if (!isOpen) return null;

  // Find if this column is in the sort levels and at what position
  const currentSortIndex = sortLevels.findIndex(s => s.column === sortKey);
  const isCurrentColumn = currentSortIndex !== -1;
  const currentDirection = isCurrentColumn ? sortLevels[currentSortIndex].direction : null;
  const left = Math.max(8, Math.min(position.x, window.innerWidth - 264));

  const option = ({ active, icon, label, onClick, badge }) => (
    <button
      type="button"
      onClick={onClick}
      className={`w-full flex items-center gap-gutter-sm px-gutter-md py-gutter-sm rounded font-label text-label-lg text-right transition-colors duration-state-change ${
        active ? 'bg-light-surface-container text-light-primary' : 'text-light-on-surface hover:bg-light-surface-container-low'
      }`}
    >
      <Icon name={icon} />
      <span className="flex-1">{label}</span>
      {badge}
      {active && !badge && <Icon name="check" className="text-light-primary" />}
    </button>
  );

  const divider = <div className="my-gutter-xs border-t border-light-outline-variant" />;

  return createPortal(
    <>
      <div className="fixed inset-0 z-[999]" onClick={onClose} />
      <div
        className="tw fixed z-[1000] w-64 p-gutter-xs rounded-md border border-light-outline-variant bg-light-surface-container-lowest shadow-lg font-body"
        dir="rtl"
        style={{ top: `${position.y + 4}px`, left: `${left}px` }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-gutter-sm px-gutter-sm py-gutter-xs mb-gutter-xs border-b border-light-outline-variant">
          <span className="font-label text-label-md text-light-on-surface-variant">מיון: {columnLabel}</span>
          <button type="button" onClick={onClose} aria-label="סגור" className="w-7 h-7 rounded text-light-on-surface-variant hover:bg-light-surface-container-low inline-flex items-center justify-center">
            <Icon name="close" className="text-[16px]" />
          </button>
        </div>
        {option({ active: isCurrentColumn && currentDirection === 'asc' && currentSortIndex === 0, icon: 'arrow_upward', label: 'מיון עולה (א-ת)', onClick: () => onSort('asc', false) })}
        {option({ active: isCurrentColumn && currentDirection === 'desc' && currentSortIndex === 0, icon: 'arrow_downward', label: 'מיון יורד (ת-א)', onClick: () => onSort('desc', false) })}
        {divider}
        {option({
          active: isCurrentColumn && currentDirection === 'asc' && currentSortIndex > 0,
          icon: 'arrow_upward',
          label: 'הוסף מיון משני עולה',
          onClick: () => onAddSecondarySort('asc'),
          badge: isCurrentColumn && currentDirection === 'asc' && currentSortIndex > 0
            ? <span className="w-5 h-5 rounded-full bg-light-primary text-light-on-primary font-mono text-[11px] inline-flex items-center justify-center">{currentSortIndex + 1}</span>
            : null
        })}
        {option({
          active: isCurrentColumn && currentDirection === 'desc' && currentSortIndex > 0,
          icon: 'arrow_downward',
          label: 'הוסף מיון משני יורד',
          onClick: () => onAddSecondarySort('desc'),
          badge: isCurrentColumn && currentDirection === 'desc' && currentSortIndex > 0
            ? <span className="w-5 h-5 rounded-full bg-light-primary text-light-on-primary font-mono text-[11px] inline-flex items-center justify-center">{currentSortIndex + 1}</span>
            : null
        })}
        {sortLevels.length > 0 && (
          <>
            {divider}
            {option({ active: false, icon: 'clear_all', label: 'נקה את כל המיונים', onClick: onClearSort })}
          </>
        )}
        {divider}
        {option({ active: false, icon: 'bar_chart', label: 'סיכום מופעים', onClick: () => { onShowSummary(); onClose(); } })}
        {isNumericColumn && columnSum !== null && (
          <>
            {divider}
            <div className="flex items-center justify-between px-gutter-md py-gutter-sm">
              <span className="font-label text-label-md text-light-on-surface-variant">סה"כ:</span>
              <span className="font-mono text-mono-md text-light-on-surface tabular-nums" dir="ltr">
                {sortKey === 'monthlyAmount' ? `₪${columnSum.toLocaleString()}` : columnSum.toLocaleString()}
              </span>
            </div>
          </>
        )}
      </div>
    </>,
    document.body
  );
};

const Users = () => {
  const [residents, setResidents] = useState([]);
  const [filteredResidents, setFilteredResidents] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedApartment, setSelectedApartment] = useState('');
  const [relationFilter, setRelationFilter] = useState('all'); // all | owners | renters
  const [currentPage, setCurrentPage] = useState(1);
  const [residentsPerPage, setResidentsPerPage] = useState(10);
  const [showForm, setShowForm] = useState(false);
  const [editingUser, setEditingUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [showFileUpload, setShowFileUpload] = useState(false);
  const [showDropdown, setShowDropdown] = useState(false);
  const [isExporting, setIsExporting] = useState(false);

  // Column visibility state
  const [visibleColumns, setVisibleColumns] = useState(() => {
    const saved = localStorage.getItem('usersTable_visibleColumns');
    return saved ? JSON.parse(saved) : {
      name: true,
      phone: true,
      floor: true,
      apartment: true,
      relationshipType: true,
      monthlyAmount: true,
      permissions: true,
      actions: true
    };
  });

  // Column order state - for drag and drop reordering
  const [columnOrder, setColumnOrder] = useState(() => {
    const saved = localStorage.getItem('usersTable_columnOrder');
    return saved ? JSON.parse(saved) : ['name', 'phone', 'floor', 'apartment', 'relationshipType', 'monthlyAmount', 'permissions', 'actions'];
  });

  const [draggedColumn, setDraggedColumn] = useState(null);
  const [showColumnSettings, setShowColumnSettings] = useState(false);
  const [showRelatedTablesModal, setShowRelatedTablesModal] = useState(false);

  // Custom columns from related tables
  const [customColumns, setCustomColumns] = useState(() => {
    const saved = localStorage.getItem('usersTable_customColumns');
    return saved ? JSON.parse(saved) : [];
    // Format: [{ key: 'building_address', label: 'כתובת בניין', tableName: 'Building', columnName: 'Address', type: 'string' }]
  });

  // Drag and drop enabled state
  const [isDragEnabled, setIsDragEnabled] = useState(() => {
    const saved = localStorage.getItem('usersTable_dragEnabled');
    return saved ? JSON.parse(saved) : false;
  });

  // Sorting states - Support multiple sort levels
  const [sortLevels, setSortLevels] = useState(() => {
    const saved = localStorage.getItem('usersTable_sortLevels');
    return saved ? JSON.parse(saved) : [{ column: 'apartment', direction: 'asc' }];
  });

  // Sort menu state
  const [sortMenuState, setSortMenuState] = useState({
    isOpen: false,
    columnKey: null,
    position: { x: 0, y: 0 }
  });

  // Summary modal state
  const [summaryModal, setSummaryModal] = useState({
    isOpen: false,
    columnKey: null,
    columnLabel: null,
    data: []
  });

  // Smart deletion modal state
  const [smartDeletionModal, setSmartDeletionModal] = useState({
    isOpen: false,
    user: null
  });

  // User details modal state
  const [userDetailsModal, setUserDetailsModal] = useState({
    isOpen: false,
    user: null
  });

  // VaadMonthly adjustment modal state
  const [vaadMonthlyModal, setVaadMonthlyModal] = useState({
    isOpen: false,
    amount: '',
    isProcessing: false
  });

  // Statistics - only count tenants
  const tenantsOnly = residents.filter(r => r.IsTenant === 'כן' || r.IsTenant === true);
  const totalResidents = tenantsOnly.length;
  const totalCommitteeMembers = tenantsOnly.filter(r => r.IsVaad == 'כן' || r.IsManager == 'כן').length;
  const totalAdmins = tenantsOnly.filter(r => r.IsManager == 'כן').length;
  const totalTenants = tenantsOnly.length;

  // Get unique apartment numbers for dropdown - only from tenants
  const uniqueApartments = React.useMemo(() => {
    const tenantsForApartments = residents.filter(r => r.IsTenant === 'כן' || r.IsTenant === true);
    const apartments = tenantsForApartments
      .map(r => r.ApartmentNumber)
      .filter(apt => apt && apt !== 'לא צוין')
      .map(apt => String(apt))
      .filter((apt, index, arr) => arr.indexOf(apt) === index)
      .sort((a, b) => {
        const numA = parseInt(a);
        const numB = parseInt(b);
        if (!isNaN(numA) && !isNaN(numB)) {
          return numA - numB;
        }
        return a.localeCompare(b);
      });
    return apartments;
  }, [residents]);

  // Get building ID helper
  const getBuildingId = () => {
    const userData = JSON.parse(localStorage.getItem('user'));
    return userData?.buildingId;
  };

  // Column visibility functions
  const toggleColumn = (columnKey) => {
    const newVisibleColumns = {
      ...visibleColumns,
      [columnKey]: !visibleColumns[columnKey]
    };
    setVisibleColumns(newVisibleColumns);
    localStorage.setItem('usersTable_visibleColumns', JSON.stringify(newVisibleColumns));
  };

  const toggleDragEnabled = () => {
    const newValue = !isDragEnabled;
    setIsDragEnabled(newValue);
    localStorage.setItem('usersTable_dragEnabled', JSON.stringify(newValue));
  };

  const resetColumns = () => {
    const confirmMessage = `האם אתה בטוח שברצונך לאפס את ההגדרות?

הפעולה תבצע את השינויים הבאים:
• החזרת כל העמודות למצב ברירת המחדל
• איפוס סדר העמודות
• מחיקת כל העמודות המותאמות אישית שהוספת מטבלאות קשורות

לא ניתן לבטל פעולה זו.`;

    if (!window.confirm(confirmMessage)) {
      return;
    }

    const defaultColumns = {
      name: true,
      phone: true,
      floor: true,
      apartment: true,
      relationshipType: true,
      monthlyAmount: true,
      permissions: true,
      actions: true
    };
    setVisibleColumns(defaultColumns);
    localStorage.setItem('usersTable_visibleColumns', JSON.stringify(defaultColumns));

    // Also reset column order
    const defaultOrder = ['name', 'phone', 'floor', 'apartment', 'relationshipType', 'monthlyAmount', 'permissions', 'actions'];
    setColumnOrder(defaultOrder);
    localStorage.setItem('usersTable_columnOrder', JSON.stringify(defaultOrder));

    // Clear custom columns
    setCustomColumns([]);
    localStorage.removeItem('usersTable_customColumns');
  };

  // Drag and drop handlers for column reordering
  const handleDragStart = (e, columnKey) => {
    setDraggedColumn(columnKey);
    e.dataTransfer.effectAllowed = 'move';
    e.target.style.opacity = '0.5';
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
  };

  const handleDragEnter = (e, columnKey) => {
    e.preventDefault();
    if (draggedColumn && draggedColumn !== columnKey) {
      const newOrder = [...columnOrder];
      const draggedIndex = newOrder.indexOf(draggedColumn);
      const targetIndex = newOrder.indexOf(columnKey);

      // Remove dragged column and insert at target position
      newOrder.splice(draggedIndex, 1);
      newOrder.splice(targetIndex, 0, draggedColumn);

      setColumnOrder(newOrder);
    }
  };

  const handleDragEnd = (e) => {
    e.target.style.opacity = '1';
    setDraggedColumn(null);
    // Save to localStorage
    localStorage.setItem('usersTable_columnOrder', JSON.stringify(columnOrder));
  };

  const handleDrop = (e) => {
    e.preventDefault();
  };

  // Related tables handlers
  const handleAddColumnFromRelatedTable = (tableName, column) => {
    // Create a unique key for the custom column
    const columnKey = `${tableName.toLowerCase()}_${column.name.toLowerCase()}`;

    // Check if column already exists
    if (customColumns.some(col => col.key === columnKey)) {
      return;
    }

    // Create the new custom column
    const newColumn = {
      key: columnKey,
      label: column.displayName,
      tableName: tableName,
      columnName: column.name,
      type: column.type,
      sortable: true,
      sortKey: columnKey
    };

    // Add to custom columns
    const updatedCustomColumns = [...customColumns, newColumn];
    setCustomColumns(updatedCustomColumns);
    localStorage.setItem('usersTable_customColumns', JSON.stringify(updatedCustomColumns));

    // Add to visible columns
    const updatedVisibleColumns = { ...visibleColumns, [columnKey]: true };
    setVisibleColumns(updatedVisibleColumns);
    localStorage.setItem('usersTable_visibleColumns', JSON.stringify(updatedVisibleColumns));

    // Add to column order (before 'actions' column)
    const actionsIndex = columnOrder.indexOf('actions');
    const newColumnOrder = [...columnOrder];
    newColumnOrder.splice(actionsIndex, 0, columnKey);
    setColumnOrder(newColumnOrder);
    localStorage.setItem('usersTable_columnOrder', JSON.stringify(newColumnOrder));

    // Refresh the data to include the new column
    loadUsers();
  };

  const handleOpenRelatedTables = () => {
    setShowColumnSettings(false);
    setShowRelatedTablesModal(true);
  };

  const handleRemoveCustomColumn = (columnKey) => {
    // Remove from customColumns
    const updated = customColumns.filter(col => col.key !== columnKey);
    setCustomColumns(updated);
    localStorage.setItem('usersTable_customColumns', JSON.stringify(updated));

    // Remove from columnOrder
    const newOrder = columnOrder.filter(key => key !== columnKey);
    setColumnOrder(newOrder);
    localStorage.setItem('usersTable_columnOrder', JSON.stringify(newOrder));

    // Remove from visibleColumns
    const newVisible = { ...visibleColumns };
    delete newVisible[columnKey];
    setVisibleColumns(newVisible);
    localStorage.setItem('usersTable_visibleColumns', JSON.stringify(newVisible));
  };

  // Sort menu handlers
  const handleColumnHeaderClick = (e, columnKey, isSortable) => {
    if (!isSortable) return;

    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    setSortMenuState({
      isOpen: true,
      columnKey: columnKey,
      position: {
        x: rect.left,
        y: rect.bottom
      }
    });
  };

  const closeSortMenu = () => {
    setSortMenuState({
      isOpen: false,
      columnKey: null,
      position: { x: 0, y: 0 }
    });
  };

  // Calculate sum for numeric columns
  const calculateColumnSum = (columnKey) => {
    const column = columnDefinitions[columnKey];
    if (!column) return null;

    const sortKey = column.sortKey;

    // Define which columns are numeric
    const numericColumns = ['monthlyAmount', 'floor', 'apartment'];
    if (!numericColumns.includes(sortKey)) return null;

    // Calculate sum from filtered residents (what user sees)
    let sum = 0;
    filteredResidents.forEach(resident => {
      let value = 0;
      switch (sortKey) {
        case 'monthlyAmount':
          value = parseFloat(resident.VaadMonthly) || 0;
          break;
        case 'floor':
          value = parseFloat(resident.FloorNumber) || 0;
          break;
        case 'apartment':
          value = parseFloat(resident.ApartmentNumber) || 0;
          break;
        default:
          value = 0;
      }
      sum += value;
    });

    return sum;
  };

  const calculateColumnSummary = (columnKey) => {
    if (!columnKey || !columnDefinitions[columnKey]) return [];

    const column = columnDefinitions[columnKey];
    const sortKey = column.sortKey;

    // Count occurrences of each unique value
    const occurrences = {};

    filteredResidents.forEach(resident => {
      let value = null;

      // Extract value based on the column
      if (customColumns.some(col => col.key === columnKey)) {
        // Custom column
        value = resident[columnKey];
      } else {
        // Standard column
        switch (sortKey) {
          case 'name':
            value = resident.Name;
            break;
          case 'apartment':
            value = resident.ApartmentNumber;
            break;
          case 'floor':
            value = resident.FloorNumber;
            break;
          case 'phone':
            value = resident.PhoneNumber;
            break;
          case 'email':
            value = resident.Email;
            break;
          case 'relationshipType':
            value = resident.RelationshipType;
            break;
          case 'role':
            value = resident.IsTenant === 'כן' || resident.IsTenant === true ? 'דייר' :
                    resident.IsVaad === 'כן' || resident.IsVaad === true ? 'ועד' :
                    resident.IsManager === 'כן' || resident.IsManager === true ? 'מנהל' : 'אחר';
            break;
          case 'monthlyAmount':
            value = resident.VaadMonthly;
            break;
          default:
            value = resident[sortKey];
        }
      }

      // Convert to string for grouping and normalize
      let valueStr;
      if (value === null || value === undefined || value === '') {
        valueStr = 'לא זמין';
      } else {
        // Convert to string and trim whitespace
        valueStr = String(value).trim();
        // If empty after trim, mark as not available
        if (valueStr === '') {
          valueStr = 'לא זמין';
        }
      }

      if (occurrences[valueStr]) {
        occurrences[valueStr]++;
      } else {
        occurrences[valueStr] = 1;
      }
    });

    // Convert to array and sort by count (descending)
    return Object.entries(occurrences)
      .map(([value, count]) => ({ value, count }))
      .sort((a, b) => b.count - a.count);
  };

  const handleShowSummary = () => {
    if (sortMenuState.columnKey) {
      const summaryData = calculateColumnSummary(sortMenuState.columnKey);
      setSummaryModal({
        isOpen: true,
        columnKey: sortMenuState.columnKey,
        columnLabel: columnDefinitions[sortMenuState.columnKey]?.label || '',
        data: summaryData
      });
    }
  };

  const handleSortSelection = (direction, addAsSecondary = false) => {
    if (sortMenuState.columnKey) {
      const column = columnDefinitions[sortMenuState.columnKey];
      if (column && column.sortable) {
        let newSortLevels;

        if (addAsSecondary) {
          // Add as secondary sort (append to existing)
          // Remove if already exists first
          newSortLevels = sortLevels.filter(s => s.column !== column.sortKey);
          // Add to the end
          newSortLevels.push({ column: column.sortKey, direction });
        } else {
          // Set as primary sort (replace all)
          newSortLevels = [{ column: column.sortKey, direction }];
        }

        setSortLevels(newSortLevels);
        localStorage.setItem('usersTable_sortLevels', JSON.stringify(newSortLevels));
      }
    }
    closeSortMenu();
  };

  const handleAddSecondarySort = (direction) => {
    handleSortSelection(direction, true);
  };

  const handleClearSort = () => {
    const defaultSort = [{ column: 'apartment', direction: 'asc' }];
    setSortLevels(defaultSort);
    localStorage.setItem('usersTable_sortLevels', JSON.stringify(defaultSort));
    closeSortMenu();
  };

  // Column definitions with labels and sortability
  // Merge base columns with custom columns
  const columnDefinitions = React.useMemo(() => {
    const baseColumns = {
      name: { label: 'שם', sortable: true, sortKey: 'name' },
      phone: { label: 'טלפון', sortable: true, sortKey: 'phone' },
      floor: { label: 'קומה', sortable: true, sortKey: 'floor' },
      apartment: { label: 'דירה', sortable: true, sortKey: 'apartment' },
      relationshipType: { label: 'סוג קשר', sortable: true, sortKey: 'relationshipType' },
      monthlyAmount: { label: 'סכום חודשי', sortable: true, sortKey: 'monthlyAmount' },
      permissions: { label: 'הרשאות משתמש', sortable: false },
      actions: { label: 'פעולות', sortable: false }
    };

    // Add custom columns from related tables
    customColumns.forEach(col => {
      baseColumns[col.key] = {
        label: col.label,
        sortable: col.sortable,
        sortKey: col.sortKey,
        isCustom: true,
        tableName: col.tableName,
        columnName: col.columnName
      };
    });

    return baseColumns;
  }, [customColumns]);

  // Helper function to get sort value for a single column
  const getSortValue = (item, column) => {
    switch (column) {
      case 'apartment':
        return item.ApartmentNumber;
      case 'floor':
        return item.FloorNumber;
      case 'name':
        return (item.FullName || '').toLowerCase();
      case 'email':
        return (item.Email || '').toLowerCase();
      case 'phone':
        return (item.Phone || '').toLowerCase();
      case 'relationshipType':
        return (item.RelationshipType || '').toLowerCase();
      case 'monthlyAmount':
        return parseFloat(item.VaadMonthly) || 0;
      default:
        return '';
    }
  };

  // Compare function for a single column
  const compareValues = (a, b, column, direction) => {
    let valueA = getSortValue(a, column);
    let valueB = getSortValue(b, column);

    // Handle apartment numbers specially
    if (column === 'apartment') {
      if (!valueA || valueA === 'לא צוין') valueA = direction === 'asc' ? Number.MAX_SAFE_INTEGER : Number.MIN_SAFE_INTEGER;
      if (!valueB || valueB === 'לא צוין') valueB = direction === 'asc' ? Number.MAX_SAFE_INTEGER : Number.MIN_SAFE_INTEGER;

      const numA = parseInt(valueA);
      const numB = parseInt(valueB);

      if (!isNaN(numA) && !isNaN(numB)) {
        return direction === 'asc' ? numA - numB : numB - numA;
      } else if (!isNaN(numA)) {
        return direction === 'asc' ? -1 : 1;
      } else if (!isNaN(numB)) {
        return direction === 'asc' ? 1 : -1;
      } else {
        const result = String(valueA).localeCompare(String(valueB));
        return direction === 'asc' ? result : -result;
      }
    }

    // Handle floor numbers specially
    if (column === 'floor') {
      if (!valueA || valueA === 'לא צוין') valueA = direction === 'asc' ? Number.MAX_SAFE_INTEGER : Number.MIN_SAFE_INTEGER;
      if (!valueB || valueB === 'לא צוין') valueB = direction === 'asc' ? Number.MAX_SAFE_INTEGER : Number.MIN_SAFE_INTEGER;

      const floorA = parseInt(valueA);
      const floorB = parseInt(valueB);

      if (!isNaN(floorA) && !isNaN(floorB)) {
        return direction === 'asc' ? floorA - floorB : floorB - floorA;
      }
    }

    // Handle monthly amount (numeric)
    if (column === 'monthlyAmount') {
      return direction === 'asc' ? valueA - valueB : valueB - valueA;
    }

    // Handle strings
    if (typeof valueA === 'string' && typeof valueB === 'string') {
      const result = valueA.localeCompare(valueB);
      return direction === 'asc' ? result : -result;
    }

    // Default comparison
    if (valueA < valueB) return direction === 'asc' ? -1 : 1;
    if (valueA > valueB) return direction === 'asc' ? 1 : -1;
    return 0;
  };

  // Multi-level sorting function
  const sortDataMultiLevel = (data, sortLevels) => {
    if (!sortLevels || sortLevels.length === 0) return data;

    return [...data].sort((a, b) => {
      // Try each sort level until we find a difference
      for (let i = 0; i < sortLevels.length; i++) {
        const { column, direction } = sortLevels[i];
        const result = compareValues(a, b, column, direction);
        if (result !== 0) return result;
      }
      return 0;
    });
  };

  // Sorting function (kept for backward compatibility)
  const sortData = (data, column, direction) => {
    if (!column) return data;

    return [...data].sort((a, b) => {
      let valueA, valueB;

      switch (column) {
        case 'apartment':
          valueA = a.ApartmentNumber;
          valueB = b.ApartmentNumber;

          if (!valueA || valueA === 'לא צוין') valueA = direction === 'asc' ? Number.MAX_SAFE_INTEGER : Number.MIN_SAFE_INTEGER;
          if (!valueB || valueB === 'לא צוין') valueB = direction === 'asc' ? Number.MAX_SAFE_INTEGER : Number.MIN_SAFE_INTEGER;

          const numA = parseInt(valueA);
          const numB = parseInt(valueB);

          if (!isNaN(numA) && !isNaN(numB)) {
            return direction === 'asc' ? numA - numB : numB - numA;
          } else if (!isNaN(numA)) {
            return direction === 'asc' ? -1 : 1;
          } else if (!isNaN(numB)) {
            return direction === 'asc' ? 1 : -1;
          } else {
            const result = String(valueA).localeCompare(String(valueB));
            return direction === 'asc' ? result : -result;
          }

        case 'floor':
          valueA = a.FloorNumber;
          valueB = b.FloorNumber;

          if (!valueA || valueA === 'לא צוין') valueA = direction === 'asc' ? Number.MAX_SAFE_INTEGER : Number.MIN_SAFE_INTEGER;
          if (!valueB || valueB === 'לא צוין') valueB = direction === 'asc' ? Number.MAX_SAFE_INTEGER : Number.MIN_SAFE_INTEGER;

          const floorA = parseInt(valueA);
          const floorB = parseInt(valueB);

          if (!isNaN(floorA) && !isNaN(floorB)) {
            return direction === 'asc' ? floorA - floorB : floorB - floorA;
          }
          break;

        case 'name':
          valueA = (a.FullName || '').toLowerCase();
          valueB = (b.FullName || '').toLowerCase();
          break;

        case 'email':
          valueA = (a.Email || '').toLowerCase();
          valueB = (b.Email || '').toLowerCase();
          break;

        case 'phone':
          valueA = (a.Phone || '').toLowerCase();
          valueB = (b.Phone || '').toLowerCase();
          break;

        case 'relationshipType':
          valueA = (a.RelationshipType || '').toLowerCase();
          valueB = (b.RelationshipType || '').toLowerCase();
          break;

        case 'monthlyAmount':
          valueA = parseFloat(a.VaadMonthly) || 0;
          valueB = parseFloat(b.VaadMonthly) || 0;
          return direction === 'asc' ? valueA - valueB : valueB - valueA;

        default:
          return 0;
      }

      if (typeof valueA === 'string' && typeof valueB === 'string') {
        const result = valueA.localeCompare(valueB);
        return direction === 'asc' ? result : -result;
      }

      if (valueA < valueB) return direction === 'asc' ? -1 : 1;
      if (valueA > valueB) return direction === 'asc' ? 1 : -1;
      return 0;
    });
  };

  // Get sort icon for column header
  const getSortIcon = (column) => {
    const sortIndex = sortLevels.findIndex(s => s.column === column);

    if (sortIndex === -1) {
      return <Icon name="unfold_more" className="text-[16px] opacity-0 group-hover:opacity-100 transition-opacity" />;
    }

    const { direction } = sortLevels[sortIndex];
    return (
      <span className="inline-flex items-center">
        <Icon name={direction === 'asc' ? 'arrow_upward' : 'arrow_downward'} className="text-[16px]" />
        {sortIndex > 0 && (
          <span className="w-4 h-4 rounded-full bg-light-primary text-light-on-primary font-mono text-[10px] inline-flex items-center justify-center">{sortIndex + 1}</span>
        )}
      </span>
    );
  };

  // Load users data
  useEffect(() => {
    loadUsers();
  }, []);

  // Add event listener for building changes
  useEffect(() => {
    const handleBuildingChange = () => {
      loadUsers();
    };

    window.addEventListener('buildingChanged', handleBuildingChange);
    window.addEventListener('userDataChanged', handleBuildingChange);

    return () => {
      window.removeEventListener('buildingChanged', handleBuildingChange);
      window.removeEventListener('userDataChanged', handleBuildingChange);
    };
  }, []);

  // Reload users when custom columns change
  useEffect(() => {
    if (residents.length > 0) {
      loadUsers();
    }
  }, [customColumns.length]);

  // Close the actions dropdown when clicking outside of it
  const actionGroupRef = useRef(null);
  useEffect(() => {
    if (!showDropdown) return undefined;

    const handleClickOutside = (event) => {
      if (actionGroupRef.current && !actionGroupRef.current.contains(event.target)) {
        setShowDropdown(false);
      }
    };

    const timer = setTimeout(() => {
      document.addEventListener('click', handleClickOutside);
    }, 100);

    return () => {
      clearTimeout(timer);
      document.removeEventListener('click', handleClickOutside);
    };
  }, [showDropdown]);

  const loadUsers = async () => {
    try {
      setLoading(true);
      const userData = JSON.parse(localStorage.getItem('user'));
      const buildingId = userData?.buildingId;

      if (!buildingId) {
        setResidents([]);
        return;
      }

      // Use the custom columns endpoint if there are custom columns, otherwise use the regular endpoint
      const data = customColumns.length > 0
        ? await getUsersWithCustomColumns(buildingId)
        : await getListUsers(buildingId);

      console.log('📊 Fetched user data:', data);
      console.log('🔧 Custom columns:', customColumns);

      const transformedData = data.map(user => {
        console.log('👤 Raw user data:', user);

        // Start with base fields
        const transformed = {
          UserID: user.userID || user.UserID,
          FullName: user.fullName || user.FullName,
          Email: user.email || user.Email,
          Phone: user.phone || user.Phone,
          PasswordHash: user.passwordHash || user.PasswordHash || '',
          IsVaad: user.isVaad || user.IsVaad || false,
          IsTenant: user.isTenant || user.IsTenant || false,
          IsManager: user.isManager || user.IsManager || false,
          RelationshipType: user.relationshipType || user.RelationshipType || 'שוכר',
          OwnerName: user.ownerName || user.OwnerName || '',
          OwnerPhone: user.ownerPhone || user.OwnerPhone || '',
          TenantName: user.tenantName || user.TenantName || '',
          TenantPhone: user.tenantPhone || user.TenantPhone || '',
          HasNationalId: Boolean(user.hasNationalId ?? user.HasNationalId),
          ApartmentNumber: user.apartmentNumber || user.ApartmentNumber || 'לא צוין',
          FloorNumber: user.floorNumber || user.FloorNumber || 'לא צוין',
          VaadMonthly: user.vaadMonthly || user.VaadMonthly || 0,
          ApartmentID: user.apartmentID || user.ApartmentID || null,
          BuildingId: user.buildingID || user.BuildingID || buildingId,
          City: user.city || user.City || 'תל אביב',
          ParkingNumber: user.parkingNumber || user.ParkingNumber || '',
          ChargingStation: user.chargingStation || user.ChargingStation || false
        };

        // Add custom column fields if they exist
        customColumns.forEach(col => {
          const key = col.key;
          if (user[key] !== undefined) {
            transformed[key] = user[key];
            console.log(`✅ Added custom column ${key}:`, user[key]);
          } else {
            console.log(`❌ Custom column ${key} not found in user data`);
          }
        });

        console.log('🎯 Transformed user:', transformed);
        return transformed;
      });

      // Debug: Check for duplicate emails in the transformed data
      const emailCount = {};
      transformedData.forEach(user => {
        if (user.Email) {
          emailCount[user.Email] = (emailCount[user.Email] || 0) + 1;
        }
      });
      
      const duplicateEmails = Object.entries(emailCount).filter(([email, count]) => count > 1);
      if (duplicateEmails.length > 0) {
        console.warn('⚠️ Duplicate emails found in users data:', duplicateEmails);
      }
      
      
      // CRITICAL DEBUG: Check if all users have the same email (your logged-in email)
      const loggedInUser = JSON.parse(localStorage.getItem('user') || '{}');
      const loggedInEmail = loggedInUser.email;
      const usersWithLoggedInEmail = transformedData.filter(u => u.Email === loggedInEmail);
      
      
      if (usersWithLoggedInEmail.length === transformedData.length && transformedData.length > 1) {
        console.error('❌ CRITICAL BUG: ALL USERS HAVE THE SAME EMAIL AS THE LOGGED-IN USER!');
        console.error('This is likely an API issue where all users are returning your email');
      }

      setResidents(transformedData);

      setSearchTerm('');
      setSelectedApartment('');
      setCurrentPage(1);

    } catch (error) {
      setResidents([]);
      alert('שגיאה בטעינת המשתמשים: ' + error.message);
    } finally {
      setLoading(false);
    }
  };

  // Filter and sort users
  useEffect(() => {
    let filtered = residents;

    // Always filter to show only tenants by default
    filtered = filtered.filter(r => r.IsTenant === 'כן' || r.IsTenant === true);

    if (relationFilter === 'owners') {
      filtered = filtered.filter(resident => resident.RelationshipType === 'בעלים');
    } else if (relationFilter === 'renters') {
      filtered = filtered.filter(resident => resident.RelationshipType !== 'בעלים');
    }

    if (selectedApartment) {
      filtered = filtered.filter(resident =>
        String(resident.ApartmentNumber) === selectedApartment
      );
    }

    if (searchTerm) {
      filtered = filtered.filter(resident => {
        const searchLower = searchTerm.toLowerCase();
        const apartmentNumber = resident.ApartmentNumber ?
          String(resident.ApartmentNumber).toLowerCase() : '';
        const floorNumber = resident.FloorNumber ?
          String(resident.FloorNumber).toLowerCase() : '';

        return (
          resident.FullName?.toLowerCase().includes(searchLower) ||
          resident.Email?.toLowerCase().includes(searchLower) ||
          resident.Phone?.includes(searchTerm) ||
          apartmentNumber.includes(searchLower) ||
          floorNumber.includes(searchLower) ||
          resident.RelationshipType?.toLowerCase().includes(searchLower)
        );
      });
    }

    filtered = sortDataMultiLevel(filtered, sortLevels);

    setFilteredResidents(filtered);
    setCurrentPage(1);
  }, [searchTerm, selectedApartment, relationFilter, residents, sortLevels]);

  // Clear filters function
  const clearFilters = () => {
    setSearchTerm('');
    setSelectedApartment('');
    setRelationFilter('all');
    const defaultSort = [{ column: 'apartment', direction: 'asc' }];
    setSortLevels(defaultSort);
    localStorage.setItem('usersTable_sortLevels', JSON.stringify(defaultSort));
  };

  // Pagination
  const indexOfLastResident = currentPage * residentsPerPage;
  const indexOfFirstResident = indexOfLastResident - residentsPerPage;
  const currentResidents = filteredResidents.slice(indexOfFirstResident, indexOfLastResident);
  const totalPages = Math.ceil(filteredResidents.length / residentsPerPage);

  const paginate = (pageNumber) => {
    if (pageNumber > 0 && pageNumber <= totalPages) {
      setCurrentPage(pageNumber);
    }
  };

  const handleAddUser = () => {
    setEditingUser(null);
    setShowForm(true);
    setShowDropdown(false);
  };

  const handleEditUser = (user) => {
    console.log('🎯 handleEditUser called with user:', {
      UserID: user.UserID,
      FullName: user.FullName,
      Email: user.Email,
      Phone: user.Phone,
      allFields: Object.keys(user),
      entireUser: user
    });
    
    setEditingUser(user);
    setShowForm(true);
    console.log('✅ editingUser state set, showForm=true');
  };

  // Enhanced delete user handler using smart deletion
  const handleDeleteUser = (user) => {
    setSmartDeletionModal({
      isOpen: true,
      user: user
    });
  };

  // Handle row click to show user details
  const handleRowClick = (user) => {
    setUserDetailsModal({
      isOpen: true,
      user: user
    });
  };

  // Handle smart deletion success
  const handleSmartDeletionSuccess = async (result, action) => {
    console.log('Smart deletion successful:', result, action);
    
    // Show success message based on action and result
    let message = result.message || 'הפעולה בוצעה בהצלחה';
    
    // Enhanced messages based on action type and result
    switch (action.action) {
      case 'removeFromApartment':
        if (result.stillInBuilding) {
          const roleText = result.isManager && result.isVaad ? 'מנהל וחבר ועד' :
                          result.isManager ? 'מנהל' : 
                          result.isVaad ? 'חבר ועד' : '';
          message = `המשתמש הוסר מהדירה אך נשאר בבניין${roleText ? ` כ${roleText}` : ''}`;
        } else if (result.removedFromBuilding) {
          message = 'המשתמש הוסר מהדירה ומהבניין לגמרי';
        } else {
          message = result.message || 'המשתמש הוסר מהדירה בהצלחה';
        }
        break;
        
      case 'removeManagerRole':
        if (result.hasApartments) {
          message = 'הרשאות הניהול הוסרו, המשתמש נשאר כדייר';
        } else if (result.newRoles?.isVaad === 'כן') {
          message = 'הרשאות הניהול הוסרו, המשתמש נשאר כחבר ועד';
        } else {
          message = result.message || 'הרשאות הניהול הוסרו בהצלחה';
        }
        break;
        
      case 'removeFromBuilding':
        message = result.message || 'המשתמש הוסר מהבניין בהצלחה';
        break;
        
      case 'deleteCompletely':
        message = 'המשתמש נמחק לחלוטין מהמערכת';
        break;
        
      case 'softDelete':
        message = 'המשתמש הוסר עם שמירת היסטוריה';
        break;
        
      default:
        message = result.message || 'הפעולה בוצעה בהצלחה';
    }
    
    // Show detailed status for complex operations
    if (result.isTenant !== undefined || result.stillInBuilding !== undefined) {
      const statusDetails = [];
      if (result.isTenant === 'לא' && result.stillInBuilding) {
        statusDetails.push('אינו דייר יותר');
      }
      if (result.newRoles) {
        const roles = [];
        if (result.newRoles.isManager === 'כן') roles.push('מנהל');
        if (result.newRoles.isVaad === 'כן') roles.push('חבר ועד');
        if (result.newRoles.isTenant === 'כן') roles.push('דייר');
        if (roles.length > 0) {
          statusDetails.push(`תפקידים נוכחיים: ${roles.join(', ')}`);
        }
      }
      
      if (statusDetails.length > 0) {
        message += `\n(${statusDetails.join(', ')})`;
      }
    }
    
    alert(message);
    
    // Reload users data
    await loadUsers();
  };

  const handleUserSaved = async (savedUser) => {
    try {
      const action = editingUser ? 'עודכן' : 'נוצר';

      setShowForm(false);
      setEditingUser(null);

      await loadUsers();

      alert(`דייר ${action} בהצלחה`);

    } catch (error) {
      setShowForm(false);
      setEditingUser(null);
      alert('הדייר נשמר בהצלחה, אך יש בעיה ברענון הרשימה. אנא רענן את הדף.');
    }
  };

  const handleFileUploadComplete = () => {
    setShowFileUpload(false);
    setShowDropdown(false);
    loadUsers();
  };

  const handleExcelUpload = () => {
    setShowFileUpload(true);
    setShowDropdown(false);
  };

  // Handle VaadMonthly adjustment for all users in building
  const handleVaadMonthlyAdjustment = async (operation) => {
    const amount = parseFloat(vaadMonthlyModal.amount);

    if (isNaN(amount) || amount <= 0) {
      alert('אנא הזן סכום תקין');
      return;
    }

    const buildingId = getBuildingId();
    if (!buildingId) {
      alert('לא נמצא מזהה בניין');
      return;
    }

    const operationText = operation === 'add' ? 'להוסיף' : 'להסיר';
    const confirmMessage = `האם אתה בטוח שברצונך ${operationText} ₪${amount} לכל המשתמשים בבניין?\nפעולה זו תשפיע על ${tenantsOnly.length} משתמשים.`;

    if (!window.confirm(confirmMessage)) {
      return;
    }

    setVaadMonthlyModal(prev => ({ ...prev, isProcessing: true }));

    try {
      const result = await updateVaadMonthlyForBuilding(buildingId, amount, operation);

      // Close modal and refresh users
      setVaadMonthlyModal({ isOpen: false, amount: '', isProcessing: false });
      await loadUsers();

      const successText = operation === 'add' ? 'נוסף' : 'הוסר';
      alert(`${successText} ₪${amount} בהצלחה ל-${result.updatedCount || tenantsOnly.length} משתמשים`);
    } catch (error) {
      console.error('VaadMonthly adjustment error:', error);
      alert(`שגיאה: ${error.message}`);
      setVaadMonthlyModal(prev => ({ ...prev, isProcessing: false }));
    }
  };

  // Excel Export Function (keeping existing implementation)
  const exportToExcel = async (exportAllPages = false) => {
    try {
      setIsExporting(true);
      
      const XLSX = await import('xlsx');
      
      const dataToExport = exportAllPages ? filteredResidents : currentResidents;
      
      if (dataToExport.length === 0) {
        alert('אין נתונים לייצוא');
        return;
      }

      const excelData = dataToExport.map((user, index) => ({
        'מספר רשומה': index + 1,
        'שם מלא': user.FullName || '',
        'דוא"ל': user.Email || '',
        'טלפון': user.Phone || '',
        'מספר דירה': user.ApartmentNumber || '',
        'סוג קשר': user.RelationshipType || '',
        'שם בעלים': user.RelationshipType === 'שוכר' ? (user.OwnerName || '') : '',
        'טלפון בעלים': user.RelationshipType === 'שוכר' ? (user.OwnerPhone || '') : '',
        'מספר קומה': user.FloorNumber || '',
        'מנהל': user.IsManager === 'כן' ? 'כן' : 'לא',
        'חבר ועד': user.IsVaad === 'כן' ? 'כן' : 'לא',
        'דייר': user.IsTenant === 'כן' ? 'כן' : 'לא',
        'וועד חודשי': user.VaadMonthly || 0,
        'מזהה משתמש': user.UserID || '',
        'מזהה בניין': user.BuildingID || '',
        'מזהה דירה': user.ApartmentID || ''
      }));

      const ws = XLSX.utils.json_to_sheet(excelData);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'משתמשים');

      const colWidths = Object.keys(excelData[0] || {}).map(key => ({
        wch: Math.max(key.length, 15)
      }));
      ws['!cols'] = colWidths;

      const currentDate = new Date().toLocaleDateString('he-IL');
      const filename = exportAllPages 
        ? `משתמשים_כל_הנתונים_${currentDate.replace(/\//g, '-')}.xlsx`
        : `משתמשים_עמוד_${currentPage}_${currentDate.replace(/\//g, '-')}.xlsx`;

      XLSX.writeFile(wb, filename);

      const message = exportAllPages 
        ? `ייצוא הושלם בהצלחה! ${dataToExport.length} משתמשים יוצאו לקובץ Excel.`
        : `ייצוא הושלם בהצלחה! ${dataToExport.length} משתמשים מעמוד ${currentPage} יוצאו לקובץ Excel.`;
      
      alert(message);

    } catch (error) {
      alert('שגיאה בייצוא לאקסל. אנא נסה שוב.');
    } finally {
      setIsExporting(false);
    }
  };


  const handleDropdownToggle = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setShowDropdown(!showDropdown);
  };

  // Show UserForm if form is active
  const userForm = showForm && (
    <UserForm
      user={editingUser}
      onSave={handleUserSaved}
      onCancel={() => setShowForm(false)}
    />
  );

  const relationCounts = {
    all: tenantsOnly.length,
    owners: tenantsOnly.filter(r => r.RelationshipType === 'בעלים').length,
    renters: tenantsOnly.filter(r => r.RelationshipType !== 'בעלים').length
  };
  const withNationalId = tenantsOnly.filter(r => r.HasNationalId).length;
  const hasActiveFilters = !!(searchTerm || selectedApartment || relationFilter !== 'all');
  const sortChanged = sortLevels.length > 1 || sortLevels[0]?.column !== 'apartment';
  const visibleColumnKeys = columnOrder.filter(key => visibleColumns[key] && columnDefinitions[key]);
  const emptyText = hasActiveFilters ? 'לא נמצאו דיירים התואמים לחיפוש' : 'אין דיירים עדיין';
  const closeVaadModal = () => !vaadMonthlyModal.isProcessing && setVaadMonthlyModal({ isOpen: false, amount: '', isProcessing: false });

  const FILTERS = [
    { key: 'all', label: 'הכל', count: relationCounts.all },
    { key: 'owners', label: 'בעלים', count: relationCounts.owners },
    { key: 'renters', label: 'שוכרים', count: relationCounts.renters }
  ];

  return (
    <div className="tw flex flex-col gap-gutter-lg lg:gap-gutter-xl text-light-on-surface font-body" dir="rtl">
      {/* Title & primary action */}
      <div className="flex flex-wrap items-center justify-between gap-gutter-lg">
        <div className="flex flex-col gap-gutter-xs">
          <h1 className="font-headline text-headline-md lg:text-headline-lg text-light-on-surface">ניהול דיירים</h1>
          <p className="font-body text-body-md text-light-on-surface-variant">רשימת דירות, פרטי קשר ודמי ועד. תעודות הזהות נשמרות מוצפנות בלבד.</p>
        </div>
        <div ref={actionGroupRef} className="relative flex items-stretch">
          <button type="button" className={`${btnPrimary} rounded-l-none`} onClick={handleAddUser} aria-label="הוסף דייר חדש">
            <Icon name="person_add" />
            <span>הוסף דייר חדש</span>
          </button>
          <button
            type="button"
            className="inline-flex items-center justify-center px-gutter-sm min-h-[40px] rounded rounded-r-none border-r border-light-on-primary/25 bg-light-primary text-light-on-primary hover:bg-light-primary-container transition-colors duration-state-change disabled:opacity-60"
            onClick={handleDropdownToggle}
            onTouchEnd={handleDropdownToggle}
            title="אפשרויות נוספות"
            aria-label="אפשרויות נוספות"
            aria-haspopup="menu"
            aria-expanded={showDropdown}
            disabled={isExporting}
          >
            {isExporting
              ? <Spinner className="w-4 h-4 border-2 border-light-on-primary" />
              : <Icon name="expand_more" className={`transition-transform duration-state-change ${showDropdown ? 'rotate-180' : ''}`} />}
          </button>

          {showDropdown && (
            <div role="menu" className="absolute left-0 top-full mt-gutter-xs z-[60] w-64 p-gutter-xs rounded-md border border-light-outline-variant bg-light-surface-container-lowest shadow-lg">
              <button
                type="button"
                role="menuitem"
                className={menuItem}
                onClick={(e) => {
                  e.stopPropagation();
                  exportToExcel(false);
                  setShowDropdown(false);
                }}
                disabled={isExporting || currentResidents.length === 0}
              >
                <Icon name="table_view" className="text-light-primary" />
                <span className="flex-1">ייצוא העמוד הנוכחי</span>
                <span className="font-mono text-label-sm text-light-on-surface-variant tabular-nums">{currentResidents.length}</span>
              </button>
              <button
                type="button"
                role="menuitem"
                className={menuItem}
                onClick={(e) => {
                  e.stopPropagation();
                  exportToExcel(true);
                  setShowDropdown(false);
                }}
                disabled={isExporting || filteredResidents.length === 0}
              >
                <Icon name="download" className="text-light-primary" />
                <span className="flex-1">ייצוא כל הנתונים</span>
                <span className="font-mono text-label-sm text-light-on-surface-variant tabular-nums">{filteredResidents.length}</span>
              </button>
              <div className="my-gutter-xs border-t border-light-outline-variant" />
              <button
                type="button"
                role="menuitem"
                className={menuItem}
                onClick={(e) => {
                  e.stopPropagation();
                  handleExcelUpload();
                }}
              >
                <Icon name="upload_file" className="text-light-primary" />
                העלאה מקובץ Excel/CSV
              </button>
              <div className="my-gutter-xs border-t border-light-outline-variant" />
              <button
                type="button"
                role="menuitem"
                className={menuItem}
                onClick={(e) => {
                  e.stopPropagation();
                  setVaadMonthlyModal({ isOpen: true, amount: '', isProcessing: false });
                  setShowDropdown(false);
                }}
              >
                <Icon name="price_change" className="text-light-primary" />
                שינוי סכום ועד בית
              </button>
            </div>
          )}
        </div>
      </div>

      {/* KPI cards — desktop */}
      <section aria-label="סיכום דיירים" className="hidden md:grid grid-cols-3 gap-gutter-lg items-stretch">
        <KpiCard label="סה״כ דיירים" value={totalResidents} icon="groups" />
        <KpiCard label="חברי ועד ומנהלים" value={totalCommitteeMembers} icon="shield_person" tone="primary" sub={`${totalAdmins} מנהלים`} />
        <KpiCard
          label="ת.ז. מוגדרת לכניסה לפורטל"
          value={`${withNationalId}/${totalResidents}`}
          icon="lock"
          tone={withNationalId < totalResidents ? 'neutral' : 'primary'}
          sub={withNationalId < totalResidents ? `${totalResidents - withNationalId} דיירים ללא גישה לפורטל` : 'לכל הדיירים יש גישה'}
        />
      </section>

      {/* Summary strip — mobile */}
      <section aria-label="סיכום דיירים" className="grid md:hidden grid-cols-3 gap-gutter-sm">
        <div className="p-gutter-md rounded-md bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-gutter-xs min-w-0">
          <span className="font-label text-label-sm text-light-on-surface-variant">דיירים</span>
          <span className="font-headline text-title-lg text-light-on-surface tabular-nums">{totalResidents}</span>
        </div>
        <div className="p-gutter-md rounded-md bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-gutter-xs min-w-0">
          <span className="font-label text-label-sm text-light-on-surface-variant">ועד ומנהלים</span>
          <span className="font-headline text-title-lg text-light-primary tabular-nums">{totalCommitteeMembers}</span>
        </div>
        <div className="p-gutter-md rounded-md bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-gutter-xs min-w-0">
          <span className="font-label text-label-sm text-light-on-surface-variant">עם ת.ז.</span>
          <span className="font-headline text-title-lg text-light-on-surface tabular-nums" dir="ltr">{withNationalId}/{totalResidents}</span>
        </div>
      </section>

      {/* Residents list */}
      <section
        aria-label="טבלת דיירים"
        className="flex flex-col gap-gutter-md md:gap-0 md:bg-light-surface-container-lowest md:border md:border-light-outline-variant md:rounded-md md:overflow-hidden"
      >
        {/* Toolbar */}
        <div className="md:p-gutter-lg md:border-b md:border-light-outline-variant flex flex-col lg:flex-row lg:items-center lg:justify-between gap-gutter-sm md:gap-gutter-md">
          <div className="flex items-center gap-gutter-sm flex-1 min-w-0">
            <div className="relative flex-1 min-w-0 lg:max-w-sm">
              <Icon name="search" className="text-light-on-surface-variant absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="חיפוש לפי שם, טלפון או דוא״ל..."
                aria-label="חיפוש דיירים"
                className={`${inputBase} pr-10`}
              />
            </div>
            <div className="relative w-28 md:w-32 shrink-0">
              <Icon name="door_front" className="text-light-on-surface-variant absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                inputMode="numeric"
                value={selectedApartment}
                onChange={(e) => setSelectedApartment(e.target.value)}
                placeholder="דירה"
                aria-label="חיפוש מספר דירה"
                className={`${inputBase} pr-10 font-mono`}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between lg:justify-end gap-gutter-sm">
            <div className="flex items-center gap-gutter-xs" role="group" aria-label="סינון לפי סוג קשר">
              {FILTERS.map(f => {
                const active = relationFilter === f.key;
                return (
                  <button
                    key={f.key}
                    type="button"
                    onClick={() => setRelationFilter(f.key)}
                    aria-pressed={active}
                    className={`px-gutter-md py-gutter-xs rounded-full font-label text-label-md transition-colors duration-state-change ${
                      active ? 'bg-light-primary text-light-on-primary' : 'bg-light-surface-container-low text-light-on-surface-variant hover:bg-light-surface-container'
                    }`}
                  >
                    {f.label} <span className="tabular-nums">({f.count})</span>
                  </button>
                );
              })}
            </div>
            <div className="hidden md:flex items-center gap-gutter-sm">
              {(hasActiveFilters || sortChanged) && (
                <button type="button" onClick={clearFilters} className={`${btnOutline} text-light-on-surface-variant`} title="נקה מסננים" aria-label="נקה כל המסננים">
                  <Icon name="filter_alt_off" />
                  <span className="font-label text-label-md">נקה</span>
                </button>
              )}
              {isDragEnabled && (
                <button type="button" onClick={toggleDragEnabled} className={btnPrimary} title="אישור שינויים">
                  <Icon name="check" />
                  שמור סדר עמודות
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowColumnSettings(true)}
                className={`${btnOutline} text-light-on-surface-variant`}
                title="הגדרות עמודות"
                aria-label="הגדרות עמודות"
              >
                <Icon name="view_column" />
                <span className="font-label text-label-md">עמודות</span>
              </button>
            </div>
          </div>
        </div>

        {loading ? (
          <div role="status" aria-live="polite" className="flex flex-col items-center justify-center gap-gutter-md py-section text-light-on-surface-variant">
            <Spinner />
            <p className="font-label text-label-lg">טוען דיירים...</p>
          </div>
        ) : (
          <>
            {/* Desktop table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-right border-collapse">
                <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                  <tr>
                    {visibleColumnKeys.map(columnKey => {
                      const column = columnDefinitions[columnKey];
                      const isSortable = column.sortable;
                      const isDragging = draggedColumn === columnKey;
                      const isSorted = isSortable && sortLevels.some(s => s.column === column.sortKey);

                      return (
                        <th
                          key={columnKey}
                          scope="col"
                          className={`group px-gutter-lg py-gutter-md font-label text-label-md whitespace-nowrap select-none ${
                            isSorted ? 'text-light-primary' : 'text-light-on-surface-variant'
                          } ${isSortable ? 'cursor-pointer hover:text-light-on-surface' : ''} ${isDragEnabled ? 'cursor-grab bg-light-surface-container' : ''} ${isDragging ? 'opacity-50' : ''}`}
                          onClick={isSortable ? (e) => handleColumnHeaderClick(e, columnKey, isSortable) : undefined}
                          onKeyDown={isSortable ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleColumnHeaderClick(e, columnKey, isSortable); } } : undefined}
                          title={
                            isSortable && isDragEnabled
                              ? 'לחץ לאפשרויות מיון. גרור להזזת עמודה'
                              : isSortable
                              ? 'לחץ לאפשרויות מיון'
                              : isDragEnabled
                              ? 'גרור להזזת עמודה'
                              : ''
                          }
                          aria-sort={
                            isSortable && sortLevels[0]?.column === column.sortKey
                              ? (sortLevels[0]?.direction === 'asc' ? 'ascending' : 'descending')
                              : undefined
                          }
                          tabIndex={isSortable ? 0 : undefined}
                          draggable={isDragEnabled}
                          onDragStart={isDragEnabled ? (e) => handleDragStart(e, columnKey) : undefined}
                          onDragOver={isDragEnabled ? handleDragOver : undefined}
                          onDragEnter={isDragEnabled ? (e) => handleDragEnter(e, columnKey) : undefined}
                          onDragEnd={isDragEnabled ? handleDragEnd : undefined}
                          onDrop={isDragEnabled ? handleDrop : undefined}
                        >
                          <span className="inline-flex items-center gap-[2px]">
                            {isDragEnabled && <Icon name="drag_indicator" className="text-[16px]" />}
                            {column.label}
                            {isSortable && getSortIcon(column.sortKey)}
                          </span>
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant">
                  {currentResidents.length > 0 ? (
                    currentResidents.map((user, index) => {
                      const cell = 'px-gutter-lg py-gutter-md';
                      const renderCell = (columnKey) => {
                        switch (columnKey) {
                          case 'name':
                            return (
                              <td key={columnKey} className={cell}>
                                <div className="flex flex-col gap-[2px]">
                                  <span className="font-label text-label-lg text-light-on-surface">{user.FullName}</span>
                                  <IdStatus hasId={user.HasNationalId} compact />
                                </div>
                              </td>
                            );
                          case 'phone':
                            return <td key={columnKey} className={`${cell} font-mono text-mono-md text-light-on-surface-variant tabular-nums whitespace-nowrap`} dir="ltr">{user.Phone || '-'}</td>;
                          case 'floor':
                            return <td key={columnKey} className={`${cell} font-mono text-mono-md text-light-on-surface-variant tabular-nums`}>{user.FloorNumber || 'לא צוין'}</td>;
                          case 'apartment':
                            return <td key={columnKey} className={`${cell} font-mono text-mono-md text-light-on-surface tabular-nums whitespace-nowrap`}>דירה {user.ApartmentNumber || '-'}</td>;
                          case 'relationshipType':
                            return <td key={columnKey} className={cell}><RelationshipPill type={user.RelationshipType} /></td>;
                          case 'monthlyAmount':
                            return <td key={columnKey} className={`${cell} font-mono text-mono-md text-light-on-surface tabular-nums whitespace-nowrap`} dir="ltr">{formatMoney(user.VaadMonthly)}</td>;
                          case 'permissions':
                            return <td key={columnKey} className={cell}><RolePills user={user} /></td>;
                          case 'actions':
                            return (
                              <td key={columnKey} className={cell} onClick={(e) => e.stopPropagation()}>
                                <ActionMenu
                                  user={user}
                                  buildingId={getBuildingId()}
                                  apartmentId={user.ApartmentID}
                                  onEdit={handleEditUser}
                                  onDelete={handleDeleteUser}
                                  loading={loading}
                                />
                              </td>
                            );
                          default: {
                            // Custom column from a related table
                            const columnDef = columnDefinitions[columnKey];
                            if (columnDef && columnDef.isCustom) {
                              const value = user[columnKey] ?? user[columnDef.key] ?? 'לא זמין';

                              let displayValue = value;
                              if (value === null || value === undefined || value === '') {
                                displayValue = 'לא זמין';
                              } else if (typeof value === 'boolean') {
                                displayValue = value ? 'כן' : 'לא';
                              } else if (columnDef.type === 'int' || columnDef.type === 'number') {
                                displayValue = value.toString();
                              }

                              return (
                                <td key={columnKey} className={`${cell} font-body text-body-md text-light-on-surface-variant`} title={`${columnDef.label} מ${columnDef.tableName}`}>
                                  {displayValue}
                                </td>
                              );
                            }
                            return null;
                          }
                        }
                      };

                      return (
                        <tr
                          key={`${user.UserID}-${user.Email}-${index}`}
                          onClick={() => handleRowClick(user)}
                          className="cursor-pointer hover:bg-light-surface-container-low/50 transition-colors duration-state-change"
                          title="לחץ לצפייה בפרטים"
                        >
                          {visibleColumnKeys.map(columnKey => renderCell(columnKey))}
                        </tr>
                      );
                    })
                  ) : (
                    <tr>
                      <td colSpan={Math.max(visibleColumnKeys.length, 1)} className="px-gutter-lg">
                        <EmptyState icon={hasActiveFilters ? 'search_off' : 'group'} text={emptyText} />
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Mobile cards */}
            <div className="md:hidden flex flex-col gap-gutter-sm">
              {currentResidents.length > 0 ? (
                currentResidents.map((user, index) => (
                  <UserCard
                    key={`${user.UserID}-${user.Email}-${index}`}
                    user={user}
                    buildingId={getBuildingId()}
                    onOpen={handleRowClick}
                    onEdit={handleEditUser}
                    onDelete={handleDeleteUser}
                  />
                ))
              ) : (
                <div className="rounded-md border border-dashed border-light-outline-variant">
                  <EmptyState icon={hasActiveFilters ? 'search_off' : 'group'} text={emptyText} />
                </div>
              )}
            </div>

            {/* Pagination */}
            {filteredResidents.length > 0 && (
              <nav aria-label="ניווט בין עמודים" className="md:px-gutter-lg md:py-gutter-md md:border-t md:border-light-outline-variant flex flex-wrap items-center justify-between gap-gutter-md">
                <span className="font-label text-label-md text-light-on-surface-variant tabular-nums" aria-live="polite">
                  מציג {indexOfFirstResident + 1}–{Math.min(indexOfLastResident, filteredResidents.length)} מתוך {filteredResidents.length} דיירים
                </span>
                <div className="flex items-center gap-gutter-md">
                  <div className="flex items-center gap-gutter-xs">
                    <label htmlFor="results-per-page" className="font-label text-label-md text-light-on-surface-variant whitespace-nowrap">בעמוד:</label>
                    <SearchableSelect
                      id="results-per-page"
                      value={residentsPerPage}
                      onChange={(e) => {
                        setResidentsPerPage(Number(e.target.value));
                        setCurrentPage(1);
                      }}
                      mono
                      className="w-[84px]"
                    >
                      <option value={5}>5</option>
                      <option value={10}>10</option>
                      <option value={15}>15</option>
                      <option value={20}>20</option>
                    </SearchableSelect>
                  </div>
                  <div className="flex items-center gap-gutter-xs">
                    <button type="button" onClick={() => paginate(currentPage - 1)} disabled={currentPage === 1} className={iconButton} aria-label="עמוד קודם">
                      <Icon name="chevron_right" />
                    </button>
                    <span className="font-mono text-label-md text-light-on-surface tabular-nums px-gutter-xs whitespace-nowrap">
                      {currentPage} / {totalPages}
                    </span>
                    <button type="button" onClick={() => paginate(currentPage + 1)} disabled={currentPage === totalPages} className={iconButton} aria-label="עמוד הבא">
                      <Icon name="chevron_left" />
                    </button>
                  </div>
                </div>
              </nav>
            )}
          </>
        )}
      </section>

      {userForm}

      {/* File Upload Modal */}
      {showFileUpload && (
        <ExcelUpload
          onClose={() => setShowFileUpload(false)}
          onUsersCreated={handleFileUploadComplete}
          buildingId={getBuildingId()}
        />
      )}

      {/* User Details Modal */}
      <UserDetailsModal
        isOpen={userDetailsModal.isOpen}
        onClose={() => setUserDetailsModal({ isOpen: false, user: null })}
        user={userDetailsModal.user}
        onEdit={handleEditUser}
      />

      {/* Smart Deletion Modal */}
      <SmartDeletionModal
        isOpen={smartDeletionModal.isOpen}
        onClose={() => setSmartDeletionModal({ isOpen: false, user: null })}
        user={smartDeletionModal.user}
        buildingId={getBuildingId()}
        apartmentId={smartDeletionModal.user?.ApartmentID}
        onSuccess={handleSmartDeletionSuccess}
      />

      {/* Column Settings Modal */}
      <ColumnSettingsModal
        isOpen={showColumnSettings}
        onClose={() => setShowColumnSettings(false)}
        visibleColumns={visibleColumns}
        toggleColumn={toggleColumn}
        resetColumns={resetColumns}
        isDragEnabled={isDragEnabled}
        toggleDragEnabled={toggleDragEnabled}
        onOpenRelatedTables={handleOpenRelatedTables}
        customColumns={customColumns}
        onRemoveCustomColumn={handleRemoveCustomColumn}
      />

      {/* Related Tables Modal */}
      <RelatedTablesModal
        isOpen={showRelatedTablesModal}
        onClose={() => setShowRelatedTablesModal(false)}
        onAddColumn={handleAddColumnFromRelatedTable}
        customColumns={customColumns}
      />

      {/* Sort Menu */}
      <SortMenu
        isOpen={sortMenuState.isOpen}
        columnKey={sortMenuState.columnKey}
        columnLabel={sortMenuState.columnKey ? columnDefinitions[sortMenuState.columnKey]?.label : ''}
        sortKey={sortMenuState.columnKey ? columnDefinitions[sortMenuState.columnKey]?.sortKey : null}
        position={sortMenuState.position}
        onClose={closeSortMenu}
        onSort={handleSortSelection}
        onAddSecondarySort={handleAddSecondarySort}
        onClearSort={handleClearSort}
        sortLevels={sortLevels}
        columnSum={sortMenuState.columnKey ? calculateColumnSum(sortMenuState.columnKey) : null}
        isNumericColumn={sortMenuState.columnKey ? ['monthlyAmount', 'floor', 'apartment'].includes(columnDefinitions[sortMenuState.columnKey]?.sortKey) : false}
        onShowSummary={handleShowSummary}
      />

      {/* Summary Modal */}
      <SummaryModal
        isOpen={summaryModal.isOpen}
        columnLabel={summaryModal.columnLabel}
        data={summaryModal.data}
        onClose={() => setSummaryModal({ isOpen: false, columnKey: null, columnLabel: null, data: [] })}
      />

      {/* VaadMonthly Adjustment Modal */}
      {vaadMonthlyModal.isOpen && (
        <Dialog
          title="שינוי סכום ועד בית"
          subtitle={`הוספה או הפחתה מדמי הוועד החודשיים של ${tenantsOnly.length} דיירים`}
          icon="price_change"
          onClose={closeVaadModal}
          closeDisabled={vaadMonthlyModal.isProcessing}
          footer={(
            <>
              <button
                type="button"
                onClick={() => handleVaadMonthlyAdjustment('subtract')}
                disabled={vaadMonthlyModal.isProcessing || !vaadMonthlyModal.amount}
                className={`${btnOutline} !text-light-error`}
              >
                {vaadMonthlyModal.isProcessing ? <Spinner className="w-4 h-4 border-2 border-light-error" /> : <Icon name="remove" />}
                הפחת מהסכום
              </button>
              <button
                type="button"
                onClick={() => handleVaadMonthlyAdjustment('add')}
                disabled={vaadMonthlyModal.isProcessing || !vaadMonthlyModal.amount}
                className={btnPrimary}
              >
                {vaadMonthlyModal.isProcessing ? <Spinner className="w-4 h-4 border-2 border-light-on-primary" /> : <Icon name="add" />}
                הוסף לסכום
              </button>
            </>
          )}
        >
          <div className="flex flex-col gap-gutter-xs">
            <label htmlFor="vaadAmountInput" className="font-label text-label-lg text-light-on-surface">סכום (₪)</label>
            <input
              id="vaadAmountInput"
              type="number"
              min="0"
              step="10"
              dir="ltr"
              inputMode="decimal"
              placeholder="0"
              value={vaadMonthlyModal.amount}
              onChange={(e) => setVaadMonthlyModal(prev => ({ ...prev, amount: e.target.value }))}
              disabled={vaadMonthlyModal.isProcessing}
              className={`${inputBase} min-h-[48px] text-center font-mono text-title-lg tabular-nums`}
              autoFocus
            />
            <p className="font-label text-label-md text-light-on-surface-variant">השינוי חל על כל הדיירים בבניין.</p>
          </div>
        </Dialog>
      )}
    </div>
  );
};

export default Users;
