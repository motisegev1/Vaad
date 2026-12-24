import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Calendar, User, AlertTriangle, CheckSquare, DollarSign } from 'lucide-react';
import styles from './Notifications.module.css';
import DatePicker from '../../components/ui/DatePicker';
import SearchableSelect from '../../components/ui/SearchableSelect';
import SkeletonLoader from '../../components/ui/SkeletonLoader';
import { Dialog, Button } from '../../components/ui/kit';
import {
  TablePage,
  TableToolbar,
  SegmentedPills,
  TableCard,
  table,
  clickableRow,
  TableEmptyRow,
  usePagination,
  PaginationFooter,
  useLazyList,
  LazyListFooter,
  ToolbarMenu
} from '../../components/ui/TablePage';
import { toast, confirmAction } from '../../components/ui/feedback';

// Import fetch functions
import { getTasks } from '../../Fetch/fetchTasks';
import { getListPaymentsByBuildingId, getVaadMonthlySimple } from '../../Fetch/fetchPayment';
import { getListUsers } from '../../Fetch/fetchUser';
import { getBuildingById } from '../../Fetch/fetchBuilding';
import { isBlank } from '../../utils/formValidation';

// Helper function to parse payment details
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
    <div className={styles.paymentDetailsContainer}>
      <div className={styles.paymentTenant}>
        דייר ראשי: {parsedDetails.mainTenant}
      </div>
      <div className={styles.paymentLabel}>
        חודשים פתוחים:
      </div>
      <div className={styles.paymentMonths}>
        {parsedDetails.months.map((month, index) => (
          <div key={index} className={styles.paymentMonth}>
            {month}
          </div>
        ))}
      </div>
    </div>
  );
};

// NotificationCard Component for Mobile View (the whole card opens the notification)
const NotificationCard = ({ notification, onOpen, getPriorityClass, getTypeIcon }) => (
  <div
    {...clickableRow(onOpen, `פתח התראה ${notification.title}`)}
    className={`${styles.dataCard} cursor-pointer`}
  >
    <div className={styles.cardHeader}>
      <div className={styles.cardTitle}>
        {getTypeIcon(notification.type)}
        <span>{notification.title}</span>
      </div>
      <span className={`${styles.priorityBadge} ${getPriorityClass(notification.priority)}`}>
        {notification.priority}
      </span>
    </div>
    <div className={styles.cardBody}>
      <div className={styles.cardInfo}>
        <Calendar size={14} />
        <span>תאריך: {notification.date}</span>
      </div>
      <div className={styles.cardInfo}>
        <User size={14} />
        <span>סוג: {notification.type}</span>
      </div>
      {notification.details && (
        <div className={styles.cardInfo}>
          <AlertTriangle size={14} />
          <div className={styles.cardDetailsContent}>
            <PaymentDetails details={notification.details} type={notification.type} />
          </div>
        </div>
      )}
    </div>
  </div>
);

const Notifications = () => {
  const navigate = useNavigate();
  
  // State for real data
  const [allNotifications, setAllNotifications] = useState([]);
  const [filteredNotifications, setFilteredNotifications] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);

  // Tab state
  const [activeTab, setActiveTab] = useState('all');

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

  // Function to calculate unpaid apartments (similar to Dashboard)
  const calculateUnpaidApartments = (users, payments, buildingCreateDate = null, vaadMonthlyMap = {}) => {
    if (!users || !Array.isArray(users) || !payments || !Array.isArray(payments)) {
      return [];
    }

    const currentDate = new Date();
    const currentMonth = currentDate.getMonth() + 1;
    const currentYear = currentDate.getFullYear();

    // Get building creation date to limit the months we check
    let buildingStartDate = null;
    if (buildingCreateDate && buildingCreateDate !== 'לא זמין') {
      buildingStartDate = new Date(buildingCreateDate);
    }

    const monthsToCheck = [];
    const maxMonthsToCheck = buildingStartDate ?
      Math.ceil((currentDate - buildingStartDate) / (1000 * 60 * 60 * 24 * 30)) + 1 :
      12;

    for (let i = 0; i < Math.min(maxMonthsToCheck, 24); i++) {
      const checkDate = new Date(currentYear, currentMonth - 1 - i, 1);
      if (buildingStartDate && checkDate < buildingStartDate) {
        break;
      }
      monthsToCheck.push({
        month: checkDate.getMonth() + 1,
        year: checkDate.getFullYear(),
        monthName: checkDate.toLocaleDateString('he-IL', { month: 'short', year: 'numeric' })
      });
    }

    const paymentsByApartment = {};
    payments.forEach(payment => {
      const apartmentNumber = (payment.apartmentNumber || payment.ApartmentNumber)?.toString();
      const paymentDate = new Date(payment.date || payment.Date);
      const paymentMonth = paymentDate.getMonth() + 1;
      const paymentYear = paymentDate.getFullYear();

      if (apartmentNumber && !isNaN(paymentMonth) && !isNaN(paymentYear)) {
        if (!paymentsByApartment[apartmentNumber]) {
          paymentsByApartment[apartmentNumber] = new Set();
        }
        paymentsByApartment[apartmentNumber].add(`${paymentYear}-${paymentMonth}`);
      }
    });

    // Group users by apartment
    const usersByApartment = {};
    users.forEach(user => {
      const userApartment = user.apartmentNumber?.toString();
      if (userApartment) {
        if (!usersByApartment[userApartment]) {
          usersByApartment[userApartment] = [];
        }
        usersByApartment[userApartment].push(user);
      }
    });

    const unpaidApartments = [];

    Object.entries(usersByApartment).forEach(([apartmentNumber, apartmentUsers]) => {
      const apartmentPayments = paymentsByApartment[apartmentNumber] || new Set();
      const unpaidMonths = [];

      monthsToCheck.forEach(monthData => {
        const monthKey = `${monthData.year}-${monthData.month}`;
        if (!apartmentPayments.has(monthKey)) {
          unpaidMonths.push(monthData.monthName);
        }
      });

      if (unpaidMonths.length > 0) {
        const vaadMonthly = vaadMonthlyMap[apartmentNumber] ||
          apartmentUsers[0]?.vaadMonthly ||
          apartmentUsers[0]?.VaadMonthly ||
          0;

        const apartmentData = {
          apartmentNumber: apartmentNumber,
          users: apartmentUsers.map(user => ({
            name: user.fullName || user.FullName || 'לא זמין',
            email: user.email || user.Email || '',
            phone: user.phone || user.PhoneNumber || ''
          })),
          unpaidMonths: unpaidMonths,
          monthsUnpaidCount: unpaidMonths.length,
          vaadMonthly: vaadMonthly,
          totalDebt: unpaidMonths.length * vaadMonthly
        };

        unpaidApartments.push(apartmentData);
      }
    });

    return unpaidApartments.sort((a, b) => b.monthsUnpaidCount - a.monthsUnpaidCount);
  };

  // Function to create notifications from database data
  const createNotificationsFromData = (openTasks, unpaidApartments) => {
    const notifications = [];
    let id = 1;

    // Create notifications for open tasks
    openTasks.forEach(task => {
      notifications.push({
        id: `task-${task.tasksID || id}`,
        title: `${task.description}`,
        date: new Date(task.date).toLocaleDateString('he-IL'),
        priority: task.priority || 'בינונית',
        type: 'משימה',
        sourceData: task,
        isFromDatabase: true,
        details: `אחראי: ${task.taskUser || 'לא צוין'} | תאריך יעד: ${new Date(task.date).toLocaleDateString('he-IL')}`
      });
      id++;
    });

    // Create notifications for unpaid apartments
    unpaidApartments.forEach(apartment => {
      const priority = apartment.monthsUnpaidCount >= 3 ? 'גבוהה' : 'בינונית';
      const mainTenant = apartment.users[0];
      
      notifications.push({
        id: `payment-${apartment.apartmentNumber}`,
        title: `דירה ${apartment.apartmentNumber} - חוב ${apartment.monthsUnpaidCount} חודשים${apartment.totalDebt > 0 ? ` (₪${apartment.totalDebt.toLocaleString()})` : ''}`,
        date: new Date().toLocaleDateString('he-IL'),
        priority: priority,
        type: 'תשלום',
        sourceData: apartment,
        isFromDatabase: true,
        details: `דייר ראשי: ${mainTenant?.name || 'לא זמין'} | חובות: ${apartment.unpaidMonths.join(', ')}`
      });
    });

    return notifications;
  };

  // Load data from database
  const loadNotificationsData = async () => {
    setIsLoading(true);
    setError(null);
    
    try {
      const storedUser = localStorage.getItem('user');
      if (!storedUser) {
        throw new Error('משתמש לא מחובר');
      }

      const user = JSON.parse(storedUser);
      const buildingId = user.buildingId;

      if (!buildingId) {
        throw new Error('לא נמצא מזהה בניין');
      }

      // Fetch all required data including building information
      const [tasksData, paymentsData, usersData, vaadMonthlyData, buildingData] = await Promise.all([
        getTasks(buildingId),
        getListPaymentsByBuildingId(buildingId),
        getListUsers(buildingId),
        getVaadMonthlySimple(buildingId).catch(() => ({})), // Handle VaadMonthly gracefully
        getBuildingById(buildingId).catch(() => null) // Handle building fetch gracefully
      ]);

      // Filter open tasks
      const openTasks = tasksData?.tasks?.filter(task => task.status === 'פתוח') || [];

      // Extract building creation date
      const buildingCreateDate = buildingData?.createDate || null;
      

      // Calculate unpaid apartments with building creation date
      const unpaidApartments = calculateUnpaidApartments(
        usersData || [],
        paymentsData || [],
        buildingCreateDate, // Now passing the actual building creation date
        vaadMonthlyData || {}
      );

      // Create notifications from the data
      const databaseNotifications = createNotificationsFromData(openTasks, unpaidApartments);
      
      // Add any existing manual notifications from localStorage
      const savedManualNotifications = JSON.parse(localStorage.getItem('manualNotifications') || '[]');
      
      // Combine database and manual notifications
      const allNotifications = [...databaseNotifications, ...savedManualNotifications];
      
      setAllNotifications(allNotifications);

    } catch (error) {
      setError('שגיאה בטעינת הנתונים: ' + error.message);
      
      // Fallback to manual notifications only
      const savedManualNotifications = JSON.parse(localStorage.getItem('manualNotifications') || '[]');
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
  const pager = usePagination(filteredNotifications, { initialPageSize: 25, resetKeys: [activeTab, searchTerm, priorityFilter] });
  // Mobile (below md): cards load 50 at a time on scroll instead of paging
  const lazy = useLazyList(filteredNotifications, { resetKeys: [activeTab, searchTerm, priorityFilter] });

  // Priority styling
  const getPriorityClass = (priority) => {
    switch (priority) {
      case 'גבוהה': return styles.priorityHigh;
      case 'בינונית': return styles.priorityMedium;
      case 'נמוכה': return styles.priorityLow;
      default: return '';
    }
  };

  // Type icon helper
  const getTypeIcon = (type) => {
    switch (type) {
      case 'משימה': return <CheckSquare size={14} />;
      case 'תשלום': return <DollarSign size={14} />;
      default: return <User size={14} />;
    }
  };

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
      localStorage.setItem('manualNotifications', JSON.stringify(manualNotifications));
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
      localStorage.setItem('manualNotifications', JSON.stringify(manualNotifications));
    } else {
      const updatedNotifications = allNotifications.map(item => 
        item.id === editingNotification.id ? 
        { ...item, title: formValues.title, date: formValues.date, priority: formValues.priority, type: formValues.type } : 
        item
      );
      setAllNotifications(updatedNotifications);
      
      // Save manual notifications to localStorage
      const manualNotifications = updatedNotifications.filter(n => !n.isFromDatabase);
      localStorage.setItem('manualNotifications', JSON.stringify(manualNotifications));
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
      <div className={styles.notificationsManagement}>
        <div className={styles.errorContainer}>
          <AlertTriangle size={32} />
          <p>{error}</p>
          <button onClick={loadNotificationsData} className={styles.retryButton}>
            נסה שוב
          </button>
        </div>
      </div>
    );
  }

  const emptyText = activeTab === 'all' ? 'לא נמצאו התראות' :
    activeTab === 'משימה' ? 'אין משימות פתוחות' :
    activeTab === 'תשלום' ? '🎉 כל הדיירים שילמו בזמן!' :
    'אין התראות כלליות';

  return (
    <>
      <TablePage>
        <TableToolbar
          title="התראות"
          count={isLoading ? undefined : totalNotifications}
          search={{ value: searchTerm, onChange: setSearchTerm, placeholder: 'חיפוש התראות...' }}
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
            </>
          }
          actions={
            <>
              <Button icon="add" onClick={handleAddNotification}>
                הוסף התראה
              </Button>
              <ToolbarMenu
                busy={isLoading}
                groups={[[
                  { key: 'refresh', icon: 'refresh', label: 'רענן נתונים', onSelect: loadNotificationsData, disabled: isLoading }
                ]]}
              />
            </>
          }
        />

        <TableCard footer={<PaginationFooter {...pager} unit="התראות" desktopOnly />}>
          {isLoading ? (
            <SkeletonLoader label="טוען התראות..." variant="table" columns={5} rows={8} bare />
          ) : (
            <>
              {/* Desktop Table View */}
              <div className="hidden md:block">
                <table className={table.table}>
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
                              {getTypeIcon(item.type)}
                              <span>{item.type}</span>
                            </div>
                          </td>
                          <td className={`${table.td} font-semibold`}>{item.title}</td>
                          <td className={table.td}>
                            <PaymentDetails details={item.details} type={item.type} />
                          </td>
                          <td className={`${table.td} whitespace-nowrap tabular-nums`}>{item.date}</td>
                          <td className={table.td}>
                            <span className={`${styles.priorityBadge} ${getPriorityClass(item.priority)}`}>
                              {item.priority}
                            </span>
                          </td>
                        </tr>
                      ))
                    ) : (
                      <TableEmptyRow colSpan={5}>{emptyText}</TableEmptyRow>
                    )}
                  </tbody>
                </table>
              </div>

              {/* Mobile Cards View */}
              <div className="md:hidden p-gutter-md">
                <div className={styles.cardsGrid}>
                  {lazy.visibleItems.length > 0 ? (
                    lazy.visibleItems.map(item => (
                      <NotificationCard
                        key={item.id}
                        notification={item}
                        onOpen={() => handleOpenNotification(item)}
                        getPriorityClass={getPriorityClass}
                        getTypeIcon={getTypeIcon}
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
              <span className={`${styles.priorityBadge} ${getPriorityClass(viewingNotification.priority)}`}>
                {viewingNotification.priority}
              </span>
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
          <div className={styles.formGroup}>
            <label htmlFor="title">כותרת *</label>
            <input
              type="text"
              id="title"
              name="title"
              value={formValues.title}
              onChange={handleFormChange}
              placeholder="הזן כותרת להתראה"
              autoFocus
              required
            />
          </div>

          <div className={styles.formGroup}>
            <label htmlFor="date">תאריך *</label>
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

          <div className={styles.formGroup}>
            <label htmlFor="type">סוג התראה</label>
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

          <div className={styles.formGroup}>
            <label htmlFor="priority">עדיפות</label>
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
