import React, { useState, useEffect, useRef } from 'react';
import ReactDOM from 'react-dom';
import styles from './UsersManagement.module.css';
import {
  Search,
  ChevronLeft,
  ChevronRight,
  Edit,
  Trash,
  UserPlus,
  Users as UsersIcon,
  Shield,
  User,
  Phone,
  Mail,
  Home,
  Building,
  Filter,
  FileSpreadsheet,
  ChevronDown,
  ChevronUp,
  ArrowUpDown,
  Settings,
  MapPin,
  Loader,
  MoreVertical,
  UserMinus,
  AlertTriangle,
  X,
  Eye,
  EyeOff,
  Columns,
  RotateCcw
} from 'lucide-react';
import {
  getListUsers,
  getUserDeletionOptions,
  executeUserDeletionAction,
  removeUserFromApartment,
  removeManagerRole
} from '../../Fetch/fetchUser';
import UserForm from './UserForm';
import ExcelUpload from './ExcelUpload';

// User Details Modal Component
const UserDetailsModal = ({ isOpen, onClose, user }) => {
  if (!isOpen || !user) return null;

  const getRoleDisplay = (user) => {
    const roles = [];
    if (user.IsManager === "כן") roles.push('מנהל');
    if (user.IsVaad === "כן") roles.push('חבר ועד');
    if (user.IsTenant === "כן") roles.push('דייר');
    return roles.length > 0 ? roles.join(', ') : 'לא מוגדר';
  };

  const getRoleBadgeClass = (user) => {
    if (user.IsManager === "כן") return styles.roleAdmin;
    if (user.IsVaad === "כן") return styles.roleCommittee;
    if (user.IsTenant === "כן") return styles.roleResident;
    return styles.roleDefault;
  };

  return (
    <div className={styles.userModalContent}>
      {/* Header with gradient background */}
      <div className={styles.userModalHeader}>
        <div className={styles.userHeaderInfo}>
          <div className={styles.userAvatar}>
            <User size={32} />
          </div>
          <div className={styles.userHeaderText}>
            <h2 className={styles.userName}>{user.FullName}</h2>
            <span className={`${styles.userRole} ${getRoleBadgeClass(user)}`}>
              {getRoleDisplay(user)}
            </span>
          </div>
        </div>
        <button
          onClick={onClose}
          className={styles.userModalCloseButton}
          aria-label="סגור"
        >
          ×
        </button>
      </div>
        
        {/* Content sections */}
        <div className={styles.userModalBody}>
          {/* Contact Information */}
          <div className={styles.detailSection}>
            <h3 className={styles.sectionTitle}>
              <Mail size={20} />
              פרטי התקשרות
            </h3>
            <div className={styles.sectionContent}>
              <div className={styles.detailRow}>
                <div className={styles.detailIcon}>
                  <Mail size={16} />
                </div>
                <div className={styles.detailInfo}>
                  <span className={styles.detailLabel}>דוא"ל</span>
                  <span className={styles.detailValue}>{user.Email || 'לא צוין'}</span>
                </div>
              </div>
              <div className={styles.detailRow}>
                <div className={styles.detailIcon}>
                  <Phone size={16} />
                </div>
                <div className={styles.detailInfo}>
                  <span className={styles.detailLabel}>טלפון</span>
                  <span className={styles.detailValue}>{user.Phone || 'לא צוין'}</span>
                </div>
              </div>
            </div>
          </div>

          {/* Apartment Information */}
          <div className={styles.detailSection}>
            <h3 className={styles.sectionTitle}>
              <Home size={20} />
              פרטי הדירה
            </h3>
            <div className={styles.sectionContent}>
              <div className={styles.detailRow}>
                <div className={styles.detailIcon}>
                  <Home size={16} />
                </div>
                <div className={styles.detailInfo}>
                  <span className={styles.detailLabel}>מספר דירה</span>
                  <span className={styles.detailValue}>{user.ApartmentNumber || 'לא צוין'}</span>
                </div>
              </div>
              <div className={styles.detailRow}>
                <div className={styles.detailIcon}>
                  <Building size={16} />
                </div>
                <div className={styles.detailInfo}>
                  <span className={styles.detailLabel}>קומה</span>
                  <span className={styles.detailValue}>{user.FloorNumber || 'לא צוין'}</span>
                </div>
              </div>
              <div className={styles.detailRow}>
                <div className={styles.detailIcon}>
                  <UsersIcon size={16} />
                </div>
                <div className={styles.detailInfo}>
                  <span className={styles.detailLabel}>סוג קשר</span>
                  <span className={styles.detailValue}>{user.RelationshipType || 'לא צוין'}</span>
                </div>
              </div>
              <div className={styles.detailRow}>
                <div className={styles.detailIcon}>
                  <MapPin size={16} />
                </div>
                <div className={styles.detailInfo}>
                  <span className={styles.detailLabel}>סכום חודשי</span>
                  <span className={styles.detailValueHighlight}>₪{user.VaadMonthly || 0}</span>
                </div>
              </div>
              {user.ParkingNumber && (
                <div className={styles.detailRow}>
                  <div className={styles.detailIcon}>
                    <MapPin size={16} />
                  </div>
                  <div className={styles.detailInfo}>
                    <span className={styles.detailLabel}>חניות</span>
                    <span className={styles.detailValue}>{user.ParkingNumber}</span>
                  </div>
                </div>
              )}
              {user.ChargingStation !== undefined && user.ChargingStation !== null && (
                <div className={styles.detailRow}>
                  <div className={styles.detailIcon}>
                    <MapPin size={16} />
                  </div>
                  <div className={styles.detailInfo}>
                    <span className={styles.detailLabel}>עמדת טעינה</span>
                    <span className={styles.detailValue}>{user.ChargingStation ? 'כן' : 'לא'}</span>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Owner Information - Only for tenants */}
          {user.RelationshipType === 'שוכר' && (user.OwnerName || user.OwnerPhone) && (
            <div className={styles.detailSection}>
              <h3 className={styles.sectionTitle}>
                <Shield size={20} />
                פרטי בעלים
              </h3>
              <div className={styles.sectionContent}>
                {user.OwnerName && (
                  <div className={styles.detailRow}>
                    <div className={styles.detailIcon}>
                      <User size={16} />
                    </div>
                    <div className={styles.detailInfo}>
                      <span className={styles.detailLabel}>שם בעלים</span>
                      <span className={styles.detailValue}>{user.OwnerName}</span>
                    </div>
                  </div>
                )}
                {user.OwnerPhone && (
                  <div className={styles.detailRow}>
                    <div className={styles.detailIcon}>
                      <Phone size={16} />
                    </div>
                    <div className={styles.detailInfo}>
                      <span className={styles.detailLabel}>טלפון בעלים</span>
                      <span className={styles.detailValue}>{user.OwnerPhone}</span>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* System Information */}
          <div className={styles.detailSection}>
            <h3 className={styles.sectionTitle}>
              <Settings size={20} />
              מידע מערכת
            </h3>
            <div className={styles.sectionContent}>
              <div className={styles.detailRow}>
                <div className={styles.detailIcon}>
                  <User size={16} />
                </div>
                <div className={styles.detailInfo}>
                  <span className={styles.detailLabel}>מזהה משתמש</span>
                  <span className={styles.detailValueMuted}>{user.UserID || 'לא צוין'}</span>
                </div>
              </div>
              <div className={styles.detailRow}>
                <div className={styles.detailIcon}>
                  <Home size={16} />
                </div>
                <div className={styles.detailInfo}>
                  <span className={styles.detailLabel}>מזהה דירה</span>
                  <span className={styles.detailValueMuted}>{user.ApartmentID || 'לא צוין'}</span>
                </div>
              </div>
              <div className={styles.detailRow}>
                <div className={styles.detailIcon}>
                  <MapPin size={16} />
                </div>
                <div className={styles.detailInfo}>
                  <span className={styles.detailLabel}>עיר</span>
                  <span className={styles.detailValue}>{user.City || 'לא צוין'}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
        
        {/* Footer */}
        <div className={styles.userModalFooter}>
          <button
            onClick={onClose}
            className={styles.userCloseButton}
          >
            <Settings size={16} />
            סגור
          </button>
        </div>
      </div>
  );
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

  const getSeverityColor = (severity) => {
    switch (severity) {
      case 'low': return styles.severityLow || 'text-green-600 bg-green-50 border-green-200';
      case 'medium': return styles.severityMedium || 'text-yellow-600 bg-yellow-50 border-yellow-200';
      case 'high': return styles.severityHigh || 'text-orange-600 bg-orange-50 border-orange-200';
      case 'critical': return styles.severityCritical || 'text-red-600 bg-red-50 border-red-200';
      default: return styles.severityDefault || 'text-gray-600 bg-gray-50 border-gray-200';
    }
  };

  const getSeverityIcon = (severity) => {
    switch (severity) {
      case 'low': return '✓';
      case 'medium': return '⚠';
      case 'high': return '⚠';
      case 'critical': return '🗑';
      default: return 'ℹ';
    }
  };

  if (!isOpen) return null;

  return (
    <div className={styles.modalOverlay} onClick={onClose}>
      <div className={styles.modalContent} onClick={e => e.stopPropagation()}>
        {!showConfirmation ? (
          <>
            {/* Main deletion options dialog */}
            <div className={styles.modalHeader}>
              <h3>הסרת משתמש: {user?.FullName}</h3>
              <p>בחר את סוג ההסרה המתאים:</p>
            </div>

            {loading && deletionOptions.length === 0 ? (
              <div className={styles.loadingContainer}>
                <Loader size={24} className={styles.loadingSpinner} />
                <p>טוען אפשרויות...</p>
              </div>
            ) : (
              <div className={styles.optionsContainer}>
                {deletionOptions.map((option, index) => (
                  <button
                    key={index}
                    onClick={() => handleActionSelect(option)}
                    disabled={option.disabled || loading}
                    className={`${styles.optionButton} ${getSeverityColor(option.severity)} ${
                      option.disabled ? styles.disabled : ''
                    }`}
                  >
                    <div className={styles.optionContent}>
                      <span className={styles.severityIcon}>
                        {getSeverityIcon(option.severity)}
                      </span>
                      <div className={styles.optionText}>
                        <div className={styles.optionLabel}>{option.label}</div>
                        <div className={styles.optionDescription}>{option.description}</div>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}

            <div className={styles.modalActions}>
              <button
                onClick={onClose}
                className={styles.cancelButton}
                disabled={loading}
              >
                ביטול
              </button>
            </div>
          </>
        ) : (
          <>
            {/* Confirmation dialog */}
            <div className={styles.modalHeader}>
              <h3 className={styles.confirmationTitle}>
                <AlertTriangle size={24} />
                אישור פעולה
              </h3>
              <p>האם אתה בטוח שברצונך לבצע: <strong>{selectedAction?.label}</strong>?</p>
              <p className={styles.confirmationDescription}>{selectedAction?.description}</p>
              
              {selectedAction?.severity === 'critical' && (
                <div className={styles.confirmationInput}>
                  <label>הקלד "מחק" לאישור:</label>
                  <input
                    type="text"
                    value={confirmText}
                    onChange={(e) => setConfirmText(e.target.value)}
                    placeholder="מחק"
                    className={styles.confirmationTextInput}
                  />
                </div>
              )}
            </div>

            <div className={styles.modalActions}>
              <button
                onClick={() => {
                  setShowConfirmation(false);
                  setConfirmText('');
                }}
                className={styles.cancelButton}
                disabled={loading}
              >
                ביטול
              </button>
              <button
                onClick={() => executeAction(selectedAction)}
                disabled={
                  loading || 
                  (selectedAction?.severity === 'critical' && confirmText !== 'מחק')
                }
                className={styles.confirmButton}
              >
                {loading ? 'מבצע...' : 'אישור'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

// ActionDropdown Component - With React Portal
const UserActionDropdown = ({ user, buildingId, apartmentId, onEdit, onDelete, loading }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [position, setPosition] = useState({ top: 0, left: 0 });
  const dropdownRef = useRef(null);
  const buttonRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target) &&
          buttonRef.current && !buttonRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  useEffect(() => {
    if (isOpen && buttonRef.current) {
      const rect = buttonRef.current.getBoundingClientRect();
      setPosition({
        top: rect.bottom + window.scrollY + 5,
        left: rect.left + window.scrollX
      });
    }
  }, [isOpen]);

  const handleToggle = () => {
    if (!isOpen && buttonRef.current) {
      const rect = buttonRef.current.getBoundingClientRect();
      setPosition({
        top: rect.bottom + window.scrollY + 5,
        left: rect.left + window.scrollX
      });
    }
    setIsOpen(!isOpen);
  };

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

  const isManager = user.IsManager === "כן";
  const actions = [
    {
      label: '✏️ ערוך',
      onClick: () => onEdit(user),
      disabled: loading
    }
  ];

  // Add context-specific quick actions
  if (apartmentId) {
    actions.push({
      label: '👤 הסר מדירה',
      onClick: handleQuickRemoveFromApartment,
      disabled: loading
    });
  }

  if (isManager) {
    actions.push({
      label: '🛡️ הסר ניהול',
      onClick: handleQuickRemoveManagerRole,
      disabled: loading
    });
  }

  // Add smart deletion option
  actions.push({
    label: '🗑️ אפשרויות הסרה',
    onClick: () => onDelete(user),
    disabled: loading,
    className: styles.dangerAction
  });

  return (
    <>
      <button
        ref={buttonRef}
        className={`${styles.dropdownTrigger} ${loading ? styles.disabled : ''}`}
        onClick={handleToggle}
        disabled={loading}
      >
        <span>⋯</span>
      </button>
      {isOpen && ReactDOM.createPortal(
        <div
          ref={dropdownRef}
          className={styles.dropdownMenuPortal}
          style={{
            position: 'fixed',
            top: `${position.top}px`,
            left: `${position.left}px`,
            zIndex: 2147483647
          }}
        >
          {actions.map((action, index) => (
            <button
              key={index}
              className={`${styles.dropdownItem} ${action.className || ''} ${action.disabled ? styles.disabled : ''}`}
              onClick={() => {
                action.onClick();
                setIsOpen(false);
              }}
              disabled={action.disabled}
            >
              {action.label}
            </button>
          ))}
        </div>,
        document.body
      )}
    </>
  );
};

// Enhanced UserCard Component for Mobile View
const UserCard = ({ user, buildingId, onEdit, onDelete, getRoleDisplay, getRoleColor }) => {
  return (
    <div className={styles.dataCard}>
      <div className={styles.cardHeader}>
        <div className={styles.cardTitle}>
          <div className={styles.cardIcon}>
            <User size={18} />
          </div>
          <span>{user.FullName}</span>
        </div>
        <span className={`${styles.roleBadge} ${getRoleColor(user)}`}>
          {getRoleDisplay(user)}
        </span>
      </div>

      <div className={styles.cardBody}>
        <div className={styles.cardInfo}>
          <Mail size={16} />
          <span>{user.Email}</span>
        </div>

        <div className={styles.cardInfo}>
          <Phone size={16} />
          <span>{user.Phone}</span>
        </div>

        <div className={styles.cardInfo}>
          <Building size={16} />
          <span>קומה: {user.FloorNumber || 'לא צוין'}</span>
        </div>

        <div className={styles.cardInfo}>
          <Home size={16} />
          <span>דירה: {user.ApartmentNumber || 'לא צוין'}</span>
        </div>

        <div className={styles.cardInfo}>
          <UsersIcon size={16} />
          <span>הגדרות: {user.RelationshipType || 'לא צוין'}</span>
        </div>

        <div className={styles.cardInfo}>
          <MapPin size={16} />
          <span>סכום חודשי: ₪{user.VaadMonthly || 0}</span>
        </div>

        {user.ParkingNumber && (
          <div className={styles.cardInfo}>
            <MapPin size={16} />
            <span>חניות: {user.ParkingNumber}</span>
          </div>
        )}

        {user.ChargingStation !== undefined && user.ChargingStation !== null && (
          <div className={styles.cardInfo}>
            <MapPin size={16} />
            <span>עמדת טעינה: {user.ChargingStation ? 'כן' : 'לא'}</span>
          </div>
        )}

        {/* Owner Information - Show only for tenants */}
        {user.RelationshipType === 'שוכר' && (user.OwnerName || user.OwnerPhone) && (
          <>
            {user.OwnerName && (
              <div className={styles.cardInfo}>
                <User size={16} />
                <span>שם בעלים: {user.OwnerName}</span>
              </div>
            )}
            {user.OwnerPhone && (
              <div className={styles.cardInfo}>
                <Phone size={16} />
                <span>טלפון בעלים: {user.OwnerPhone}</span>
              </div>
            )}
          </>
        )}


        <div className={styles.cardActions}>
          <button
            className={styles.editButton}
            onClick={() => onEdit(user)}
            title="עריכה"
            aria-label={`עריכת ${user.FullName}`}
          >
            <Edit size={18} />
          </button>
          <button
            className={styles.deleteButton}
            onClick={() => onDelete(user)}
            title="אפשרויות הסרה"
            aria-label={`הסרת ${user.FullName}`}
          >
            <Trash size={18} />
          </button>
        </div>
      </div>
    </div>
  );
};

// Column Settings Modal Component
const ColumnSettingsModal = ({ isOpen, onClose, visibleColumns, toggleColumn, resetColumns }) => {
  if (!isOpen) return null;

  const columnOptions = [
    { key: 'name', label: 'שם', icon: User },
    { key: 'phone', label: 'טלפון', icon: Phone },
    { key: 'floor', label: 'קומה', icon: Building },
    { key: 'apartment', label: 'דירה', icon: Home },
    { key: 'relationshipType', label: 'סוג קשר', icon: UsersIcon },
    { key: 'monthlyAmount', label: 'סכום חודשי', icon: MapPin },
    { key: 'permissions', label: 'הרשאות משתמש', icon: Shield },
    { key: 'actions', label: 'פעולות', icon: Settings }
  ];

  return (
    <div className={styles.modalOverlay} onClick={onClose}>
      <div className={`${styles.modalContent} ${styles.columnSettingsModal}`} onClick={e => e.stopPropagation()}>
        <div className={styles.modalHeader}>
          <h3>
            <Settings size={20} />
            הגדרות עמודות
          </h3>
          <p>בחר אילו עמודות להציג בטבלה</p>
          <button
            onClick={onClose}
            className={styles.userModalCloseButton}
            aria-label="סגור"
          >
            <X size={20} />
          </button>
        </div>

        <div className={styles.columnOptionsContainer}>
          {columnOptions.map(({ key, label, icon: Icon }) => (
            <div key={key} className={styles.columnOption}>
              <label className={styles.columnLabel}>
                <input
                  type="checkbox"
                  checked={visibleColumns[key]}
                  onChange={() => toggleColumn(key)}
                  className={styles.columnCheckbox}
                />
                <div className={styles.columnOptionContent}>
                  <Icon size={16} />
                  <span>{label}</span>
                  {visibleColumns[key] ? (
                    <Eye size={14} className={styles.visibilityIcon} />
                  ) : (
                    <EyeOff size={14} className={styles.visibilityIcon} />
                  )}
                </div>
              </label>
            </div>
          ))}
        </div>

        <div className={styles.modalActions}>
          <button
            onClick={resetColumns}
            className={styles.resetButton}
            title="איפוס להגדרות ברירת המחדל"
          >
            <RotateCcw size={16} />
            איפוס
          </button>
          <button
            onClick={onClose}
            className={styles.confirmButton}
          >
            <Settings size={16} />
            סגור
          </button>
        </div>
      </div>
    </div>
  );
};

// Enhanced Stats Card Component
const StatCard = ({ icon: Icon, title, value, color = "primary" }) => {
  return (
    <div className={styles.statCard}>
      <div className={styles.statIcon} style={{ color: `var(--${color}-color)` }}>
        <Icon size={24} />
      </div>
      <div>
        <h3>{title}</h3>
        <p className={styles.statValue}>{value}</p>
      </div>
    </div>
  );
};

const Users = () => {
  const [residents, setResidents] = useState([]);
  const [filteredResidents, setFilteredResidents] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedApartment, setSelectedApartment] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [residentsPerPage, setResidentsPerPage] = useState(10);
  const [activeTab, setActiveTab] = useState('all');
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
  const [showColumnSettings, setShowColumnSettings] = useState(false);

  // Sorting states - Changed to default sort by apartment
  const [sortColumn, setSortColumn] = useState('apartment');
  const [sortDirection, setSortDirection] = useState('asc');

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

  const resetColumns = () => {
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
  };

  // Sorting function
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

  // Handle column header click for sorting
  const handleSort = (column) => {
    let newDirection = 'asc';

    if (sortColumn === column) {
      newDirection = sortDirection === 'asc' ? 'desc' : 'asc';
    }

    setSortColumn(column);
    setSortDirection(newDirection);
  };

  // Get sort icon for column header
  const getSortIcon = (column) => {
    if (sortColumn !== column) {
      return <ArrowUpDown size={14} className={styles.sortIcon} />;
    }

    return sortDirection === 'asc'
      ? <ChevronUp size={14} className={styles.sortIconActive} />
      : <ChevronDown size={14} className={styles.sortIconActive} />;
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

  // Improved outside click handler for UsersManagement
  useEffect(() => {
    const handleClickOutside = (event) => {
      const actionButtonGroup = document.querySelector(`.${styles.actionButtonGroup}`);
      if (actionButtonGroup && !actionButtonGroup.contains(event.target)) {
        setShowDropdown(false);
      }
    };

    if (showDropdown) {
      setTimeout(() => {
        document.addEventListener('click', handleClickOutside);
        document.addEventListener('touch', handleClickOutside);
      }, 100);
    }

    return () => {
      document.removeEventListener('click', handleClickOutside);
      document.removeEventListener('touch', handleClickOutside);
    };
  }, [showDropdown, styles.actionButtonGroup]);

  const loadUsers = async () => {
    try {
      setLoading(true);
      const userData = JSON.parse(localStorage.getItem('user'));
      const buildingId = userData?.buildingId;

      if (!buildingId) {
        setResidents([]);
        return;
      }

      const data = await getListUsers(buildingId);

      const transformedData = data.map(user => ({
        UserID: user.userID || user.UserID,
        FullName: user.fullName || user.FullName,
        Email: user.email || user.Email,
        Phone: user.phone || user.Phone,
        PasswordHash: user.passwordHash || user.PasswordHash || '', // Add password field
        IsVaad: user.isVaad || user.IsVaad || false,
        IsTenant: user.isTenant || user.IsTenant || false,
        IsManager: user.isManager || user.IsManager || false,
        RelationshipType: user.relationshipType || user.RelationshipType || 'שוכר',
        OwnerName: user.ownerName || user.OwnerName || '',
        OwnerPhone: user.ownerPhone || user.OwnerPhone || '',
        TenantName: user.tenantName || user.TenantName || '', // Add tenant name
        TenantPhone: user.tenantPhone || user.TenantPhone || '', // Add tenant phone
        ApartmentNumber: user.apartmentNumber || user.ApartmentNumber || 'לא צוין',
        FloorNumber: user.floorNumber || user.FloorNumber || 'לא צוין',
        VaadMonthly: user.vaadMonthly || user.VaadMonthly || 0,
        ApartmentID: user.apartmentID || user.ApartmentID || null,
        BuildingId: user.buildingID || user.BuildingID || buildingId,
        City: user.city || user.City || 'תל אביב',
        ParkingNumber: user.parkingNumber || user.ParkingNumber || '',
        ChargingStation: user.chargingStation || user.ChargingStation || false
      }));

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

    if (activeTab === 'committee') {
      filtered = filtered.filter(r => r.IsVaad || r.IsManager);
    } else if (activeTab === 'residents') {
      filtered = filtered.filter(r => r.IsTenant);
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

    filtered = sortData(filtered, sortColumn, sortDirection);

    setFilteredResidents(filtered);
    setCurrentPage(1);
  }, [searchTerm, selectedApartment, residents, activeTab, sortColumn, sortDirection]);

  // Clear filters function
  const clearFilters = () => {
    setSearchTerm('');
    setSelectedApartment('');
    setSortColumn('apartment');
    setSortDirection('asc');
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

  const getRoleDisplay = (user) => {
    const roles = [];
    if (user.IsManager === "כן") roles.push('מנהל');
    if (user.IsVaad === "כן") roles.push('חבר ועד');
    if (user.IsTenant === "כן") roles.push('דייר');

    return roles.length > 0 ? roles.join(', ') : 'לא מוגדר';
  };

  const handleDropdownToggle = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setShowDropdown(!showDropdown);
  };

  const getRoleColor = (user) => {
    if (user.IsManager) return styles.roleAdmin;
    if (user.IsVaad) return styles.roleCommittee;
    if (user.IsTenant) return styles.roleResident;
    return styles.roleResident;
  };

  // Show UserForm if form is active
  if (showForm) {
    return (
      <UserForm
        user={editingUser}
        onSave={handleUserSaved}
        onCancel={() => setShowForm(false)}
      />
    );
  }

  return (
    <div className={styles.usersManagement}>
      <div className={styles.header}>
        <div>
          <h1>ניהול דיירים</h1>
        </div>
        <div className={styles.stats}>
          <StatCard
            icon={UsersIcon}
            title="סה״כ דיירים"
            value={totalResidents}
            color="primary"
          />
          <StatCard
            icon={Shield}
            title="חברי ועד"
            value={totalCommitteeMembers}
            color="secondary"
          />
          <StatCard
            icon={Settings}
            title="מנהלים"
            value={totalAdmins}
            color="danger"
          />
        </div>
      </div>

      <div className={styles.tabs}>
        <button
          className={`${styles.tab} ${activeTab === 'all' ? styles.active : ''}`}
          onClick={() => setActiveTab('all')}
          aria-pressed={activeTab === 'all'}
        >
          <UsersIcon size={18} />
          כל הדיירים ({totalResidents})
        </button>
        <button
          className={`${styles.tab} ${activeTab === 'committee' ? styles.active : ''}`}
          onClick={() => setActiveTab('committee')}
          aria-pressed={activeTab === 'committee'}
        >
          <Shield size={18} />
          ועד ומנהלים ({totalCommitteeMembers})
        </button>
        <button
          className={`${styles.tab} ${activeTab === 'residents' ? styles.active : ''}`}
          onClick={() => setActiveTab('residents')}
          aria-pressed={activeTab === 'residents'}
        >
          <UsersIcon size={18} />
          דיירים ({totalTenants})
        </button>
      </div>

      <div className={styles.actions}>
        <div className={styles.filtersContainer}>
          <div className={styles.searchBar}>
            <input
              type="text"
              placeholder="חיפוש דיירים..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              aria-label="חיפוש דיירים"
            />
            <Search size={20} className={styles.searchIcon} />
          </div>

          <div className={styles.apartmentFilter}>
            <select
              value={selectedApartment}
              onChange={(e) => setSelectedApartment(e.target.value)}
              className={styles.apartmentSelect}
              aria-label="סינון לפי דירה"
            >
              <option value="">כל הדירות</option>
              {uniqueApartments.map(apartment => (
                <option key={apartment} value={apartment}>
                  דירה {apartment}
                </option>
              ))}
            </select>
            <Home size={18} className={styles.filterIcon} />
          </div>

          {(searchTerm || selectedApartment || sortColumn !== 'apartment') && (
            <button
              className={styles.clearFiltersButton}
              onClick={clearFilters}
              title="נקה מסננים"
              aria-label="נקה כל המסננים"
            >
              <Filter size={18} />
              נקה
            </button>
          )}
        </div>

        <div className={styles.buttonsGroup}>
          <button
            className={styles.columnSettingsButton}
            onClick={() => setShowColumnSettings(true)}
            title="הגדרות עמודות"
            aria-label="הגדרות עמודות"
          >
            <Settings size={18} />
            עמודות
          </button>
          
          <div className={styles.actionButtonGroup}>
            <button
              className={styles.addButton}
              onClick={handleAddUser}
              aria-label="הוסף דייר חדש"
            >
              <UserPlus size={20} />
              הוסף דייר חדש
            </button>

            <button
              className={styles.dropdownToggle}
              onClick={handleDropdownToggle}
              onTouchEnd={handleDropdownToggle}
              title="אפשרויות נוספות"
              aria-label="אפשרויות נוספות"
              aria-expanded={showDropdown}
              type="button"
              disabled={isExporting}
            >
              {isExporting ? (
                <Loader size={16} className={styles.loadingIcon} />
              ) : (
                <ChevronDown
                  size={16}
                  style={{
                  transform: showDropdown ? 'rotate(180deg)' : 'rotate(0deg)',
                  transition: 'transform 0.3s ease'
                }}
              />
              )}
            </button>

            {showDropdown && (
              <div className={styles.dropdownSecond} role="menu">
                <button
                  className={styles.dropdownItem}
                  onClick={(e) => {
                    e.stopPropagation();
                    exportToExcel(false);
                    setShowDropdown(false);
                  }}
                  disabled={isExporting || currentResidents.length === 0}
                  role="menuitem"
                  type="button"
                >
                  <FileSpreadsheet size={16} />
                  ייצא עמוד נוכחי לאקסל
                </button>
                
                <button
                  className={styles.dropdownItem}
                  onClick={(e) => {
                    e.stopPropagation();
                    exportToExcel(true);
                    setShowDropdown(false);
                  }}
                  disabled={isExporting || filteredResidents.length === 0}
                  role="menuitem"
                  type="button"
                >
                  <FileSpreadsheet size={16} />
                  ייצא את כל הנתונים לאקסל
                </button>
                
                <div className={styles.dropdownDivider}></div>
                
                <button
                  className={styles.dropdownItem}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleExcelUpload();
                  }}
                  role="menuitem"
                  type="button"
                >
                  <FileSpreadsheet size={16} />
                  העלאה מקובץ Excel/CSV
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {loading ? (
        <div className={styles.loadingContainer} role="status" aria-live="polite">
          <div className={styles.loadingSpinner} aria-hidden="true"></div>
          <p>טוען משתמשים...</p>
        </div>
      ) : (
        <>
          {/* Desktop Table View */}
          <div className={styles.tableContainer}>
            <table className={styles.usersTable} role="table">
              <thead>
                <tr role="row">
                  {visibleColumns.name && (
                    <th
                      className={styles.sortableHeader}
                      onClick={() => handleSort('name')}
                      title="לחץ למיון לפי שם"
                      role="columnheader"
                      aria-sort={sortColumn === 'name' ? (sortDirection === 'asc' ? 'ascending' : 'descending') : 'none'}
                      tabIndex="0"
                    >
                      שם {getSortIcon('name')}
                    </th>
                  )}
                  {visibleColumns.phone && (
                    <th role="columnheader">טלפון</th>
                  )}
                  {visibleColumns.floor && (
                    <th
                      className={styles.sortableHeader}
                      onClick={() => handleSort('floor')}
                      title="לחץ למיון לפי קומה"
                      role="columnheader"
                      aria-sort={sortColumn === 'floor' ? (sortDirection === 'asc' ? 'ascending' : 'descending') : 'none'}
                      tabIndex="0"
                    >
                      קומה {getSortIcon('floor')}
                    </th>
                  )}
                  {visibleColumns.apartment && (
                    <th
                      className={styles.sortableHeader}
                      onClick={() => handleSort('apartment')}
                      title="לחץ למיון לפי מספר דירה"
                      role="columnheader"
                      aria-sort={sortColumn === 'apartment' ? (sortDirection === 'asc' ? 'ascending' : 'descending') : 'none'}
                      tabIndex="0"
                    >
                      דירה {getSortIcon('apartment')}
                    </th>
                  )}
                  {visibleColumns.relationshipType && (
                    <th role="columnheader">סוג קשר</th>
                  )}
                  {visibleColumns.monthlyAmount && (
                    <th role="columnheader">סכום חודשי</th>
                  )}
                  {visibleColumns.permissions && (
                    <th role="columnheader">הרשאות משתמש</th>
                  )}
                  {visibleColumns.actions && (
                    <th role="columnheader">פעולות</th>
                  )}
                </tr>
              </thead>
              <tbody>
                {currentResidents.length > 0 ? (
                  currentResidents.map((user, index) => (
                    <tr 
                      key={`${user.UserID}-${user.Email}-${index}`} 
                      role="row"
                      onClick={() => handleRowClick(user)}
                      className={styles.clickableRow}
                      title="לחץ לצפייה בפרטים"
                    >
                      {visibleColumns.name && (
                        <td className={styles.userName}>{user.FullName}</td>
                      )}
                      {visibleColumns.phone && (
                        <td>{user.Phone}</td>
                      )}
                      {visibleColumns.floor && (
                        <td>{user.FloorNumber || 'לא צוין'}</td>
                      )}
                      {visibleColumns.apartment && (
                        <td>{user.ApartmentNumber || 'לא צוין'}</td>
                      )}
                      {visibleColumns.relationshipType && (
                        <td>{user.RelationshipType || 'לא צוין'}</td>
                      )}
                      {visibleColumns.monthlyAmount && (
                        <td>₪{user.VaadMonthly || 0}</td>
                      )}
                      {visibleColumns.permissions && (
                        <td>
                          <span className={`${styles.roleBadge} ${getRoleColor(user)}`}>
                            {getRoleDisplay(user)}
                          </span>
                        </td>
                      )}
                      {visibleColumns.actions && (
                        <td className={styles.actionsCell} onClick={(e) => e.stopPropagation()}>
                          <UserActionDropdown
                            user={user}
                            buildingId={getBuildingId()}
                            apartmentId={user.ApartmentID}
                            onEdit={handleEditUser}
                            onDelete={handleDeleteUser}
                            loading={loading}
                          />
                        </td>
                      )}
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={Object.values(visibleColumns).filter(Boolean).length} className={styles.noResults}>
                      {searchTerm || selectedApartment ? 'לא נמצאו משתמשים התואמים לחיפוש' : 'אין משתמשים'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Mobile Cards View */}
          <div className={styles.mobileCardsContainer}>
            <div className={styles.cardsGrid} role="grid">
              {currentResidents.length > 0 ? (
                currentResidents.map((user, index) => (
                  <UserCard
                    key={`${user.UserID}-${user.Email}-${index}`}
                    user={user}
                    buildingId={getBuildingId()}
                    onEdit={handleEditUser}
                    onDelete={handleDeleteUser}
                    getRoleDisplay={getRoleDisplay}
                    getRoleColor={getRoleColor}
                  />
                ))
              ) : (
                <div className={styles.emptyState}>
                  {searchTerm || selectedApartment ? 'לא נמצאו משתמשים התואמים לחיפוש' : 'אין משתמשים'}
                </div>
              )}
            </div>
          </div>

          {filteredResidents.length > 0 && (
            <div className={styles.pagination} role="navigation" aria-label="ניווט בין עמודים">
              <div className={styles.paginationControls}>
                <button
                  onClick={() => paginate(currentPage - 1)}
                  disabled={currentPage === 1}
                  className={styles.paginationButton}
                  aria-label="עמוד קודם"
                >
                  <ChevronRight size={20} />
                </button>
                <span className={styles.pageInfo} aria-live="polite">
                  עמוד {currentPage} מתוך {totalPages}
                </span>
                <button
                  onClick={() => paginate(currentPage + 1)}
                  disabled={currentPage === totalPages}
                  className={styles.paginationButton}
                  aria-label="עמוד הבא"
                >
                  <ChevronLeft size={20} />
                </button>
              </div>
              <div className={styles.resultsPerPage}>
                <label htmlFor="results-per-page">תוצאות בעמוד:</label>
                <select
                  id="results-per-page"
                  value={residentsPerPage}
                  onChange={(e) => {
                    setResidentsPerPage(Number(e.target.value));
                    setCurrentPage(1);
                  }}
                >
                  <option value={5}>5</option>
                  <option value={10}>10</option>
                  <option value={15}>15</option>
                  <option value={20}>20</option>
                </select>
              </div>
              <div className={styles.totalInfo} aria-live="polite">
                מציג {indexOfFirstResident + 1}-{Math.min(indexOfLastResident, filteredResidents.length)} מתוך {filteredResidents.length} משתמשים
              </div>
            </div>
          )}
        </>
      )}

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
      />
    </div>
  );
};

export default Users;