import { authStorage } from '../../utils/authStorage';
import { useState, useEffect, useRef } from "react";
import { Calendar, Clock, Users, AlertTriangle, Building2, Wallet, TrendingUp, TrendingDown, Scale, ClipboardList, Megaphone, QrCode } from "lucide-react";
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

export default function BuildingCommitteeDashboard() {
  // State for building data from URL instead of localStorage
  const [building, setBuilding] = useState(null);
  const [buildingId, setBuildingId] = useState(null);
  const [buildingCreateDate, setBuildingCreateDate] = useState(null);
  // Same value for refresh callbacks (no stale closure)
  const buildingCreateDateRef = useRef(null);
  const [loadingBuilding, setLoadingBuilding] = useState(true);
  const [buildingError, setBuildingError] = useState(null);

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
  const [currentMessageIndex, setCurrentMessageIndex] = useState(0);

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

  // Auto-cycle messages for TV display - OPTIMIZED
  useEffect(() => {
    if (messages.length <= 1) return;

    const interval = setInterval(() => {
      setCurrentMessageIndex(prev => (prev + 1) % messages.length);
    }, 10000); // Changed from 8 to 10 seconds to reduce updates

    return () => clearInterval(interval);
  }, [messages.length]);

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
      topics: last.topics,
      decisions: last.mainDecision ? [last.mainDecision] : []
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
  const unpaidTitle = unpaidUsers.length === 1 ? 'דייר חייב 1' : `${unpaidUsers.length} דיירים חייבים`;

  // Loading / error states for the building itself
  if (loadingBuilding || buildingError) {
    return (
      <div dir="rtl" className="tw min-h-screen bg-[#F3F4F6] flex items-center justify-center p-6 font-body">
        {loadingBuilding ? (
          <SpinnerBlock label="טוען נתוני לוח הבקרה..." />
        ) : (
          <div className="bg-white rounded-xl border border-[#E5E7EB] p-8 max-w-lg text-center flex flex-col items-center gap-3">
            <span className="w-14 h-14 rounded-xl bg-[#FFF1F2] border border-[#FECDD3] text-[#BE123C] flex items-center justify-center">
              <AlertTriangle size={28} />
            </span>
            <h2 className="font-headline text-2xl font-bold text-[#111827]">שגיאה בטעינת לוח הבקרה</h2>
            <p className="text-lg text-[#4B5563]">{buildingError}</p>
          </div>
        )}
      </div>
    );
  }

  const cardBase = 'bg-white rounded-xl border border-[#E5E7EB]';
  const inlineSkeleton = (w) => <span className={`${skeletonBar} inline-block align-middle h-8 ${w} rounded-sm`} role="status" aria-label="טוען נתונים" />;

  return (
    <div dir="rtl" className="tw min-h-screen lg:h-screen lg:overflow-hidden bg-[#F3F4F6] p-4 lg:p-5 flex flex-col gap-3.5 lg:gap-4 font-body text-[#111827] tabular-nums">
      <style>{`
        @keyframes ext-marquee { from { transform: translateY(0); } to { transform: translateY(-50%); } }
        .ext-marquee { animation: ext-marquee var(--marquee-duration, 30s) linear infinite; will-change: transform; }
        @media (prefers-reduced-motion: reduce) { .ext-marquee { animation: none; } }
      `}</style>


      {/* ===== Header ===== */}
      <header className={`${cardBase} shrink-0 px-4 lg:px-5 py-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-3`}>
        <div className="flex items-center gap-3 min-w-0 w-full sm:w-auto">
          <span className="w-11 h-11 2xl:w-12 2xl:h-12 shrink-0 rounded-lg bg-[#EEF2FF] border border-[#C7D2FE] text-[#4F46E5] flex items-center justify-center">
            <Building2 size={24} />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="font-headline text-xl lg:text-2xl 2xl:text-3xl font-bold leading-tight truncate">{buildingTitle}</h1>
              {apartmentsCount > 0 && (
                <span className="px-2.5 py-0.5 rounded-full bg-[#F3F4F6] border border-[#E5E7EB] text-sm 2xl:text-base font-semibold text-[#4B5563]">
                  {apartmentsCount} דירות
                </span>
              )}
            </div>
            {building?.city && <p className="text-sm lg:text-base 2xl:text-lg text-[#4B5563] leading-snug">{building.city}</p>}
          </div>
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-4 lg:gap-6 w-full sm:w-auto">
          <div className="flex items-center gap-3 text-[#374151] text-base lg:text-lg 2xl:text-2xl font-semibold">
            <span className="flex items-center gap-1.5">
              <Calendar size={20} className="text-[#4B5563]" />
              <span dir="ltr">{formatDisplayDate(currentTime)}</span>
            </span>
            <span className="w-px h-5 bg-[#E5E7EB]" aria-hidden="true" />
            <span className="flex items-center gap-1.5">
              <Clock size={20} className="text-[#4B5563]" />
              <span dir="ltr">{formatDisplayTime(currentTime)}</span>
            </span>
          </div>
          <span className="font-headline text-xl lg:text-2xl 2xl:text-3xl font-extrabold tracking-tight text-[#4F46E5]" dir="rtl">וועד AI</span>
        </div>
      </header>

      {/* ===== Financial KPIs ===== */}
      <section className="shrink-0 grid grid-cols-2 lg:grid-cols-4 gap-3.5 lg:gap-4" aria-label="מדדים כספיים">
        <KpiCard
          highlight
          label="יתרה נוכחית בקופה"
          icon={<Wallet size={22} />}
          value={loadingFinances && currentBankBalance === null ? inlineSkeleton('w-28') : currentBankBalance !== null ? formatIls(currentBankBalance) : '—'}
        />
        <KpiCard
          label="הכנסות החודש"
          icon={<TrendingUp size={22} />}
          value={loadingFinances ? inlineSkeleton('w-28') : formatIls(currentMonthIncome)}
        />
        <KpiCard
          label="הוצאות החודש"
          icon={<TrendingDown size={22} />}
          value={loadingFinances ? inlineSkeleton('w-28') : formatIls(currentMonthExpenses)}
        />
        <KpiCard
          label="מאזן חודשי"
          icon={<Scale size={22} />}
          tone={loadingFinances ? undefined : balanceValue >= 0 ? 'positive' : 'negative'}
          value={loadingFinances ? inlineSkeleton('w-28') : <span dir="ltr">{formatSignedIls(balanceValue)}</span>}
        />
      </section>

      {financesError && (
        <div role="alert" className="shrink-0 px-4 py-2.5 rounded-lg bg-[#FFF1F2] border border-[#FECDD3] text-[#9F1239] text-base">{financesError}</div>
      )}

      {/* ===== Main grid ===== */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 lg:gap-4 lg:flex-1 lg:min-h-0">
        {/* Debtors (right column) */}
        <section className={`${cardBase} lg:col-span-4 lg:h-full flex flex-col overflow-hidden`} aria-label="דיירים חייבים">
          <CardHeader icon={<AlertTriangle size={20} />} iconTone="danger" title={unpaidTitle} />
          <div className="grid grid-cols-2 px-4 lg:px-5 py-2 bg-[#F9FAFB] border-y border-[#E5E7EB] text-sm 2xl:text-base font-semibold text-[#4B5563]">
            <span>דירה</span>
            <span>פיגור בתשלום</span>
          </div>
          <div className="relative flex-1 min-h-0">
            {loadingUnpaidUsers ? (
              <div className="p-4"><SkeletonLoader bare label="טוען נתוני חייבים..." hint={null} rows={6} /></div>
            ) : unpaidUsersError ? (
              <p className="p-4 text-[#9F1239] text-base">{unpaidUsersError}</p>
            ) : sortedUnpaid.length === 0 ? (
              <div className="h-full min-h-[8rem] flex items-center justify-center p-4 text-lg 2xl:text-xl font-semibold text-[#047857]">כל הדיירים שילמו בזמן</div>
            ) : (
              <DebtorsMarquee rows={sortedUnpaid} />
            )}
          </div>
        </section>

        {/* Left area */}
        <div className="lg:col-span-8 grid grid-cols-1 lg:grid-rows-12 gap-3.5 lg:gap-4 lg:h-full lg:min-h-0">
          {/* Top row */}
          <div className="lg:row-span-5 grid grid-cols-1 lg:grid-cols-12 gap-3.5 lg:gap-4 lg:min-h-0">
            {/* Last committee meeting */}
            <section className={`${cardBase} lg:col-span-7 flex flex-col overflow-hidden lg:min-h-0`} aria-label="ישיבת ועד אחרונה">
              <CardHeader
                icon={<Users size={20} />}
                title="ישיבת ועד אחרונה"
                trailing={lastMeeting?.date && lastMeeting.date !== 'לא זמין' ? <span className="text-sm 2xl:text-base font-semibold text-[#4B5563]" dir="ltr">{lastMeeting.date}</span> : null}
              />
              <div className="flex-1 min-h-0 overflow-hidden px-4 lg:px-5 pb-4">
                {loadingMeeting ? (
                  <SkeletonLoader bare label="טוען נתוני ישיבה..." hint={null} rows={3} />
                ) : meetingError ? (
                  <p className="text-[#9F1239] text-base">{meetingError}</p>
                ) : lastMeeting ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 h-full">
                    <MeetingList title="נושאים שנדונו" items={lastMeeting.topics} empty="לא נמצאו נושאים" />
                    <MeetingList title="החלטות" items={lastMeeting.decisions} empty="לא נמצאו החלטות" accent />
                  </div>
                ) : (
                  <EmptyNote>לא נמצאו ישיבות ועד קודמות</EmptyNote>
                )}
              </div>
            </section>

            {/* Building status: open tasks + next meeting */}
            <section className={`${cardBase} lg:col-span-5 flex flex-col overflow-hidden lg:min-h-0`} aria-label="סטטוס בניין">
              <CardHeader icon={<ClipboardList size={20} />} title="סטטוס בניין" />
              <div className="flex-1 min-h-0 px-4 lg:px-5 pb-4 flex flex-col gap-3 overflow-hidden">
                {/* Next meeting */}
                <div className="flex items-center gap-3 rounded-lg bg-[#F9FAFB] border border-[#E5E7EB] px-3 py-2.5">
                  <span className="w-10 h-10 shrink-0 rounded-lg bg-white border border-[#E5E7EB] text-[#4F46E5] flex items-center justify-center">
                    <Calendar size={20} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm 2xl:text-base font-semibold text-[#4B5563]">ישיבת דיירים הבאה</p>
                    {loadingNextMeeting ? (
                      <span className={`${skeletonBar} block h-5 w-32 mt-1 rounded-sm`} role="status" aria-label="טוען נתונים" />
                    ) : nextMeetingError ? (
                      <p className="text-[#9F1239] text-sm">לא ניתן לטעון</p>
                    ) : nextMeeting ? (
                      <p className="text-base lg:text-lg 2xl:text-xl font-bold truncate">
                        <span dir="ltr">{nextMeeting.date}</span>
                        {nextMeeting.time && <span className="text-[#4B5563] font-semibold"> • <span dir="ltr">{String(nextMeeting.time).slice(0, 5)}</span></span>}
                      </p>
                    ) : (
                      <p className="text-base 2xl:text-lg text-[#4B5563]">טרם נקבעה</p>
                    )}
                  </div>
                </div>

                {/* Open tasks */}
                <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
                  <div className="flex items-center justify-between mb-1.5">
                    <p className="text-sm 2xl:text-base font-semibold text-[#4B5563]">משימות פתוחות</p>
                    {!loadingTasks && !tasksError && (
                      <span className={`px-2 py-0.5 rounded-full text-sm font-bold ${tasks.length ? 'bg-[#FEF3C7] text-[#92400E]' : 'bg-[#ECFDF5] text-[#047857]'}`}>{tasks.length}</span>
                    )}
                  </div>
                  {loadingTasks ? (
                    <SkeletonLoader bare label="טוען משימות..." hint={null} rows={2} />
                  ) : tasksError ? (
                    <p className="text-[#9F1239] text-sm">{tasksError}</p>
                  ) : tasks.length === 0 ? (
                    <p className="text-base 2xl:text-lg text-[#047857] font-semibold">אין משימות פתוחות</p>
                  ) : (
                    // Column + wrap + overflow-hidden: a task that doesn't fit moves to a hidden second column
                    // instead of being cut in half (the badge above shows the full count).
                    <ul className="flex-1 min-h-[4.5rem] lg:min-h-0 flex flex-col flex-wrap content-start overflow-hidden">
                      {tasks.slice(0, 5).map((task, index) => (
                        <li key={`${task.TaskID || task.id}-${index}`} className="w-full py-1.5 border-b border-[#F3F4F6] flex items-center gap-2 text-base 2xl:text-lg min-w-0">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#92400E] shrink-0" aria-hidden="true" />
                          <span className="truncate">{task.description}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </section>
          </div>

          {/* Bottom row */}
          <div className="lg:row-span-7 grid grid-cols-1 lg:grid-cols-12 gap-3.5 lg:gap-4 lg:min-h-0">
            {/* Important messages */}
            <section className={`${cardBase} lg:col-span-7 2xl:col-span-8 flex flex-col overflow-hidden lg:min-h-0`} aria-label="הודעות חשובות">
              <CardHeader
                icon={<Megaphone size={20} />}
                title="הודעות חשובות"
                trailing={messages.length > 1 ? <span className="text-sm 2xl:text-base font-semibold text-[#4B5563]">{currentMessageIndex + 1} / {messages.length}</span> : null}
              />
              <div className="flex-1 min-h-0 px-4 lg:px-5 pb-4 flex flex-col overflow-hidden">
                {loadingMessages ? (
                  <SkeletonLoader bare label="טוען הודעות..." hint={null} rows={3} />
                ) : messagesError ? (
                  <p className="text-[#9F1239] text-base">{messagesError}</p>
                ) : messages.length === 0 ? (
                  <EmptyNote>אין הודעות חשובות</EmptyNote>
                ) : (
                  <>
                    {(() => {
                      const message = messages[currentMessageIndex % messages.length];
                      return (
                        <article key={message.id || currentMessageIndex} className="flex-1 min-h-0 flex flex-col gap-2 lg:gap-3 rounded-lg bg-[#F9FAFB] border border-[#E5E7EB] border-r-4 border-r-[#4F46E5] p-4 lg:p-5 overflow-hidden">
                          <h3 className="font-headline text-xl lg:text-2xl 2xl:text-4xl font-bold leading-tight text-[#111827] line-clamp-2">{message.title}</h3>
                          <p className="flex-1 min-h-0 overflow-hidden text-lg lg:text-xl 2xl:text-3xl leading-relaxed text-[#374151] whitespace-pre-line break-words line-clamp-6">{message.body}</p>
                          <p className="text-sm 2xl:text-base text-[#4B5563]">
                            {safeDateFormat(message.createDate, 'he-IL', { day: 'numeric', month: 'long', year: 'numeric' })}
                          </p>
                        </article>
                      );
                    })()}
                    {messages.length > 1 && (
                      <div className="flex items-center justify-center gap-1.5 pt-3" aria-hidden="true">
                        {messages.map((_, index) => (
                          <span key={index} className={`h-2 rounded-full transition-all duration-300 ${index === currentMessageIndex ? 'w-6 bg-[#4F46E5]' : 'w-2 bg-[#D1D5DB]'}`} />
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>
            </section>

            {/* Tenant portal QR */}
            <section className={`${cardBase} lg:col-span-5 2xl:col-span-4 flex flex-col overflow-hidden lg:min-h-0`} aria-label="פורטל הדיירים">
              <CardHeader icon={<QrCode size={20} />} title="פורטל הדיירים — סורקים ונכנסים" wrap />
              <div className="flex-1 min-h-0 px-4 lg:px-5 pb-3 lg:pb-4 flex flex-col items-center justify-center gap-2">
                <div className="flex-1 min-h-0 w-full flex items-center justify-center">
                  <img
                    src={`https://api.qrserver.com/v1/create-qr-code/?size=600x600&margin=0&color=0F172A&data=${encodeURIComponent(PORTAL_URL)}`}
                    alt="קוד QR לכניסה לפורטל הדיירים"
                    className="block aspect-square h-full max-h-[15rem] lg:max-h-full w-auto max-w-full object-contain rounded-lg border border-[#E5E7EB] bg-white p-1.5"
                  />
                </div>
                <p className="shrink-0 text-base 2xl:text-lg text-[#4B5563] text-center leading-snug">
                  <span className="hidden 2xl:inline">כל מה שצריך על הבניין במקום אחד</span>
                  <span className="block font-semibold text-[#4F46E5]" dir="ltr">vaad-ai.co.il</span>
                </p>
              </div>
            </section>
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

const monthsLabel = (count) => (count === 1 ? 'חודש 1' : `${count} חודשים`);
const debtTagClass = (count) => {
  if (count >= 6) return 'bg-[#FFE4E6] text-[#9F1239] font-bold border border-[#FECDD3]';
  if (count >= 3) return 'bg-[#FFEDD5] text-[#C2410C] font-semibold';
  return 'bg-[#FEF9C3] text-[#A16207] font-semibold';
};

function CardHeader({ icon, title, trailing, iconTone, wrap = false }) {
  const tone = iconTone === 'danger'
    ? 'bg-[#FFF1F2] border-[#FECDD3] text-[#BE123C]'
    : 'bg-[#ECFDF5] border-[#A7F3D0] text-[#047857]';
  return (
    <div className="shrink-0 flex items-center justify-between gap-3 px-4 lg:px-5 pt-3.5 pb-3">
      <div className="flex items-center gap-2.5 min-w-0">
        <span className={`w-8 h-8 2xl:w-9 2xl:h-9 shrink-0 rounded-lg border flex items-center justify-center ${tone}`}>{icon}</span>
        <h2 className={`font-headline text-lg lg:text-xl 2xl:text-2xl font-bold text-[#111827] ${wrap ? 'leading-snug' : 'truncate'}`}>{title}</h2>
      </div>
      {trailing}
    </div>
  );
}

function KpiCard({ label, value, icon, highlight = false, tone }) {
  const valueColor = tone === 'positive' ? 'text-[#047857]' : tone === 'negative' ? 'text-[#BE123C]' : 'text-[#111827]';
  return (
    <div className={`rounded-xl border px-4 py-3 lg:px-5 lg:py-3.5 flex items-center justify-between gap-3 min-w-0 ${highlight ? 'bg-[#ECFDF5] border-[#A7F3D0]' : 'bg-white border-[#E5E7EB]'}`}>
      <div className="min-w-0">
        <p className={`text-sm lg:text-base 2xl:text-lg font-semibold ${highlight ? 'text-[#047857]' : 'text-[#4B5563]'}`}>{label}</p>
        <p className={`font-headline text-xl sm:text-2xl lg:text-3xl 2xl:text-4xl font-bold leading-tight tabular-nums truncate ${valueColor}`}>{value}</p>
      </div>
      <span className={`hidden sm:flex w-10 h-10 2xl:w-12 2xl:h-12 shrink-0 rounded-lg items-center justify-center ${highlight ? 'bg-white text-[#047857] border border-[#A7F3D0]' : 'bg-[#F9FAFB] text-[#4B5563] border border-[#E5E7EB]'}`}>{icon}</span>
    </div>
  );
}

function MeetingList({ title, items = [], empty, accent = false }) {
  const MAX = 4;
  const shown = items.slice(0, MAX);
  return (
    <div className="min-h-0 flex flex-col overflow-hidden">
      <p className="text-sm 2xl:text-base font-semibold text-[#4B5563] mb-1.5">{title}</p>
      {items.length === 0 ? (
        <p className="text-base text-[#94A3B8]">{empty}</p>
      ) : (
        <ul className="flex flex-col gap-1.5 min-h-0 overflow-hidden">
          {shown.map((item, i) => (
            <li key={i} className="flex items-start gap-2 text-base 2xl:text-xl leading-snug text-[#374151] min-w-0">
              <span className={`mt-2 w-1.5 h-1.5 rounded-full shrink-0 ${accent ? 'bg-[#4F46E5]' : 'bg-[#94A3B8]'}`} aria-hidden="true" />
              <span className="line-clamp-1 2xl:line-clamp-2 break-words">{item}</span>
            </li>
          ))}
          {items.length > MAX && <li className="text-sm 2xl:text-base text-[#4B5563]">ועוד {items.length - MAX}</li>}
        </ul>
      )}
    </div>
  );
}

function EmptyNote({ children }) {
  return <div className="h-full min-h-[5rem] flex items-center justify-center text-center text-base 2xl:text-lg text-[#4B5563]">{children}</div>;
}

function DebtorRow({ user }) {
  const count = user.monthsUnpaidCount || 0;
  const high = count >= 6;
  return (
    <div className={`grid grid-cols-2 items-center px-4 lg:px-5 py-2.5 2xl:py-3 border-b border-[#F3F4F6] ${high ? 'bg-[#FFF1F2]' : ''}`}>
      <span className="flex items-center gap-2 text-lg 2xl:text-xl font-semibold">
        {high && <span className="w-2 h-2 rounded-full bg-[#BE123C] shrink-0" aria-hidden="true" />}
        דירה {user.apartmentNumber}
      </span>
      <span>
        <span className={`inline-flex px-2.5 py-0.5 rounded-full text-sm 2xl:text-base tabular-nums ${debtTagClass(count)}`}>
          {count > 0 ? monthsLabel(count) : 'לא זמין'}
        </span>
      </span>
    </div>
  );
}

// Continuous vertical loop: the list is rendered twice and moved from 0 to -50%, only when it doesn't fit.
function DebtorsMarquee({ rows }) {
  const viewportRef = useRef(null);
  const listRef = useRef(null);
  const [overflowing, setOverflowing] = useState(false);

  useEffect(() => {
    const viewport = viewportRef.current;
    const list = listRef.current;
    if (!viewport || !list) return undefined;
    const measure = () => {
      // When the loop is on, the list holds two copies.
      const singleHeight = list.scrollHeight / (list.dataset.loop === 'true' ? 2 : 1);
      setOverflowing(singleHeight > viewport.clientHeight + 1);
    };
    measure();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    ro?.observe(viewport);
    window.addEventListener('resize', measure);
    return () => { ro?.disconnect(); window.removeEventListener('resize', measure); };
  }, [rows.length]);

  return (
    <div ref={viewportRef} className="relative lg:absolute lg:inset-0 max-h-[26rem] lg:max-h-none overflow-hidden motion-reduce:overflow-y-auto">
      <div
        ref={listRef}
        data-loop={overflowing ? 'true' : 'false'}
        className={overflowing ? 'ext-marquee' : ''}
        style={overflowing ? { '--marquee-duration': `${Math.max(rows.length * 2.5, 12)}s` } : undefined}
      >
        {rows.map((user, i) => <DebtorRow key={`a-${user.id}-${i}`} user={user} />)}
        {overflowing && (
          <div aria-hidden="true">
            {rows.map((user, i) => <DebtorRow key={`b-${user.id}-${i}`} user={user} />)}
          </div>
        )}
      </div>
      {overflowing && <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-white to-transparent" aria-hidden="true" />}
    </div>
  );
}
