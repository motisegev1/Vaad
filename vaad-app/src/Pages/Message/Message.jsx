import React, { useState, useEffect } from 'react';
import SearchableSelect from '../../components/ui/SearchableSelect';
import { getMessages, createMessage, updateMessage, deleteMessage, sendMessageEmails } from '../../Fetch/fetchMessage';
import { Icon, Dialog, KpiCard, EmptyState, Spinner, btnPrimary, btnOutline, btnDanger, iconButton, inputBase } from '../../components/ui/kit';

// Message form: `inline` renders as the quick-compose card, otherwise as a dialog
const MessageForm = ({ message, onSave, onCancel, inline = false }) => {
  const [formData, setFormData] = useState({
    title: message?.title || '',
    body: message?.body || ''
  });
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState({});
  const idPrefix = inline ? 'quick-' : '';

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: value
    }));
    // Clear error when user starts typing
    if (errors[name]) {
      setErrors(prev => ({
        ...prev,
        [name]: ''
      }));
    }
  };

  const validateForm = () => {
    const newErrors = {};

    if (!formData.title.trim()) {
      newErrors.title = 'כותרת היא שדה חובה';
    }

    if (!formData.body.trim()) {
      newErrors.body = 'תוכן ההודעה הוא שדה חובה';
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
      const userData = JSON.parse(localStorage.getItem('user'));
      const buildingId = userData?.buildingId;

      if (!buildingId) {
        alert('שגיאה: לא נמצא מזהה בניין');
        return;
      }

      let savedMessage;
      if (message) {
        // Update existing message
        savedMessage = await updateMessage(message.id, formData);
      } else {
        // Create new message
        savedMessage = await createMessage({
          ...formData,
          buildingId: buildingId
        });
      }

      onSave(savedMessage);
      if (inline) {
        setFormData({ title: '', body: '' });
      }
    } catch (error) {
      alert('שגיאה בשמירת ההודעה: ' + error.message);
    } finally {
      setLoading(false);
    }
  };

  // ESC closes the dialog version
  useEffect(() => {
    if (inline) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape' && !loading) onCancel();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [inline, loading, onCancel]);

  const fieldClass = (name) => `${inputBase} ${errors[name] ? '!border-light-error focus:!ring-light-error/20' : ''}`;
  const formId = `${idPrefix}message-form`;

  const fields = (
    <form id={formId} onSubmit={handleSubmit} className="flex flex-col gap-gutter-md" noValidate>
      <div className="flex flex-col gap-gutter-xs">
        <label htmlFor={`${idPrefix}title`} className="font-label text-label-lg text-light-on-surface">כותרת ההודעה <span className="text-light-error">*</span></label>
        <input
          type="text"
          id={`${idPrefix}title`}
          name="title"
          value={formData.title}
          onChange={handleChange}
          placeholder="לדוגמה: שטיפת חניון תת-קרקעי"
          aria-invalid={!!errors.title}
          aria-describedby={errors.title ? `${idPrefix}title-error` : undefined}
          className={`${fieldClass('title')} min-h-[44px]`}
        />
        {errors.title && <span id={`${idPrefix}title-error`} className="font-label text-label-sm text-light-error">{errors.title}</span>}
      </div>

      <div className="flex flex-col gap-gutter-xs">
        <label htmlFor={`${idPrefix}body`} className="font-label text-label-lg text-light-on-surface">תוכן ההודעה <span className="text-light-error">*</span></label>
        <textarea
          id={`${idPrefix}body`}
          name="body"
          value={formData.body}
          onChange={handleChange}
          placeholder="כתבו כאן את ההודעה לדיירים..."
          rows={inline ? 5 : 7}
          aria-invalid={!!errors.body}
          aria-describedby={errors.body ? `${idPrefix}body-error` : undefined}
          className={`${fieldClass('body')} resize-y`}
        />
        {errors.body && <span id={`${idPrefix}body-error`} className="font-label text-label-sm text-light-error">{errors.body}</span>}
      </div>
    </form>
  );

  const submitButton = (
    <button type="submit" form={formId} className={`${btnPrimary} ${inline ? 'w-full' : 'flex-1 sm:flex-none'}`} disabled={loading}>
      {loading ? <Spinner className="w-4 h-4 border-2 border-light-on-primary" /> : <Icon name={message ? 'check' : 'send'} />}
      {loading ? 'שומר...' : (message ? 'עדכן הודעה' : 'פרסם הודעה')}
    </button>
  );

  if (inline) {
    return (
      <div className="p-gutter-lg lg:p-gutter-xl rounded-md bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-gutter-md">
        <div className="flex flex-col gap-gutter-xs">
          <h2 className="font-headline text-title-lg text-light-on-surface">הודעה חדשה</h2>
          <p className="font-label text-label-md text-light-on-surface-variant">ההודעה תפורסם לדיירי הבניין. אחרי הפרסום אפשר לשלוח אותה במייל או לשתף ב-WhatsApp.</p>
        </div>
        {fields}
        {submitButton}
      </div>
    );
  }

  return (
    <Dialog
      title={message ? 'עריכת הודעה' : 'הודעה חדשה'}
      subtitle={message ? message.title : 'הודעה לדיירי הבניין'}
      icon={message ? 'edit_note' : 'campaign'}
      onClose={onCancel}
      closeDisabled={loading}
      size="sm:max-w-xl"
      footer={(
        <>
          <button type="button" className={`${btnOutline} flex-1 sm:flex-none`} onClick={onCancel} disabled={loading}>ביטול</button>
          {submitButton}
        </>
      )}
    >
      {fields}
    </Dialog>
  );
};

const Messages = () => {
  const [messages, setMessages] = useState([]);
  const [filteredMessages, setFilteredMessages] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [messagesPerPage, setMessagesPerPage] = useState(10);
  const [showForm, setShowForm] = useState(false);
  const [editingMessage, setEditingMessage] = useState(null);
  const [loading, setLoading] = useState(true);
  const [buildingId, setBuildingId] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [emailTarget, setEmailTarget] = useState(null);

  // ESC closes the confirm dialogs (the message form handles its own ESC)
  useEffect(() => {
    if (!deleteTarget && !emailTarget) return undefined;
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      setDeleteTarget(null);
      setEmailTarget(null);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [deleteTarget, emailTarget]);

  // Statistics
  const totalMessages = messages.length;
  const thisMonthMessages = messages.filter(m => {
    const messageDate = new Date(m.createDate);
    const now = new Date();
    return messageDate.getMonth() === now.getMonth() &&
      messageDate.getFullYear() === now.getFullYear();
  }).length;

  // Load buildingId on component mount
  useEffect(() => {
    try {
      const storedUser = localStorage.getItem('user');
      const user = storedUser ? JSON.parse(storedUser) : null;

      if (user?.buildingId) {
        setBuildingId(user.buildingId);
      }
    } catch (error) {
      localStorage.removeItem('user');
    }
  }, []);

  // Load messages data
  useEffect(() => {
    if (buildingId) {
      loadMessages();
    }
  }, [buildingId]);

  // Add event listener for building changes
  useEffect(() => {
    const handleBuildingChange = () => {
      const userData = JSON.parse(localStorage.getItem('user'));
      const newBuildingId = userData?.buildingId;

      if (newBuildingId && newBuildingId !== buildingId) {
        setBuildingId(newBuildingId);
      }
    };

    window.addEventListener('buildingChanged', handleBuildingChange);
    window.addEventListener('messageDataChanged', handleBuildingChange);

    return () => {
      window.removeEventListener('buildingChanged', handleBuildingChange);
      window.removeEventListener('messageDataChanged', handleBuildingChange);
    };
  }, [buildingId]);

  const loadMessages = async () => {
    try {
      setLoading(true);

      if (!buildingId) {
        setMessages([]);
        return;
      }

      const data = await getMessages(buildingId);
      setMessages(data);

      // Reset filters and pagination when loading new building data
      setSearchTerm('');
      setCurrentPage(1);

    } catch (error) {
      setMessages([]);
      alert('שגיאה בטעינת ההודעות: ' + error.message);
    } finally {
      setLoading(false);
    }
  };

  // Filter messages based on search term
  useEffect(() => {
    let filtered = messages;

    // Filter by search term
    if (searchTerm) {
      filtered = filtered.filter(message => {
        const searchLower = searchTerm.toLowerCase();
        return (
          message.title?.toLowerCase().includes(searchLower) ||
          message.body?.toLowerCase().includes(searchLower)
        );
      });
    }

    setFilteredMessages(filtered);
    setCurrentPage(1);
  }, [searchTerm, messages]);

  // Clear filters function
  const clearFilters = () => {
    setSearchTerm('');
  };

  // Pagination
  const indexOfLastMessage = currentPage * messagesPerPage;
  const indexOfFirstMessage = indexOfLastMessage - messagesPerPage;
  const currentMessages = filteredMessages.slice(indexOfFirstMessage, indexOfLastMessage);
  const totalPages = Math.ceil(filteredMessages.length / messagesPerPage);

  const paginate = (pageNumber) => {
    if (pageNumber > 0 && pageNumber <= totalPages) {
      setCurrentPage(pageNumber);
    }
  };

  const handleAddMessage = () => {
    setEditingMessage(null);
    setShowForm(true);
  };

  const handleEditMessage = (message) => {
    setEditingMessage(message);
    setShowForm(true);
  };

  // Confirmation happens in the delete dialog
  const handleDeleteMessage = async (id) => {
    try {
      setLoading(true);
      await deleteMessage(id);
      const updatedMessages = messages.filter(message => message.id !== id);
      setMessages(updatedMessages);
    } catch (error) {
      alert('שגיאה במחיקת ההודעה: ' + error.message);
    } finally {
      setLoading(false);
    }
  };

  const handleWhatsAppShare = (message) => {
    // Create WhatsApp message with message content
    const whatsappMessage = `📢 הודעה מועד הבית: ${message.title}

📝 ${message.body}

תאריך: ${formatDate(message.createDate)}

מוזמנים לקרוא ולהגיב!`;

    // Encode the message for URL
    const encodedMessage = encodeURIComponent(whatsappMessage);

    // Create WhatsApp Web URL
    const whatsappUrl = `https://web.whatsapp.com/send?text=${encodedMessage}`;

    // Open in new tab
    window.open(whatsappUrl, '_blank', 'noopener,noreferrer');
  };

  // Confirmation happens in the email dialog
  const handleSendEmails = async (message) => {
    setLoading(true);
    try {
      const result = await sendMessageEmails(buildingId, message.id);

      if (result.success) {
        alert(`ההודעה נשלחה בהצלחה! ${result.sentCount} מתוך ${result.totalCount} מיילים נשלחו.`);
      } else {
        alert(`שגיאה בשליחת ההודעה: ${result.message}`);
      }
    } catch (error) {
      alert(`שגיאה בשליחת ההודעה: ${error.message}`);
    } finally {
      setLoading(false);
    }
  };

  const handleMessageSaved = (savedMessage) => {
    if (editingMessage) {
      // Update existing message
      setMessages(prev => prev.map(m =>
        m.id === savedMessage.id ? savedMessage : m
      ));
    } else {
      // Add new message
      setMessages(prev => [savedMessage, ...prev]);
    }
    setShowForm(false);
    setEditingMessage(null);
  };

  // Quick compose (desktop card) only ever creates
  const handleQuickSaved = (savedMessage) => {
    setMessages(prev => [savedMessage, ...prev]);
  };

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

  const emptyText = searchTerm ? 'לא נמצאו הודעות התואמות לחיפוש' : 'אין הודעות';
  const actionButton = 'inline-flex items-center gap-gutter-xs px-gutter-sm min-h-[32px] rounded border border-light-outline-variant font-label text-label-md text-light-on-surface hover:bg-light-surface-container-low transition-colors duration-state-change disabled:opacity-50';

  return (
    <div className="tw flex flex-col gap-gutter-lg lg:gap-gutter-xl text-light-on-surface font-body" dir="rtl">
      {/* Title */}
      <div className="flex flex-wrap items-center justify-between gap-gutter-lg">
        <div className="flex flex-col gap-gutter-xs">
          <h1 className="font-headline text-headline-md lg:text-headline-lg text-light-on-surface">הודעות לדיירים</h1>
          <p className="font-body text-body-md text-light-on-surface-variant">פרסום הודעות לדיירי הבניין, שליחה במייל ושיתוף ב-WhatsApp</p>
        </div>
        <button type="button" className={`${btnPrimary} lg:hidden`} onClick={handleAddMessage}>
          <Icon name="add" />
          הודעה חדשה
        </button>
      </div>

      <section aria-label="סיכום הודעות" className="grid grid-cols-2 gap-gutter-sm lg:gap-gutter-lg lg:max-w-2xl">
        <KpiCard label='סה"כ הודעות' value={totalMessages} icon="forum" />
        <KpiCard label="הודעות החודש" value={thisMonthMessages} icon="calendar_month" tone="primary" />
      </section>

      <section className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">
        {/* Quick compose (desktop) */}
        <div className="hidden lg:block lg:col-span-5 lg:sticky lg:top-24">
          <MessageForm inline onSave={handleQuickSaved} onCancel={() => {}} />
        </div>

        {/* Feed */}
        <div className="lg:col-span-7 flex flex-col gap-gutter-md">
          <div className="flex items-center gap-gutter-sm">
            <div className="relative flex-1">
              <Icon name="search" className="text-light-on-surface-variant absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                placeholder="חיפוש לפי כותרת או תוכן..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                aria-label="חיפוש הודעות"
                className={`${inputBase} pr-10`}
              />
            </div>
            {searchTerm && (
              <button type="button" className={`${btnOutline} text-light-on-surface-variant`} onClick={clearFilters} title="נקה חיפוש">
                <Icon name="filter_alt_off" />
                <span className="hidden sm:inline">נקה</span>
              </button>
            )}
          </div>

          {loading && messages.length === 0 ? (
            <div role="status" className="flex flex-col items-center justify-center gap-gutter-md py-section rounded-md border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface-variant">
              <Spinner />
              <p className="font-label text-label-lg">טוען הודעות...</p>
            </div>
          ) : currentMessages.length === 0 ? (
            <div className="rounded-md border border-dashed border-light-outline-variant bg-light-surface-container-lowest">
              <EmptyState icon={searchTerm ? 'search_off' : 'campaign'} text={emptyText} />
            </div>
          ) : (
            currentMessages.map((message) => (
              <article key={message.id} className="p-gutter-md lg:p-gutter-lg rounded-md bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-gutter-sm">
                <div className="flex items-start justify-between gap-gutter-sm">
                  <h3 className="font-headline text-title-md text-light-on-surface break-words min-w-0">{message.title}</h3>
                  <span className="font-mono text-label-sm text-light-on-surface-variant tabular-nums shrink-0 pt-[2px]">{formatDate(message.createDate)}</span>
                </div>
                <p className="font-body text-body-md text-light-on-surface-variant whitespace-pre-line break-words line-clamp-4" title={message.body}>{message.body}</p>
                <div className="flex flex-wrap items-center justify-between gap-gutter-sm pt-gutter-sm border-t border-light-outline-variant/60">
                  <div className="flex items-center gap-gutter-xs">
                    <button type="button" className={actionButton} onClick={() => handleWhatsAppShare(message)} disabled={loading}>
                      <Icon name="share" className="text-light-primary" />
                      WhatsApp
                    </button>
                    <button type="button" className={actionButton} onClick={() => setEmailTarget(message)} disabled={loading}>
                      <Icon name="forward_to_inbox" className="text-light-primary" />
                      שליחה במייל
                    </button>
                  </div>
                  <div className="flex items-center gap-gutter-xs">
                    <button type="button" className={iconButton} onClick={() => handleEditMessage(message)} disabled={loading} aria-label={`עריכת ההודעה ${message.title}`} title="עריכה">
                      <Icon name="edit" />
                    </button>
                    <button type="button" className={`${iconButton} hover:!text-light-error hover:!bg-light-error-container`} onClick={() => setDeleteTarget(message)} disabled={loading} aria-label={`מחיקת ההודעה ${message.title}`} title="מחיקה">
                      <Icon name="delete" />
                    </button>
                  </div>
                </div>
              </article>
            ))
          )}

          {filteredMessages.length > 0 && (
            <nav aria-label="ניווט בין עמודים" className="flex flex-wrap items-center justify-between gap-gutter-md">
              <span className="font-label text-label-md text-light-on-surface-variant tabular-nums">
                מציג {indexOfFirstMessage + 1}–{Math.min(indexOfLastMessage, filteredMessages.length)} מתוך {filteredMessages.length} הודעות
              </span>
              <div className="flex items-center gap-gutter-md">
                <div className="flex items-center gap-gutter-xs">
                  <span className="font-label text-label-md text-light-on-surface-variant whitespace-nowrap">בעמוד:</span>
                  <SearchableSelect
                    value={messagesPerPage}
                    onChange={(e) => {
                      setMessagesPerPage(Number(e.target.value));
                      setCurrentPage(1);
                    }}
                    aria-label="הודעות בעמוד"
                    mono
                    className="w-[80px]"
                  >
                    <option value={5}>5</option>
                    <option value={10}>10</option>
                    <option value={15}>15</option>
                    <option value={20}>20</option>
                  </SearchableSelect>
                </div>
                <div className="flex items-center gap-gutter-xs">
                  <button type="button" onClick={() => paginate(currentPage - 1)} disabled={currentPage === 1} className={iconButton} aria-label="עמוד קודם"><Icon name="chevron_right" /></button>
                  <span className="font-mono text-label-md text-light-on-surface tabular-nums px-gutter-xs whitespace-nowrap">{currentPage} / {totalPages}</span>
                  <button type="button" onClick={() => paginate(currentPage + 1)} disabled={currentPage === totalPages} className={iconButton} aria-label="עמוד הבא"><Icon name="chevron_left" /></button>
                </div>
              </div>
            </nav>
          )}
        </div>
      </section>

      {/* Add / edit dialog */}
      {showForm && (
        <MessageForm
          message={editingMessage}
          onSave={handleMessageSaved}
          onCancel={() => setShowForm(false)}
        />
      )}

      {/* Delete confirmation */}
      {deleteTarget && (
        <Dialog
          title="מחיקת הודעה"
          subtitle={deleteTarget.title}
          icon="delete"
          iconTone="error"
          onClose={() => setDeleteTarget(null)}
          footer={(
            <>
              <button type="button" className={`${btnOutline} flex-1 sm:flex-none`} onClick={() => setDeleteTarget(null)}>ביטול</button>
              <button
                type="button"
                className={`${btnDanger} flex-1 sm:flex-none`}
                onClick={() => {
                  const id = deleteTarget.id;
                  setDeleteTarget(null);
                  handleDeleteMessage(id);
                }}
              >
                <Icon name="delete" />
                מחק
              </button>
            </>
          )}
        >
          <p className="font-body text-body-md text-light-on-surface">האם אתה בטוח שברצונך למחוק הודעה זו?</p>
        </Dialog>
      )}

      {/* Email confirmation */}
      {emailTarget && (
        <Dialog
          title="שליחת ההודעה במייל"
          subtitle={emailTarget.title}
          icon="forward_to_inbox"
          onClose={() => setEmailTarget(null)}
          footer={(
            <>
              <button type="button" className={`${btnOutline} flex-1 sm:flex-none`} onClick={() => setEmailTarget(null)}>ביטול</button>
              <button
                type="button"
                className={`${btnPrimary} flex-1 sm:flex-none`}
                onClick={() => {
                  const message = emailTarget;
                  setEmailTarget(null);
                  handleSendEmails(message);
                }}
              >
                <Icon name="send" />
                שלח לכל הדיירים
              </button>
            </>
          )}
        >
          <p className="font-body text-body-md text-light-on-surface">
            האם אתה בטוח שברצונך לשלוח את ההודעה "{emailTarget.title}" לכל הדיירים בבניין?
          </p>
        </Dialog>
      )}
    </div>
  );
};

export default Messages;
