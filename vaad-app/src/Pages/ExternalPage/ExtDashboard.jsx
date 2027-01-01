import { authStorage } from '../../utils/authStorage';
import { useState, useEffect, useRef } from "react";
import { Calendar, Clock, AlertTriangle, Lock, Building2, Wallet, TrendingUp, TrendingDown, Scale, ClipboardList, Megaphone, Gavel } from "lucide-react";
import { getDashboardMeetings } from '../../Fetch/fetchMeetings';
import { getTasks } from '../../Fetch/fetchTasks';
import { getListUsersExternalDashboard } from '../../Fetch/fetchUser';
import { getListPaymentsByBuildingId } from '../../Fetch/fetchPayment';
import { getExpensesExternalDashboard } from '../../Fetch/fetchExpenses';
import { getMessages } from '../../Fetch/fetchMessage';
import { getBuildingDataExternal } from './SendDashboardUrl';
import { getLatestBankExternal } from '../../Fetch/fetchBank';
import { setDashboardToken, clearDashboardToken, hasDashboardToken } from '../../utils/dashboardToken';
import { SpinnerBlock } from '../../components/ui/Spinner';
import SkeletonLoader, { skeletonBar } from '../../components/ui/SkeletonLoader';
import { useTvScreen, DebtorsPages, MessagesRotator, Decisions, TasksPages } from './ExtDashboardParts';
import './ExtDashboard.css';

export default function BuildingCommitteeDashboard() {
  const screen = useTvScreen();

  // State for building data from URL instead of localStorage
  const [building, setBuilding] = useState(null);
  const [buildingId, setBuildingId] = useState(null);
  const [buildingCreateDate, setBuildingCreateDate] = useState(null);
  // Same value for refresh callbacks (no stale closure)
  const buildingCreateDateRef = useRef(null);
  const [loadingBuilding, setLoadingBuilding] = useState(true);
  const [buildingError, setBuildingError] = useState(null);
  const [lockedMessage, setLockedMessage] = useState(''); // the building's subscription is over (402)

  // State to track if page is visible (for pause/resume timers)
  const [isPageVisible, setIsPageVisible] = useState(true);

  // State for financial data from database
  const [paymentsData, setPaymentsData] = useState([]);
  const [expensesData, setExpensesData] = useState([]);
  const [currentMonthIncome, setCurrentMonthIncome] = useState(0);
  const [currentMonthExpenses, setCurrentMonthExpenses] = useState(0);
  const [currentBankBalance, setCurrentBankBalance] = useState(null);
  const [loadingFinances, setLoadingFinances] = useState(true);
  const [financesError, setFinancesError] = useState(null);

  // State for tasks data from database
  const [tasks, setTasks] = useState([]);
  const [loadingTasks, setLoadingTasks] = useState(true);
  const [tasksError, setTasksError] = useState(null);

  // State for messages data from database
  const [messages, setMessages] = useState([]);
  const [loadingMessages, setLoadingMessages] = useState(true);
  const [messagesError, setMessagesError] = useState(null);

  // State for last meeting data from database
  const [lastMeeting, setLastMeeting] = useState(null);
  const [loadingMeeting, setLoadingMeeting] = useState(true);
  const [meetingError, setMeetingError] = useState(null);

  // State for next meeting data from database
  const [nextMeeting, setNextMeeting] = useState(null);
  const [loadingNextMeeting, setLoadingNextMeeting] = useState(true);
  const [nextMeetingError, setNextMeetingError] = useState(null);

  // State for unpaid users functionality
  const [users, setUsers] = useState([]);
  const [unpaidUsers, setUnpaidUsers] = useState([]);
  const [loadingUnpaidUsers, setLoadingUnpaidUsers] = useState(true);
  const [unpaidUsersError, setUnpaidUsersError] = useState(null);

  // Skeletons only on a card's first load: the periodic auto-refresh keeps the current data on screen.
  const loadedOnce = useRef({});
  const startLoading = (setter, key) => { if (!loadedOnce.current[key]) setter(true); };
  const endLoading = (setter, key) => { loadedOnce.current[key] = true; setter(false); };

  // Get current time
  const [currentTime, setCurrentTime] = useState(new Date());

  // Function to calculate current month's income from payments
  const calculateCurrentMonthIncome = (payments) => {
    if (!payments || !Array.isArray(payments)) return 0;

    const currentDate = new Date();
    const currentMonth = currentDate.getMonth();
    const currentYear = currentDate.getFullYear();

    const currentMonthPayments = payments.filter(payment => {
      const paymentDate = new Date(payment.Date || payment.date);
      return paymentDate.getMonth() === currentMonth &&
        paymentDate.getFullYear() === currentYear;
    });

    return currentMonthPayments.reduce((total, payment) => {
      return total + (payment.Amount || payment.amount || 0);
    }, 0);
  };

  // Function to calculate current month's expenses
  const calculateCurrentMonthExpenses = (expenses) => {
    if (!expenses || !Array.isArray(expenses)) return 0;

    const currentDate = new Date();
    const currentMonth = currentDate.getMonth();
    const currentYear = currentDate.getFullYear();

    const currentMonthExpenses = expenses.filter(expense => {
      const expenseDate = new Date(expense.Date || expense.date);
      return expenseDate.getMonth() === currentMonth &&
        expenseDate.getFullYear() === currentYear;
    });

    return currentMonthExpenses.reduce((total, expense) => {
      return total + (expense.Amount || expense.amount || 0);
    }, 0);
  };

  useEffect(() => {
  }, [unpaidUsers]);

  // Browser keep-alive mechanism for TV displays + Visibility API
  useEffect(() => {
    // Keep-alive: Prevent TV browser from sleeping by subtle DOM manipulation
    const keepAliveInterval = setInterval(() => {
      // Tiny opacity change to keep browser active (invisible to user)
      document.body.style.opacity = document.body.style.opacity === '1' ? '0.9999' : '1';
    }, 30000); // Every 30 seconds

    // Visibility API: Detect when page becomes hidden/visible
    const handleVisibilityChange = () => {
      setIsPageVisible(!document.hidden);

      if (!document.hidden) {
        // Page became visible again - refresh data
        console.log('📺 Dashboard became visible - refreshing data');
        refreshAllData();
      } else {
        console.log('📺 Dashboard hidden - timers will continue but data refresh paused');
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);

    // Clock update timer - only update when visible
    const timer = setInterval(() => {
      if (!document.hidden) {
        setCurrentTime(new Date());
      }
    }, 10000); // HH:MM display - no need to re-render every second

    return () => {
      clearInterval(keepAliveInterval);
      clearInterval(timer);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);


  // FIXED calculateUnpaidUsers function - using EXACT same logic as Dashboard.jsx calculateUnpaidApartments
  // This version will produce identical results to your Dashboard.jsx

  const calculateUnpaidUsers = (users, payments, buildingCreateDate = null) => {

    if (!users || !Array.isArray(users)) {
      return [];
    }

    if (!payments || !Array.isArray(payments)) {
      payments = [];
    }

    const currentDate = new Date();
    const currentMonth = currentDate.getMonth() + 1;
    const currentYear = currentDate.getFullYear();

    // EXACT same building start date calculation as Dashboard.jsx
    let paymentStartDate;

    if (buildingCreateDate && buildingCreateDate !== 'לא זמין' && buildingCreateDate !== null) {
      const testDate = safeParseDate(buildingCreateDate);

      if (testDate && testDate <= currentDate) {
        paymentStartDate = new Date(testDate.getFullYear(), testDate.getMonth(), 1);
      } else {
        paymentStartDate = null;
      }
    } else {
      paymentStartDate = null;
    }

    if (!paymentStartDate) {
      const startOfYear = new Date(currentYear, 0, 1);
      const twelveMonthsAgo = new Date(currentYear, currentMonth - 12, 1);
      paymentStartDate = startOfYear > twelveMonthsAgo ? startOfYear : twelveMonthsAgo;
    }

    // EXACT same months calculation as Dashboard.jsx
    const monthsToCheck = [];
    let checkDate = new Date(paymentStartDate.getFullYear(), paymentStartDate.getMonth(), 1);
    const endDate = new Date(currentYear, currentMonth - 1, 1);


    let monthCount = 0;
    while (checkDate <= endDate && monthCount < 50) {
      const monthData = {
        month: checkDate.getMonth() + 1,
        year: checkDate.getFullYear(),
        monthName: checkDate.toLocaleDateString('he-IL', { month: 'short', year: 'numeric' }),
        monthKey: `${checkDate.getFullYear()}-${checkDate.getMonth() + 1}`
      };

      monthsToCheck.push(monthData);

      checkDate.setMonth(checkDate.getMonth() + 1);
      monthCount++;
    }


    if (monthsToCheck.length === 0) {
      monthsToCheck.push({
        month: currentMonth,
        year: currentYear,
        monthName: currentDate.toLocaleDateString('he-IL', { month: 'short', year: 'numeric' }),
        monthKey: `${currentYear}-${currentMonth}`
      });
    }

    // EXACT same payment grouping as Dashboard.jsx
    // Only count "ועד בית" payments, ignore "חד פעמי" (one-time) payments
    const paymentsByApartment = {};

    payments.forEach((payment, index) => {
      try {
        // Skip one-time payments - only count regular "ועד בית" payments
        const paymentType = payment.paymentType || payment.PaymentType || '';
        if (paymentType.includes('חד פעמי')) {
          return;
        }

        const apartmentNumber = (payment.apartmentNumber || payment.ApartmentNumber)?.toString()?.trim();
        const paymentDateValue = payment.date || payment.Date;

        if (!paymentDateValue) {
          return;
        }

        const paymentDate = safeParseDate(paymentDateValue);

        if (!paymentDate) {
          return;
        }

        // The month the payment is for; its date only when that is missing (same as Dashboard.jsx)
        const paymentMonth = parseInt(payment.paymentMonth || payment.PaymentMonth) || (paymentDate.getMonth() + 1);
        const paymentYear = parseInt(payment.paymentYear || payment.PaymentYear) || paymentDate.getFullYear();

        if (apartmentNumber && !isNaN(paymentMonth) && !isNaN(paymentYear)) {
          if (!paymentsByApartment[apartmentNumber]) {
            paymentsByApartment[apartmentNumber] = new Set();
          }
          const monthKey = `${paymentYear}-${paymentMonth}`;
          paymentsByApartment[apartmentNumber].add(monthKey);
        }
      } catch (error) {
      }
    });


    // EXACT same user grouping as Dashboard.jsx
    const usersByApartment = {};

    users.forEach((user, index) => {
      try {
        const userApartment = user.apartmentNumber?.toString()?.trim();

        if (userApartment) {
          if (!usersByApartment[userApartment]) {
            usersByApartment[userApartment] = [];
          }
          usersByApartment[userApartment].push(user);
        } else {
        }
      } catch (error) {
      }
    });


    // EXACT same unpaid calculation as Dashboard.jsx
    const unpaidUsers = [];

    Object.entries(usersByApartment).forEach(([apartmentNumber, apartmentUsers]) => {

      const apartmentPayments = paymentsByApartment[apartmentNumber] || new Set();

      const unpaidMonths = [];
      const paidMonths = [];

      monthsToCheck.forEach(monthData => {
        const monthKey = monthData.monthKey;

        if (apartmentPayments.has(monthKey)) {
          paidMonths.push(monthData.monthName);
        } else {
          unpaidMonths.push(monthData.monthName);
        }
      });

      const shouldIncludeApartment = unpaidMonths.length > 0 || apartmentPayments.size === 0;

      if (shouldIncludeApartment) {
        // Use the first user as the representative for this apartment
        const representativeUser = apartmentUsers[0];
        const vaadMonthly = representativeUser?.vaadMonthly || representativeUser?.VaadMonthly || 0;

        const userData = {
          id: `apartment-${apartmentNumber}`,
          name: representativeUser?.fullName || representativeUser?.FullName || 'לא זמין',
          email: representativeUser?.email || representativeUser?.Email || '',
          apartmentNumber: apartmentNumber,
          phone: representativeUser?.phone || representativeUser?.PhoneNumber || '',
          unpaidMonths: unpaidMonths,
          paidMonths: paidMonths,
          monthsUnpaidCount: unpaidMonths.length,
          monthsPaidCount: paidMonths.length,
          totalMonthsChecked: monthsToCheck.length,
          buildingAgeMonths: monthsToCheck.length,
          vaadMonthly: vaadMonthly,
          totalDebt: unpaidMonths.length * vaadMonthly,
          usersCount: apartmentUsers.length,
          users: apartmentUsers.map(user => ({
            id: user.userID,
            name: user.fullName || user.FullName || 'לא זמין',
            email: user.email || user.Email || '',
            phone: user.phone || user.PhoneNumber || ''
          })),
          paymentStatus: unpaidMonths.length === monthsToCheck.length ? 'NO_PAYMENTS' : 'PARTIAL_PAYMENTS',
          buildingCreateDateUsed: buildingCreateDate,
          monthsCheckedList: monthsToCheck.map(m => m.monthName)
        };

        unpaidUsers.push(userData);
      } else {
      }
    });

    return unpaidUsers.sort((a, b) => {
      if (b.monthsUnpaidCount !== a.monthsUnpaidCount) {
        return b.monthsUnpaidCount - a.monthsUnpaidCount;
      }
      return parseInt(a.apartmentNumber) - parseInt(b.apartmentNumber);
    });
  };

  // Enhanced data refresh function with better error handling
  const refreshAllData = async () => {
    if (!buildingId) return;

    // The link may expire or be revoked while the screen is on: say so, instead of showing empty data
    if (hasDashboardToken()) {
      try {
        await getBuildingDataExternal();
      } catch (error) {
        if (error.status === 402) {
          setLockedMessage(error.message);
          return;
        }
        if (error.status === 400) {
          setBuildingError(error.message);
          return;
        }
        // Network / server problem: carry on, each card handles its own error
      }
    }

    // Track which data sources succeeded/failed
    const dataStatus = {
      tasks: { success: false, error: null },
      messages: { success: false, error: null },
      finances: { success: false, error: null },
      users: { success: false, error: null },
      meetings: { success: false, error: null }
    };

    try {
      // Refresh tasks data with error handling
      try {
        startLoading(setLoadingTasks, 'Tasks');
        setTasksError(null);
        const allTasks = await getTasks(buildingId);
        if (allTasks && allTasks.tasks && allTasks.tasks.length > 0) {
          const openTasks = allTasks.tasks
            .filter(task => task.status !== "הושלם")
            .sort((a, b) => new Date(a.date) - new Date(b.date));
          setTasks(openTasks);
        } else {
          setTasks([]);
        }
        dataStatus.tasks.success = true;
      } catch (error) {
        setTasksError(`שגיאה בטעינת המשימות: ${error.message}`);
        dataStatus.tasks.error = error.message;
        setTasks([]); // Set empty array on error
      } finally {
        endLoading(setLoadingTasks, 'Tasks');
      }

      // Refresh messages data with error handling
      try {
        startLoading(setLoadingMessages, 'Messages');
        setMessagesError(null);
        const messagesData = await getMessages(buildingId);
        setMessages(messagesData || []);
        dataStatus.messages.success = true;
      } catch (error) {
        setMessagesError(`שגיאה בטעינת ההודעות: ${error.message}`);
        dataStatus.messages.error = error.message;
        setMessages([]); // Set empty array on error
      } finally {
        endLoading(setLoadingMessages, 'Messages');
      }

      // Refresh financial data with error handling
      try {
        startLoading(setLoadingFinances, 'Finances');
        setFinancesError(null);

        const [payments, expenses] = await Promise.allSettled([
          getListPaymentsByBuildingId(buildingId),
          getExpensesExternalDashboard(buildingId)
        ]);

        // Handle payments result
        const paymentsArray = payments.status === 'fulfilled' ? (payments.value || []) : [];
        if (payments.status === 'rejected') {
        }

        // Handle expenses result
        const expensesArray = expenses.status === 'fulfilled' ?
          (expenses.value?.data || expenses.value || []) : [];
        if (expenses.status === 'rejected') {
        }

        setPaymentsData(paymentsArray);
        setExpensesData(expensesArray);

        // Calculate current month's financial data
        const monthlyIncome = calculateCurrentMonthIncome(paymentsArray);
        const monthlyExpenses = calculateCurrentMonthExpenses(expensesArray);

        setCurrentMonthIncome(monthlyIncome);
        setCurrentMonthExpenses(monthlyExpenses);

        // Fetch latest bank balance
        try {
          const latestBank = await getLatestBankExternal(buildingId);
          if (latestBank && latestBank.moneyLeft !== undefined) {
            setCurrentBankBalance(latestBank.moneyLeft);
          } else {
            setCurrentBankBalance(null);
          }
        } catch (bankError) {
          console.log('No bank data available');
          setCurrentBankBalance(null);
        }

        dataStatus.finances.success = true;
      } catch (error) {
        setFinancesError(`שגיאה בטעינת נתונים פיננסיים: ${error.message}`);
        dataStatus.finances.error = error.message;
        // Set default values on error
        setPaymentsData([]);
        setExpensesData([]);
        setCurrentMonthIncome(0);
        setCurrentMonthExpenses(0);
        setCurrentBankBalance(null);
      } finally {
        endLoading(setLoadingFinances, 'Finances');
      }

      // Refresh unpaid users data with error handling
      try {
        startLoading(setLoadingUnpaidUsers, 'UnpaidUsers');
        setUnpaidUsersError(null);

        const [usersResult, paymentsResult, buildingResult] = await Promise.allSettled([
          getListUsersExternalDashboard(buildingId),
          getListPaymentsByBuildingId(buildingId),
          Promise.resolve(buildingCreateDateRef.current ? { createDate: buildingCreateDateRef.current } : null) // Handle building fetch gracefully
        ]);

        const usersList = usersResult.status === 'fulfilled' ? (usersResult.value || []) : [];
        const paymentsArray = paymentsResult.status === 'fulfilled' ? (paymentsResult.value || []) : [];
        const buildingData = buildingResult.status === 'fulfilled' ? buildingResult.value : null;

        setUsers(usersList);

        if (usersList.length > 0 && paymentsArray.length >= 0) {
          const buildingCreateDate = buildingData?.createDate || buildingData?.CreatedDate || buildingData?.data?.createDate || null;
          const unpaid = calculateUnpaidUsers(usersList, paymentsArray, buildingCreateDate);
          setUnpaidUsers(unpaid);
        } else {
          setUnpaidUsers([]);
        }

        dataStatus.users.success = true;
      } catch (error) {
        setUnpaidUsersError(`שגיאה בטעינת נתוני חייבים: ${error.message}`);
        dataStatus.users.error = error.message;
        setUsers([]);
        setUnpaidUsers([]);
      } finally {
        endLoading(setLoadingUnpaidUsers, 'UnpaidUsers');
      }

      // Refresh meetings data with error handling
      try {
        startLoading(setLoadingMeeting, 'Meeting');
        startLoading(setLoadingNextMeeting, 'NextMeeting');
        setMeetingError(null);
        setNextMeetingError(null);

        await loadMeetings();

        dataStatus.meetings.success = true;
      } catch (error) {
        setMeetingError(`שגיאה בטעינת נתוני ישיבות: ${error.message}`);
        setNextMeetingError(`שגיאה בטעינת נתוני ישיבות: ${error.message}`);
        dataStatus.meetings.error = error.message;
        setLastMeeting(null);
        setNextMeeting(null);
      } finally {
        endLoading(setLoadingMeeting, 'Meeting');
        endLoading(setLoadingNextMeeting, 'NextMeeting');
      }

      // Log summary of data refresh
      const successCount = Object.values(dataStatus).filter(status => status.success).length;
      const totalCount = Object.keys(dataStatus).length;


      if (successCount < totalCount) {
      }

    } catch (error) {
    }
  };

  const refreshAllDataEnhanced = async () => {
    if (!buildingId) return;


    // Track which data sources succeeded/failed
    const dataStatus = {
      tasks: { success: false, error: null },
      messages: { success: false, error: null },
      finances: { success: false, error: null },
      users: { success: false, error: null },
      meetings: { success: false, error: null }
    };

    try {
      // ... (keep your existing refresh logic for other data)

      // ENHANCED unpaid users data refresh with better building date handling
      try {
        startLoading(setLoadingUnpaidUsers, 'UnpaidUsers');
        setUnpaidUsersError(null);

        const [usersResult, paymentsResult, buildingResult] = await Promise.allSettled([
          getListUsersExternalDashboard(buildingId),
          getListPaymentsByBuildingId(buildingId),
          Promise.resolve(buildingCreateDateRef.current ? { createDate: buildingCreateDateRef.current } : null)
        ]);

        const usersList = usersResult.status === 'fulfilled' ? (usersResult.value || []) : [];
        const paymentsArray = paymentsResult.status === 'fulfilled' ? (paymentsResult.value || []) : [];
        const buildingData = buildingResult.status === 'fulfilled' ? buildingResult.value : null;

        setUsers(usersList);

        if (usersList.length > 0) {
          // Enhanced building creation date handling
          const buildingCreateDate = buildingData?.createDate || buildingData?.CreatedDate || buildingData?.data?.createDate || null;

          // Use the improved calculation function
          const unpaid = calculateUnpaidUsers(usersList, paymentsArray, buildingCreateDate);
          setUnpaidUsers(unpaid);
        } else {
          setUnpaidUsers([]);
        }

        dataStatus.users.success = true;
      } catch (error) {
        setUnpaidUsersError(`שגיאה בטעינת נתוני חייבים: ${error.message}`);
        dataStatus.users.error = error.message;
        setUsers([]);
        setUnpaidUsers([]);
      } finally {
        endLoading(setLoadingUnpaidUsers, 'UnpaidUsers');
      }

      // ... (keep the rest of your existing refresh logic)

    } catch (error) {
    }
  };

  // Auto-refresh data every 5 minutes (reduced from 1 minute to prevent browser strain)
  // Only refresh when page is visible to save resources
  useEffect(() => {
    if (!buildingId) return;

    const refreshTimer = setInterval(() => {
      if (!document.hidden && isPageVisible) {
        console.log('🔄 Auto-refreshing dashboard data (5-minute interval)');
        refreshAllData();
      }
    }, 300000); // 300000ms = 5 minutes

    return () => clearInterval(refreshTimer);
  }, [buildingId, isPageVisible]);

  // Subscription over: keep asking, so the screen comes back by itself once the payment is renewed
  useEffect(() => {
    if (!lockedMessage) return undefined;
    const timer = setInterval(() => {
      getBuildingDataExternal().then(() => window.location.reload()).catch(() => {});
    }, 300000); // 5 minutes
    return () => clearInterval(timer);
  }, [lockedMessage]);

  // Effect to get building data from URL parameters
  useEffect(() => {
    const initializeDashboard = async () => {
      try {

        startLoading(setLoadingBuilding, 'Building');
        setBuildingError(null);

        let encryptedBuildingId = null;

        // Extract building ID from URL parameters
        const hash = window.location.hash;

        if (hash && hash.includes('?')) {
          const queryString = hash.split('?')[1];
          const urlParams = new URLSearchParams(queryString);
          encryptedBuildingId = urlParams.get('bid');
        }

        // Fallback: Check regular URL search params
        if (!encryptedBuildingId) {
          const urlParams = new URLSearchParams(window.location.search);
          encryptedBuildingId = urlParams.get('bid');
        }

        // The signed link token is the dashboard's credential for every data request
        setDashboardToken(encryptedBuildingId);

        if (!encryptedBuildingId) {
          // Fallback to localStorage for backwards compatibility
          const storedUser = authStorage.getItem('user');
          if (storedUser) {
            try {
              const user = JSON.parse(storedUser);
              if (user.buildingId) {
                setBuildingId(user.buildingId);
                setBuilding({
                  address: "כתובת הבניין",
                  buildingID: user.buildingId
                });
                return;
              }
            } catch (e) {
            }
          }

          setBuildingError('לא נמצא מזהה בניין. יש להשתמש בקישור תקין או להתחבר למערכת.');
          return;
        }

        // Get building data using encrypted ID

        try {
          const [buildingData, buildingsListData] = await Promise.allSettled([
            getBuildingDataExternal(),
            Promise.resolve(null)
          ]);


          if (buildingData.status === 'fulfilled' && buildingData.value && buildingData.value.success) {
            const bData = buildingData.value;
            setBuildingId(bData.buildingId);
            setBuilding({
              buildingID: bData.buildingId,
              address: bData.address,
              addressNumber: bData.addressNumber,
              city: bData.city,
              numFloors: bData.numFloors,
              numApartments: bData.numApartments
            });

            // Building creation date (for the unpaid-months count) comes with the building data
            if (bData.createDate) {
              buildingCreateDateRef.current = bData.createDate;
              setBuildingCreateDate(bData.createDate);
            }

          } else if (buildingData.reason?.status === 402) {
            setLockedMessage(buildingData.reason.message);
          } else {
            setBuildingError(`שגיאה בטעינת נתוני הבניין: ${buildingData?.reason?.message || buildingData?.value?.message || 'תגובה לא תקינה מהשרת'}`);
          }
        } catch (apiError) {
          setBuildingError(`שגיאה בקריאה לשרת: ${apiError.message}`);
        }

      } catch (error) {
        setBuildingError(`שגיאה כללית: ${error.message}`);
      } finally {
        endLoading(setLoadingBuilding, 'Building');
      }
    };

    initializeDashboard();
    return () => clearDashboardToken();
  }, []);

  // Fetch financial data - dependent on buildingId state
  useEffect(() => {
    const fetchFinancialData = async () => {
      if (!buildingId) return;

      try {
        startLoading(setLoadingFinances, 'Finances');
        setFinancesError(null);

        const [payments, expenses] = await Promise.all([
          getListPaymentsByBuildingId(buildingId),
          getExpensesExternalDashboard(buildingId)
        ]);

        const paymentsArray = payments || [];
        const expensesArray = expenses?.data || expenses || [];

        setPaymentsData(paymentsArray);
        setExpensesData(expensesArray);

        // Calculate current month's financial data
        const monthlyIncome = calculateCurrentMonthIncome(paymentsArray);
        const monthlyExpenses = calculateCurrentMonthExpenses(expensesArray);

        setCurrentMonthIncome(monthlyIncome);
        setCurrentMonthExpenses(monthlyExpenses);

        // Fetch latest bank balance
        try {
          const latestBank = await getLatestBankExternal(buildingId);
          if (latestBank && latestBank.moneyLeft !== undefined) {
            setCurrentBankBalance(latestBank.moneyLeft);
          } else {
            setCurrentBankBalance(null);
          }
        } catch (bankError) {
          console.log('No bank data available');
          setCurrentBankBalance(null);
        }

      } catch (error) {
        setFinancesError(`שגיאה בטעינת נתונים פיננסיים: ${error.message}`);
        setCurrentBankBalance(null);
      } finally {
        endLoading(setLoadingFinances, 'Finances');
      }
    };

    fetchFinancialData();
  }, [buildingId]);

  // Fetch tasks data - dependent on buildingId state
  useEffect(() => {
    const fetchTasks = async () => {
      if (!buildingId) return;

      try {
        startLoading(setLoadingTasks, 'Tasks');
        setTasksError(null);

        const allTasks = await getTasks(buildingId);

        if (allTasks && allTasks.tasks && allTasks.tasks.length > 0) {
          const openTasks = allTasks.tasks
            .filter(task => task.status !== "הושלם")
            .sort((a, b) => new Date(a.date) - new Date(b.date));

          setTasks(openTasks);
        } else {
          setTasks([]);
        }
      } catch (error) {
        setTasksError(`שגיאה בטעינת המשימות: ${error.message}`);
      } finally {
        endLoading(setLoadingTasks, 'Tasks');
      }
    };

    fetchTasks();
  }, [buildingId]);

  // Fetch messages data - dependent on buildingId state
  useEffect(() => {
    const fetchMessages = async () => {
      if (!buildingId) return;

      try {
        startLoading(setLoadingMessages, 'Messages');
        setMessagesError(null);

        const messagesData = await getMessages(buildingId);

        setMessages(messagesData || []);
      } catch (error) {
        setMessagesError(`שגיאה בטעינת ההודעות: ${error.message}`);
      } finally {
        endLoading(setLoadingMessages, 'Messages');
      }
    };

    fetchMessages();
  }, [buildingId]);

  // Fetch unpaid users data - dependent on buildingId state
  useEffect(() => {
    const fetchUnpaidUsersData = async () => {
      if (!buildingId) return;

      try {
        startLoading(setLoadingUnpaidUsers, 'UnpaidUsers');
        setUnpaidUsersError(null);

        const [usersList, payments, buildingData] = await Promise.all([
          getListUsersExternalDashboard(buildingId),
          getListPaymentsByBuildingId(buildingId),
          Promise.resolve(buildingCreateDateRef.current ? { createDate: buildingCreateDateRef.current } : null) // Handle building fetch gracefully
        ]);

        setUsers(usersList || []);

        if (usersList && payments) {
          const buildingCreateDate = buildingData?.createDate || null;
          const unpaid = calculateUnpaidUsers(usersList, payments, buildingCreateDate);
          setUnpaidUsers(unpaid);
        }

      } catch (error) {
        setUnpaidUsersError(`שגיאה בטעינת נתוני חייבים: ${error.message}`);
      } finally {
        endLoading(setLoadingUnpaidUsers, 'UnpaidUsers');
      }
    };

    fetchUnpaidUsersData();
  }, [buildingId]);

  // Utility function for safe date parsing
  const safeParseDate = (dateValue, fallback = null) => {
    if (!dateValue) return fallback;

    // Handle different date formats
    const date = new Date(dateValue);

    // Check if date is valid
    if (isNaN(date.getTime())) {
      return fallback;
    }

    return date;
  };

  // Utility function for safe date formatting
  const safeDateFormat = (dateValue, locale = 'he-IL', options = {}) => {
    const date = safeParseDate(dateValue);
    if (!date) return 'לא זמין';

    try {
      return date.toLocaleDateString(locale, options);
    } catch (error) {
      return 'לא זמין';
    }
  };
  const loadMeetings = async () => {
    const { last, next } = await getDashboardMeetings(buildingId);
    setLastMeeting(last && {
      date: safeDateFormat(last.startsAt),
      decision: last.mainDecision || ''
    });
    setNextMeeting(next && { date: safeDateFormat(next.startsAt), time: next.startsAt.slice(11, 16) });
  };

  // Fetch meetings data - dependent on buildingId state
  useEffect(() => {
    const fetchMeetingsData = async () => {
      if (!buildingId) return;

      try {
        startLoading(setLoadingMeeting, 'Meeting');
        startLoading(setLoadingNextMeeting, 'NextMeeting');
        setMeetingError(null);
        setNextMeetingError(null);

        await loadMeetings();
      } catch (error) {
        setMeetingError(`שגיאה בטעינת נתוני ישיבות: ${error.message}`);
        setNextMeetingError(`שגיאה בטעינת נתוני ישיבות: ${error.message}`);
        setLastMeeting(null);
        setNextMeeting(null);
      } finally {
        endLoading(setLoadingMeeting, 'Meeting');
        endLoading(setLoadingNextMeeting, 'NextMeeting');
      }
    };

    fetchMeetingsData();
  }, [buildingId]);

  const balanceValue = currentMonthIncome - currentMonthExpenses;
  const apartmentsCount = building?.numApartments || new Set(users.map(u => u.apartmentNumber)).size || 0;
  const buildingTitle = [building?.address, building?.addressNumber].filter(Boolean).join(' ') || 'לוח הבקרה';
  const sortedUnpaid = [...unpaidUsers].sort((a, b) => (parseInt(a.apartmentNumber, 10) || 0) - (parseInt(b.apartmentNumber, 10) || 0));
  const messagesHeader = (trailing) => <CardHeader icon={<Megaphone />} title="הודעות חשובות לדיירים" trailing={trailing} />;
  const formatMessageDate = (value) => safeDateFormat(value, 'he-IL', { day: 'numeric', month: 'long', year: 'numeric' });

  // Loading / error states for the building itself
  if (loadingBuilding || buildingError || lockedMessage) {
    return (
      <div dir="rtl" className="tw min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6 font-body">
        {loadingBuilding ? (
          <SpinnerBlock label="טוען נתוני לוח הבקרה..." />
        ) : (
          <div className="bg-white rounded-xl border border-[#E2E8F0] p-8 max-w-lg text-center flex flex-col items-center gap-3">
            <span className="w-14 h-14 rounded-xl bg-[#FEF2F2] border border-[#FECDD3] text-[#BA1A1A] flex items-center justify-center">
              {lockedMessage ? <Lock size={28} /> : <AlertTriangle size={28} />}
            </span>
            <h2 className="font-headline text-2xl font-bold text-[#0F172A]">{lockedMessage ? 'תוקף המנוי של הבניין פג' : 'שגיאה בטעינת לוח הבקרה'}</h2>
            <p className="text-lg text-[#475569]">{lockedMessage || buildingError}</p>
          </div>
        )}
      </div>
    );
  }

  const inlineSkeleton = (w) => <span className={`${skeletonBar} inline-block align-middle h-8 ${w} rounded-sm`} role="status" aria-label="טוען נתונים" />;

  return (
    <div dir="rtl" className="tw ext font-body tabular-nums" data-tv={screen.tv} style={{ '--u': `${screen.u}px` }}>
      {/* ===== Header ===== */}
      <header className="ext-card ext-header">
        <div className="ext-header-side">
          <span className="ext-header-icon"><Building2 /></span>
          <div className="min-w-0">
            <h1 className="font-headline">{buildingTitle}</h1>
            <p className="ext-header-sub">
              {building?.city}
              {building?.city && apartmentsCount > 0 && ' '}
              {apartmentsCount > 0 && <span className="ext-pill">{apartmentsCount} דירות</span>}
            </p>
          </div>
        </div>
        <div className="ext-clock">
          <span><Calendar /><span dir="ltr">{formatDisplayDate(currentTime)}</span></span>
          <span><Clock /><strong dir="ltr">{formatDisplayTime(currentTime)}</strong></span>
        </div>
        <span className="ext-logo font-headline">וועד AI</span>
      </header>

      {/* ===== Financial KPIs ===== */}
      <section className="ext-kpis" aria-label="מדדים כספיים">
        <KpiCard
          highlight
          label="יתרה נוכחית בקופה"
          icon={<Wallet />}
          value={loadingFinances && currentBankBalance === null ? inlineSkeleton('w-28') : currentBankBalance !== null ? <span dir="ltr">{formatIls(currentBankBalance)}</span> : '—'}
        />
        <KpiCard label="הכנסות החודש" icon={<TrendingUp />} value={loadingFinances ? inlineSkeleton('w-28') : formatIls(currentMonthIncome)} />
        <KpiCard label="הוצאות החודש" icon={<TrendingDown />} value={loadingFinances ? inlineSkeleton('w-28') : formatIls(currentMonthExpenses)} />
        <KpiCard
          label="מאזן חודשי"
          icon={<Scale />}
          tone={loadingFinances ? undefined : balanceValue >= 0 ? 'positive' : 'negative'}
          value={loadingFinances ? inlineSkeleton('w-28') : <span dir="ltr">{formatSignedIls(balanceValue)}</span>}
        />
      </section>

      {financesError && (
        <div role="alert" className="ext-error shrink-0 px-4 py-2 rounded-lg bg-[#FEF2F2] border border-[#FECDD3]">{financesError}</div>
      )}

      {/* ===== Main grid: debtors (5 columns) | messages, status and QR (7 columns) ===== */}
      <div className="ext-main">
        <section className="ext-card ext-debtors" aria-label="דיירים בפיגור תשלום">
          <CardHeader
            icon={<AlertTriangle />}
            danger
            title="דיירים בפיגור תשלום"
            trailing={sortedUnpaid.length > 0 ? <span className="ext-note">{sortedUnpaid.length === 1 ? 'דירה אחת' : `${sortedUnpaid.length} דירות`}</span> : null}
          />
          <div className="ext-card-body">
            {loadingUnpaidUsers ? (
              <SkeletonLoader bare label="טוען נתוני חייבים..." hint={null} rows={6} />
            ) : unpaidUsersError ? (
              <p className="ext-error">{unpaidUsersError}</p>
            ) : sortedUnpaid.length === 0 ? (
              <div className="ext-empty is-good">כל הדיירים שילמו בזמן</div>
            ) : (
              <DebtorsPages debtors={sortedUnpaid} rows={screen.debtorRows} />
            )}
          </div>
        </section>

        <div className="ext-side">
          <section className="ext-card" aria-label="הודעות חשובות לדיירים">
            {!loadingMessages && !messagesError && messages.length > 0 ? (
              <MessagesRotator messages={messages} screen={screen} formatDate={formatMessageDate} renderHeader={messagesHeader} />
            ) : (
              <>
                {messagesHeader()}
                <div className="ext-card-body">
                  {loadingMessages ? (
                    <SkeletonLoader bare label="טוען הודעות..." hint={null} rows={3} />
                  ) : messagesError ? (
                    <p className="ext-error">{messagesError}</p>
                  ) : (
                    <div className="ext-empty">אין הודעות חשובות</div>
                  )}
                </div>
              </>
            )}
          </section>

          <div className="ext-bottom">
            <section className="ext-card" aria-label="סטטוס בניין וישיבות">
              <CardHeader icon={<ClipboardList />} title="סטטוס בניין וישיבות" />
              <div className="ext-card-body">
                <div className="ext-meeting">
                  <span className="ext-meeting-label">ישיבת דיירים הבאה</span>
                  {loadingNextMeeting ? inlineSkeleton('w-24') : (
                    <span className="ext-meeting-value">
                      {nextMeetingError ? 'לא ניתן לטעון' : !nextMeeting ? 'טרם נקבעה' : (
                        <><bdi dir="ltr">{nextMeeting.date}</bdi>{nextMeeting.time && <> • <bdi dir="ltr">{String(nextMeeting.time).slice(0, 5)}</bdi></>}</>
                      )}
                    </span>
                  )}
                </div>
                <div className="ext-tasks-head">
                  <span>משימות פתוחות</span>
                  {!loadingTasks && !tasksError && <span className={`ext-count ${tasks.length ? 'is-open' : ''}`}>{tasks.length}</span>}
                </div>
                {loadingTasks ? (
                  <SkeletonLoader bare label="טוען משימות..." hint={null} rows={2} />
                ) : tasksError ? (
                  <p className="ext-error">{tasksError}</p>
                ) : tasks.length === 0 ? (
                  <p className="font-semibold text-[#047857]">אין משימות פתוחות</p>
                ) : (
                  <TasksPages tasks={tasks} />
                )}
              </div>
            </section>

            <div className="ext-column">
              <section className="ext-card ext-decisions" aria-label="החלטות ישיבת וועד">
                <CardHeader
                  icon={<Gavel />}
                  title="החלטות ישיבת וועד"
                  trailing={lastMeeting?.date ? <bdi dir="ltr" className="ext-note">{lastMeeting.date}</bdi> : null}
                />
                <div className="ext-card-body">
                  {loadingMeeting ? (
                    <SkeletonLoader bare label="טוען החלטות..." hint={null} rows={2} />
                  ) : meetingError ? (
                    <p className="ext-error">לא ניתן לטעון</p>
                  ) : lastMeeting?.decision ? (
                    <Decisions text={lastMeeting.decision} screen={screen} />
                  ) : (
                    <p className="ext-quiet">{lastMeeting ? 'לא פורסמו החלטות מהישיבה האחרונה' : 'עוד לא התקיימה ישיבת וועד'}</p>
                  )}
                </div>
              </section>

              <section className="ext-card ext-qr" aria-label="פורטל הדיירים">
                <img
                  src={`https://api.qrserver.com/v1/create-qr-code/?size=600x600&margin=0&color=0F172A&data=${encodeURIComponent(PORTAL_URL)}`}
                  alt="קוד QR לכניסה לפורטל הדיירים"
                />
                <div className="ext-qr-text">
                  <h2 className="font-headline">פורטל הדיירים — סורקים ונכנסים</h2>
                  <p className="ext-qr-url" dir="ltr">vaad-ai.co.il</p>
                </div>
              </section>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ---------- Presentational helpers ---------- */

const PORTAL_URL = 'https://vaad-ai.co.il/';

const pad2 = (n) => String(n).padStart(2, '0');
const formatDisplayDate = (d) => `${pad2(d.getDate())}.${pad2(d.getMonth() + 1)}.${d.getFullYear()}`;
const formatDisplayTime = (d) => `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
const formatIls = (n) => `₪${Math.round(Number(n) || 0).toLocaleString('he-IL')}`;
const formatSignedIls = (n) => {
  const value = Math.round(Number(n) || 0);
  if (value === 0) return '₪0';
  return `${value > 0 ? '+' : '-'}₪${Math.abs(value).toLocaleString('he-IL')}`;
};

function CardHeader({ icon, title, trailing, danger = false }) {
  return (
    <div className="ext-card-head">
      <div className="ext-card-title">
        <span className={`ext-card-icon ${danger ? 'is-danger' : ''}`}>{icon}</span>
        <h2 className="font-headline">{title}</h2>
      </div>
      {trailing}
    </div>
  );
}

function KpiCard({ label, value, icon, highlight = false, tone }) {
  const valueColor = tone === 'positive' ? 'text-[#047857]' : tone === 'negative' ? 'text-[#BA1A1A]' : '';
  return (
    <div className={`ext-card ext-kpi ${highlight ? 'is-main' : ''}`}>
      <div className="min-w-0">
        <p className="ext-kpi-label">{label}</p>
        <p className={`ext-kpi-value font-headline ${valueColor}`}>{value}</p>
      </div>
      <span className="ext-kpi-icon">{icon}</span>
    </div>
  );
}
