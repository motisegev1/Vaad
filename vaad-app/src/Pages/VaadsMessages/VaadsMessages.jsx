import { authStorage } from '../../utils/authStorage';
import React, { useState, useEffect, useRef, useCallback } from 'react';
import styles from './VaadsMessages.module.css';
import SearchableSelect from '../../components/ui/SearchableSelect';
import Spinner from '../../components/ui/Spinner';
import SkeletonLoader from '../../components/ui/SkeletonLoader';
import { Dialog, Button } from '../../components/ui/kit';
import {
  TablePage,
  TableToolbar,
  SegmentedPills,
  TableCard,
  ScrollTable, table,
  clickableRow,
  TableEmptyRow,
  usePagination,
  PaginationFooter,
  useLazyList,
  LazyListFooter,
  useColumnSearch
} from '../../components/ui/TablePage';
import { toast, confirmAction } from '../../components/ui/feedback';
import {
  MessageSquare,
  Calendar,
  Type,
  FileText,
  ArrowRight,
  Building,
  User,
  CheckCircle,
  Clock,
  AlertCircle,
  Send
} from 'lucide-react';
import {
  getVaadsMessages,
  createVaadsMessage,
  updateVaadsMessage,
  deleteVaadsMessage,
  addAnswerToMessage,
  markMessagesAsRead
} from '../../Fetch/fetchVaadsMessages';
import { useVaadsNotifications, NotificationDot } from '../../Pages/VaadsMessages/NotificationService';

// "חיפוש בכל העמודות" drawer
const dayOf = (value) => (value ? new Date(value).toLocaleDateString('he-IL', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '');
const SEARCH_COLUMNS = [
  { key: 'title', label: 'כותרת', value: m => m.headerMessage },
  { key: 'description', label: 'תיאור', value: m => m.description },
  { key: 'building', label: 'בניין', value: m => m.building?.address },
  { key: 'author', label: 'נוצר על ידי', value: m => m.user?.fullName },
  { key: 'status', label: 'סטטוס', value: m => m.status || 'פעיל', type: 'chips' },
  { key: 'answers', label: 'תגובות', value: m => (m.answers?.length ? 'יש תגובות' : 'אין תגובות'), type: 'chips', options: ['יש תגובות', 'אין תגובות'] },
  { key: 'created', label: 'תאריך יצירה', value: m => dayOf(m.createDate) },
  { key: 'updated', label: 'תאריך עדכון', value: m => dayOf(m.updatedDate) }
];

// WhatsApp Style Answers Viewer Dialog Component with Integrated Answer Input
const AnswersViewerDialog = ({ message, isOpen, onClose, formatDate, currentUser, onSubmitAnswer, loading, onMarkAsRead }) => {
  const messagesEndRef = useRef(null);
  const textareaRef = useRef(null);
  const [answerText, setAnswerText] = useState('');
  const [answerError, setAnswerError] = useState('');
  const [localMessage, setLocalMessage] = useState(message);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  // Update local message when prop changes
  useEffect(() => {
    setLocalMessage(message);
  }, [message]);

  useEffect(() => {
    scrollToBottom();
  }, [localMessage?.answers]);

  // Mark message as read when dialog opens
  useEffect(() => {
    if (isOpen && localMessage?.id && onMarkAsRead) {
      onMarkAsRead(localMessage.id);
    }
  }, [isOpen, localMessage?.id, onMarkAsRead]);

  // Real-time message refreshing - ONLY when dialog is open
  useEffect(() => {
    if (!isOpen || !localMessage?.id) return;

    let pollInterval;

    const refreshMessage = async () => {
      try {
        // Get fresh message data
        const freshMessages = await getVaadsMessages();
        const freshMessage = freshMessages.find(m => m.id === localMessage.id);

        if (freshMessage && freshMessage.answers?.length !== localMessage.answers?.length) {
          setLocalMessage(freshMessage);

          // Dispatch event to parent to update main messages list
          window.dispatchEvent(new CustomEvent('messageAnswersUpdated', {
            detail: { messageId: freshMessage.id, message: freshMessage }
          }));
        }
      } catch (error) {
      }
    };

    // Poll every 3 seconds for new messages when dialog is open
    pollInterval = setInterval(refreshMessage, 3000);

    // Also listen for answer events from other users
    const handleNewAnswer = (event) => {
      if (event.detail.messageId === localMessage.id) {
        refreshMessage();
      }
    };

    window.addEventListener('vaadsMessageAnswered', handleNewAnswer);

    return () => {
      if (pollInterval) {
        clearInterval(pollInterval);
      }
      window.removeEventListener('vaadsMessageAnswered', handleNewAnswer);
    };
  }, [isOpen, localMessage?.id, localMessage?.answers?.length]);

  const handleAnswerSubmit = async (e) => {
    e.preventDefault();

    if (!answerText.trim()) {
      setAnswerError('תגובה לא יכולה להיות רקה');
      return;
    }

    if (answerText.length > 1000) {
      setAnswerError('תגובה לא יכולה להיות יותר מ-1000 תווים');
      return;
    }

    try {
      await onSubmitAnswer(answerText.trim());
      setAnswerText('');
      setAnswerError('');

      // IMPORTANT: Refocus the textarea to keep keyboard open on mobile
      setTimeout(() => {
        if (textareaRef.current) {
          textareaRef.current.focus();
        }
      }, 100); // Small delay to ensure the state update is complete

      // Broadcast event for other users
      window.dispatchEvent(new CustomEvent('vaadsMessageAnswered', {
        detail: {
          messageId: localMessage.id,
          answerUserId: currentUser?.userID,
          timestamp: new Date().toISOString()
        }
      }));

    } catch (error) {
      // Even on error, refocus to keep keyboard open
      setTimeout(() => {
        if (textareaRef.current) {
          textareaRef.current.focus();
        }
      }, 100);
    }
  };

  const handleSendButtonClick = (e) => {
    e.preventDefault();
    e.stopPropagation();

    // Prevent the button from taking focus away from textarea
    if (textareaRef.current) {
      textareaRef.current.focus();
    }

    // Trigger the form submission
    handleAnswerSubmit(e);
  };

  const handleTextChange = (e) => {
    setAnswerText(e.target.value);
    setAnswerError('');
  };

  const handleClose = () => {
    setAnswerText('');
    setAnswerError('');
    onClose();
  };

  if (!isOpen || !localMessage) return null;

  const answers = localMessage.answers || [];

  return (
    <div className={styles.dialogOverlay}>
      <div className={styles.dialogContent} style={{ maxWidth: '700px', height: '80vh' }}>
        <div className={styles.dialogHeader}>
          <h3>💬 {localMessage?.headerMessage}</h3>
          <button
            className={styles.closeButton}
            onClick={handleClose}
          >
            ×
          </button>
        </div>

        <div className={styles.whatsappChat}>
          {/* Original Message */}
          <div className={styles.originalMessage}>
            <div className={styles.originalMessageHeader}>
              <div className={styles.originalMessageUser}>
                <User size={16} />
                <span>{localMessage.user?.fullName || 'לא ידוע'}</span>
              </div>
              <div className={styles.originalMessageTime}>
                {formatDate(localMessage.createDate)}
              </div>
            </div>
            <div className={styles.originalMessageContent}>
              <h4>{localMessage.headerMessage}</h4>
              <p>{localMessage.description}</p>
            </div>
          </div>

          {/* Chat Messages */}
          <div className={styles.chatContainer}>
            {answers.length === 0 ? (
              <div className={styles.noAnswers}>
                <MessageSquare size={48} className={styles.noAnswersIcon} />
                <h4>אין תגובות עדיין</h4>
                <p>היה הראשון להגיב להודעה זו</p>
              </div>
            ) : (
              <div className={styles.whatsappMessages}>
                {answers.map((answer, index) => {
                  const isCurrentUser = currentUser && answer.userID === currentUser.userID;

                  return (
                    <div
                      key={`answer-${localMessage.id}-${answer.id || answer.userID || 'unknown'}-${index}`}
                      className={`${styles.messageWrapper} ${isCurrentUser ? styles.myMessage : styles.otherMessage}`}
                    >
                      <div className={styles.messageBubble}>
                        <div className={styles.messageName}>
                          {answer.userName || 'משתמש לא ידוע'}
                        </div>
                        <div className={styles.messageText}>
                          {answer.text}
                        </div>
                        <div className={styles.messageTime}>
                          {formatDate(answer.createdAt)}
                        </div>
                      </div>
                    </div>
                  );
                })}
                <div ref={messagesEndRef} />
              </div>
            )}
          </div>

          {/* Integrated Answer Input */}
          <div className={styles.chatInputContainer}>
            <form onSubmit={handleAnswerSubmit} noValidate className={styles.chatInputForm}>
              <div className={styles.chatInputWrapper}>
                <textarea
                  ref={textareaRef} // ADD THE REF HERE
                  value={answerText}
                  onChange={handleTextChange}
                  placeholder="כתוב תגובה..."
                  rows={1}
                  maxLength={1000}
                  className={`${styles.chatInput} ${answerError ? styles.error : ''}`}
                  disabled={loading}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleAnswerSubmit(e);
                    }
                  }}
                  // ADD THESE MOBILE-SPECIFIC PROPS:
                  onBlur={(e) => {
                    // Prevent blur if the send button was clicked
                    const relatedTarget = e.relatedTarget;
                    if (relatedTarget && relatedTarget.classList.contains(styles.chatSendButton)) {
                      e.preventDefault();
                      setTimeout(() => {
                        if (textareaRef.current) {
                          textareaRef.current.focus();
                        }
                      }, 10);
                    }
                  }}
                />
                <button
                  type="button" // CHANGE FROM "submit" to "button"
                  className={styles.chatSendButton}
                  disabled={loading || !answerText.trim()}
                  aria-busy={loading || undefined}
                  aria-label={loading ? 'שולח תגובה...' : 'שלח תגובה'}
                  title={loading ? 'שולח תגובה...' : undefined}
                  onClick={handleSendButtonClick} // USE THE NEW HANDLER
                  onTouchStart={(e) => {
                    // Prevent focus loss on mobile touch
                    e.preventDefault();
                  }}
                  onMouseDown={(e) => {
                    // Prevent focus loss
                    e.preventDefault();
                  }}
                >
                  {loading ? (
                    <Spinner size="sm" tone="onPrimary" decorative />
                  ) : (
                    <Send size={20} />
                  )}
                </button>
              </div>
              {answerError && <div className={styles.chatInputError}>{answerError}</div>}
              <div className={styles.chatCharCount}>
                {answerText.length}/1000 תווים
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};

// Answer count badge (red with a dot while there are new answers / the message is new)
const AnswerCountBadge = ({ count, highlight, compact = false }) => (
  <div
    className={styles.answersCount}
    title="תגובות"
    style={{
      position: 'relative',
      display: 'inline-flex',
      alignItems: 'center',
      gap: '6px',
      padding: compact ? '6px 10px' : '8px 12px',
      borderRadius: compact ? '6px' : '8px',
      border: highlight ? '2px solid #BE123C' : '2px solid #E5E7EB',
      backgroundColor: highlight ? '#FFF1F2' : '#F9FAFB',
      transition: 'all 0.3s ease',
      minWidth: compact ? '70px' : '80px',
      justifyContent: 'center'
    }}
  >
    <MessageSquare size={compact ? 14 : 16} color={highlight ? '#BE123C' : '#4B5563'} />
    <span
      className={styles.answerCountNumber}
      style={{
        fontWeight: highlight ? 'bold' : 'normal',
        color: highlight ? '#BE123C' : '#495057',
        fontSize: compact ? '13px' : '14px'
      }}
    >
      {count}
    </span>
    {highlight && (
      <NotificationDot
        show={true}
        size="small"
        className={compact ? 'answer-notification-mobile' : 'answer-notification'}
      />
    )}
  </div>
);

// Mobile Card Component (the whole card opens the message dialog)
const VaadsMessageCard = ({
  message,
  onOpen,
  formatDate,
  getStatusIcon,
  getStatusColor,
  newAnswerMessages,
  getAnswerCount,
  isNewMessage
}) => (
  <div
    {...clickableRow(onOpen, `פתח הודעה ${message.headerMessage}`)}
    className={`${styles.messageCard} ${isNewMessage(message.id) ? styles.newMessageCard : ''} cursor-pointer`}
  >
    <div className={styles.cardHeader}>
      <div className={styles.cardTitle}>
        <MessageSquare size={18} className={styles.cardIcon} />
        <span>{message.headerMessage}</span>
        {isNewMessage(message.id) && (
          <span className={styles.newBadge}>חדש!</span>
        )}
      </div>
      <div className={styles.cardActions}>
        <span className={`${styles.statusBadge} ${styles[getStatusColor(message.status)]}`}>
          {getStatusIcon(message.status)}
          {message.status || 'פעיל'}
        </span>
      </div>
    </div>

    <div className={styles.cardBody}>
      <div className={styles.cardRow}>
        <FileText size={16} />
        <span className={styles.messageDescription}>{message.description}</span>
      </div>

      <div className={styles.cardRow}>
        <Building size={16} />
        <span>בניין: {message.building?.address || 'לא צוין'}</span>
      </div>

      <div className={styles.cardRow}>
        <User size={16} />
        <span>נוצר על ידי: {message.user?.fullName || 'לא צוין'}</span>
      </div>

      <div className={styles.cardRow}>
        <Calendar size={16} />
        <span>נוצר: {formatDate(message.createDate)}</span>
      </div>

      {message.updatedDate && (
        <div className={styles.cardRow}>
          <Calendar size={16} />
          <span>עודכן: {formatDate(message.updatedDate)}</span>
        </div>
      )}

      <div className={styles.cardRow}>
        <AnswerCountBadge
          count={getAnswerCount(message.id)}
          highlight={newAnswerMessages.has(message.id) || isNewMessage(message.id)}
          compact
        />
      </div>
    </div>
  </div>
);

// Form Component
const VaadsMessageForm = ({ message, onSave, onCancel }) => {
  const [formData, setFormData] = useState({
    headerMessage: message?.headerMessage || '',
    description: message?.description || '',
    status: message?.status || 'פעיל'
  });
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState({});
  const [currentUser, setCurrentUser] = useState(null);
  const [currentBuilding, setCurrentBuilding] = useState(null);

  useEffect(() => {
    try {
      const userData = JSON.parse(authStorage.getItem('user'));
      if (userData) {
        setCurrentUser({
          userID: userData.userId,
          fullName: userData.name,
          email: userData.email
        });
        setCurrentBuilding({
          buildingID: userData.buildingId,
          address: userData.selectedBuildingInfo?.address || 'לא צוין'
        });
      }
    } catch (error) {
    }
  }, []);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: value
    }));
    if (errors[name]) {
      setErrors(prev => ({
        ...prev,
        [name]: ''
      }));
    }
  };

  const validateForm = () => {
    const newErrors = {};

    if (!formData.headerMessage.trim()) {
      newErrors.headerMessage = 'שדה חובה — יש למלא כותרת';
    } else if (formData.headerMessage.trim().length > 200) {
      newErrors.headerMessage = 'כותרת: עד 200 תווים';
    }

    if (!formData.description.trim()) {
      newErrors.description = 'שדה חובה — יש למלא תיאור';
    } else if (formData.description.trim().length > 1000) {
      newErrors.description = 'תיאור: עד 1000 תווים';
    }

    if (!currentUser?.userID) {
      newErrors.user = 'משתמש לא זמין';
    }

    if (!currentBuilding?.buildingID) {
      newErrors.building = 'בניין לא זמין';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!validateForm()) {
      return;
    }

    setLoading(true);
    try {
      const messageData = {
        headerMessage: formData.headerMessage.trim(),
        description: formData.description.trim(),
        status: formData.status,
        userID: currentUser.userID,
        buildingID: currentBuilding.buildingID
      };

      let savedMessage;
      if (message) {
        savedMessage = await updateVaadsMessage(message.id, messageData);
      } else {
        savedMessage = await createVaadsMessage(messageData);
      }

      onSave(savedMessage);

    } catch (error) {
      toast.error('שגיאה בשמירת ההודעה', error.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={styles.formContainer}>
      <div className={styles.formHeader}>
        <button
          className={styles.backButton}
          onClick={onCancel}
          type="button"
        >
          <ArrowRight size={20} />
        </button>
        <h2>{message ? 'עריכת הודעה משותפת' : 'הוספת הודעה משותפת חדשה'}</h2>
      </div>

      <form noValidate className={styles.messageForm} onSubmit={handleSubmit}>
        <div className={styles.formSection}>
          <h3>פרטי ההודעה</h3>

          <div className={styles.formGroup}>
            <label htmlFor="headerMessage">
              כותרת <span className={styles.required}>*</span>
            </label>
            <input
              type="text"
              id="headerMessage"
              name="headerMessage"
              value={formData.headerMessage}
              onChange={handleChange}
              className={errors.headerMessage ? styles.error : ''}
              placeholder="הכנס כותרת להודעה"
              required
              data-required-message="שדה חובה — יש למלא כותרת"
            />
            {errors.headerMessage && (
              <span className={styles.fieldError}>{errors.headerMessage}</span>
            )}
          </div>

          <div className={styles.formGroup}>
            <label htmlFor="description">
              תיאור <span className={styles.required}>*</span>
            </label>
            <textarea
              id="description"
              name="description"
              value={formData.description}
              onChange={handleChange}
              className={errors.description ? styles.error : ''}
              placeholder="הכנס את תיאור ההודעה"
              required
              data-required-message="שדה חובה — יש למלא תיאור"
              rows={6}
              maxLength={1000}
            />
            {errors.description && (
              <span className={styles.fieldError}>{errors.description}</span>
            )}
            <div className={styles.charCount}>
              {formData.description.length}/1000 תווים
            </div>
          </div>

          <div className={styles.formGroup}>
            <label htmlFor="status">סטטוס</label>
            <SearchableSelect
              id="status"
              name="status"
              value={formData.status}
              onChange={handleChange}
              invalid={!!errors.status}
              triggerClassName="min-h-[44px]"
            >
              <option value="פעיל">פעיל</option>
              <option value="טיפול">בטיפול</option>
              <option value="סגור">סגור</option>
              <option value="דחוי">דחוי</option>
            </SearchableSelect>
            {errors.status && (
              <span className={styles.fieldError}>{errors.status}</span>
            )}
          </div>

          <div className={styles.infoSection}>
            <div className={styles.infoItem}>
              <User size={16} />
              <span>משתמש: {currentUser?.fullName || <Spinner size="sm" label="טוען משתמש..." className="align-middle" />}</span>
            </div>
            <div className={styles.infoItem}>
              <Building size={16} />
              <span>בניין: {currentBuilding?.address || <Spinner size="sm" label="טוען בניין..." className="align-middle" />}</span>
            </div>
          </div>

          {errors.user && <span className={styles.fieldError}>{errors.user}</span>}
          {errors.building && <span className={styles.fieldError}>{errors.building}</span>}
        </div>

        <div className={styles.formActions}>
           <button data-edit
            type="submit"
            className={styles.saveButton}
            disabled={loading || !currentUser?.userID || !currentBuilding?.buildingID}
            aria-busy={loading || undefined}
            style={loading ? { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8, cursor: 'wait' } : undefined}
          >
            {loading && <Spinner size="sm" tone="onPrimary" decorative />}
            {loading ? (message ? 'שומר שינויים...' : 'מוסיף הודעה...') : (message ? 'עדכן הודעה' : 'הוסף הודעה')}
          </button>
          <button
            type="button"
            className={styles.cancelButton}
            onClick={onCancel}
          >
            ביטול
          </button>
         
        </div>
      </form>
    </div>
  );
};

// Record dialog: full message + every per-message action (view & answer, WhatsApp, and for the author edit / delete)
const MessageDialog = ({
  message,
  onClose,
  onEdit,
  onDelete,
  onWhatsAppShare,
  onViewAnswers,
  formatDate,
  getStatusIcon,
  getStatusColor,
  answerCount,
  loading,
  deleting,
  currentUser
}) => {
  const canEditDelete = currentUser && message.user?.userID === currentUser.userID;
  const detail = (label, value) => (
    <div className="flex flex-col gap-0.5 min-w-0">
      <span className="font-label text-label-md text-light-on-surface-variant">{label}</span>
      <span className="text-body-md text-light-on-surface break-words">{value}</span>
    </div>
  );

  return (
    <Dialog
      title={message.headerMessage}
      subtitle={`נוצר: ${formatDate(message.createDate)}`}
      icon="campaign"
      onClose={onClose}
      closeDisabled={deleting}
      size="sm:max-w-lg"
      footer={
        <div className="w-full flex flex-col-reverse sm:flex-row sm:flex-wrap sm:items-center sm:justify-between gap-gutter-sm">
          {canEditDelete ? (
            <Button data-edit
              variant="danger"
              icon="delete"
              className="w-full sm:w-auto"
              onClick={() => onDelete(message.id)}
              disabled={loading}
              loading={deleting}
              loadingText="מוחק..."
            >
              מחיקה
            </Button>
          ) : <span className="hidden sm:block" />}
          <div className="flex flex-col sm:flex-row sm:flex-wrap gap-gutter-sm">
            <Button variant="outline" icon="share" className="w-full sm:w-auto" onClick={() => onWhatsAppShare(message)} disabled={loading}>
              שתף WhatsApp
            </Button>
            {canEditDelete && (
              <Button data-edit variant="outline" icon="edit" className="w-full sm:w-auto" onClick={() => onEdit(message)} disabled={loading}>
                עריכה
              </Button>
            )}
            <Button icon="forum" className="w-full sm:w-auto" onClick={() => onViewAnswers(message)} disabled={loading}>
              צפה והגב ({answerCount})
            </Button>
          </div>
        </div>
      }
    >
      <div className="flex flex-col gap-gutter-md">
        <p className="text-body-md text-light-on-surface whitespace-pre-wrap break-words">{message.description}</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
          {detail('סטטוס', (
            <span className={`${styles.statusBadge} ${styles[getStatusColor(message.status)]}`}>
              {getStatusIcon(message.status)}
              {message.status || 'פעיל'}
            </span>
          ))}
          {detail('בניין', message.building?.address || 'לא צוין')}
          {detail('נוצר על ידי', message.user?.fullName || 'לא צוין')}
          {detail('תאריך עדכון', message.updatedDate ? formatDate(message.updatedDate) : '-')}
        </div>
      </div>
    </Dialog>
  );
};

// Main Component
const VaadsMessages = () => {
  const [messages, setMessages] = useState([]);
  const [searchedMessages, setFilteredMessages] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editingMessage, setEditingMessage] = useState(null);
  const [loading, setLoading] = useState(true);
  // Delete / answer request in flight (they also set `loading`, which the read-tracking effects rely on)
  const [actionBusy, setActionBusy] = useState(null);
  const [currentUser, setCurrentUser] = useState(null);
  // Message whose record dialog is open (looked up in `messages`, so live updates show up)
  const [selectedMessageId, setSelectedMessageId] = useState(null);

  // Answers viewer state
  const [showAnswersViewer, setShowAnswersViewer] = useState(false);
  const [viewingAnswersMessage, setViewingAnswersMessage] = useState(null);

  // Enhanced notification states using NotificationService
  const {
    hasUnread,
    newMessageCount,
    newAnswerCount,
    checkUnreadMessages,
    markAsRead
  } = useVaadsNotifications();

  const [newAnswerMessages, setNewAnswerMessages] = useState(new Set());
  const [newMessages, setNewMessages] = useState(new Set());
  const [lastVisitTime, setLastVisitTime] = useState(null);

  // Statistics
  const totalMessages = messages.length;
  const listLoading = loading && !actionBusy;
  const thisMonthMessages = messages.filter(m => {
    const messageDate = new Date(m.createDate);
    const now = new Date();
    return messageDate.getMonth() === now.getMonth() &&
      messageDate.getFullYear() === now.getFullYear();
  }).length;

  // Load user data
  useEffect(() => {
    try {
      const userData = JSON.parse(authStorage.getItem('user'));
      if (userData) {
        setCurrentUser({
          userID: userData.userId,
          fullName: userData.name,
          email: userData.email,
          buildingID: userData.buildingId,
          buildingAddress: userData.selectedBuildingInfo?.address || 'לא צוין'
        });
      }
    } catch (error) {
    }
  }, []);

  // Load ALL messages from all buildings
  const loadMessages = useCallback(async () => {
    try {
      setLoading(true);
      const data = await getVaadsMessages();
      setMessages(data || []);
    } catch (error) {
      setMessages([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMessages();
  }, [loadMessages]);

  // Enhanced periodic refresh for real-time updates - THIS IS THE KEY FIX
  useEffect(() => {
    // More frequent polling every 10 seconds for real-time updates
    const interval = setInterval(async () => {
      if (!document.hidden) {
        try {
          const freshMessages = await getVaadsMessages();

          setMessages(prevMessages => {
            // Check if any messages have new answers
            let hasUpdates = false;

            const updatedMessages = freshMessages.map(freshMsg => {
              const existingMsg = prevMessages.find(m => m.id === freshMsg.id);

              if (existingMsg) {
                const oldAnswerCount = existingMsg.answers?.length || 0;
                const newAnswerCount = freshMsg.answers?.length || 0;

                if (newAnswerCount > oldAnswerCount) {
                  hasUpdates = true;

                  // Mark as having new answers if not from current user
                  if (currentUser) {
                    const newAnswers = freshMsg.answers?.slice(oldAnswerCount) || [];
                    const hasNewFromOthers = newAnswers.some(answer => answer.userID !== currentUser.userID);

                    if (hasNewFromOthers) {
                      setNewAnswerMessages(prev => {
                        const newSet = new Set(prev);
                        newSet.add(freshMsg.id);
                        return newSet;
                      });

                      // Auto-remove notification after 15 seconds
                      setTimeout(() => {
                        setNewAnswerMessages(prev => {
                          const newSet = new Set(prev);
                          newSet.delete(freshMsg.id);
                          return newSet;
                        });
                      }, 15000);
                    }
                  }
                }

                return freshMsg;
              } else {
                // New message
                hasUpdates = true;

                if (currentUser && freshMsg.user?.userID !== currentUser.userID) {
                  setNewMessages(prev => {
                    const newSet = new Set(prev).add(freshMsg.id);
                    return newSet;
                  });

                  // Auto-remove new message indicator after 10 seconds
                  setTimeout(() => {
                    setNewMessages(prev => {
                      const newSet = new Set(prev);
                      newSet.delete(freshMsg.id);
                      return newSet;
                    });
                  }, 10000);
                }

                return freshMsg;
              }
            });

            if (hasUpdates) {
              return updatedMessages;
            } else {
              return prevMessages;
            }
          });

        } catch (error) {
        }
      }
    }, 10000); // Every 10 seconds instead of 60

    return () => clearInterval(interval);
  }, [currentUser]);

  // ENHANCED: Listen for notification navigation from Layout
  useEffect(() => {
    const handleNotificationNavigation = async (event) => {
      const { userId, preserveNotificationState, fromNotificationClick } = event.detail;

      if (preserveNotificationState && currentUser?.userID === userId) {

        // Function to apply highlighting once everything is ready
        const applyHighlighting = async () => {
          try {
            // Wait for component to be fully ready and messages to load
            let attempts = 0;
            let currentMessages = messages;

            // Keep checking until we have messages (max 10 attempts = 5 seconds)
            while ((!currentMessages || currentMessages.length === 0) && attempts < 10) {
              await new Promise(resolve => setTimeout(resolve, 500));

              // Try to get fresh messages if local messages are empty
              if (!currentMessages || currentMessages.length === 0) {
                try {
                  currentMessages = await getVaadsMessages();
                } catch (error) {
                }
              } else {
                currentMessages = messages;
              }
              attempts++;
            }

            if (!currentMessages || currentMessages.length === 0) {
              return;
            }


            // Use the stored last visit time to determine what's actually new
            const storedLastVisit = localStorage.getItem('vaadsMessagesLastVisit');
            const lastVisitTime = storedLastVisit ? new Date(storedLastVisit) : new Date(Date.now() - 24 * 60 * 60 * 1000);
            

            const messagesToHighlight = new Set();
            const answersToHighlight = new Set();
            let hasActivity = false;

            currentMessages.forEach(message => {
              // Check for messages created since last visit (from other users)
              const messageDate = new Date(message.createDate);
              if (messageDate > lastVisitTime && message.user?.userID !== currentUser.userID) {
                messagesToHighlight.add(message.id);
                hasActivity = true;
              }

              // Check for answers added since last visit (from other users)
              if (message.answers && message.answers.length > 0) {
                const hasNewAnswers = message.answers.some(answer => {
                  const answerDate = new Date(answer.createdAt || answer.timestamp || answer.updatedDate);
                  const isFromOtherUser = answer.userID !== currentUser.userID;
                  const isAfterLastVisit = answerDate > lastVisitTime;
                  
                  if (isFromOtherUser && isAfterLastVisit) {
                  }
                  
                  return isFromOtherUser && isAfterLastVisit;
                });

                if (hasNewAnswers) {
                  answersToHighlight.add(message.id);
                  hasActivity = true;
                }
              }
            });

            if (hasActivity) {

              // Apply highlighting
              setNewMessages(messagesToHighlight);
              setNewAnswerMessages(answersToHighlight);

              // Auto-clear after 20 seconds
              setTimeout(() => {
                setNewMessages(new Set());
                setNewAnswerMessages(new Set());

                // Update last visit and mark as read
                const now = new Date().toISOString();
                localStorage.setItem('vaadsMessagesLastVisit', now);
                setLastVisitTime(now);

                if (currentUser?.userID) {
                  markMessagesAsRead(currentUser.userID).then(() => {
                    markAsRead();
                    window.dispatchEvent(new CustomEvent('vaadsNotificationProcessed'));
                    window.dispatchEvent(new CustomEvent('vaadsMessagesRead', {
                      detail: { userId: currentUser.userID }
                    }));
                  }).catch(() => {});
                }
              }, 20000);
            } else {
              // Still mark as read
              const now = new Date().toISOString();
              localStorage.setItem('vaadsMessagesLastVisit', now);
              setLastVisitTime(now);

              if (currentUser?.userID) {
                markMessagesAsRead(currentUser.userID).then(() => {
                  markAsRead();
                  window.dispatchEvent(new CustomEvent('vaadsNotificationProcessed'));
                  window.dispatchEvent(new CustomEvent('vaadsMessagesRead', {
                    detail: { userId: currentUser.userID }
                  }));
                }).catch(() => {});
              }
            }

          } catch (error) {
            window.dispatchEvent(new CustomEvent('vaadsNotificationProcessed'));
          }
        };

        // Start the highlighting process
        applyHighlighting();
      }
    };

    window.addEventListener('notificationNavigationToVaads', handleNotificationNavigation);

    return () => {
      window.removeEventListener('notificationNavigationToVaads', handleNotificationNavigation);
    };
  }, [currentUser?.userID, markAsRead, messages, loading]);

  // ALSO add this useEffect to handle the case where the event fires before the component is ready
  useEffect(() => {
    // Check if there's a pending notification navigation when component becomes ready
    const checkPendingNotification = () => {
      const isPending = sessionStorage.getItem('isFromNotificationNavigation');
      if (isPending && !loading && messages.length > 0 && currentUser?.userID) {

        // Dispatch the event to trigger highlighting
        window.dispatchEvent(new CustomEvent('notificationNavigationToVaads', {
          detail: {
            userId: currentUser.userID,
            preserveNotificationState: true,
            fromNotificationClick: true
          }
        }));

        // Clear the flag
        sessionStorage.removeItem('isFromNotificationNavigation');
      }
    };

    // Check when component is ready (not loading and has messages)
    if (!loading && messages.length > 0 && currentUser?.userID) {
      checkPendingNotification();
    }
  }, [loading, messages.length, currentUser?.userID]);

  // Enhanced effect for real-time updates
  useEffect(() => {
    // DON'T update last visit time immediately if coming from notification
    const isFromNotification = sessionStorage.getItem('isFromNotificationNavigation');

    if (!isFromNotification) {
      // Normal visit - update last visit time
      const now = new Date().toISOString();
      setLastVisitTime(now);
      localStorage.setItem('vaadsMessagesLastVisit', now);
    } else {
      // Coming from notification - use stored last visit time
      const storedLastVisit = localStorage.getItem('vaadsMessagesLastVisit');
      if (storedLastVisit) {
        setLastVisitTime(storedLastVisit);
      } else {
        // Fallback: 24 hours ago
        const fallback = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
        setLastVisitTime(fallback);
      }
    }

    const handleNewMessage = (event) => {
      const { message } = event.detail;

      setMessages(prev => {
        // Check if message already exists to avoid duplicates
        if (prev.find(m => m.id === message.id)) {
          return prev;
        }
        return [message, ...prev];
      });

      setNewMessages(prev => {
        const newSet = new Set(prev).add(message.id);
        return newSet;
      });

      // Auto-remove "new" status after 10 seconds
      setTimeout(() => {
        setNewMessages(prev => {
          const newSet = new Set(prev);
          newSet.delete(message.id);
          return newSet;
        });
      }, 10000);
    };

    const handleMessageAnswered = (event) => {
      const { messageId, answerUserId, answer } = event.detail;


      // IMPROVED: Always refresh from server to get the most up-to-date data
      const refreshMessageFromServer = async () => {
        try {
          const freshMessages = await getVaadsMessages();
          const freshMessage = freshMessages.find(m => m.id === messageId);

          if (freshMessage) {

            setMessages(prev => prev.map(m =>
              m.id === messageId ? freshMessage : m
            ));

            // Update viewing message if it's the same one
            if (viewingAnswersMessage?.id === messageId) {
              setViewingAnswersMessage(freshMessage);
            }
          }
        } catch (error) {
        }
      };

      // Always refresh from server
      refreshMessageFromServer();

      // Handle notifications for other users
      if (currentUser && answerUserId !== currentUser.userID) {
        setNewAnswerMessages(prev => {
          const newSet = new Set(prev).add(messageId);
          return newSet;
        });

        setTimeout(() => {
          setNewAnswerMessages(prev => {
            const newSet = new Set(prev);
            newSet.delete(messageId);
            return newSet;
          });
        }, 15000);
      }
    };

    const handleMessageUpdated = (event) => {
      const { messageId, message: updatedMessage } = event.detail;

      // Update the message in the list
      setMessages(prev => prev.map(m =>
        m.id === messageId ? updatedMessage : m
      ));

      // Update viewing message if it's the same one
      if (viewingAnswersMessage?.id === messageId) {
        setViewingAnswersMessage(updatedMessage);
      }
    };

    const handleMessageDeleted = (event) => {
      const { messageId } = event.detail;

      // Remove from all states
      setMessages(prev => prev.filter(m => m.id !== messageId));
      setNewMessages(prev => {
        const newSet = new Set(prev);
        newSet.delete(messageId);
        return newSet;
      });
      setNewAnswerMessages(prev => {
        const newSet = new Set(prev);
        newSet.delete(messageId);
        return newSet;
      });
    };

    // Listen for all message events
    window.addEventListener('vaadsMessageCreated', handleNewMessage);
    window.addEventListener('vaadsMessageAnswered', handleMessageAnswered);
    window.addEventListener('vaadsMessageUpdated', handleMessageUpdated);
    window.addEventListener('vaadsMessageDeleted', handleMessageDeleted);
    window.addEventListener('messageAnswersUpdated', handleMessageUpdated);

    return () => {
      window.removeEventListener('vaadsMessageCreated', handleNewMessage);
      window.removeEventListener('vaadsMessageAnswered', handleMessageAnswered);
      window.removeEventListener('vaadsMessageUpdated', handleMessageUpdated);
      window.removeEventListener('vaadsMessageDeleted', handleMessageDeleted);
      window.removeEventListener('messageAnswersUpdated', handleMessageUpdated);
    };
  }, [currentUser?.userID, viewingAnswersMessage?.id]);

  // Function to get answer count for a message
  const getAnswerCount = useCallback((messageId) => {
    const message = messages.find(m => m.id === messageId);
    const count = message?.answers?.length || 0;
    return count;
  }, [messages]);

  // Function to check if message is new
  const isNewMessage = (messageId) => {
    const isNew = newMessages.has(messageId);
    return isNew;
  };

  // Filter messages
  useEffect(() => {
    let filtered = messages;

    if (searchTerm) {
      filtered = filtered.filter(message => {
        const searchLower = searchTerm.toLowerCase();
        return (
          message.headerMessage?.toLowerCase().includes(searchLower) ||
          message.description?.toLowerCase().includes(searchLower) ||
          message.building?.address?.toLowerCase().includes(searchLower) ||
          message.user?.fullName?.toLowerCase().includes(searchLower)
        );
      });
    }

    if (statusFilter) {
      filtered = filtered.filter(message =>
        (message.status || 'פעיל') === statusFilter
      );
    }

    setFilteredMessages(filtered);
  }, [searchTerm, statusFilter, messages]);

  // MODIFIED: More intelligent marking as read - don't immediately mark if came from notification
  useEffect(() => {
    const markMessagesAsReadOnVisit = async () => {
      if (currentUser?.userID) {
        try {
          // Check if this was a notification navigation (if so, delay marking as read)
          const isFromNotification = sessionStorage.getItem('isFromNotificationNavigation');

          if (isFromNotification) {
            sessionStorage.removeItem('isFromNotificationNavigation');
            return;
          }

          // Normal visit - mark as read immediately
          await markMessagesAsRead(currentUser.userID);

          // Mark as read in NotificationService
          markAsRead();

          window.dispatchEvent(new CustomEvent('vaadsMessagesRead', {
            detail: { userId: currentUser.userID }
          }));
        } catch (error) {
        }
      }
    };

    // Only mark as read if not loading and have messages to work with
    if (!loading && currentUser?.userID && messages.length >= 0) {
      markMessagesAsReadOnVisit();
    }
  }, [loading, currentUser?.userID, messages.length, markAsRead]);

  // Pagination (back to page 1 when the search / status change)
  const columnSearch = useColumnSearch(searchedMessages, SEARCH_COLUMNS);
  const filteredMessages = columnSearch.rows;
  const pager = usePagination(filteredMessages, { initialPageSize: 25, resetKeys: [searchTerm, statusFilter, columnSearch.key] });
  const lazy = useLazyList(filteredMessages, { resetKeys: [searchTerm, statusFilter, columnSearch.key] });

  // Function to mark message as read (remove from new messages/answers sets)
  const markMessageAsRead = useCallback((messageId) => {
    setNewAnswerMessages(prev => {
      const newSet = new Set(prev);
      newSet.delete(messageId);
      return newSet;
    });
    setNewMessages(prev => {
      const newSet = new Set(prev);
      newSet.delete(messageId);
      return newSet;
    });

    // Also mark as read in NotificationService
    markAsRead();
  }, [markAsRead]);

  // Event handlers
  const handleAddMessage = () => {
    setEditingMessage(null);
    setShowForm(true);
  };

  const handleEditMessage = (message) => {
    if (currentUser && message.user?.userID === currentUser.userID) {
      setEditingMessage(message);
      setShowForm(true);
    } else {
      toast.info('אינך יכול לערוך הודעה שלא יצרת');
    }
  };

  const handleDeleteMessage = async (id) => {
    const messageToDelete = messages.find(m => m.id === id);

    if (!currentUser || messageToDelete?.user?.userID !== currentUser.userID) {
      toast.info('אינך יכול למחוק הודעה שלא יצרת');
      return;
    }

    const confirmed = await confirmAction({
      title: 'מחיקת הודעה',
      message: 'ההודעה תימחק מלוח ההודעות המשותף.',
      confirmLabel: 'מחק הודעה'
    });
    if (confirmed) {
      try {
        setLoading(true);
        setActionBusy({ type: 'delete', id });
        await deleteVaadsMessage(id);
        const updatedMessages = messages.filter(message => message.id !== id);
        setMessages(updatedMessages);

        // Dispatch deletion event
        const eventDetail = {
          messageId: id,
          userId: currentUser.userID
        };
        window.dispatchEvent(new CustomEvent('vaadsMessageDeleted', {
          detail: eventDetail
        }));
      } catch (error) {
        toast.error('שגיאה במחיקת ההודעה', error.message);
      } finally {
        setLoading(false);
        setActionBusy(null);
      }
    }
  };

  // Submit answer function
  const handleSubmitAnswer = async (answerText) => {
    try {
      setLoading(true);
      setActionBusy({ type: 'answer', id: viewingAnswersMessage.id });

      const answerData = {
        answerText: answerText,
        userID: currentUser?.userID // the server takes the author from the token
      };

      const response = await addAnswerToMessage(viewingAnswersMessage.id, answerData);


      // Update messages with the new answer
      setMessages(prev => prev.map(m => {
        if (m.id === viewingAnswersMessage.id) {
          const updatedMessage = {
            ...m,
            answers: [...(m.answers || []), response.answer],
            updatedDate: new Date().toISOString()
          };

          // Update the viewing message as well
          setViewingAnswersMessage(updatedMessage);

          return updatedMessage;
        }
        return m;
      }));

      // Broadcast event for real-time sync
      const eventDetail = {
        messageId: viewingAnswersMessage.id,
        answerUserId: currentUser?.userID,
        answer: response.answer,
        timestamp: new Date().toISOString(),
        messageTitle: viewingAnswersMessage.headerMessage
      };

      window.dispatchEvent(new CustomEvent('vaadsMessageAnswered', {
        detail: eventDetail
      }));

    } catch (error) {
      toast.error('שגיאה בהוספת התגובה', error.message);
      throw error; // the dialog keeps the typed answer when sending failed
    } finally {
      setLoading(false);
      setActionBusy(null);
    }
  };

  const handleViewAnswers = async (message) => {
    setViewingAnswersMessage(message);
    setShowAnswersViewer(true);

    // Clear the notification dot in Layout by marking messages as read
    if (currentUser?.userID) {
      try {

        // Mark messages as read to clear the Layout red dot
        await markMessagesAsRead(currentUser.userID);

        // Clear notification state
        markAsRead();

        // Clear all local highlighting
        setNewMessages(new Set());
        setNewAnswerMessages(new Set());

        // Update last visit time
        localStorage.setItem('vaadsMessagesLastVisit', new Date().toISOString());

        // Tell Layout that notifications have been processed
        window.dispatchEvent(new CustomEvent('vaadsMessagesRead', {
          detail: { userId: currentUser.userID }
        }));

      } catch (error) {
        // Still clear local state
        setNewMessages(new Set());
        setNewAnswerMessages(new Set());
        markAsRead();
      }
    }
  };

  const handleWhatsAppShare = (message) => {
    const answersText = message.answers && message.answers.length > 0
      ? `\n\n💬 תגובות (${message.answers.length}):\n${message.answers.map(a => `• ${a.userName}: ${a.text}`).join('\n')}`
      : '';

    const whatsappMessage = `📢 הודעה משותפת: ${message.headerMessage}

📝 ${message.description}

🏢 בניין: ${message.building?.address || 'לא צוין'}
👤 נוצר על ידי: ${message.user?.fullName || 'לא צוין'}
📅 תאריך: ${formatDate(message.createDate)}
📊 סטטוס: ${message.status || 'פעיל'}${answersText}

מוזמנים לקרוא ולהגיב!`;

    const encodedMessage = encodeURIComponent(whatsappMessage);
    const whatsappUrl = `https://web.whatsapp.com/send?text=${encodedMessage}`;
    window.open(whatsappUrl, '_blank', 'noopener,noreferrer');
  };

  // Message saved handler
  const handleMessageSaved = (savedMessage) => {
    if (editingMessage) {
      // Message updated
      setMessages(prev => prev.map(m =>
        m.id === savedMessage.id ? savedMessage : m
      ));

      const eventDetail = {
        messageId: savedMessage.id,
        message: savedMessage,
        userId: currentUser.userID
      };

      window.dispatchEvent(new CustomEvent('vaadsMessageUpdated', {
        detail: eventDetail
      }));
    } else {
      // New message created
      setMessages(prev => [savedMessage, ...prev]);

      const eventDetail = {
        message: savedMessage,
        userId: currentUser.userID
      };

      window.dispatchEvent(new CustomEvent('vaadsMessageCreated', {
        detail: eventDetail
      }));
    }
    setShowForm(false);
    setEditingMessage(null);
  };

  // Utility functions
  const formatDate = (dateString) => {
    const date = new Date(dateString);
    return date.toLocaleDateString('he-IL', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  const truncateText = (text, maxLength = 120) => {
    if (text.length <= maxLength) return text;
    return text.substring(0, maxLength) + '...';
  };

  const getStatusIcon = (status) => {
    switch (status) {
      case 'פעיל':
        return <CheckCircle size={14} />;
      case 'טיפול':
        return <Clock size={14} />;
      case 'סגור':
        return <CheckCircle size={14} />;
      case 'דחוי':
        return <AlertCircle size={14} />;
      default:
        return <CheckCircle size={14} />;
    }
  };

  const getStatusColor = (status) => {
    switch (status) {
      case 'פעיל':
        return 'statusActive';
      case 'טיפול':
        return 'statusProcessing';
      case 'סגור':
        return 'statusClosed';
      case 'דחוי':
        return 'statusRejected';
      default:
        return 'statusActive';
    }
  };

  if (showForm) {
    return (
      <VaadsMessageForm
        message={editingMessage}
        onSave={handleMessageSaved}
        onCancel={() => setShowForm(false)}
      />
    );
  }

  const emptyText = searchTerm || statusFilter || columnSearch.active
    ? 'לא נמצאו הודעות התואמות למסננים שנבחרו'
    : 'עדיין לא נוצרו הודעות משותפות';
  const statusCount = (status) => messages.filter(m => (m.status || 'פעיל') === status).length;
  const selectedMessage = selectedMessageId !== null ? messages.find(m => m.id === selectedMessageId) : null;

  return (
    <>
      <TablePage>
        <TableToolbar
          title="הודעות משותפות"
          count={listLoading ? undefined : totalMessages}
          search={{ value: searchTerm, onChange: setSearchTerm, placeholder: 'חיפוש הודעות...' }}
          columnSearch={columnSearch}
          filters={
            <SegmentedPills
              ariaLabel="סינון לפי סטטוס"
              value={statusFilter}
              onChange={setStatusFilter}
              options={[
                { value: '', label: 'הכל', count: totalMessages },
                { value: 'פעיל', label: 'פעיל', count: statusCount('פעיל') },
                { value: 'טיפול', label: 'בטיפול', count: statusCount('טיפול') },
                { value: 'סגור', label: 'סגור', count: statusCount('סגור') },
                { value: 'דחוי', label: 'דחוי', count: statusCount('דחוי') }
              ]}
            />
          }
          actions={
            <Button data-edit icon="add" onClick={handleAddMessage}>
              הוסף הודעה
            </Button>
          }
        />

        <TableCard
          footer={
            <PaginationFooter
              {...pager}
              unit="הודעות"
              summary={listLoading ? undefined : `${thisMonthMessages} הודעות החודש`}
              desktopOnly
            />
          }
        >
          {listLoading ? (
            <SkeletonLoader label="טוען הודעות..." variant="table" columns={8} rows={8} bare />
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden md:block h-full">
                <ScrollTable>
                  <thead className={table.thead}>
                    <tr>
                      <th className={table.th}>כותרת</th>
                      <th className={table.th}>תיאור</th>
                      <th className={table.th}>בניין</th>
                      <th className={table.th}>נוצר על ידי</th>
                      <th className={table.th}>סטטוס</th>
                      <th className={table.th}>תגובות</th>
                      <th className={table.th}>תאריך יצירה</th>
                      <th className={table.th}>תאריך עדכון</th>
                    </tr>
                  </thead>
                  <tbody className={table.tbody}>
                    {pager.pageItems.length > 0 ? (
                      pager.pageItems.map((message) => {
                        const hasNewAnswers = newAnswerMessages.has(message.id);
                        const isNew = isNewMessage(message.id);

                        return (
                          <tr
                            key={message.id}
                            {...clickableRow(() => setSelectedMessageId(message.id), `פתח הודעה ${message.headerMessage}`)}
                            className={`${table.tr} ${isNew ? styles.newMessageRow : ''}`}
                          >
                            <td className={`${table.td} font-semibold`}>
                              <div className="flex items-center gap-gutter-xs">
                                <Type size={16} className="shrink-0 text-light-on-surface-variant" />
                                <span>{message.headerMessage}</span>
                                {isNew && (
                                  <span className={styles.newBadge}>חדש!</span>
                                )}
                              </div>
                            </td>

                            <td className={`${table.td} max-w-[20rem]`}>
                              <span title={message.description}>
                                {truncateText(message.description)}
                              </span>
                            </td>

                            <td className={table.td}>
                              <div className="flex items-center gap-gutter-xs">
                                <Building size={16} className="shrink-0 text-light-on-surface-variant" />
                                <span>{message.building?.address || 'לא צוין'}</span>
                              </div>
                            </td>

                            <td className={table.td}>
                              <div className="flex items-center gap-gutter-xs">
                                <User size={16} className="shrink-0 text-light-on-surface-variant" />
                                <span>{message.user?.fullName || 'לא צוין'}</span>
                              </div>
                            </td>

                            <td className={table.td}>
                              <span className={`${styles.statusBadge} ${styles[getStatusColor(message.status)]}`}>
                                {getStatusIcon(message.status)}
                                {message.status || 'פעיל'}
                              </span>
                            </td>

                            <td className={table.td}>
                              <AnswerCountBadge count={getAnswerCount(message.id)} highlight={hasNewAnswers || isNew} />
                            </td>

                            <td className={`${table.td} whitespace-nowrap tabular-nums`}>{formatDate(message.createDate)}</td>

                            <td className={`${table.td} whitespace-nowrap tabular-nums`}>
                              {message.updatedDate ? formatDate(message.updatedDate) : '-'}
                            </td>
                          </tr>
                        );
                      })
                    ) : (
                      <TableEmptyRow colSpan={8}>
                        <div className="flex flex-col items-center gap-gutter-xs">
                          <MessageSquare size={40} />
                          <span className="font-label text-label-lg">{emptyText}</span>
                          {!searchTerm && !statusFilter && !columnSearch.active && (
                            <span>לחץ על "הוסף הודעה" כדי ליצור את ההודעה הראשונה</span>
                          )}
                        </div>
                      </TableEmptyRow>
                    )}
                  </tbody>
                </ScrollTable>
              </div>

              {/* Mobile Cards */}
              <div className="md:hidden w-full overflow-x-hidden p-gutter-md flex flex-col gap-gutter-md">
                {lazy.visibleItems.length > 0 ? (
                  lazy.visibleItems.map((message) => (
                    <VaadsMessageCard
                      key={message.id}
                      message={message}
                      onOpen={() => setSelectedMessageId(message.id)}
                      formatDate={formatDate}
                      getStatusIcon={getStatusIcon}
                      getStatusColor={getStatusColor}
                      newAnswerMessages={newAnswerMessages}
                      getAnswerCount={getAnswerCount}
                      isNewMessage={isNewMessage}
                    />
                  ))
                ) : (
                  <div className={table.empty}>{emptyText}</div>
                )}
                <LazyListFooter {...lazy} />
              </div>
            </>
          )}
        </TableCard>
      </TablePage>

      {/* Record dialog (row click) */}
      {selectedMessage && (
        <MessageDialog
          message={selectedMessage}
          onClose={() => setSelectedMessageId(null)}
          onEdit={(message) => {
            setSelectedMessageId(null);
            handleEditMessage(message);
          }}
          onDelete={handleDeleteMessage}
          onWhatsAppShare={handleWhatsAppShare}
          onViewAnswers={(message) => {
            setSelectedMessageId(null);
            handleViewAnswers(message);
          }}
          formatDate={formatDate}
          getStatusIcon={getStatusIcon}
          getStatusColor={getStatusColor}
          answerCount={getAnswerCount(selectedMessage.id)}
          loading={loading}
          deleting={actionBusy?.type === 'delete' && actionBusy.id === selectedMessage.id}
          currentUser={currentUser}
        />
      )}

      {/* Answers Viewer Dialog with Integrated Answer Input */}
      {showAnswersViewer && (
        <AnswersViewerDialog
          message={viewingAnswersMessage}
          isOpen={showAnswersViewer}
          onClose={() => {
            setShowAnswersViewer(false);
            setViewingAnswersMessage(null);
          }}
          formatDate={formatDate}
          currentUser={currentUser}
          onSubmitAnswer={handleSubmitAnswer}
          loading={loading}
          onMarkAsRead={markMessageAsRead}
        />
      )}
    </>
  );
};

export default VaadsMessages;
