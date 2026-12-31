import { authStorage } from '../../utils/authStorage';
import React, { useState, useEffect } from 'react';
import SearchableSelect from '../../components/ui/SearchableSelect';
import { CompactPager, clickableRow, useLazyList, LazyListFooter, useIsMdUp } from '../../components/ui/TablePage';
import { toast, confirmAction } from '../../components/ui/feedback';
import { getMessages, createMessage, updateMessage, deleteMessage, sendMessageEmails } from '../../Fetch/fetchMessage';
import { Icon, Dialog, KpiCard, EmptyState, Spinner, SkeletonLoader, skeletonBar, Button, btnPrimary, btnOutline, inputBase } from '../../components/ui/kit';

// Message form: `inline` renders as the quick-compose card, otherwise as a dialog.
// onDelete (edit dialog only): delete button in the footer; the parent confirms.
const MessageForm = ({ message, onSave, onCancel, onDelete, deleting = false, inline = false }) => {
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
      newErrors.title = 'שדה חובה — יש למלא כותרת';
    }

    if (!formData.body.trim()) {
      newErrors.body = 'שדה חובה — יש למלא תוכן להודעה';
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
      const userData = JSON.parse(authStorage.getItem('user'));
      const buildingId = userData?.buildingId;

      if (!buildingId) {
        toast.error('לא נמצא מזהה בניין');
        return;
      }

      const payload = { title: formData.title.trim(), body: formData.body.trim() };
      let savedMessage;
      if (message) {
        // Update existing message
        savedMessage = await updateMessage(message.id, payload);
      } else {
        // Create new message
        savedMessage = await createMessage({
          ...payload,
          buildingId: buildingId
        });
      }

      onSave(savedMessage);
      if (inline) {
        setFormData({ title: '', body: '' });
      }
    } catch (error) {
      toast.error('שגיאה בשמירת ההודעה', error.message);
    } finally {
      setLoading(false);
    }
  };

  // ESC closes the dialog version
  useEffect(() => {
    if (inline) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape' && !loading && !deleting) onCancel();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [inline, loading, deleting, onCancel]);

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
          required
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
          required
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
    <Button data-edit
      type="submit"
      form={formId}
      className={inline ? 'w-full' : 'flex-1 sm:flex-none'}
      loading={loading}
      loadingText={message ? 'שומר שינויים...' : 'מפרסם הודעה...'}
      icon={message ? 'check' : 'send'}
    >
      {message ? 'עדכן הודעה' : 'פרסם הודעה'}
    </Button>
  );

  if (inline) {
    return (
      <div data-edit className="p-gutter-lg lg:p-gutter-xl rounded-md bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-gutter-md">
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
      closeDisabled={loading || deleting}
      size="sm:max-w-xl"
      footer={(
        <>
          {message && onDelete && (
            <Button data-edit variant="danger" icon="delete" className="w-full sm:w-auto sm:me-auto" onClick={() => onDelete(message)} loading={deleting} loadingText="מוחק..." disabled={loading}>
              מחיקה
            </Button>
          )}
          <button type="button" className={`${btnOutline} flex-1 sm:flex-none`} onClick={onCancel} disabled={loading || deleting}>ביטול</button>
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
  const [rowAction, setRowAction] = useState(null); // { id, type: 'delete' | 'email' } while the request runs
  const isMdUp = useIsMdUp();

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
      const storedUser = authStorage.getItem('user');
      const user = storedUser ? JSON.parse(storedUser) : null;

      if (user?.buildingId) {
        setBuildingId(user.buildingId);
      }
    } catch (error) {
      authStorage.removeItem('user');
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
      const userData = JSON.parse(authStorage.getItem('user'));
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
      toast.error('שגיאה בטעינת ההודעות', error.message);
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
  // Mobile: cards load on scroll instead of pages
  const lazy = useLazyList(filteredMessages, { resetKeys: [searchTerm, messages] });
  const visibleMessages = isMdUp ? currentMessages : lazy.visibleItems;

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

  // Delete from inside the edit dialog (with confirmation)
  const handleDeleteMessage = async (message) => {
    const ok = await confirmAction({
      title: 'מחיקת הודעה',
      message: `ההודעה "${message.title}" תימחק מלוח ההודעות של הבניין.`,
      confirmLabel: 'מחק הודעה',
    });
    if (!ok) return;
    const { id } = message;
    try {
      setRowAction({ id, type: 'delete' });
      await deleteMessage(id);
      setMessages(prev => prev.filter(m => m.id !== id));
      setShowForm(false);
      setEditingMessage(null);
      toast.success('ההודעה נמחקה');
    } catch (error) {
      toast.error('שגיאה במחיקת ההודעה', error.message);
    } finally {
      setRowAction(null);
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

  const handleSendEmails = async (message) => {
    const ok = await confirmAction({
      tone: 'primary',
      icon: 'forward_to_inbox',
      confirmIcon: 'send',
      title: 'שליחת ההודעה במייל',
      message: `ההודעה "${message.title}" תישלח במייל לכל הדיירים בבניין.`,
      confirmLabel: 'שלח לכל הדיירים',
    });
    if (!ok) return;
    setRowAction({ id: message.id, type: 'email' });
    try {
      const result = await sendMessageEmails(buildingId, message.id);

      if (result.success) {
        toast.success('ההודעה נשלחה בהצלחה', `${result.sentCount} מתוך ${result.totalCount} מיילים נשלחו.`);
      } else {
        toast.error('שגיאה בשליחת ההודעה', result.message);
      }
    } catch (error) {
      toast.error('שגיאה בשליחת ההודעה', error.message);
    } finally {
      setRowAction(null);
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

  const isRowBusy = (message, type) => rowAction?.id === message.id && rowAction?.type === type;
  const kpiSkeleton = <span className={`${skeletonBar} inline-block align-middle h-8 w-12 rounded-sm`} aria-hidden="true" />;
  const emptyText = searchTerm ? 'לא נמצאו הודעות התואמות לחיפוש' : 'אין הודעות';
  const cardClass = 'p-gutter-md lg:p-gutter-lg rounded-md bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-gutter-sm cursor-pointer hover:bg-light-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary/40 transition-colors';
  const actionButton = 'inline-flex items-center gap-gutter-xs px-gutter-sm min-h-[32px] rounded border border-light-outline-variant font-label text-label-md text-light-on-surface hover:bg-light-surface-container-low transition-colors duration-state-change disabled:opacity-50';

  return (
    <div className="tw flex flex-col gap-gutter-lg lg:gap-gutter-xl text-light-on-surface font-body" dir="rtl">
      {/* Title */}
      <div className="flex flex-wrap items-center justify-between gap-gutter-lg">
        <div className="flex flex-col gap-gutter-xs">
          <h1 className="font-headline text-headline-md lg:text-headline-lg text-light-on-surface">הודעות לדיירים</h1>
          <p className="font-body text-body-md text-light-on-surface-variant">פרסום הודעות לדיירי הבניין, שליחה במייל ושיתוף ב-WhatsApp</p>
        </div>
        <button data-edit type="button" className={`${btnPrimary} lg:hidden`} onClick={handleAddMessage}>
          <Icon name="add" />
          הודעה חדשה
        </button>
      </div>

      <section aria-label="סיכום הודעות" aria-busy={loading || undefined} className="grid grid-cols-2 gap-gutter-sm lg:gap-gutter-lg lg:max-w-2xl">
        <KpiCard label='סה"כ הודעות' value={loading ? kpiSkeleton : totalMessages} icon="forum" />
        <KpiCard label="הודעות החודש" value={loading ? kpiSkeleton : thisMonthMessages} icon="calendar_month" tone="primary" />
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

          {loading ? (
            <SkeletonLoader label="טוען הודעות..." rows={5} />
          ) : visibleMessages.length === 0 ? (
            <div className="rounded-md border border-dashed border-light-outline-variant bg-light-surface-container-lowest">
              <EmptyState icon={searchTerm ? 'search_off' : 'campaign'} text={emptyText} />
            </div>
          ) : (
            visibleMessages.map((message) => (
              <article key={message.id} {...clickableRow(() => handleEditMessage(message), `עריכת ההודעה ${message.title}`)} className={cardClass}>
                <div className="flex items-start justify-between gap-gutter-sm">
                  <h3 className="font-headline text-title-md text-light-on-surface break-words min-w-0">{message.title}</h3>
                  <span className="font-mono text-label-sm text-light-on-surface-variant tabular-nums shrink-0 pt-[2px]">{formatDate(message.createDate)}</span>
                </div>
                <p className="font-body text-body-md text-light-on-surface-variant whitespace-pre-line break-words line-clamp-4" title={message.body}>{message.body}</p>
                <div className="flex flex-wrap items-center justify-between gap-gutter-sm pt-gutter-sm border-t border-light-outline-variant/60">
                  <div className="flex items-center gap-gutter-xs">
                    <button type="button" className={actionButton} onClick={() => handleWhatsAppShare(message)} disabled={!!rowAction}>
                      <Icon name="share" className="text-light-primary" />
                      WhatsApp
                    </button>
                    <button data-edit type="button" className={`${actionButton} [&[aria-busy=true]:disabled]:cursor-wait [&[aria-busy=true]:disabled]:opacity-90`} onClick={() => handleSendEmails(message)} disabled={!!rowAction} aria-busy={isRowBusy(message, 'email') || undefined}>
                      {isRowBusy(message, 'email') ? <Spinner size="sm" decorative /> : <Icon name="forward_to_inbox" className="text-light-primary" />}
                      {isRowBusy(message, 'email') ? 'שולח...' : 'שליחה במייל'}
                    </button>
                  </div>
                  <Icon name="chevron_left" className="text-light-on-surface-variant" />
                </div>
              </article>
            ))
          )}

          {!loading && !isMdUp && <LazyListFooter {...lazy} />}

          {filteredMessages.length > 0 && isMdUp && (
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
                <CompactPager page={currentPage} totalPages={totalPages} pageSize={messagesPerPage} total={filteredMessages.length} onPageChange={paginate} />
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
          onDelete={handleDeleteMessage}
          deleting={!!editingMessage && isRowBusy(editingMessage, 'delete')}
        />
      )}
    </div>
  );
};

export default Messages;
