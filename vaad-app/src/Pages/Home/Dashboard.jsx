// Pages/Home/Dashboard.jsx - Fixed version with improved date handling and error prevention
import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLanguage } from '../../contexts/LanguageContext';
import { useTranslation } from '../../translations/translations';
import { Calendar, RefreshCw, Mail, MessageSquare, X } from 'lucide-react';
import { sendWhatsAppReminder } from '../../Fetch/fetchWhatsAppNotification';
import styles from './Dashboard.module.css';
import DashboardView from './DashboardView';

// Import fetch functions
import { getUsersByUserId, getListUsers } from '../../Fetch/fetchUser';
import { getTasks } from '../../Fetch/fetchTasks';
import { listEvents } from '../../Fetch/fetchEvent';
import { getListPaymentsByBuildingId, getVaadMonthlySimple } from '../../Fetch/fetchPayment';
import { getExpenses } from '../../Fetch/fetchExpenses';
import { sendPaymentReminderEmail } from '../../Fetch/fetchSendEmailNotification';
import { getLatestBank } from '../../Fetch/fetchBank';



// Import whatsapp functions
import { sendWhatsAppMessage, createDebtMessage, createSummaryReport, createSummaryReportWithPhones } from '../../utils/whatsappUtils';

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
const safeDateFormat = (dateValue, locale = 'he-IL', options = {}, t = null) => {
    const date = safeParseDate(dateValue);
    const fallback = t ? t('notAvailableShort') : 'לא זמין';
    if (!date) return fallback;
    
    try {
        return date.toLocaleDateString(locale, options);
    } catch (error) {
        return fallback;
    }
};

// You'll need to create this fetch function for building info
const getBuildingInfo = async (buildingId) => {
    try {
        const token = localStorage.getItem('token');
        const API_URL = process.env.REACT_APP_API_URL || 'https://localhost:7204';

        const response = await fetch(`${API_URL}/api/building/${buildingId}`, {
            method: 'GET',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            }
        });

        if (!response.ok) {
            throw new Error(`HTTP ${response.status}: Get building info failed`);
        }

        const result = await response.json();
        return result;
    } catch (err) {
        return null;
    }
};

// Modal Component for Unpaid Apartment Details
const UnpaidDetailsModal = ({ apartmentData, isOpen, onClose, onSendReminder, buildingData }) => {
    const [isSendingEmailReminder, setIsSendingEmailReminder] = useState(false);
    const [isSendingWhatsAppReminder, setIsSendingWhatsAppReminder] = useState(false);
    const [reminderStatus, setReminderStatus] = useState(null);

    if (!isOpen || !apartmentData) return null;

    // Handle Email Reminder (works with your existing structure)
    const handleSendEmailReminder = async () => {
        const usersWithEmail = apartmentData.users.filter(user => user.email);

        if (usersWithEmail.length === 0) {
            setReminderStatus({
                type: 'error',
                message: 'אין כתובות אימייל זמינות לדיירי הדירה'
            });
            setTimeout(() => setReminderStatus(null), 3000);
            return;
        }

        setIsSendingEmailReminder(true);
        setReminderStatus(null);

        try {
            const results = [];

            for (const user of usersWithEmail) {
                const emailData = {
                    email: user.email,
                    name: user.name,
                    apartmentNumber: apartmentData.apartmentNumber,
                    buildingNumber: buildingData?.buildingNumber || '',
                    unpaidMonths: apartmentData.unpaidMonths || [],
                    monthsUnpaidCount: apartmentData.monthsUnpaidCount,
                    estimatedAmount: apartmentData.totalDebt || (apartmentData.vaadMonthly * apartmentData.monthsUnpaidCount)
                };

                const result = await sendPaymentReminderEmail(emailData);
                results.push(result);
            }

            const successCount = results.filter(result => result.success).length;

            if (successCount > 0) {
                setReminderStatus({
                    type: 'success',
                    message: `תזכורות אימייל נשלחו בהצלחה ל-${successCount} מתוך ${usersWithEmail.length} דיירים!`
                });
                if (onSendReminder) {
                    onSendReminder(apartmentData, 'success', successCount);
                }
            } else {
                setReminderStatus({
                    type: 'error',
                    message: 'שגיאה בשליחת תזכורות אימייל'
                });
            }
        } catch (error) {
            setReminderStatus({
                type: 'error',
                message: 'שגיאה בשליחת תזכורות אימייל'
            });
        } finally {
            setIsSendingEmailReminder(false);
            setTimeout(() => setReminderStatus(null), 5000);
        }
    };

    // Handle WhatsApp Reminder
    const handleSendWhatsAppReminder = async () => {
        const usersWithPhone = apartmentData.users.filter(user => user.phone);

        if (usersWithPhone.length === 0) {
            setReminderStatus({
                type: 'error',
                message: 'אין מספרי טלפון זמינים לשליחת WhatsApp'
            });
            setTimeout(() => setReminderStatus(null), 3000);
            return;
        }

        setIsSendingWhatsAppReminder(true);
        setReminderStatus(null);

        try {
            const whatsappData = {
                apartmentNumber: apartmentData.apartmentNumber,
                buildingNumber: buildingData?.buildingNumber || '',
                users: usersWithPhone.map(user => ({
                    name: user.name,
                    phone: user.phone
                })),
                unpaidMonths: apartmentData.unpaidMonths || [],
                monthsUnpaidCount: apartmentData.monthsUnpaidCount,
                totalDebt: apartmentData.totalDebt || (apartmentData.vaadMonthly * apartmentData.monthsUnpaidCount),
                vaadMonthly: apartmentData.vaadMonthly
            };

            const result = await sendWhatsAppReminder(whatsappData);

            if (result.success) {
                const successCount = result.data?.summary?.successful || usersWithPhone.length;
                setReminderStatus({
                    type: 'success',
                    message: `תזכורות WhatsApp נשלחו בהצלחה ל-${successCount} מתוך ${usersWithPhone.length} דיירים!`
                });
                if (onSendReminder) {
                    onSendReminder(apartmentData, 'success', successCount);
                }
            } else {
                setReminderStatus({
                    type: 'error',
                    message: result.message || 'שגיאה בשליחת תזכורות WhatsApp'
                });
            }
        } catch (error) {
            setReminderStatus({
                type: 'error',
                message: 'שגיאה בשליחת תזכורות WhatsApp'
            });
        } finally {
            setIsSendingWhatsAppReminder(false);
            setTimeout(() => setReminderStatus(null), 5000);
        }
    };

    // WhatsApp Direct function for individual apartment
    const handleWhatsAppDirect = () => {
        // Create the debt message using the utility function
        const message = createDebtMessage(apartmentData, buildingData);

        // Get users with phone numbers
        const usersWithPhone = apartmentData.users.filter(user => user.phone && user.phone.trim() !== '');

        let phoneNumber = null;
        let successMessage;

        // Use first available phone number if exists
        if (usersWithPhone.length > 0) {
            const targetUser = usersWithPhone[0];
            phoneNumber = targetUser.phone;
            successMessage = `📱 WhatsApp נפתח לשליחה ל${targetUser.name} (${targetUser.phone})`;

            if (usersWithPhone.length > 1) {
                successMessage += ` (+${usersWithPhone.length - 1} דיירים נוספים עם טלפון)`;
            }
        } else {
            successMessage = `📱 WhatsApp נפתח - בחר איש קשר לשליחה (אין מספרי טלפון במערכת)`;
        }

        // Send the WhatsApp message
        const whatsappTab = sendWhatsAppMessage(message, phoneNumber);

        // Show result to user
        if (!whatsappTab) {
            setReminderStatus({
                type: 'error',
                message: '❌ חלון WhatsApp נחסם על ידי הדפדפן. אנא אשר חלונות קופצים.'
            });
        } else {
            setReminderStatus({
                type: 'success',
                message: successMessage
            });
        }

        setTimeout(() => setReminderStatus(null), 5000);
    };

    const usersWithEmail = apartmentData.users.filter(user => user.email);
    const usersWithPhone = apartmentData.users.filter(user => user.phone);

    const getBuildingAgeInMonths = () => {
        if (!buildingData?.data?.createDate && !buildingData?.createDate && !buildingData?.CreatedDate) {
            return apartmentData.monthsUnpaidCount;
        }

        const buildingCreateDate = buildingData?.data?.createDate || buildingData?.createDate || buildingData?.CreatedDate;
        const currentDate = new Date();
        const createDate = safeParseDate(buildingCreateDate);

        if (!createDate) {
            return apartmentData.monthsUnpaidCount;
        }

        const monthsDiff = Math.ceil((currentDate - createDate) / (1000 * 60 * 60 * 24 * 30));
        return Math.max(1, monthsDiff);
    };

    const buildingAgeMonths = getBuildingAgeInMonths();
    const buildingCreateDate = buildingData?.data?.createDate || buildingData?.createDate || buildingData?.CreatedDate;

    return (
        <div className={styles.modalOverlay} onClick={onClose}>
            <div className={styles.modalContent} onClick={(e) => e.stopPropagation()}>
                <div className={styles.modalHeader}>
                    <h3 className={styles.modalTitle}>
                        פירוט חובות - דירה {apartmentData.apartmentNumber}
                    </h3>
                    <button className={styles.modalCloseButton} onClick={onClose}>
                        <X size={20} />
                    </button>
                </div>

                <div className={styles.modalBody}>
                    {buildingCreateDate && buildingCreateDate !== 'לא זמין' && (
                        <div className={styles.buildingInfo}>
                            <h4>מידע על הבניין:</h4>
                            <p>📅 תאריך הקמת בניין: {safeDateFormat(buildingCreateDate)}</p>
                        </div>
                    )}

                    <div className={styles.apartmentDetails}>
                        <h4>דיירי הדירה ({apartmentData.usersCount} דיירים):</h4>
                        <div className={styles.usersGrid}>
                            {apartmentData.users.map((user, index) => (
                                <div key={user.id || index} className={styles.userItem}>
                                    <div className={styles.userInfo}>
                                        <div className={styles.userName}>{user.name}</div>
                                        <div className={styles.userContact}>
                                            {user.phone && (
                                                <span className={styles.whatsappNumber}>
                                                    📞 {user.phone}
                                                </span>
                                            )}
                                            {user.email && <span>📧 {user.email}</span>}
                                        </div>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>

                    <div className={styles.unpaidMonthsSection}>
                        <h4>חודשים שלא שולמו ({apartmentData.monthsUnpaidCount} מתוך {buildingAgeMonths} חודשים):</h4>
                        <div className={styles.unpaidMonthsGrid}>
                            {apartmentData.unpaidMonths && apartmentData.unpaidMonths.length > 0 ? (
                                apartmentData.unpaidMonths.map((month, index) => (
                                    <div key={index} className={styles.unpaidMonthItem}>
                                        <Calendar size={16} />
                                        <span>{month}</span>
                                    </div>
                                ))
                            ) : (
                                <p>אין נתונים על חודשים לא שולמו</p>
                            )}
                        </div>
                    </div>

                    <div className={styles.debtSummary}>
                        <div className={styles.debtItem} style={{ fontSize: '0.875rem', color: '#64748b', marginBottom: '0.5rem' }}>
                            <span>דמי ועד חודשיים:</span>
                            <span>₪{(apartmentData.vaadMonthly || 500).toLocaleString()}</span>
                        </div>
                        <div className={styles.debtItem}>
                            <span className={styles.debtLabel}>סכום חוב משוער:</span>
                            <span className={styles.debtAmount}>₪{(apartmentData.monthsUnpaidCount * (apartmentData.vaadMonthly || 500)).toLocaleString()}</span>
                        </div>
                        <div className={styles.debtItem} style={{ fontSize: '0.875rem', color: '#64748b', marginTop: '0.5rem' }}>
                            <span>אחוז חוב:</span>
                            <span>{Math.round((apartmentData.monthsUnpaidCount / buildingAgeMonths) * 100)}% מתקופת קיום הבניין</span>
                        </div>
                    </div>

                    <div className={styles.contactSummary} style={{
                        background: 'linear-gradient(135deg, #f1f5f9, #e2e8f0)',
                        padding: '1rem',
                        borderRadius: '12px',
                        marginTop: '1rem'
                    }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.875rem' }}>
                            <span>📧 דיירים עם אימייל: {usersWithEmail.length}</span>
                            <span>📱 דיירים עם WhatsApp: {usersWithPhone.length}</span>
                        </div>
                    </div>

                    {reminderStatus && (
                        <div className={`${styles.reminderStatus} ${reminderStatus.type === 'success' ? styles.reminderSuccess : styles.reminderError}`}>
                            {reminderStatus.type === 'success' ? '✅' : '❌'} {reminderStatus.message}
                        </div>
                    )}
                </div>

                <div className={styles.modalFooter}>
                    <button className={`${styles.modalButton} ${styles.modalButtonPrimary}`} onClick={onClose}>
                        סגור
                    </button>

                    <button
                        className={`${styles.modalButton} ${styles.modalButtonSecondary} ${usersWithEmail.length === 0 ? 'disabled' : ''}`}
                        onClick={handleSendEmailReminder}
                        disabled={isSendingEmailReminder || usersWithEmail.length === 0}
                        title={usersWithEmail.length === 0 ? 'אין כתובות אימייל' : `שלח אימייל ל-${usersWithEmail.length} דיירים`}
                    >
                        {isSendingEmailReminder ? (
                            <RefreshCw size={16} className={styles.rotating} />
                        ) : (
                            <Mail size={16} />
                        )}
                    </button>

                    <button
                        className={`${styles.modalButton} ${styles.whatsappDirectButton}`}
                        onClick={handleWhatsAppDirect}
                        title="פתח WhatsApp עם הודעת חוב מפורטת"
                    >
                        <MessageSquare size={16} />
                    </button>
                </div>
            </div>
        </div>
    );
};

export default function Dashboard({ userData }) {
    const navigate = useNavigate();
    const { language } = useLanguage();
    const { t } = useTranslation(language);

    // Dashboard-specific state
    const [usersData, setUsersData] = useState([]);
    const [tasksData, setTasksData] = useState([]);
    const [eventsData, setEventsData] = useState([]);
    const [paymentsData, setPaymentsData] = useState([]);
    const [expensesData, setExpensesData] = useState([]);
    const [users, setUsers] = useState([]);
    const [unpaidApartments, setUnpaidApartments] = useState([]);
    const [usersLength, setUsersLength] = useState(0);
    const [buildingData, setBuildingData] = useState(null);
    const [buildingAddress, setBuildingAddress] = useState(null);
    const [vaadMonthlyData, setVaadMonthlyData] = useState({});
    const [currentMonthIncome, setCurrentMonthIncome] = useState(0);
    const [currentMonthExpenses, setCurrentMonthExpenses] = useState(0);
    const [currentMonthNetProfit, setCurrentMonthNetProfit] = useState(0);
    const [currentBankBalance, setCurrentBankBalance] = useState(null);

    // Loading and modal states
    const [isDashboardLoading, setIsDashboardLoading] = useState(false);
    const [selectedUnpaidApartment, setSelectedUnpaidApartment] = useState(null);
    const [isUnpaidModalOpen, setIsUnpaidModalOpen] = useState(false);
    const [reminderNotification, setReminderNotification] = useState(null);

    const [isWhatsappDropdownOpen, setIsWhatsappDropdownOpen] = useState(false);
    const [dropdownPosition, setDropdownPosition] = useState({ top: 0, left: 0 });

    // Double-click handlers
    const handleTaskDoubleClick = (task) => {

        navigate('/app/tasks', {
            state: {
                editingTask: task,
                fromNotifications: true
            }
        });
    };

    const handleEventDoubleClick = (event) => {

        navigate('/app/events', {
            state: {
                editingEvent: event,
                fromDashboard: true
            }
        });
    };

    // Function to calculate current month's income from payments - FIXED
    const calculateCurrentMonthIncome = (payments) => {
        if (!payments || !Array.isArray(payments)) return 0;

        const currentDate = new Date();
        const currentMonth = currentDate.getMonth();
        const currentYear = currentDate.getFullYear();

        const currentMonthPayments = payments.filter(payment => {
            const paymentDate = safeParseDate(payment.Date || payment.date);
            if (!paymentDate) return false;
            
            return paymentDate.getMonth() === currentMonth &&
                paymentDate.getFullYear() === currentYear;
        });

        return currentMonthPayments.reduce((total, payment) => {
            return total + (payment.Amount || payment.amount || 0);
        }, 0);
    };

    // Function to calculate current month's expenses - FIXED
    const calculateCurrentMonthExpenses = (expenses) => {
        if (!expenses || !Array.isArray(expenses)) return 0;

        const currentDate = new Date();
        const currentMonth = currentDate.getMonth();
        const currentYear = currentDate.getFullYear();

        const currentMonthExpenses = expenses.filter(expense => {
            const expenseDate = safeParseDate(expense.Date || expense.date);
            if (!expenseDate) return false;
            
            return expenseDate.getMonth() === currentMonth &&
                expenseDate.getFullYear() === currentYear;
        });

        return currentMonthExpenses.reduce((total, expense) => {
            return total + (expense.Amount || expense.amount || 0);
        }, 0);
    };

    // Function to calculate unpaid apartments (grouping users by apartment) - FIXED
    const calculateUnpaidApartments = (users, payments, buildingCreateDate = null, vaadMonthlyMap = {}) => {

        if (!users || !Array.isArray(users)) {
            return [];
        }

        if (!payments || !Array.isArray(payments)) {
            payments = [];
        }

        const currentDate = new Date();
        const currentMonth = currentDate.getMonth() + 1;
        const currentYear = currentDate.getFullYear();

        // Calculate building start date - FIXED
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

        // Calculate months to check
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

        // Group payments by apartment - FIXED
        // Filter only "ועד בית" payments, exclude "חד פעמי" payments
        const paymentsByApartment = {};

        payments.forEach((payment, index) => {
            try {
                // Get payment type and filter out one-time payments
                const paymentType = payment.paymentType || payment.PaymentType || '';
                const apartmentNumber = (
                    payment.apartmentNumber ||
                    payment.ApartmentNumber ||
                    payment.number ||
                    payment.Number
                )?.toString()?.trim();

                // Skip any payment that contains "חד פעמי" (handles both "חד פעמי" and "תשלום חד פעמי")
                if (paymentType.includes('חד פעמי')) {
                    return; // Skip one-time payments
                }

                const paymentDateValue = payment.date || payment.Date || payment.PaymentDate || payment.paymentDate;

                if (!paymentDateValue) {
                    return;
                }

                const paymentDate = safeParseDate(paymentDateValue);

                if (!paymentDate) {
                    return;
                }

                // Use the payment's 'month' and 'year' fields if available (for which month payment is FOR)
                // Otherwise fall back to extracting from payment date
                const paymentMonthField = payment.month || payment.Month;
                const paymentYearField = payment.year || payment.Year;

                const paymentMonth = paymentMonthField ? parseInt(paymentMonthField) : (paymentDate.getMonth() + 1);
                const paymentYear = paymentYearField ? parseInt(paymentYearField) : paymentDate.getFullYear();

                if (apartmentNumber && !isNaN(paymentMonth) && !isNaN(paymentYear)) {
                    if (!paymentsByApartment[apartmentNumber]) {
                        paymentsByApartment[apartmentNumber] = new Set();
                    }
                    const monthKey = `${paymentYear}-${paymentMonth}`;
                    paymentsByApartment[apartmentNumber].add(monthKey);
                }
            } catch (error) {
                console.error(`Error processing payment ${index}:`, error);
            }
        });


        // Group users by apartment
        const usersByApartment = {};

        users.forEach((user, index) => {
            try {
                // Try multiple apartment number field names
                const userApartment = (
                    user.apartmentNumber || 
                    user.ApartmentNumber || 
                    user.number ||
                    user.Number
                )?.toString()?.trim();


                if (userApartment) {
                    if (!usersByApartment[userApartment]) {
                        usersByApartment[userApartment] = [];
                    }
                    usersByApartment[userApartment].push(user);
                } else {
                    // User has no apartment number
                }
            } catch (error) {
                console.error(`❌ Error processing user ${index}:`, error);
            }
        });


        // Calculate unpaid apartments
        const unpaidApartments = [];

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
                const vaadMonthly = vaadMonthlyMap[apartmentNumber] ||
                    apartmentUsers[0]?.vaadMonthly ||
                    apartmentUsers[0]?.VaadMonthly ||
                    500;

                const apartmentData = {
                    id: `apartment-${apartmentNumber}`,
                    apartmentNumber: apartmentNumber,
                    users: apartmentUsers.map(user => ({
                        id: user.userID,
                        name: user.fullName || user.FullName || 'לא זמין',
                        email: user.email || user.Email || '',
                        phone: user.phone || user.PhoneNumber || ''
                    })),
                    unpaidMonths: unpaidMonths,
                    paidMonths: paidMonths,
                    monthsUnpaidCount: unpaidMonths.length,
                    monthsPaidCount: paidMonths.length,
                    totalMonthsChecked: monthsToCheck.length,
                    buildingAgeMonths: monthsToCheck.length,
                    vaadMonthly: vaadMonthly,
                    totalDebt: unpaidMonths.length * vaadMonthly,
                    usersCount: apartmentUsers.length,
                    paymentStatus: unpaidMonths.length === monthsToCheck.length ? 'NO_PAYMENTS' : 'PARTIAL_PAYMENTS',
                    buildingCreateDateUsed: buildingCreateDate,
                    monthsCheckedList: monthsToCheck.map(m => m.monthName)
                };

                unpaidApartments.push(apartmentData);
            }
        });

        return unpaidApartments.sort((a, b) => {
            // Sort by apartment number (ascending)
            return parseInt(a.apartmentNumber) - parseInt(b.apartmentNumber);
        });
    };

    // Refresh dashboard data - ENHANCED ERROR HANDLING
    const refreshDashboardData = async () => {
        setIsDashboardLoading(true);
        try {
            const storedUser = localStorage.getItem('user');
            if (!storedUser) {
                return;
            }

            const user = JSON.parse(storedUser);
            const userId = user.userId;
            const buildingId = user.buildingId;

            setBuildingAddress(user.selectedBuildingInfo);

            if (!buildingId) {
                return;
            }

            // Use Promise.allSettled to handle partial failures
            const results = await Promise.allSettled([
                getUsersByUserId(userId),
                getTasks(buildingId),
                listEvents(buildingId),
                getListUsers(buildingId),
                getListPaymentsByBuildingId(buildingId),
                getExpenses(buildingId),
                getBuildingInfo(buildingId)
            ]);

            // Process results and handle failures gracefully
            const [usersResult, tasksResult, eventsResult, usersListResult, paymentsResult, expensesResult, buildingResult] = results;

            if (usersResult.status === 'fulfilled') setUsersData(usersResult.value || []);
            if (tasksResult.status === 'fulfilled') setTasksData(tasksResult.value || {});
            if (eventsResult.status === 'fulfilled') {
                // Filter out events with status "הסתיים" (completed)
                const activeEvents = (eventsResult.value || []).filter(event => event.status !== 'הסתיים');
                setEventsData(activeEvents);
            }
            if (usersListResult.status === 'fulfilled') {
                const usersList = usersListResult.value || [];
                setUsers(usersList);
                
                // Filter to count only tenants (IsTenant = "כן")
                const tenantsCount = usersList.filter(user => {
                    // Check if user is a tenant
                    const isTenant = user.IsTenant === "כן" || 
                                    user.isTenant === "כן";
                    return isTenant;
                }).length;

                setUsersLength(tenantsCount);
            }
            if (paymentsResult.status === 'fulfilled') setPaymentsData(paymentsResult.value || []);
            if (buildingResult.status === 'fulfilled') setBuildingData(buildingResult.value);

            // Handle VaadMonthly data separately with fallback
            let vaadMonthlyData = {};
            try {
                vaadMonthlyData = await getVaadMonthlySimple(buildingId);
            } catch (vaadError) {
                vaadMonthlyData = {};
            }
            setVaadMonthlyData(vaadMonthlyData || {});

            // Handle expenses data
            const expensesArray = expensesResult.status === 'fulfilled' ? 
                (expensesResult.value?.data || expensesResult.value || []) : [];
            setExpensesData(expensesArray);

            // Calculate financial data with safe methods
            const payments = paymentsResult.status === 'fulfilled' ? (paymentsResult.value || []) : [];
            const monthlyIncome = calculateCurrentMonthIncome(payments);
            const monthlyExpenses = calculateCurrentMonthExpenses(expensesArray);

            setCurrentMonthIncome(monthlyIncome);
            setCurrentMonthExpenses(monthlyExpenses);
            
            // Calculate net profit (income - expenses)
            const netProfit = monthlyIncome - monthlyExpenses;
            setCurrentMonthNetProfit(netProfit);

            // Calculate unpaid apartments
            if (usersListResult.status === 'fulfilled' && paymentsResult.status === 'fulfilled') {
                const usersList = usersListResult.value || [];
                const building = buildingResult.status === 'fulfilled' ? buildingResult.value : null;
                const buildingCreateDate = building?.data?.createDate || building?.createDate || building?.CreatedDate || null;
                const unpaid = calculateUnpaidApartments(usersList, payments, buildingCreateDate, vaadMonthlyData || {});
                setUnpaidApartments(unpaid);
            }

            // Fetch latest bank balance
            try {
                const latestBank = await getLatestBank(buildingId);
                if (latestBank && latestBank.moneyLeft !== undefined) {
                    setCurrentBankBalance(latestBank.moneyLeft);
                } else {
                    setCurrentBankBalance(null);
                }
            } catch (bankError) {
                setCurrentBankBalance(null);
            }

        } catch (error) {
        } finally {
            setIsDashboardLoading(false);
        }
    };

    useEffect(() => {
    }, [buildingAddress])

    useEffect(() => {
        refreshDashboardData();

        const handleBuildingChange = () => {
            refreshDashboardData();
        };

        window.addEventListener('buildingChanged', handleBuildingChange);
        return () => window.removeEventListener('buildingChanged', handleBuildingChange);
    }, []);

    // Handle unpaid apartment click
    const handleUnpaidApartmentClick = (apartment) => {
        setSelectedUnpaidApartment(apartment);
        setIsUnpaidModalOpen(true);
    };

    // Handle reminder sent
    const handleReminderSent = (apartmentData, status, count = 0) => {
        const message = status === 'success'
            ? `תזכורות נשלחו בהצלחה ל${count} דיירים בדירה ${apartmentData.apartmentNumber}`
            : `שגיאה בשליחת תזכורות לדירה ${apartmentData.apartmentNumber}`;

        setReminderNotification({ type: status, message });
        setTimeout(() => setReminderNotification(null), 5000);
    };

    // Send WhatsApp summary report
    const sendWhatsAppSummaryReport = async () => {
        if (!unpaidApartments || unpaidApartments.length === 0) {
            setReminderNotification({
                type: 'success',
                message: '🎉 כל הדיירים שילמו! אין חובות לדווח עליהם'
            });
            setTimeout(() => setReminderNotification(null), 3000);
            return;
        }

        try {
            // Extract bank data from buildingData for the report
            const bankData = {
                accountNumber: buildingData?.data?.accountNumber || buildingData?.accountNumber || buildingData?.AccountNumber || '',
                bankNumber: buildingData?.data?.bankNumber || buildingData?.bankNumber || buildingData?.BankNumber || '',
                bankName: buildingData?.data?.bankName || buildingData?.bankName || buildingData?.BankName || '',
                bankAccountName: buildingData?.data?.bankAccountName || buildingData?.bankAccountName || buildingData?.BankAccountName || ''
            };
            
            // Create the summary report using the utility function
            const message = createSummaryReport(unpaidApartments, buildingData, bankData);

            // Send WhatsApp message (no phone number = user chooses contact)
            const whatsappTab = sendWhatsAppMessage(message, null);

            // Show result to user
            if (!whatsappTab) {
                setReminderNotification({
                    type: 'error',
                    message: '❌ חלון WhatsApp נחסם על ידי הדפדפן. אנא אשר חלונות קופצים.'
                });
            } else {
                const totalUnpaidApartments = unpaidApartments.length;
                const totalDebt = unpaidApartments.reduce((sum, apt) =>
                    sum + (apt.totalDebt || (apt.monthsUnpaidCount * (apt.vaadMonthly || 500))), 0
                );

                setReminderNotification({
                    type: 'success',
                    message: `📱 נפתח WhatsApp עם דוח חובות מפורט של ${totalUnpaidApartments} דירות (סה"כ ₪${totalDebt.toLocaleString()})`
                });
            }

            setTimeout(() => setReminderNotification(null), 5000);

        } catch (error) {
            setReminderNotification({
                type: 'error',
                message: '❌ שגיאה ביצירת דוח WhatsApp'
            });
            setTimeout(() => setReminderNotification(null), 3000);
        }
    };

    // Send WhatsApp summary report with phone numbers
    const sendWhatsAppSummaryReportWithPhones = async () => {
        if (!unpaidApartments || unpaidApartments.length === 0) {
            setReminderNotification({
                type: 'success',
                message: '🎉 כל הדיירים שילמו! אין חובות לדווח עליהם'
            });
            setTimeout(() => setReminderNotification(null), 3000);
            return;
        }

        try {
            // Extract bank data from buildingData for the report
            const bankData = {
                accountNumber: buildingData?.data?.accountNumber || buildingData?.accountNumber || buildingData?.AccountNumber || '',
                bankNumber: buildingData?.data?.bankNumber || buildingData?.bankNumber || buildingData?.BankNumber || '',
                bankName: buildingData?.data?.bankName || buildingData?.bankName || buildingData?.BankName || '',
                bankAccountName: buildingData?.data?.bankAccountName || buildingData?.bankAccountName || buildingData?.BankAccountName || ''
            };
            
            // Create the summary report with phone numbers using the utility function
            const message = createSummaryReportWithPhones(unpaidApartments, buildingData, bankData);

            // Send WhatsApp message (no phone number = user chooses contact)
            const whatsappTab = sendWhatsAppMessage(message, null);

            // Show result to user
            if (!whatsappTab) {
                setReminderNotification({
                    type: 'error',
                    message: '❌ חלון WhatsApp נחסם על ידי הדפדפן. אנא אשר חלונות קופצים.'
                });
            } else {
                const totalUnpaidApartments = unpaidApartments.length;
                const totalDebt = unpaidApartments.reduce((sum, apt) =>
                    sum + (apt.totalDebt || (apt.monthsUnpaidCount * (apt.vaadMonthly || 500))), 0
                );
                const totalPhoneNumbers = unpaidApartments.reduce((sum, apt) =>
                    sum + apt.users.filter(user => user.phone).length, 0
                );

                setReminderNotification({
                    type: 'success',
                    message: `📱 נפתח WhatsApp עם דוח חובות כולל מספרי טלפון של ${totalUnpaidApartments} דירות (${totalPhoneNumbers} מספרי טלפון, סה"כ ₪${totalDebt.toLocaleString()})`
                });
            }

            setTimeout(() => setReminderNotification(null), 5000);

        } catch (error) {
            setReminderNotification({
                type: 'error',
                message: '❌ שגיאה ביצירת דוח WhatsApp עם מספרי טלפון'
            });
            setTimeout(() => setReminderNotification(null), 3000);
        }
    };

    // Handle WhatsApp dropdown positioning
    const handleWhatsappDropdownToggle = (event) => {
        if (!isWhatsappDropdownOpen) {
            const rect = event.currentTarget.getBoundingClientRect();
            setDropdownPosition({
                top: rect.bottom + window.scrollY + 8,
                left: rect.left + window.scrollX
            });
        }
        setIsWhatsappDropdownOpen(!isWhatsappDropdownOpen);
    };

    useEffect(() => {
        const handleClickOutside = (event) => {
            if (isWhatsappDropdownOpen && !event.target.closest(`.${styles.whatsappDropdown}`)) {
                setIsWhatsappDropdownOpen(false);
            }
        };

        document.addEventListener('mousedown', handleClickOutside);
        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
        };
    }, [isWhatsappDropdownOpen]);

    const buildingCreateDate = buildingData?.data?.createDate || buildingData?.createDate || buildingData?.CreatedDate;
    const buildingAddressText = [
        buildingAddress?.buildingAddress || buildingAddress?.address,
        buildingAddress?.addressNumber,
        buildingAddress?.city
    ].filter(Boolean).join(' ');
    const countThisMonth = (items) => {
        if (!Array.isArray(items)) return 0;
        const now = new Date();
        return items.filter(item => {
            const d = safeParseDate(item.Date || item.date);
            return d && d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
        }).length;
    };

    return (
        <div>
            {/* Reminder Notification */}
            {reminderNotification && (
                <div className={`${styles.reminderNotification} ${reminderNotification.type}`}>
                    <div className={styles.notificationContent}>
                        <span>{reminderNotification.message}</span>
                        <button onClick={() => setReminderNotification(null)} className={styles.notificationClose}>
                            <X size={16} />
                        </button>
                    </div>
                </div>
            )}

            <DashboardView
                isLoading={isDashboardLoading}
                activeSince={buildingCreateDate ? safeParseDate(buildingCreateDate) : null}
                subtitleParts={[
                    buildingData?.data?.bankName || buildingData?.bankName || buildingData?.BankName,
                    buildingAddressText,
                    usersLength ? `${usersLength} דיירים רשומים` : null,
                ].filter(Boolean)}
                bankBalance={currentBankBalance}
                income={currentMonthIncome}
                expenses={currentMonthExpenses}
                net={currentMonthNetProfit}
                paymentsCount={countThisMonth(paymentsData)}
                expensesCount={countThisMonth(expensesData)}
                unpaidApartments={unpaidApartments || []}
                tasks={tasksData?.tasks || []}
                events={eventsData || []}
                parseDate={safeParseDate}
                actions={{
                    onEditBuilding: () => navigate('/app/settings', { state: { activeTab: 'editBuilding' } }),
                    onOpenBank: () => navigate('/app/bank-status'),
                    onNewTask: () => navigate('/app/tasks'),
                    onOpenTasks: () => navigate('/app/tasks'),
                    onOpenEvents: () => navigate('/app/events'),
                    onOpenPayments: () => navigate('/app/payments'),
                    onRecordPayment: () => navigate('/app/payments'),
                    onApartmentClick: handleUnpaidApartmentClick,
                    onTaskClick: handleTaskDoubleClick,
                    onEventClick: handleEventDoubleClick,
                }}
                whatsapp={{
                    open: isWhatsappDropdownOpen,
                    onToggle: handleWhatsappDropdownToggle,
                    onSendSummary: () => { sendWhatsAppSummaryReport(); setIsWhatsappDropdownOpen(false); },
                    onSendWithPhones: () => { sendWhatsAppSummaryReportWithPhones(); setIsWhatsappDropdownOpen(false); },
                    // Keeps the existing click-outside handler working.
                    wrapperClassName: styles.whatsappDropdown,
                }}
            />

            {/* Unpaid Details Modal */}
            <UnpaidDetailsModal
                apartmentData={selectedUnpaidApartment}
                isOpen={isUnpaidModalOpen}
                onClose={() => setIsUnpaidModalOpen(false)}
                onSendReminder={handleReminderSent}
                buildingData={buildingData}
            />
            
        </div>
    );
}