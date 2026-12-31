// Pages/Home/Dashboard.jsx - Fixed version with improved date handling and error prevention
import { authStorage } from '../../utils/authStorage';
import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLanguage } from '../../contexts/LanguageContext';
import { useTranslation } from '../../translations/translations';
import { sendWhatsAppReminder } from '../../Fetch/fetchWhatsAppNotification';
import DashboardView from './DashboardView';
import InsuranceAlertBanner from '../../components/alerts/InsuranceAlertBanner';
import { useBuildingAlerts, useCurrentBuildingId } from '../../hooks/useBuildingAlerts';
import { Button, Dialog, Icon } from '../../components/ui/kit';
import { toast } from '../../components/ui/feedback';

// Import fetch functions
import { getUsersByUserId, getListUsers } from '../../Fetch/fetchUser';
import { getTasks } from '../../Fetch/fetchTasks';
import { getListPaymentsByBuildingId, getVaadMonthlySimple } from '../../Fetch/fetchPayment';
import { getExpenses } from '../../Fetch/fetchExpenses';
import { sendPaymentReminderEmail } from '../../Fetch/fetchSendEmailNotification';
import { getLatestBank } from '../../Fetch/fetchBank';
import { startLoad } from '../../utils/perfDebug';



// Import whatsapp functions
import { sendWhatsAppMessage, createDebtMessage, createSummaryReportWithPhones } from '../../utils/whatsappUtils';
import DebtReportShareDialog from '../../components/reports/DebtReportShareDialog';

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
        const token = authStorage.getItem('token');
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
            successMessage = `WhatsApp נפתח לשליחה ל${targetUser.name} (${targetUser.phone})`;

            if (usersWithPhone.length > 1) {
                successMessage += ` (+${usersWithPhone.length - 1} דיירים נוספים עם טלפון)`;
            }
        } else {
            successMessage = `WhatsApp נפתח - בחר איש קשר לשליחה (אין מספרי טלפון במערכת)`;
        }

        // Send the WhatsApp message
        const whatsappTab = sendWhatsAppMessage(message, phoneNumber);

        // Show result to user
        if (!whatsappTab) {
            setReminderStatus({
                type: 'error',
                message: 'חלון WhatsApp נחסם על ידי הדפדפן. אנא אשר חלונות קופצים.'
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

    const debtPercent = Math.round((apartmentData.monthsUnpaidCount / buildingAgeMonths) * 100);
    const unpaidMonths = apartmentData.unpaidMonths || [];

    return (
        <Dialog
            title={`פירוט חובות דירה ${apartmentData.apartmentNumber}`}
            subtitle={buildingCreateDate && buildingCreateDate !== 'לא זמין' && (
                <>תאריך הקמת בניין: <bdi className="font-mono text-mono-md tabular-nums">{safeDateFormat(buildingCreateDate)}</bdi></>
            )}
            icon="receipt_long"
            onClose={onClose}
            size="sm:max-w-3xl"
            bodyClassName="p-gutter-lg flex flex-col gap-gutter-lg"
            footer={
                <div className="w-full flex flex-col gap-gutter-md">
                    {reminderStatus && (
                        <p
                            role={reminderStatus.type === 'success' ? 'status' : 'alert'}
                            className={`flex items-start gap-gutter-sm p-gutter-md rounded-md font-label text-label-lg ${reminderStatus.type === 'success' ? 'bg-light-positive-soft text-light-on-positive-soft' : 'bg-light-error-container text-light-on-error-container'}`}
                        >
                            <Icon name={reminderStatus.type === 'success' ? 'check_circle' : 'error'} />
                            <span className="min-w-0 break-words">{reminderStatus.message}</span>
                        </p>
                    )}
                    <div className="flex flex-col sm:flex-row sm:items-center gap-gutter-sm">
                        <Button variant="success" icon="chat" className="w-full sm:w-auto" onClick={handleWhatsAppDirect} title="פתח WhatsApp עם הודעת חוב מפורטת">
                            שליחה ב-WhatsApp
                        </Button>
                        <Button
                            variant="outline"
                            icon="mail"
                            className="w-full sm:w-auto"
                            onClick={handleSendEmailReminder}
                            loading={isSendingEmailReminder}
                            loadingText="שולח..."
                            disabled={usersWithEmail.length === 0}
                            title={usersWithEmail.length === 0 ? 'אין כתובות אימייל' : `שלח אימייל ל-${usersWithEmail.length} דיירים`}
                        >
                            {usersWithEmail.length === 0 ? 'אין כתובת אימייל' : 'שליחה באימייל'}
                        </Button>
                        <Button variant="outline" className="w-full sm:w-auto sm:min-w-[96px] sm:mr-auto" onClick={onClose}>סגור</Button>
                    </div>
                </div>
            }
        >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-lg">
                <section className="p-gutter-lg rounded-lg border border-light-outline-variant flex flex-col gap-gutter-md">
                    <h4 className="flex items-center gap-gutter-sm font-title text-title-md text-light-on-surface">
                        <Icon name="group" className="text-light-primary" />
                        דיירי הדירה
                        <span className="font-mono text-mono-md tabular-nums text-light-on-surface-variant">({apartmentData.usersCount})</span>
                    </h4>
                    <ul className="flex flex-col divide-y divide-light-outline-variant">
                        {apartmentData.users.map((user, index) => (
                            <li key={user.id || index} className="py-gutter-sm first:pt-0 last:pb-0 flex flex-col gap-gutter-xs min-w-0">
                                <span className="font-label text-label-lg text-light-on-surface break-words">{user.name}</span>
                                {user.phone && (
                                    <span className="flex items-center gap-gutter-xs text-light-on-surface-variant">
                                        <Icon name="call" className="text-[16px]" />
                                        <bdi dir="ltr" className="font-mono text-mono-md tabular-nums">{user.phone}</bdi>
                                    </span>
                                )}
                                {user.email && (
                                    <span className="flex items-center gap-gutter-xs text-light-on-surface-variant min-w-0">
                                        <Icon name="mail" className="shrink-0 text-[16px]" />
                                        <bdi dir="ltr" className="min-w-0 break-all font-body text-body-md">{user.email}</bdi>
                                    </span>
                                )}
                            </li>
                        ))}
                    </ul>
                    <p className="mt-auto pt-gutter-md border-t border-light-outline-variant flex flex-wrap gap-x-gutter-lg gap-y-gutter-xs font-label text-label-md text-light-on-surface-variant">
                        <span>עם אימייל: <span className="font-mono tabular-nums">{usersWithEmail.length}</span></span>
                        <span>עם <bdi>WhatsApp</bdi>: <span className="font-mono tabular-nums">{usersWithPhone.length}</span></span>
                    </p>
                </section>

                <section className="p-gutter-lg rounded-lg border border-light-outline-variant flex flex-col gap-gutter-md">
                    <h4 className="flex items-center gap-gutter-sm font-title text-title-md text-light-on-surface">
                        <Icon name="payments" className="text-light-primary" />
                        סיכום חוב
                    </h4>
                    <div className="flex flex-col gap-[2px]">
                        <span className="font-label text-label-md text-light-on-surface-variant">סכום חוב משוער</span>
                        <span className="font-headline text-headline-lg tabular-nums text-light-error text-right" dir="ltr">
                            ₪{(apartmentData.monthsUnpaidCount * (apartmentData.vaadMonthly || 0)).toLocaleString()}
                        </span>
                    </div>
                    <div className="flex items-center justify-between gap-gutter-md font-body text-body-md">
                        <span className="text-light-on-surface-variant">דמי ועד חודשיים</span>
                        <span className="font-mono text-mono-md tabular-nums text-light-on-surface">
                            {apartmentData.vaadMonthly ? <bdi dir="ltr">₪{apartmentData.vaadMonthly.toLocaleString()}</bdi> : 'לא הוגדרו'}
                        </span>
                    </div>
                    <div className="mt-auto flex flex-col gap-gutter-sm">
                        <div className="flex items-center justify-between gap-gutter-md font-body text-body-md">
                            <span className="text-light-on-surface-variant">אחוז חוב מתקופת קיום הבניין</span>
                            <span className="font-mono text-mono-md tabular-nums text-light-on-surface">{debtPercent}%</span>
                        </div>
                        <div role="progressbar" aria-label="אחוז חוב" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, debtPercent)} className="h-2 rounded-full bg-light-surface-container-high overflow-hidden">
                            <div className="h-full rounded-full bg-light-error" style={{ width: `${Math.min(100, debtPercent)}%` }} />
                        </div>
                    </div>
                </section>
            </div>

            <section className="flex flex-col gap-gutter-md">
                <h4 className="flex flex-wrap items-baseline gap-x-gutter-sm font-title text-title-md text-light-on-surface">
                    חודשים שלא שולמו
                    <span className="font-body text-body-md text-light-on-surface-variant">
                        <span className="font-mono tabular-nums">{apartmentData.monthsUnpaidCount}</span> מתוך <span className="font-mono tabular-nums">{buildingAgeMonths}</span> חודשים
                    </span>
                </h4>
                {unpaidMonths.length > 0 ? (
                    <ul className="grid grid-cols-3 sm:grid-cols-4 gap-gutter-sm">
                        {unpaidMonths.map((month, index) => (
                            <li key={index} className="px-gutter-xs py-gutter-sm rounded-md border border-light-outline-variant bg-light-surface-container-lowest flex items-center justify-center gap-gutter-xs text-center font-label text-label-md text-light-on-surface">
                                <Icon name="calendar_today" className="hidden sm:inline-block text-[16px] text-light-error" />
                                <span>{month}</span>
                            </li>
                        ))}
                    </ul>
                ) : (
                    <p className="font-body text-body-md text-light-on-surface-variant">אין נתונים על חודשים שלא שולמו</p>
                )}
            </section>
        </Dialog>
    );
};

export default function Dashboard({ userData }) {
    const navigate = useNavigate();
    // Insurance banner: only while the policy is within its reminder window or expired (server-computed alert)
    const alertsBuildingId = useCurrentBuildingId();
    const { insuranceAlert } = useBuildingAlerts(alertsBuildingId);
    const { language } = useLanguage();
    const { t } = useTranslation(language);

    // Dashboard-specific state
    const [usersData, setUsersData] = useState([]);
    const [tasksData, setTasksData] = useState([]);
    const [paymentsData, setPaymentsData] = useState([]);
    const [expensesData, setExpensesData] = useState([]);
    const [users, setUsers] = useState([]);
    const [unpaidApartments, setUnpaidApartments] = useState([]);
    const [usersLength, setUsersLength] = useState(0);
    const [buildingData, setBuildingData] = useState(null);
    const [buildingAddress, setBuildingAddress] = useState(null);
    const [isDebtReportOpen, setIsDebtReportOpen] = useState(false);
    const [vaadMonthlyData, setVaadMonthlyData] = useState({});
    const [currentMonthIncome, setCurrentMonthIncome] = useState(0);
    const [currentMonthExpenses, setCurrentMonthExpenses] = useState(0);
    const [currentMonthNetProfit, setCurrentMonthNetProfit] = useState(0);
    const [currentBankBalance, setCurrentBankBalance] = useState(null);

    // Loading and modal states
    const [isDashboardLoading, setIsDashboardLoading] = useState(true);
    const [hasDashboardLoaded, setHasDashboardLoaded] = useState(false);
    const [selectedUnpaidApartment, setSelectedUnpaidApartment] = useState(null);
    const [isUnpaidModalOpen, setIsUnpaidModalOpen] = useState(false);
    const notifyReminder = ({ type, message }) => (type === 'success' ? toast.success(message) : toast.error(message));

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

                // Use the payment's 'paymentMonth' and 'paymentYear' fields if available (for which month payment is FOR)
                // Otherwise fall back to extracting from payment date
                const paymentMonthField = payment.paymentMonth || payment.PaymentMonth;
                const paymentYearField = payment.paymentYear || payment.PaymentYear;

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
                    0; // no fee was set: never invent an amount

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
        let load = null; // performance debug (utils/perfDebug.js)
        try {
            const storedUser = authStorage.getItem('user');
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

            load = startLoad('הדשבורד');

            // Use Promise.allSettled to handle partial failures
            const results = await Promise.allSettled([
                getUsersByUserId(userId),
                getTasks(buildingId),
                getListUsers(buildingId),
                getListPaymentsByBuildingId(buildingId),
                getExpenses(buildingId),
                getBuildingInfo(buildingId),
                getVaadMonthlySimple(buildingId),
                getLatestBank(buildingId)
            ]);
            load.step('8 קריאות במקביל');

            // Process results and handle failures gracefully
            const [usersResult, tasksResult, usersListResult, paymentsResult, expensesResult, buildingResult, vaadMonthlyResult, bankResult] = results;

            if (usersResult.status === 'fulfilled') setUsersData(usersResult.value || []);
            if (tasksResult.status === 'fulfilled') setTasksData(tasksResult.value || {});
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

            const vaadMonthlyData = (vaadMonthlyResult.status === 'fulfilled' && vaadMonthlyResult.value) || {};
            setVaadMonthlyData(vaadMonthlyData);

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
                const unpaid = calculateUnpaidApartments(usersList, payments, buildingCreateDate, vaadMonthlyData);
                setUnpaidApartments(unpaid);
            }

            setCurrentBankBalance(bankResult.value?.moneyLeft ?? null); // a failed call has no value
            load.step('חישובים בדפדפן');

        } catch (error) {
        } finally {
            setIsDashboardLoading(false);
            setHasDashboardLoaded(true);
            load?.end();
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

        notifyReminder({ type: status, message });
    };

    // WhatsApp debt report: generated as a PNG card and shared as an image (see DebtReportShareDialog).
    const sendWhatsAppSummaryReport = () => {
        if (!unpaidApartments || unpaidApartments.length === 0) {
            notifyReminder({
                type: 'success',
                message: 'כל הדיירים שילמו! אין חובות לדווח עליהם'
            });
            return;
        }
        setIsDebtReportOpen(true);
    };

    // Send WhatsApp summary report with phone numbers
    const sendWhatsAppSummaryReportWithPhones = async () => {
        if (!unpaidApartments || unpaidApartments.length === 0) {
            notifyReminder({
                type: 'success',
                message: 'כל הדיירים שילמו! אין חובות לדווח עליהם'
            });
            return;
        }

        try {
            // Create the summary report with phone numbers using the utility function
            const message = createSummaryReportWithPhones(unpaidApartments, buildingData, bankData);

            // Send WhatsApp message (no phone number = user chooses contact)
            const whatsappTab = sendWhatsAppMessage(message, null);

            // Show result to user
            if (!whatsappTab) {
                notifyReminder({
                    type: 'error',
                    message: 'חלון WhatsApp נחסם על ידי הדפדפן. אנא אשר חלונות קופצים.'
                });
            } else {
                const totalUnpaidApartments = unpaidApartments.length;
                const totalDebt = unpaidApartments.reduce((sum, apt) =>
                    sum + (apt.totalDebt || (apt.monthsUnpaidCount * (apt.vaadMonthly || 0))), 0
                );
                const totalPhoneNumbers = unpaidApartments.reduce((sum, apt) =>
                    sum + apt.users.filter(user => user.phone).length, 0
                );

                notifyReminder({
                    type: 'success',
                    message: `נפתח WhatsApp עם דוח חובות כולל מספרי טלפון של ${totalUnpaidApartments} דירות (${totalPhoneNumbers} מספרי טלפון, סה"כ ₪${totalDebt.toLocaleString()})`
                });
            }


        } catch (error) {
            notifyReminder({
                type: 'error',
                message: 'שגיאה ביצירת דוח WhatsApp עם מספרי טלפון'
            });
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
            if (isWhatsappDropdownOpen && !event.target.closest('.js-whatsapp-menu')) {
                setIsWhatsappDropdownOpen(false);
            }
        };

        document.addEventListener('mousedown', handleClickOutside);
        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
        };
    }, [isWhatsappDropdownOpen]);

    const buildingCreateDate = buildingData?.data?.createDate || buildingData?.createDate || buildingData?.CreatedDate;
    // Bank details of the building (shown in the debt reports)
    const bankData = {
        accountNumber: buildingData?.data?.accountNumber || buildingData?.accountNumber || buildingData?.AccountNumber || '',
        bankNumber: buildingData?.data?.bankNumber || buildingData?.bankNumber || buildingData?.BankNumber || '',
        bankName: buildingData?.data?.bankName || buildingData?.bankName || buildingData?.BankName || '',
        bankAccountName: buildingData?.data?.bankAccountName || buildingData?.bankAccountName || buildingData?.BankAccountName || ''
    };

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
        <div data-fill-desktop className="lg:flex-1 lg:min-h-0 lg:flex lg:flex-col">
            <DashboardView
                isLoading={isDashboardLoading}
                isInitialLoading={isDashboardLoading && !hasDashboardLoaded}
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
                parseDate={safeParseDate}
                topBanner={insuranceAlert && (
                    <InsuranceAlertBanner
                        alert={insuranceAlert}
                        onUpdate={() => navigate('/app/personal-information', { state: { focus: 'insurance', edit: true } })}
                    />
                )}
                actions={{
                    onEditBuilding: () => navigate('/app/settings', { state: { activeTab: 'building' } }),
                    onOpenBank: () => navigate('/app/bank-status'),
                    onNewTask: () => navigate('/app/tasks'),
                    onOpenTasks: () => navigate('/app/tasks'),
                    onOpenPayments: () => navigate('/app/payments'),
                    onOpenDebtors: () => navigate('/app/payments', { state: { unpaidOnly: true } }),
                    onRecordPayment: () => navigate('/app/payments'),
                    onApartmentClick: handleUnpaidApartmentClick,
                    onTaskClick: handleTaskDoubleClick,
                }}
                whatsapp={{
                    open: isWhatsappDropdownOpen,
                    onToggle: handleWhatsappDropdownToggle,
                    onSendSummary: () => { sendWhatsAppSummaryReport(); setIsWhatsappDropdownOpen(false); },
                    onSendWithPhones: () => { sendWhatsAppSummaryReportWithPhones(); setIsWhatsappDropdownOpen(false); },
                    // Keeps the existing click-outside handler working.
                    wrapperClassName: 'js-whatsapp-menu',
                }}
            />

            {/* WhatsApp debt report as an image */}
            {isDebtReportOpen && (
                <DebtReportShareDialog
                    apartments={unpaidApartments}
                    buildingName={buildingAddressText}
                    bank={bankData}
                    onClose={() => setIsDebtReportOpen(false)}
                />
            )}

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