import { authStorage } from '../../utils/authStorage';
import React, { useState, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import DatePicker from '../../components/ui/DatePicker';
import { checkRequired } from '../../components/ui/fieldErrors';
import SearchableSelect from '../../components/ui/SearchableSelect';
import SkeletonLoader from '../../components/ui/SkeletonLoader';
import { Dialog, Button, EmptyState, Icon, inputBase } from '../../components/ui/kit';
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
  ToolbarMenu,
  useColumnSearch
} from '../../components/ui/TablePage';
import { toast, confirmAction } from '../../components/ui/feedback';

// Import fetch functions
import {
  SYSTEM_NOTIFICATIONS_EVENT, getManualNotifications, loadSystemNotifications, saveManualNotifications
} from '../../utils/systemNotifications';
import { isBlank } from '../../utils/formValidation';

// Helper function to parse payment details
// "חיפוש בכל העמודות" drawer
const SEARCH_COLUMNS = [
  { key: 'type', label: 'סוג', value: n => n.type, type: 'chips' },
  { key: 'title', label: 'כותרת', value: n => n.title },
  { key: 'details', label: 'פרטים', value: n => n.details },
  { key: 'date', label: 'תאריך', value: n => n.date },
  { key: 'priority', label: 'עדיפות', value: n => n.priority, type: 'chips', options: ['גבוהה', 'בינונית', 'נמוכה'] }
];

const parsePaymentDetails = (details, type) => {
  if (type !== 'תשלום' || !details) return null;
  
  const parts = details.split(' | ');
  const mainTenant = parts[0]?.replace('דייר ראשי: ', '') || 'לא זמין';
  const debtsPart = parts[1]?.replace('חובות: ', '') || '';
  const months = debtsPart.split(', ').filter(month => month.trim());
  
  return {
    mainTenant,
    months
  };
};

// PaymentDetails Component
const PaymentDetails = ({ details, type }) => {
  const parsedDetails = parsePaymentDetails(details, type);
  
  if (!parsedDetails) {
    return <span>{details || 'אין פרטים נוספים'}</span>;
  }
  
  return (
    <div className="flex flex-col gap-gutter-xs">
      <span>דייר ראשי: {parsedDetails.mainTenant}</span>
      <div className="flex flex-wrap items-center gap-gutter-xs">
        <span className="font-label text-label-md text-light-on-surface-variant">חודשים פתוחים:</span>
        {parsedDetails.months.map((month, index) => (
          <span key={index} className="px-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-low font-label text-label-md text-light-on-surface whitespace-nowrap">
            {month}
          </span>
        ))}
      </div>
    </div>
  );
};

const PRIORITY_STYLE = {
  'גבוהה': 'bg-light-error-container text-light-on-error-container',
  'בינונית': 'bg-light-tertiary-container text-light-on-tertiary-container',
  'נמוכה': 'bg-light-positive-soft text-light-on-positive-soft',
};
const PriorityBadge = ({ priority }) => (
  <span className={`shrink-0 inline-flex px-gutter-sm py-[2px] rounded-full font-label text-label-md whitespace-nowrap ${PRIORITY_STYLE[priority] || 'bg-light-surface-container text-light-on-surface-variant'}`}>
    {priority}
  </span>
);

const TYPE_ICON = { 'משימה': 'task_alt', 'תשלום': 'payments' };
const TypeIcon = ({ type }) => <Icon name={TYPE_ICON[type] || 'notifications'} className="shrink-0 text-[16px] text-light-on-surface-variant" />;

// NotificationCard Component for Mobile View (the whole card opens the notification)
const NotificationCard = ({ notification, onOpen }) => (
  <div
    {...clickableRow(onOpen, `פתח התראה ${notification.title}`)}
    className="p-gutter-lg rounded-lg border border-light-outline-variant bg-light-surface-container-lowest flex flex-col gap-gutter-sm cursor-pointer"
  >
    <div className="flex items-start justify-between gap-gutter-sm">
      <span className="min-w-0 font-title text-title-md text-light-on-surface break-words">{notification.title}</span>
      <PriorityBadge priority={notification.priority} />
    </div>
    <div className="flex flex-wrap items-center gap-x-gutter-lg gap-y-gutter-xs font-label text-label-md text-light-on-surface-variant">
      <span className="inline-flex items-center gap-gutter-xs"><TypeIcon type={notification.type} />{notification.type}</span>
      <span className="inline-flex items-center gap-gutter-xs">
        <Icon name="calendar_today" className="text-[16px]" />
        <bdi className="font-mono tabular-nums">{notification.date}</bdi>
      </span>
    </div>
    {notification.details && (
      <div className="font-body text-body-md text-light-on-surface">
        <PaymentDetails details={notification.details} type={notification.type} />
      </div>
    )}
  </div>
);

const Notifications = () => {
  const navigate = useNavigate();
  
  // State for real data
  const [allNotifications, setAllNotifications] = useState([]);
  const [searchedNotifications, setFilteredNotifications] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);

  // Tab state
  const location = useLocation();
  const [activeTab, setActiveTab] = useState(location.state?.tab || 'all');
  // Opened from the bell, also when this screen is already open
  useEffect(() => { if (location.state?.tab) setActiveTab(location.state.tab); }, [location.key, location.state]);

  // Filtering state
  const [searchTerm, setSearchTerm] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('הכל');
  
  // Modal state
  const [editingNotification, setEditingNotification] = useState(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isNewNotification, setIsNewNotification] = useState(false);
  const [formValues, setFormValues] = useState({
    title: '',
    date: '',
    priority: 'בינונית',
    type: 'כללי'
  });
  // Automatic (system) notification shown read-only
  const [viewingNotification, setViewingNotification] = useState(null);

  // Statistics
  const totalNotifications = allNotifications.length;
  const totalTasks = allNotifications.filter(n => n.type === 'משימה').length;
  const totalPayments = allNotifications.filter(n => n.type === 'תשלום').length;
  const totalGeneral = allNotifications.filter(n => n.type === 'כללי' || !n.type).length;

  // Load data from database
  const loadNotificationsData = async () => {
    setIsLoading(true);
    setError(null);
    
    try {
      const storedUser = authStorage.getItem('user');
      if (!storedUser) {
        throw new Error('משתמש לא מחובר');
      }

      const user = JSON.parse(storedUser);
      const buildingId = user.buildingId;

      if (!buildingId) {
        throw new Error('לא נמצא מזהה בניין');
      }

      const databaseNotifications = await loadSystemNotifications(buildingId);
      // The bell shows the same list
      window.dispatchEvent(new CustomEvent(SYSTEM_NOTIFICATIONS_EVENT, { detail: { buildingId, items: databaseNotifications } }));

      // Add any existing manual notifications from localStorage
      const savedManualNotifications = getManualNotifications();
      
      // Combine database and manual notifications
      const allNotifications = [...databaseNotifications, ...savedManualNotifications];
      
      setAllNotifications(allNotifications);

    } catch (error) {
      setError('שגיאה בטעינת הנתונים: ' + error.message);
      
      // Fallback to manual notifications only
      const savedManualNotifications = getManualNotifications();
      setAllNotifications(savedManualNotifications);
    } finally {
      setIsLoading(false);
    }
  };

  // Load data on component mount
  useEffect(() => {
    loadNotificationsData();
  }, []);

  // Filter notifications based on active tab
  useEffect(() => {
    let filteredByTab = allNotifications;
    
    // Filter by tab
    if (activeTab !== 'all') {
      filteredByTab = allNotifications.filter(notification => notification.type === activeTab);
    }
    
    // Apply search filter
    if (searchTerm) {
      filteredByTab = filteredByTab.filter(item => 
        item.title.includes(searchTerm) || 
        item.date.includes(searchTerm) ||
        (item.details && item.details.includes(searchTerm))
      );
    }
    
    // Apply priority filter
    if (priorityFilter !== 'הכל') {
      filteredByTab = filteredByTab.filter(item => item.priority === priorityFilter);
    }
    
    setFilteredNotifications(filteredByTab);
  }, [activeTab, searchTerm, priorityFilter, allNotifications]);

  // Pagination (back to page 1 when the tab / search / priority change)
  const columnSearch = useColumnSearch(searchedNotifications, SEARCH_COLUMNS);
  const filteredNotifications = columnSearch.rows;
  const pager = usePagination(filteredNotifications, { initialPageSize: 25, resetKeys: [activeTab, searchTerm, priorityFilter, columnSearch.key] });
  // Mobile (below md): cards load 50 at a time on scroll instead of paging
  const lazy = useLazyList(filteredNotifications, { resetKeys: [activeTab, searchTerm, priorityFilter, columnSearch.key] });

  // Open the related task in task management (from the automatic-notification dialog)
  const handleOpenTask = (notification) => {
    if (notification.type === 'משימה' && notification.isFromDatabase && notification.sourceData) {
      // Navigate to TaskManagement with the task data for editing
      navigate('/app/tasks', { 
        state: { 
          editingTask: notification.sourceData,
          fromNotifications: true 
        } 
      });
    }
  };

  // Row click: manual notifications open the edit dialog, automatic ones a read-only details dialog
  const handleOpenNotification = (notification) => {
    if (notification.isFromDatabase) {
      setViewingNotification(notification);
    } else {
      handleEditNotification(notification);
    }
  };

  // Manual notification management
  const handleAddNotification = () => {
    setIsNewNotification(true);
    setFormValues({
      title: '',
      date: '',
      priority: 'בינונית',
      type: 'כללי'
    });
    setIsModalOpen(true);
  };
  
  const handleEditNotification = (notification) => {
    if (notification.isFromDatabase) {
      toast.info('לא ניתן לערוך התראה זו', 'התראות שנוצרו אוטומטית מהמערכת אינן ניתנות לעריכה.');
      return;
    }
    
    setIsNewNotification(false);
    setEditingNotification(notification);
    setFormValues({
      title: notification.title,
      date: notification.date,
      priority: notification.priority,
      type: notification.type || 'כללי'
    });
    setIsModalOpen(true);
  };

  const handleDeleteNotification = async (id) => {
    const notification = allNotifications.find(n => n.id === id);
    
    if (notification?.isFromDatabase) {
      toast.info('לא ניתן למחוק התראה זו', 'התראות שנוצרו אוטומטית מהמערכת אינן ניתנות למחיקה.');
      return;
    }
    
    const confirmed = await confirmAction({
      title: 'מחיקת התראה',
      message: 'ההתראה הידנית תימחק לצמיתות.',
      confirmLabel: 'מחק התראה'
    });
    if (confirmed) {
      const updatedNotifications = allNotifications.filter(item => item.id !== id);
      setAllNotifications(updatedNotifications);
      
      // Update localStorage for manual notifications
      const manualNotifications = updatedNotifications.filter(n => !n.isFromDatabase);
      saveManualNotifications(manualNotifications);
      setIsModalOpen(false);
    }
  };
  
  const handleFormChange = (e) => {
    const { name, value } = e.target;
    setFormValues({
      ...formValues,
      [name]: value
    });
  };
  
  const handleSaveNotification = () => {
    if (!checkRequired(document.getElementById('title')?.closest('[role="dialog"]'))) return;
    if (isBlank(formValues.title) || isBlank(formValues.date)) {
      toast.info('חסרים פרטים', 'נא למלא כותרת ותאריך.');
      return;
    }
    
    if (isNewNotification) {
      const newNotification = {
        id: `manual-${Date.now()}`,
        title: formValues.title,
        date: formValues.date,
        priority: formValues.priority,
        type: formValues.type,
        isFromDatabase: false,
        details: 'התראה ידנית'
      };
      const updatedNotifications = [...allNotifications, newNotification];
      setAllNotifications(updatedNotifications);
      
      // Save manual notifications to localStorage
      const manualNotifications = updatedNotifications.filter(n => !n.isFromDatabase);
      saveManualNotifications(manualNotifications);
    } else {
      const updatedNotifications = allNotifications.map(item => 
        item.id === editingNotification.id ? 
        { ...item, title: formValues.title, date: formValues.date, priority: formValues.priority, type: formValues.type } : 
        item
      );
      setAllNotifications(updatedNotifications);
      
      // Save manual notifications to localStorage
      const manualNotifications = updatedNotifications.filter(n => !n.isFromDatabase);
      saveManualNotifications(manualNotifications);
    }
    
    setIsModalOpen(false);
  };

  // Modal escape key handler
  useEffect(() => {
    const handleEscape = (e) => {
      if (e.key === 'Escape' && isModalOpen) {
        setIsModalOpen(false);
      }
    };
    
    if (isModalOpen) {
      document.addEventListener('keydown', handleEscape);
      document.body.style.overflow = 'hidden';
    }
    
    return () => {
      document.removeEventListener('keydown', handleEscape);
      document.body.style.overflow = 'unset';
    };
  }, [isModalOpen]);

  if (error) {
    return (
      <div className="tw rounded-lg border border-light-outline-variant bg-light-surface-container-lowest">
        <EmptyState icon="error" text={error}>
          <Button icon="refresh" onClick={loadNotificationsData}>נסה שוב</Button>
        </EmptyState>
      </div>
    );
  }

  const emptyText = columnSearch.active ? 'לא נמצאו התראות התואמות לחיפוש' :
    activeTab === 'all' ? 'לא נמצאו התראות' :
    activeTab === 'משימה' ? 'אין משימות פתוחות' :
    activeTab === 'תשלום' ? 'כל הדיירים שילמו בזמן!' :
    'אין התראות כלליות';

  return (
    <>
      <TablePage>
        <TableToolbar
          title="התראות"
          count={isLoading ? undefined : totalNotifications}
          search={{ value: searchTerm, onChange: setSearchTerm, placeholder: 'חיפוש התראות...' }}
          columnSearch={columnSearch}
          filters={
            <>
              <SegmentedPills
                ariaLabel="סינון לפי סוג"
                value={activeTab}
                onChange={setActiveTab}
                options={[
                  { value: 'all', label: 'הכל', count: totalNotifications },
                  { value: 'משימה', label: 'משימות פתוחות', count: totalTasks },
                  { value: 'תשלום', label: 'חובות תשלום', count: totalPayments },
                  { value: 'כללי', label: 'כלליות', count: totalGeneral }
                ]}
              />
            </>
          }
          actions={
            <>
              <ToolbarMenu
                busy={isLoading}
                groups={[[
                  { key: 'refresh', icon: 'refresh', label: 'רענן נתונים', onSelect: loadNotificationsData, disabled: isLoading }
                ]]}
              />
              <Button icon="add" onClick={handleAddNotification}>
                הוסף התראה
              </Button>
            </>
          }
        >
          <SegmentedPills
            ariaLabel="סינון לפי עדיפות"
            value={priorityFilter}
            onChange={setPriorityFilter}
            options={[
              { value: 'הכל', label: 'כל העדיפויות' },
              { value: 'גבוהה', label: 'גבוהה' },
              { value: 'בינונית', label: 'בינונית' },
              { value: 'נמוכה', label: 'נמוכה' }
            ]}
          />
        </TableToolbar>

        <TableCard footer={<PaginationFooter {...pager} unit="התראות" desktopOnly />}>
          {isLoading ? (
            <SkeletonLoader label="טוען התראות..." variant="table" columns={5} rows={8} bare />
          ) : (
            <>
              {/* Desktop Table View */}
              <div className="hidden md:block h-full">
                <ScrollTable>
                  <thead className={table.thead}>
                    <tr>
                      <th className={table.th}>סוג</th>
                      <th className={table.th}>כותרת</th>
                      <th className={table.th}>פרטים</th>
                      <th className={table.th}>תאריך</th>
                      <th className={table.th}>עדיפות</th>
                    </tr>
                  </thead>
                  <tbody className={table.tbody}>
                    {pager.pageItems.length > 0 ? (
                      pager.pageItems.map(item => (
                        <tr
                          key={item.id}
                          {...clickableRow(() => handleOpenNotification(item), `פתח התראה ${item.title}`)}
                          className={table.tr}
                        >
                          <td className={`${table.td} whitespace-nowrap`}>
                            <div className="flex items-center gap-gutter-xs">
                              <TypeIcon type={item.type} />
                              <span>{item.type}</span>
                            </div>
                          </td>
                          <td className={`${table.td} font-semibold`}>{item.title}</td>
                          <td className={table.td}>
                            <PaymentDetails details={item.details} type={item.type} />
                          </td>
                          <td className={`${table.td} whitespace-nowrap tabular-nums`}>{item.date}</td>
                          <td className={table.td}>
                            <PriorityBadge priority={item.priority} />
                          </td>
                        </tr>
                      ))
                    ) : (
                      <TableEmptyRow colSpan={5}>{emptyText}</TableEmptyRow>
                    )}
                  </tbody>
                </ScrollTable>
              </div>

              {/* Mobile Cards View */}
              <div className="md:hidden p-gutter-md">
                <div className="flex flex-col gap-gutter-md">
                  {lazy.visibleItems.length > 0 ? (
                    lazy.visibleItems.map(item => (
                      <NotificationCard
                        key={item.id}
                        notification={item}
                        onOpen={() => handleOpenNotification(item)}
                      />
                    ))
                  ) : (
                    <div className={table.empty}>{emptyText}</div>
                  )}
                </div>
                {lazy.visibleItems.length > 0 && <LazyListFooter {...lazy} />}
              </div>
            </>
          )}
        </TableCard>
      </TablePage>

      {/* Automatic notification (task / payment): read-only details */}
      {viewingNotification && (
        <Dialog
          title={viewingNotification.title}
          subtitle={`${viewingNotification.type} • ${viewingNotification.date}`}
          icon={viewingNotification.type === 'משימה' ? 'task_alt' : viewingNotification.type === 'תשלום' ? 'payments' : 'notifications'}
          onClose={() => setViewingNotification(null)}
          size="sm:max-w-lg"
          footer={
            <div className="w-full flex flex-col-reverse sm:flex-row sm:justify-end gap-gutter-sm">
              <Button variant="outline" className="w-full sm:w-auto" onClick={() => setViewingNotification(null)}>
                סגירה
              </Button>
              {viewingNotification.type === 'משימה' && viewingNotification.sourceData && (
                <Button icon="edit" className="w-full sm:w-auto" onClick={() => handleOpenTask(viewingNotification)}>
                  עריכת המשימה
                </Button>
              )}
            </div>
          }
        >
          <div className="flex flex-col gap-gutter-md">
            <div className="flex items-center gap-gutter-sm">
              <span className="font-label text-label-md text-light-on-surface-variant">עדיפות</span>
              <PriorityBadge priority={viewingNotification.priority} />
            </div>
            <div className="text-body-md">
              <PaymentDetails details={viewingNotification.details} type={viewingNotification.type} />
            </div>
            <p className="text-label-md text-light-on-surface-variant">
              התראה אוטומטית מהמערכת: לא ניתן לערוך או למחוק אותה.
            </p>
          </div>
        </Dialog>
      )}

      {/* Add/Edit Modal (manual notifications) */}
      {isModalOpen && (
        <Dialog
          bodyClassName="p-gutter-lg flex flex-col gap-gutter-lg"
          title={isNewNotification ? 'הוספת התראה חדשה' : 'עריכת התראה'}
          icon={isNewNotification ? 'add_alert' : 'edit_notifications'}
          onClose={() => setIsModalOpen(false)}
          footer={
            <div className="w-full flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-gutter-sm">
              {!isNewNotification && editingNotification ? (
                <Button
                  variant="danger"
                  icon="delete"
                  className="w-full sm:w-auto"
                  onClick={() => handleDeleteNotification(editingNotification.id)}
                >
                  מחיקה
                </Button>
              ) : <span className="hidden sm:block" />}
              <div className="flex flex-col-reverse sm:flex-row gap-gutter-sm">
                <Button variant="outline" className="w-full sm:w-auto" onClick={() => setIsModalOpen(false)}>
                  ביטול
                </Button>
                <Button icon="check" className="w-full sm:w-auto" onClick={handleSaveNotification}>
                  {isNewNotification ? 'הוספה' : 'שמירה'}
                </Button>
              </div>
            </div>
          }
        >
          <div className="flex flex-col gap-gutter-xs">
            <label htmlFor="title" className="font-label text-label-lg text-light-on-surface">כותרת *</label>
            <input
              type="text"
              id="title"
              name="title"
              value={formValues.title}
              onChange={handleFormChange}
              className={`${inputBase} min-h-[44px]`}
              placeholder="הזן כותרת להתראה"
              autoFocus
              required
            />
          </div>

          <div className="flex flex-col gap-gutter-xs">
            <label htmlFor="date" className="font-label text-label-lg text-light-on-surface">תאריך *</label>
            <DatePicker
              id="date"
              name="date"
              inputClassName="min-h-[44px]"
              value={formValues.date.split('/').reverse().join('-')}
              onChange={(e) => {
                const dateValue = e.target.value;
                if (dateValue) {
                  const [year, month, day] = dateValue.split('-');
                  const formattedDate = `${day}/${month}/${year}`;
                  handleFormChange({
                    target: { name: 'date', value: formattedDate }
                  });
                } else {
                  handleFormChange(e);
                }
              }}
              required
            />
          </div>

          <div className="flex flex-col gap-gutter-xs">
            <label htmlFor="type" className="font-label text-label-lg text-light-on-surface">סוג התראה</label>
            <SearchableSelect
              id="type"
              name="type"
              value={formValues.type}
              onChange={handleFormChange}
              triggerClassName="min-h-[44px]"
            >
              <option value="כללי">כללי</option>
              <option value="אחזקה">אחזקה</option>
              <option value="אסיפה">אסיפה</option>
              <option value="הודעה">הודעה</option>
            </SearchableSelect>
          </div>

          <div className="flex flex-col gap-gutter-xs">
            <label htmlFor="priority" className="font-label text-label-lg text-light-on-surface">עדיפות</label>
            <SearchableSelect
              id="priority"
              name="priority"
              value={formValues.priority}
              onChange={handleFormChange}
              triggerClassName="min-h-[44px]"
            >
              <option value="גבוהה">גבוהה</option>
              <option value="בינונית">בינונית</option>
              <option value="נמוכה">נמוכה</option>
            </SearchableSelect>
          </div>
        </Dialog>
      )}
    </>
  );
};

export default Notifications;
