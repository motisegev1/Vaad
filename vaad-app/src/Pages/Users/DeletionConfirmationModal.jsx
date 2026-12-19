import React, { useState } from 'react';
import { AlertTriangle, X, User } from 'lucide-react';
import styles from './DeletionConfirmationModal.module.css';
import Spinner from '../../components/ui/Spinner';

const DeletionConfirmationModal = ({ 
  isOpen, 
  onClose, 
  onConfirm, 
  user, 
  dependencyInfo, 
  isLoading 
}) => {
  const [selectedAction, setSelectedAction] = useState('cancel');

  if (!isOpen) return null;

  const handleConfirm = () => {
    onConfirm(selectedAction);
  };

  return (
    <div className={styles.modalOverlay} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className={styles.modalContainer}>
        {/* Modal Header */}
        <div className={styles.modalHeader}>
          <div className={styles.headerContent}>
            <AlertTriangle className={styles.warningIcon} size={24} />
            <h3 className={styles.modalTitle}>
              אישור מחיקת משתמש
            </h3>
          </div>
          <button
            onClick={onClose}
            className={styles.closeButton}
            aria-label="סגור חלונית"
            type="button"
          >
            <X size={20} />
          </button>
        </div>

        {/* Modal Body */}
        <div className={styles.modalBody}>
          {/* User Info Card */}
          <div className={styles.userInfoCard}>
            <div className={styles.userInfoHeader}>
              <User className={styles.userIcon} size={16} />
              <span className={styles.userInfoTitle}>פרטי המשתמש</span>
            </div>
            <div className={styles.userDetail}>
              <strong>שם:</strong> {user?.FullName}
            </div>
            <div className={styles.userDetail}>
              <strong>דוא"ל:</strong> {user?.Email}
            </div>
            {user?.ApartmentNumber && user.ApartmentNumber !== 'לא צוין' && (
              <div className={styles.userDetail}>
                <strong>דירה:</strong> {user.ApartmentNumber}
              </div>
            )}
          </div>

          {/* Warning Card - Show only if there are dependencies */}
          {dependencyInfo && !dependencyInfo.canDelete && (
            <div className={styles.warningCard}>
              <div className={styles.warningHeader}>
                <AlertTriangle className={styles.warningHeaderIcon} size={16} />
                <span className={styles.warningHeaderText}>אזהרה - יש נתונים קשורים</span>
              </div>
              
              <div className={styles.warningDescription}>
                למשתמש יש נתונים חשובים במערכת:
              </div>
              
              <ul className={styles.dependenciesList}>
                {dependencyInfo.dependencies?.map((dep, index) => (
                  <li key={index} className={styles.dependencyItem}>
                    <span className={styles.dependencyBullet}></span>
                    {dep}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Actions Section */}
          <div className={styles.actionsSection}>
            <div className={styles.actionsSectionTitle}>בחר פעולה:</div>
            
            {/* Cancel Option */}
            <label className={`${styles.actionOption} ${selectedAction === 'cancel' ? styles.selected : ''}`}>
              <input
                type="radio"
                name="deleteAction"
                value="cancel"
                checked={selectedAction === 'cancel'}
                onChange={(e) => setSelectedAction(e.target.value)}
                className={styles.radioInput}
              />
              <div className={styles.actionContent}>
                <div className={styles.actionTitle}>ביטול</div>
                <div className={styles.actionDescription}>חזור ללא ביצוע שינויים</div>
              </div>
            </label>

            {/* Remove from Building Option */}
            <label className={`${styles.actionOption} ${selectedAction === 'remove' ? styles.selected : ''}`}>
              <input
                type="radio"
                name="deleteAction"
                value="remove"
                checked={selectedAction === 'remove'}
                onChange={(e) => setSelectedAction(e.target.value)}
                className={styles.radioInput}
              />
              <div className={styles.actionContent}>
                <div className={styles.actionTitle}>הסרה מהבניין</div>
                <div className={styles.actionDescription}>
                  הסר את המשתמש מהבניין אך שמור את כל ההיסטוריה
                </div>
              </div>
            </label>

            {/* Full Delete Option - Only show if user can be deleted */}
            {dependencyInfo?.canDelete && (
              <label className={`${styles.actionOption} ${selectedAction === 'delete' ? styles.selected : ''}`}>
                <input
                  type="radio"
                  name="deleteAction"
                  value="delete"
                  checked={selectedAction === 'delete'}
                  onChange={(e) => setSelectedAction(e.target.value)}
                  className={styles.radioInput}
                />
                <div className={styles.actionContent}>
                  <div className={`${styles.actionTitle} ${styles.danger}`}>מחיקה מלאה</div>
                  <div className={styles.actionDescription}>
                    מחק את המשתמש לחלוטין (בטוח רק אם אין נתונים חשובים)
                  </div>
                </div>
              </label>
            )}
          </div>
        </div>

        {/* Modal Footer */}
        <div className={styles.modalFooter}>
          <button
            onClick={onClose}
            className={styles.cancelButton}
            disabled={isLoading}
            type="button"
          >
            ביטול
          </button>
          <button
            onClick={handleConfirm}
            disabled={isLoading || selectedAction === 'cancel'}
            aria-busy={isLoading || undefined}
            className={`${styles.confirmButton} [&[aria-busy=true]:disabled]:cursor-wait`}
            type="button"
          >
            {isLoading ? (
              <>
                <Spinner size="sm" tone="onPrimary" decorative />
                מבצע...
              </>
            ) : (
              'אישור'
            )}
          </button>
        </div>
      </div>
    </div>
  );
};

export default DeletionConfirmationModal;