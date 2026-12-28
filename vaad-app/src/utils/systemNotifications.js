// What the notifications screen lists (open tasks, unpaid apartments, manual ones), shared with the bell in the top bar
import { getTasks } from '../Fetch/fetchTasks';
import { getListPaymentsByBuildingId, getVaadMonthlySimple } from '../Fetch/fetchPayment';
import { getListUsers } from '../Fetch/fetchUser';
import { getBuildingById } from '../Fetch/fetchBuilding';

const MANUAL_KEY = 'manualNotifications'; // kept in this browser only
export const MANUAL_NOTIFICATIONS_EVENT = 'manualNotificationsChanged';
export const SYSTEM_NOTIFICATIONS_EVENT = 'systemNotificationsLoaded'; // detail: { buildingId, items }

export const getManualNotifications = () => {
  try {
    const list = JSON.parse(localStorage.getItem(MANUAL_KEY) || '[]');
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
};

export const saveManualNotifications = (list) => {
  localStorage.setItem(MANUAL_KEY, JSON.stringify(list));
  window.dispatchEvent(new Event(MANUAL_NOTIFICATIONS_EVENT));
};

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
    // A one-time payment does not pay the month's vaad
    if ((payment.paymentType || payment.PaymentType || '').includes('חד פעמי')) return;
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
export const createNotificationsFromData = (openTasks, unpaidApartments) => {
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

/** The automatic notifications of a building. Throws when the data cannot be loaded. */
export const loadSystemNotifications = async (buildingId) => {
  const [tasksData, payments, users, vaadMonthly, building] = await Promise.all([
    getTasks(buildingId),
    getListPaymentsByBuildingId(buildingId),
    getListUsers(buildingId),
    getVaadMonthlySimple(buildingId).catch(() => ({})),
    getBuildingById(buildingId).catch(() => null)
  ]);
  const openTasks = tasksData?.tasks?.filter(task => task.status === 'פתוח') || [];
  const unpaid = calculateUnpaidApartments(users || [], payments || [], building?.createDate || null, vaadMonthly || {});
  return createNotificationsFromData(openTasks, unpaid);
};

const isoDay = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

// Manual notifications are saved with the date as shown (05/01/2027)
const toIso = (date) => String(date || '').replace(/^(\d{1,2})[/.](\d{1,2})[/.](\d{4})$/, (_, d, m, y) => `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`);

/**
 * The same list as rows of the bell: one for all open tasks, one for all debts and one for each manual notification.
 * The key changes with the content, so a row that was read becomes unread again when something new happens.
 */
export const toBellAlerts = (systemItems, manualItems, buildingId, now = new Date()) => {
  const today = isoDay(now);
  const alerts = [];
  const link = '/app/notifications';

  const tasks = systemItems.filter(n => n.type === 'משימה').map(n => n.sourceData);
  if (tasks.length > 0) {
    const late = tasks.filter(t => String(t.date || '').slice(0, 10) < today).length;
    alerts.push({
      key: `tasks-${buildingId}-${tasks.length}-${late}-${Math.max(...tasks.map(t => t.tasksID || 0))}`,
      type: 'tasks', severity: late > 0 ? 'warning' : 'info',
      title: tasks.length === 1 ? 'משימה פתוחה אחת' : `${tasks.length} משימות פתוחות`,
      message: late === 0 ? 'משימות של הבניין שממתינות לביצוע.' : late === 1 ? 'משימה אחת עברה את תאריך היעד.' : `${late} משימות עברו את תאריך היעד.`,
      link, linkLabel: 'למשימות הפתוחות', state: { tab: 'משימה' }
    });
  }

  const debts = systemItems.filter(n => n.type === 'תשלום').map(n => n.sourceData);
  if (debts.length > 0) {
    const months = debts.reduce((sum, d) => sum + d.monthsUnpaidCount, 0);
    const total = debts.reduce((sum, d) => sum + (Number(d.totalDebt) || 0), 0);
    alerts.push({
      key: `debts-${buildingId}-${debts.length}-${months}`,
      type: 'debts', severity: 'warning',
      title: debts.length === 1 ? 'דירה אחת עם חוב' : `${debts.length} דירות עם חוב`,
      message: total > 0 ? `סך החובות הפתוחים: ₪${total.toLocaleString('he-IL')}.` : 'יש חודשים שטרם שולמו.',
      link, linkLabel: 'לחובות', state: { tab: 'תשלום' }
    });
  }

  manualItems.forEach(n => {
    const date = toIso(n.date);
    const due = date <= today;
    alerts.push({
      key: `${n.id}-${n.date}-${n.title}${due ? '-due' : ''}`, // unread again when its day comes
      type: 'manual', severity: n.priority === 'גבוהה' ? 'error' : 'info',
      title: n.title, message: due ? 'הגיע מועד ההתראה.' : 'התראה שהוספת.', date,
      link, linkLabel: 'להתראות', state: { tab: 'all' }
    });
  });
  return alerts;
};
