import { authStorage } from '../../utils/authStorage';
import React, { useState, useEffect, useRef, useCallback } from "react";
import { useLocation, useNavigate } from 'react-router-dom';
import { getBillingSettings } from '../../Fetch/fetchBuildingSettings';
import { useLanguage } from '../../contexts/LanguageContext';
import { useTranslation } from '../../translations/translations';
import { getListUsers } from '../../Fetch/fetchUser';
import {
  addPaymentVaad,
  getListPaymentsByBuildingId,
  UpdatePaymentVaad,
  getListVaadMonthlyByBuildingId,
  generateWhatsAppMessage,
  testDownloadUrl,
  validateDownloadUrl,
  updatePaymentCheckStatus,
  updatePaymentCheck,
  deletePaymentVaad
} from '../../Fetch/fetchPayment';

import { sendWhatsAppMessage } from '../../utils/whatsappUtils';
import PaymentExcelUpload from './PaymentExcelUpload';
import PaymentStatusOverview from './PaymentStatusOverview';
import ReceiptsDialog from './ReceiptsDialog';
import { tenantOption } from '../../utils/tenantOption';
import {
  PaymentsListView, PaymentFormModal, PaymentSuccessModal, PaymentDetailsModal, ils, ilsExact, isPendingCheck, paymentIdOf,
  checksOf, checkIdOf, newCheckRow, checksError, methodShort, CHECK_METHOD, isCheckPayment, checkStatusOf
} from "./PaymentsView";
import { toast, confirmAction } from '../../components/ui/feedback';
import { useColumnSearch, useIsMdUp } from '../../components/ui/TablePage';
import { byApartment, unpaidThisMonth, withoutPayments } from './unpaidThisMonth';
import { validateFields, toInt, toNumber, MAX_AMOUNT } from '../../utils/formValidation';

// Payment Method Badge Component
export default function PaymentPage() {
  // Existing state variables...
  const { language } = useLanguage();
  const { t } = useTranslation(language);

  const [currentView, setCurrentView] = useState("list");
  const [payments, setPayments] = useState([]);
  const [groupedPayments, setGroupedPayments] = useState([]);
  const [isLoadingPayments, setIsLoadingPayments] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedApartmentFilter, setSelectedApartmentFilter] = useState(""); // For apartment number filtering
  const location = useLocation();
  const navigate = useNavigate();
  // Opened from the dashboard's "show all debtors" link -> start with the unpaid filter on
  const [showUnpaidOnly, setShowUnpaidOnly] = useState(() => !!location.state?.unpaidOnly); // Filter for unpaid payments
  // Checks not cleared yet (opened from the bell's "payment-checks" alert -> start with this filter on)
  const [showPendingChecksOnly, setShowPendingChecksOnly] = useState(() => !!location.state?.pendingChecks);
  const [updatingCheckId, setUpdatingCheckId] = useState(null);
  // The bell can open this page while it is already open: apply its filter on every such navigation
  useEffect(() => {
    if (location.state?.pendingChecks) {
      setShowPendingChecksOnly(true);
      setShowUnpaidOnly(false);
      setYearFilter("all"); // a check of another year may be open too
    }
  }, [location.key, location.state]);
  // Phones start with the current year: one card per apartment
  const isPhone = !useIsMdUp();
  const thisYear = new Date().getFullYear();
  const defaultYear = isPhone ? String(thisYear) : "all";
  const [yearFilter, setYearFilter] = useState(() => (location.state?.pendingChecks ? "all" : defaultYear)); // "all" or a year string
  // Residents of the building, for "לא שילמו החודש" (apartments without any payment are not in the payments list). null = not loaded
  const [residents, setResidents] = useState(null);
  const [residentsError, setResidentsError] = useState("");
  const loadResidents = useCallback(async () => {
    setResidentsError("");
    const currentId = () => JSON.parse(authStorage.getItem('user') || '{}')?.buildingId;
    const id = currentId();
    try {
      const list = id ? (await getListUsers(id)) || [] : [];
      if (currentId() === id) setResidents(list); // the building may have been switched meanwhile
    } catch {
      setResidentsError("שגיאה בטעינת רשימת הדיירים");
    }
  }, []);
  useEffect(() => { if ((showUnpaidOnly || isPhone) && residents === null) loadResidents(); }, [showUnpaidOnly, isPhone, residents, loadResidents]);
  // The apartment to select in the payment form once its tenants are loaded (opened from a row without payments)
  const [formApartment, setFormApartment] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(25);
  const [paymentsError, setPaymentsError] = useState("");
  const [vaadMonthlyData, setVaadMonthlyData] = useState({});
  const [isLoadingVaadMonthly, setIsLoadingVaadMonthly] = useState(false);
  const [showExcelUpload, setShowExcelUpload] = useState(false); // For Excel upload modal
  const [showStatusOverview, setShowStatusOverview] = useState(false); // For payment status overview
  const [vaadMonthlyError, setVaadMonthlyError] = useState("");
  const [alreadyPaidMonths, setAlreadyPaidMonths] = useState([]);

  // The apartment and year whose receipts window is open
  const [receiptsOf, setReceiptsOf] = useState(null);
  const closeReceipts = useCallback(() => setReceiptsOf(null), []);

  // Paid months are being changed or cancelled together (the form's "ניהול חודשים ששולמו" panel)
  const [paidBusy, setPaidBusy] = useState(false);

  // Export state
  const [isExporting, setIsExporting] = useState(false);
  const [isExportDropdownOpen, setIsExportDropdownOpen] = useState(false);
  const exportDropdownRef = useRef(null);

  // Mobile dropdown state
  const [isMobileDropdownOpen, setIsMobileDropdownOpen] = useState(false);
  const mobileDropdownRef = useRef(null);
  

  // Form state variables
  const [viewModalVisible, setViewModalVisible] = useState(false);
  const [selectedPaymentForView, setSelectedPaymentForView] = useState(null);
  const [editingPaymentId, setEditingPaymentId] = useState(null);
  const [originalPaymentData, setOriginalPaymentData] = useState(null);
  // Payment type is now fixed to "ועד בית"
  const [paymentMethod, setPaymentMethod] = useState("cash");
  const [amount, setAmount] = useState("");
  const [email, setEmail] = useState("");
  const [isProcessing, setIsProcessing] = useState(false);
  const [isPaymentComplete, setIsPaymentComplete] = useState(false);
  const [completedPaymentData, setCompletedPaymentData] = useState(null);
  const [additionalPaymentDetails, setAdditionalPaymentDetails] = useState("");
  // New payment: paymentMethod is the active method, and each month keeps the one it was marked with ({ "03": "check" })
  const [monthMethodIds, setMonthMethodIds] = useState({});
  // The checks of the payment (several per payment): rows of the form's "פרטי צ׳קים" section (newCheckRow)
  const [checks, setChecks] = useState([]);

  // Updated tenant/apartment fields
  const [selectedTenant, setSelectedTenant] = useState(null);
  const [tenantId, setTenantId] = useState("");
  const [apartmentNumber, setApartmentNumber] = useState("");
  const [buildingNumber, setBuildingNumber] = useState("");
  const [buildingId, setBuildingId] = useState("");

  // Month selection
  const [selectedMonths, setSelectedMonths] = useState([]);
  const [paymentYear, setPaymentYear] = useState(new Date().getFullYear().toString());

  // Users dropdown
  const [users, setUsers] = useState([]);
  const [isLoadingUsers, setIsLoadingUsers] = useState(false);
  const [usersError, setUsersError] = useState("");
  const [justSaved, setJustSaved] = useState(false); // the submit button says "saved" until the form closes

  // Payment methods array - NEW
  const paymentMethods = [
    { id: "cash", name: "מזומן" },
    { id: "check", name: "צ'ק" },
    { id: "bank_transfer", name: "העברה בנקאית" },
    { id: "credit", name: "אשראי" }
  ];
  // The buttons of a new payment; credit stays for payments already saved with it
  const newPaymentMethods = ["check", "cash", "bank_transfer"].map((id) => paymentMethods.find((m) => m.id === id));
  const paymentMethodIdOf = (name) => {
    if (name === "כרטיס אשראי" || name === "Credit Card") return "credit";
    return paymentMethods.find((m) => m.name === name)?.id || "cash";
  };
  // New payment: the active method for the next clicks. Edit: the method of the payment itself
  const handlePaymentMethodChange = (methodId) => {
    setPaymentMethod(methodId);
    if (currentView === "edit" && methodId === "check" && checks.length === 0) setChecks([newCheckRow({ amount: parseFloat(amount) > 0 ? String(parseFloat(amount)) : '' })]);
  };
  const monthMethodId = (month) => monthMethodIds[month] || paymentMethod;
  // Rows of the form -> the API's PaymentCheckInput
  const checksPayload = () => checks.map((c) => ({
    PaymentCheckId: c.paymentCheckId || null,
    CheckNumber: String(c.checkNumber || '').trim(),
    Amount: toNumber(c.amount),
    DueDate: c.dueDate ? `${c.dueDate}T12:00:00` : null,
    Status: c.status === 'cleared' ? 'cleared' : 'pending',
  }));
  // Empty when the payment can be sent, else a Hebrew message (the form itself is noValidate)
  const paymentFormError = (activeBuildingId) => {
    if (!activeBuildingId) return 'לא נמצא מזהה בניין. יש להתחבר מחדש.';
    return validateFields({ apartmentNumber, amount, paymentYear }, {
      apartmentNumber: { label: 'מספר דירה', required: true },
      amount: { label: 'סכום', type: 'number', required: true, moreThan: 0, max: MAX_AMOUNT },
      paymentYear: { label: 'שנת תשלום', type: 'int', required: true, min: 2000, max: 2100 },
    }).firstError;
  };
  const isoDay = (value) => {
    const d = value ? new Date(value) : null;
    if (!d || Number.isNaN(d.getTime())) return undefined;
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  const checkRowsFrom = (list) => list.map((c) => newCheckRow({
    paymentCheckId: checkIdOf(c),
    checkNumber: c.checkNumber ?? c.CheckNumber ?? '',
    amount: String(c.amount ?? c.Amount ?? ''),
    dueDate: isoDay(c.dueDate ?? c.DueDate),
    status: (c.status ?? c.Status) === 'cleared' ? 'cleared' : 'pending',
  }));

  // Helper function to get payment method name
  const getPaymentMethodName = (methodId) => {
    return paymentMethods.find(method => method.id === methodId)?.name || "מזומן";
  };


  // Payment type is fixed - no need for array

  const months = [
    { value: "01", label: "ינואר" },
    { value: "02", label: "פברואר" },
    { value: "03", label: "מרץ" },
    { value: "04", label: "אפריל" },
    { value: "05", label: "מאי" },
    { value: "06", label: "יוני" },
    { value: "07", label: "יולי" },
    { value: "08", label: "אוגוסט" },
    { value: "09", label: "ספטמבר" },
    { value: "10", label: "אוקטובר" },
    { value: "11", label: "נובמבר" },
    { value: "12", label: "דצמבר" },
  ];

  // UPDATED: Excel Export Function
  const exportToExcel = async (exportAllPages = false) => {
    try {
      setIsExporting(true);

      // Dynamic import of SheetJS
      const XLSX = await import('xlsx');

      // Determine which data to export
      const dataToExport = exportAllPages ? filteredGroupedPayments : currentGroupedPayments;

      if (dataToExport.length === 0) {
        toast.info('אין נתונים לייצוא');
        return;
      }

      // Prepare data for Excel
      const excelData = dataToExport.map((group, index) => ({
        'מספר רשומה': index + 1,
        'שנה': group.year,
        'שם דייר': group.tenantName || group.tenantEmail,
        'דירה': group.apartmentNumber + (group.buildingNumber ? ` (בניין ${group.buildingNumber})` : ''),
        'חודשים שולמו': formatMonthsString(group.months),
        'סה״כ סכום': group.totalAmount,
        'אמצעי תשלום': group.paymentMethods.join(', '),
        'תשלומים שנשלח עליהם מייל': group.emailsSent,
        'אימייל דייר': group.tenantEmail,
        'מספר תשלומים': group.paymentDetails.length
      }));

      // Create workbook
      const wb = XLSX.utils.book_new();
      const ws = XLSX.utils.json_to_sheet(excelData);

      // Set column widths
      const colWidths = [
        { wch: 8 },  // מספר רשומה
        { wch: 8 },  // שנה
        { wch: 20 }, // שם דייר
        { wch: 15 }, // דירה
        { wch: 15 }, // חודשים שולמו
        { wch: 12 }, // סה״כ סכום
        { wch: 20 }, // אמצעי תשלום
        { wch: 24 }, // תשלומים שנשלח עליהם מייל
        { wch: 25 }, // אימייל דייר
        { wch: 12 }  // מספר תשלומים
      ];
      ws['!cols'] = colWidths;

      // Add worksheet to workbook
      const currentDate = new Date().toLocaleDateString('he-IL');
      const sheetName = exportAllPages
        ? `תשלומים_כל_הנתונים_${currentDate}`
        : `תשלומים_עמוד_${currentPage}_${currentDate}`;

      XLSX.utils.book_append_sheet(wb, ws, 'תשלומים');

      // Generate filename
      const filename = exportAllPages
        ? `תשלומים_כל_הנתונים_${currentDate.replace(/\//g, '-')}.xlsx`
        : `תשלומים_עמוד_${currentPage}_${currentDate.replace(/\//g, '-')}.xlsx`;

      // Save file
      XLSX.writeFile(wb, filename);

      // Show success message
      const exportedCount = dataToExport.length;
      const message = exportAllPages
        ? `יוצאו בהצלחה ${exportedCount} רשומות מכל הדפים לקובץ אקסל`
        : `יוצאו בהצלחה ${exportedCount} רשומות מעמוד ${currentPage} לקובץ אקסל`;

      toast.success('הייצוא הושלם', message);

    } catch (error) {
      toast.error('שגיאה בייצוא לאקסל', error?.message || 'אנא נסה שוב.');
    } finally {
      setIsExporting(false);
    }
  };

  const groupPaymentsByApartmentAndYear = (payments) => {
    const grouped = {};

    payments.forEach(payment => {
      const apartmentNumber = payment.apartmentNumber || payment.ApartmentNumber;
      const date = new Date(payment.date || payment.Date);
      const year = date.getFullYear();
      const month = date.getMonth() + 1;

      const key = `${apartmentNumber}-${year}`;

      if (!grouped[key]) {
        grouped[key] = {
          apartmentNumber: apartmentNumber,
          year: year,
          tenantName: payment.tenantName || payment.TenantName,
          tenantEmail: payment.tenantEmail || payment.TenantEmail,
          tenantEmails: new Set(), // Track all emails for this apartment
          buildingNumber: payment.buildingNumber || payment.BuildingNumber,
          months: new Set(),
          totalAmount: 0,
          paymentMethods: new Set(),
          paymentTypes: new Set(),
          paymentDetails: [],
          emailsSent: 0 // payments whose confirmation e-mail was really sent (recorded since December 2026)
        };
      }
      
      // Add this payment's email to the set of emails
      const emailToAdd = payment.tenantEmail || payment.TenantEmail;
      if (emailToAdd) {
        grouped[key].tenantEmails.add(emailToAdd.toLowerCase());
      }

      grouped[key].months.add(month);
      grouped[key].totalAmount += payment.amount || payment.Amount || 0;
      grouped[key].paymentMethods.add(payment.paymentMethod || payment.PaymentMethod);
      grouped[key].paymentTypes.add(payment.paymentType || payment.PaymentType);
      grouped[key].paymentDetails.push(payment);

      if (payment.emailSentAt || payment.EmailSentAt) grouped[key].emailsSent += 1;
    });

    return Object.values(grouped)
      .map(group => ({
        ...group,
        months: Array.from(group.months).sort((a, b) => a - b),
        paymentMethods: Array.from(group.paymentMethods),
        paymentTypes: Array.from(group.paymentTypes),
        tenantEmails: Array.from(group.tenantEmails || new Set())
      }))
      .sort((a, b) => {
        if (a.apartmentNumber !== b.apartmentNumber) {
          return parseInt(a.apartmentNumber) - parseInt(b.apartmentNumber);
        }
        return b.year - a.year;
      });
  };

  // The payments group (apartment + year) of a tenant, as used for the months already paid
  const findPaymentGroup = (tenantEmail, apartmentNum, year) =>
    groupedPayments.find(group => {
      const apartmentMatch = group.apartmentNumber && apartmentNum &&
        group.apartmentNumber.toString() === apartmentNum.toString();

      const yearMatch = group.year && year &&
        group.year.toString() === year.toString();

      // First, check if apartment and year match
      if (!apartmentMatch || !yearMatch) {
        return false;
      }

      // If apartment and year match, now consider email logic
      const hasSearchEmail = tenantEmail && tenantEmail.trim() !== '';
      const hasGroupEmail = group.tenantEmail && group.tenantEmail.trim() !== '';
      const hasGroupEmails = group.tenantEmails && group.tenantEmails.length > 0;

      // Email matching logic - prioritize apartment matching
      let emailMatch = true;

      if (hasSearchEmail && (hasGroupEmail || hasGroupEmails)) {
        // Both search and group have email info - try to match
        if (hasGroupEmails) {
          // Check if searching email is in the array of emails for this apartment
          emailMatch = group.tenantEmails.some(email =>
            email.toLowerCase() === tenantEmail.toLowerCase()
          );
        } else if (hasGroupEmail) {
          // Fallback to single email check
          emailMatch = group.tenantEmail.toLowerCase() === tenantEmail.toLowerCase();
        }
      }
      // If group has no email info, match by apartment/year only (emailMatch stays true)
      // If we're not searching with email, match by apartment/year only (emailMatch stays true)

      const overallMatch = apartmentMatch && yearMatch && emailMatch;

      return overallMatch;
    });

  // A value per paid month ("03" -> read(payment)) for the form's month cards
  const calculatePaidMonths = (tenantEmail, apartmentNum, year, read) => {
    if (!apartmentNum || !year || !groupedPayments.length) return {};
    const group = findPaymentGroup(tenantEmail, apartmentNum, year);
    const result = {};
    (group?.paymentDetails || []).forEach((payment) => {
      const date = new Date(payment.date || payment.Date);
      if (Number.isNaN(date.getTime())) return;
      result[String(date.getMonth() + 1).padStart(2, '0')] = read(payment);
    });
    return result;
  };

  const calculateAlreadyPaidMonths = (tenantEmail, apartmentNum, year) => {
    if (!apartmentNum || !year || !groupedPayments.length) {
      return [];
    }

    const matchingGroup = findPaymentGroup(tenantEmail, apartmentNum, year);

    if (matchingGroup && matchingGroup.paymentDetails) {
      const paidMonths = new Set();
      matchingGroup.paymentDetails.forEach(payment => {
        const paymentDate = payment.date || payment.Date;
        if (paymentDate) {
          const date = new Date(paymentDate);
          const month = String(date.getMonth() + 1).padStart(2, '0');
          paidMonths.add(month);
        }
      });

      const result = Array.from(paidMonths);
      return result;
    }

    // Fallback to old behavior if no paymentDetails
    if (matchingGroup && matchingGroup.months) {
      return matchingGroup.months.map(month => String(month).padStart(2, '0'));
    }

    return [];
  };

  const calculateTotalAmount = () => {
    const newMonthsCount = getNewlySelectedMonths().length;
    const monthlyAmount = parseFloat(amount) || 0;
    return monthlyAmount * newMonthsCount;
  };

  // 🚀 FIXED: Simple WhatsApp share using Dashboard approach
  const handleWhatsAppShare = (groupedPayment) => {
    try {
      // Create simple payment summary message (like Dashboard)
      const payments = groupedPayment.paymentDetails || [];
      const months = groupedPayment.months || [];
      const apartmentNumber = groupedPayment.apartmentNumber;
      const totalAmount = groupedPayment.totalAmount || payments.reduce((sum, p) => sum + (p.Amount || p.amount || 0), 0);
      const year = groupedPayment.year;

      // Create short, clean message (exactly like Dashboard approach)
      let whatsappMessage = `📄 קבלה על תשלום ועד בית - דירה ${apartmentNumber}\n`;
      whatsappMessage += `💰 סה"כ: ₪${totalAmount.toLocaleString()}\n`;
      whatsappMessage += `📊 ${payments.length} תשלומים`;
      
      if (months.length > 0) {
        whatsappMessage += ` (${formatMonthsString(months)}${year ? ` - ${year}` : ''})`;
      } else if (year) {
        whatsappMessage += ` (${year})`;
      }
      
      whatsappMessage += `\n\n`;
      
      // Add payment details (keep it short)
      if (payments.length <= 3) {
        // For 3 or fewer payments, show details
        payments.forEach(payment => {
          const paymentAmount = payment.Amount || payment.amount || 0;
          const tenantName = payment.TenantName || payment.tenantName || payment.fullName || payment.name || 'דייר';
          whatsappMessage += `• ${tenantName}: ₪${paymentAmount.toLocaleString()}\n`;
        });
      }
      
      whatsappMessage += `\nתודה על התשלומים! 🙏`;

      // Get phone number (same logic as Dashboard)
      const usersWithPhone = payments
        .filter(payment => payment.phone && payment.phone.trim() !== '')
        .map(payment => ({ 
          name: payment.fullName || payment.name || payment.TenantName || payment.tenantName || 'לא צוין', 
          phone: payment.phone 
        }));

      let phoneNumber = null;
      let successMessage;

      if (usersWithPhone.length > 0) {
        const targetUser = usersWithPhone[0];
        phoneNumber = targetUser.phone;
        successMessage = `WhatsApp נפתח לשליחה ל${targetUser.name} (${targetUser.phone})`;
        if (usersWithPhone.length > 1) {
          successMessage += ` (+${usersWithPhone.length - 1} דיירים נוספים)`;
        }
      } else if (groupedPayment.tenantPhone && groupedPayment.tenantPhone.trim() !== '') {
        phoneNumber = groupedPayment.tenantPhone;
        successMessage = `WhatsApp נפתח לשליחה ל${groupedPayment.tenantName} (${phoneNumber})`;
      } else {
        successMessage = `WhatsApp נפתח - בחר איש קשר לשליחה`;
      }

      // 🎯 KEY: Use the SAME working function as Dashboard!
      const whatsappResult = sendWhatsAppMessage(whatsappMessage, phoneNumber);

      // Show result (same as Dashboard)
      if (whatsappResult) {
        setTimeout(() => {
          toast.success('הודעת WhatsApp נוצרה בהצלחה', successMessage);
        }, 500);
      } else {
        toast.error('לא ניתן לפתוח WhatsApp', 'בדוק את הגדרות הדפדפן.');
      }

    } catch (error) {
      console.error('❌ WhatsApp Share Error:', error);
      toast.error('שגיאה ביצירת הודעת WhatsApp', error.message);
    }
  };

  // UPDATED: handleSubmit - creates separate payment record for each month
  const handleSubmit = async () => {
    setIsProcessing(true);

    try {
      const userData = JSON.parse(authStorage.getItem('user'));
      const buildingId = userData?.buildingId;

      // Without the months that were already paid
      const newMonthsToPayFor = getNewlySelectedMonths();

      if (newMonthsToPayFor.length === 0) {
        toast.info('לא נבחרו חודשים', 'אנא בחר לפחות חודש אחד חדש לתשלום');
        setIsProcessing(false);
        return;
      }

      const formError = paymentFormError(buildingId);
      if (formError) {
        toast.error('יש לתקן את פרטי התשלום', formError);
        setIsProcessing(false);
        return;
      }

      const monthlyAmount = toNumber(amount);
      const totalAmount = monthlyAmount * newMonthsToPayFor.length;
      const hasCheckMonth = newMonthsToPayFor.some((m) => monthMethodId(m) === "check");
      if (hasCheckMonth) {
        const error = checksError(checks);
        if (error) {
          toast.error('פרטי הצ׳קים חסרים', error);
          setIsProcessing(false);
          return;
        }
      }
      const monthMethods = Object.fromEntries(newMonthsToPayFor.map((m) => [m, getPaymentMethodName(monthMethodId(m))]));

      // All months in one request: one batch (shared reference number) that the checks belong to.
      // The server creates a separate payment record per month, each with its own method.
      const successfulPayments = [];
      const failedPayments = [];
      const paymentData = {
        BuildingId: buildingId,
        ApartmentNumber: String(apartmentNumber),
        BuildingNumber: String(buildingNumber ?? ''),
        Date: new Date(`${paymentYear}-${newMonthsToPayFor[0].padStart(2, '0')}-01`).toISOString(),
        Amount: monthlyAmount,
        PaymentMethod: getPaymentMethodName(monthMethodId(newMonthsToPayFor[0])),
        MonthMethods: monthMethods,
        Checks: hasCheckMonth ? checksPayload() : null,
        PaymentType: "ועד בית",
        AdditionalDetails: additionalPaymentDetails,
        TenantEmail: (email || '').trim(),
        TenantId: toInt(selectedTenant?.userId || selectedTenant?.UserID || selectedTenant?.userID),
        CardLastFour: null,
        PaymentYear: toInt(paymentYear),
        SelectedMonths: newMonthsToPayFor
      };

      try {
        const response = await addPaymentVaad(paymentData);
        const created = response.success ? (response.paymentsCreated || []) : [];
        for (const row of created) {
          successfulPayments.push({ month: row.month, paymentId: row.paymentId, paymentMethod: row.paymentMethod, response });
        }
        const createdMonths = new Set(created.map((row) => Number(row.month)));
        newMonthsToPayFor.forEach((m) => {
          if (!createdMonths.has(parseInt(m))) {
            failedPayments.push({ month: parseInt(m), error: response.success ? 'קיים כבר תשלום לחודש זה' : 'התשלום לא נשמר' });
          }
        });
        if (hasCheckMonth) window.dispatchEvent(new Event('buildingAlertsChanged'));
      } catch (error) {
        const message = error.message || 'התשלום לא נשמר';
        newMonthsToPayFor.forEach((m) => failedPayments.push({ month: parseInt(m), error: message }));
      }

      setIsProcessing(false);

      // Show results based on success/failure
      if (successfulPayments.length > 0 && failedPayments.length === 0) {
        // All payments successful
        setJustSaved(true);
        toast.success(
          successfulPayments.length > 1 ? `${successfulPayments.length} תשלומים נשמרו בהצלחה` : 'התשלום נשמר בהצלחה',
          savedSummary(totalAmount, successfulPayments.map((p) => p.month))
        );

        // Store payment data for WhatsApp sharing
        setCompletedPaymentData({
          paymentDetails: successfulPayments.map(p => ({
            id: p.paymentId || p.response?.paymentId,
            paymentId: p.paymentId || p.response?.paymentId,
            Id: p.paymentId || p.response?.paymentId,
            PaymentId: p.paymentId || p.response?.paymentId,
            month: p.month,
            year: paymentYear,
            amount: monthlyAmount,
            tenantName: selectedTenant?.fullName,
            TenantName: selectedTenant?.fullName,
            paymentMethod: p.paymentMethod || getPaymentMethodName(monthMethodId(String(p.month).padStart(2, '0'))),
            PaymentMethod: p.paymentMethod || getPaymentMethodName(monthMethodId(String(p.month).padStart(2, '0')))
          })),
          months: successfulPayments.map(p => p.month), // Use actual paid months, not selectedMonths
          year: paymentYear,  // Add year at the top level
          tenantName: selectedTenant?.fullName,
          tenantId: tenantId,
          apartmentNumber: apartmentNumber,
          buildingNumber: buildingNumber,
          paymentMethod: monthMethodId(newMonthsToPayFor[0]),
          additionalDetails: additionalPaymentDetails,
          checkNumber: hasCheckMonth ? checks.map((c) => c.checkNumber).filter(Boolean).join(', ') : "",
          email: email,
          totalAmount: totalAmount,
          monthlyAmount: monthlyAmount
        });

        // The button shows "saved" for a moment, then the success screen
        setTimeout(() => {
          setJustSaved(false);
          setIsPaymentComplete(true);
        }, 1200);

      } else if (successfulPayments.length > 0 && failedPayments.length > 0) {
        // Partial success
        const successMonthNames = successfulPayments.map(p =>
          months.find(m => m.value === String(p.month).padStart(2, '0'))?.label
        ).join(', ');

        const failedMonthNames = failedPayments.map(p =>
          months.find(m => m.value === String(p.month).padStart(2, '0'))?.label
        ).join(', ');

        toast.error('תשלומים הושלמו חלקית',
          `הצליחו (${successfulPayments.length}): ${successMonthNames}\n\n` +
          `לא נשמרו (${failedPayments.length}): ${failedMonthNames} - ${failedPayments[0].error}\n\n` +
          `סכום שחויב: ₪${(monthlyAmount * successfulPayments.length).toLocaleString()}`);

        // Refresh the payments: the saved months become "paid" in the open form, so they are not sent again
        await fetchPayments();

      } else {
        // All payments failed
        const errorMessages = failedPayments.map(p =>
          `${months.find(m => m.value === String(p.month).padStart(2, '0'))?.label}: ${p.error}`
        ).join('\n');

        toast.error('כל התשלומים נכשלו', errorMessages);
      }

    } catch (error) {
      setIsProcessing(false);
      toast.error('שגיאה כללית בביצוע התשלומים', error.message);
    }
  };

  // A click marks the month with the active method; again with the same method unmarks it, with another one replaces it
  const handleMonthPaint = (monthValue) => {
    if (alreadyPaidMonths.includes(monthValue)) return;
    if (selectedMonths.includes(monthValue) && monthMethodId(monthValue) === paymentMethod) {
      setSelectedMonths((prev) => prev.filter((m) => m !== monthValue));
      return;
    }
    setMonthMethodIds((prev) => ({ ...prev, [monthValue]: paymentMethod }));
    setSelectedMonths((prev) => (prev.includes(monthValue) ? prev : [...prev, monthValue].sort()));
  };

  // The months that are neither paid nor marked get the active method; months already marked keep theirs
  const freeMonths = months.map((m) => m.value).filter((m) => !alreadyPaidMonths.includes(m) && !selectedMonths.includes(m));
  const handleSelectAllMonths = () => {
    setMonthMethodIds((prev) => ({ ...prev, ...Object.fromEntries(freeMonths.map((m) => [m, paymentMethod])) }));
    setSelectedMonths((prev) => [...prev, ...freeMonths].sort());
  };
  const handlePaymentYearChange = (year) => {
    if (currentView === "form" && year !== paymentYear && getNewlySelectedMonths().length > 0) {
      toast.info('בחירת החודשים אופסה', 'כל תשלום נשמר לשנה אחת. את החודשים בשנה החדשה יש לסמן מחדש.');
    }
    setPaymentYear(year);
  };
  const handleClearMonths = () => {
    setSelectedMonths(alreadyPaidMonths);
    setMonthMethodIds({});
  };

  const getSelectedMonthNames = () => {
    return selectedMonths
      .map(value => months.find(month => month.value === value)?.label)
      .filter(Boolean)
      .join(', ');
  };

  // The saved payments of a paid month in the open form
  const paymentMonthOf = (p) => new Date(p.date || p.Date).getMonth() + 1;
  const formTenantEmail = () => selectedTenant?.email || originalPaymentData?.tenantEmail || originalPaymentData?.TenantEmail || null;
  const paidPaymentsOf = (monthValues) => {
    const wanted = new Set(monthValues.map(Number));
    const group = findPaymentGroup(formTenantEmail(), apartmentNumber, paymentYear);
    return (group?.paymentDetails || []).filter((p) => wanted.has(paymentMonthOf(p)));
  };
  // One request per payment; the rest go on when one fails. Resolves to the payments that were saved.
  const runOnPaid = async (targets, action, doneTitle, failTitle) => {
    setPaidBusy(true);
    const failed = [];
    let reason = '';
    for (const payment of targets) {
      try {
        await action(payment);
      } catch (error) {
        failed.push(payment);
        reason = reason || error.message;
      }
    }
    await fetchPayments();
    window.dispatchEvent(new Event('buildingAlertsChanged'));
    setPaidBusy(false);
    const names = (list) => list.map((p) => months[paymentMonthOf(p) - 1]?.label).join(', ');
    if (failed.length > 0) toast.error(failTitle, `לא נשמרו: ${names(failed)}${reason ? ` – ${reason}` : ''}`);
    else toast.success(doneTitle, names(targets));
    return targets.filter((p) => !failed.includes(p));
  };

  // check = { checkNumber, dueDate }: the check that pays the months moved to "צ'ק"
  const handleChangePaidMethod = async (monthValues, methodId, check) => {
    const name = getPaymentMethodName(methodId);
    const methodOf = (p) => p.paymentMethod || p.PaymentMethod;
    const batchOf = (p) => p.referenceNumber || p.ReferenceNumber || `id-${paymentIdOf(p)}`;
    const amountOf = (p) => parseFloat(p.amount ?? p.Amount) || 0;
    const emailOf = (p) => p.tenantEmail || p.TenantEmail || '';
    const targets = paidPaymentsOf(monthValues).filter((p) => methodOf(p) !== name);
    if (targets.length === 0) {
      toast.info('אין מה לשנות', `החודשים שסומנו כבר רשומים ב${name}`);
      return false;
    }
    // The checks of each batch after the change: those it has, and the new check for the months that move to it
    const ids = new Set(targets.map(paymentIdOf));
    const checksAfter = (batch) => {
      const checkRow = payments.find((p) => batchOf(p) === batch && methodOf(p) === CHECK_METHOD &&
        String(p.apartmentNumber || p.ApartmentNumber) === String(apartmentNumber));
      const stored = checkRow ? checksOf(checkRow) : [];
      const kept = stored.length > 0
        ? stored.map((c) => ({ PaymentCheckId: checkIdOf(c), CheckNumber: c.checkNumber ?? c.CheckNumber, Amount: c.amount ?? c.Amount, DueDate: c.dueDate ?? c.DueDate, Status: c.status ?? c.Status }))
        : checkRow
          ? [{ CheckNumber: checkRow.checkNumber || checkRow.CheckNumber || '', Amount: amountOf(checkRow), DueDate: checkRow.date || checkRow.Date, Status: checkRow.checkStatus || checkRow.CheckStatus || 'pending' }]
          : [];
      const amount = targets.filter((p) => batchOf(p) === batch).reduce((sum, p) => sum + amountOf(p), 0);
      return [...kept, { CheckNumber: check.checkNumber.trim(), Amount: amount, DueDate: `${check.dueDate}T12:00:00`, Status: 'pending' }];
    };
    const leavesCheck = targets.some((p) => methodOf(p) === CHECK_METHOD &&
      payments.some((o) => batchOf(o) === batchOf(p) && methodOf(o) === CHECK_METHOD && !ids.has(paymentIdOf(o))));
    const confirmed = await confirmAction({
      tone: 'primary',
      icon: 'edit_calendar',
      title: `שינוי אמצעי התשלום ל${name}`,
      message: [
        targets.length === 1 ? 'תשלום אחד ישתנה.' : `${targets.length} תשלומים ישתנו.`,
        targets.some(emailOf) ? 'הדייר יקבל במייל אישור מעודכן לכל תשלום.' : '',
        leavesCheck ? 'הצ׳ק הרשום נשאר עבור שאר החודשים שלו, ויש לעדכן את סכומו בעריכת התשלום.' : '',
      ].filter(Boolean).join(' '),
      confirmLabel: 'שנה אמצעי תשלום',
    });
    if (!confirmed) return false;

    const activeBuildingId = JSON.parse(authStorage.getItem('user') || '{}')?.buildingId;
    const checksByBatch = methodId === 'check' ? Object.fromEntries(targets.map((p) => [batchOf(p), checksAfter(batchOf(p))])) : {};
    const saved = await runOnPaid(targets, async (p) => {
      const month = paymentMonthOf(p);
      const response = await UpdatePaymentVaad({
        PaymentId: paymentIdOf(p),
        BuildingId: activeBuildingId,
        ApartmentNumber: String(apartmentNumber),
        BuildingNumber: String(buildingNumber ?? ''),
        Date: new Date(`${paymentYear}-${String(month).padStart(2, '0')}-01T12:00:00`).toISOString(),
        Amount: amountOf(p),
        PaymentMethod: name,
        PaymentType: p.paymentType || p.PaymentType || 'ועד בית',
        AdditionalDetails: p.additionalDetails || p.AdditionalDetails || '',
        CheckNumber: methodId === 'check' ? check.checkNumber.trim() : null,
        CheckStatus: null,
        Checks: methodId === 'check' ? checksByBatch[batchOf(p)] : null,
        TenantEmail: emailOf(p),
        CardLastFour: null,
        PaymentMonth: month,
        PaymentYear: toInt(paymentYear),
      });
      if (!response?.success) throw new Error('התשלום לא עודכן');
    }, `אמצעי התשלום שונה ל${name}`, 'חלק מהתשלומים לא עודכנו');
    // The payment open for editing follows the change, so saving the form does not bring the old values back
    if (currentView === 'edit') {
      if (saved.some((p) => paymentIdOf(p) === editingPaymentId)) setPaymentMethod(methodId);
      const batch = batchOf(originalPaymentData);
      if (checksByBatch[batch] && saved.some((p) => batchOf(p) === batch)) setChecks(checkRowsFrom(checksByBatch[batch]));
    }
    return saved.length === targets.length;
  };

  const handleCancelPaid = async (monthValues) => {
    const targets = paidPaymentsOf(monthValues);
    if (targets.length === 0) return false;
    const total = targets.reduce((sum, p) => sum + (parseFloat(p.amount ?? p.Amount) || 0), 0);
    const names = monthValues.map((m) => months.find((x) => x.value === m)?.label).join(', ');
    const confirmed = await confirmAction({
      title: 'ביטול תשלומים',
      message: `${targets.length === 1 ? 'תשלום אחד יימחק' : `${targets.length} תשלומים יימחקו`} (${names} ${paymentYear}), בסך ${ils(total)}. אי אפשר לשחזר תשלום שנמחק.`,
      confirmLabel: 'בטל תשלומים',
      cancelLabel: 'חזרה',
    });
    if (!confirmed) return false;
    const saved = await runOnPaid(targets, (p) => deletePaymentVaad(paymentIdOf(p)), 'התשלומים בוטלו', 'חלק מהתשלומים לא בוטלו');
    // The payment open for editing no longer exists
    if (currentView === 'edit' && saved.some((p) => paymentIdOf(p) === editingPaymentId)) handleCancelEdit();
    return saved.length === targets.length;
  };

  // Handle editing a specific month's payment
  const handleEditMonthPayment = async (monthValue) => {
    try {
      // Find the payment for this specific month
      const payment = getPaymentForMonth(monthValue);
      
      if (!payment) {
        toast.error('לא נמצא תשלום עבור חודש זה');
        return;
      }

      // Set the form with this payment's data
      setEditingPaymentId(payment.id || payment.paymentId || payment.PaymentId);
      setOriginalPaymentData(payment);
      
      // Set form fields
      setSelectedMonths([monthValue]); // Set the specific month being edited
      setPaymentYear(payment.paymentYear || paymentYear);
      setAmount(payment.amount || payment.Amount || 0);
      
      // Switch to edit view
      setCurrentView("edit");
      
    } catch (error) {
      console.error('Error editing payment:', error);
      toast.error('שגיאה בעריכת התשלום', error?.message);
    }
  };

  // Handle deleting a specific month's payment
  const handleDeleteMonthPayment = async (monthValue) => {
    try {
      const payment = getPaymentForMonth(monthValue);
      
      if (!payment) {
        toast.error('לא נמצא תשלום למחיקה');
        return;
      }

      const paymentId = payment.id || payment.paymentId || payment.PaymentId || payment.paymentID;
      
      if (!paymentId) {
        toast.error('לא נמצא מזהה תשלום למחיקה');
        return;
      }

      const { authenticatedFetchWithRefresh } = await import('../../utils/enhancedTokenManager');
      const response = await authenticatedFetchWithRefresh(`${process.env.REACT_APP_API_URL}/api/Payment/DeleteVaadPayment`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ PaymentId: paymentId })
      });

      if (response.ok) {
        const result = await response.json();
        toast.success('התשלום נמחק בהצלחה');

        await fetchPayments();

        setAlreadyPaidMonths(prev => prev.filter(month => month !== monthValue));
        setSelectedMonths(prev => prev.filter(month => month !== monthValue));

      } else {
        const errorData = await response.json();
        throw new Error(errorData.message || 'שגיאה במחיקת התשלום');
      }

    } catch (error) {
      toast.error('שגיאה במחיקת התשלום', error.message);
    }
  };

  // Helper function to find payment for specific month
  const getPaymentForMonth = (monthValue) => {
    const matchingGroup = groupedPayments.find(group => {
      const apartmentMatch = group.apartmentNumber && apartmentNumber &&
        group.apartmentNumber.toString() === apartmentNumber.toString();
      const yearMatch = group.year && paymentYear &&
        group.year.toString() === paymentYear.toString();

      if (!apartmentMatch || !yearMatch) return false;
      return group.months && group.months.includes(monthValue);
    });

    if (!matchingGroup) return null;
    if (!matchingGroup.paymentDetails || matchingGroup.paymentDetails.length === 0) return null;

    const monthNumber = parseInt(monthValue);
    const payment = matchingGroup.paymentDetails.find(payment => {
      const paymentDate = new Date(payment.date || payment.Date);
      const paymentMonth = paymentDate.getMonth() + 1;
      return paymentMonth === monthNumber;
    });

    return payment;
  };

  // Event listeners
  useEffect(() => {
    const handleBuildingChange = () => {
      setResidents(null); // of the previous building
      if (currentView === "list") {
        fetchPayments();
      }
      if (currentView === "form" || currentView === "edit") {
        fetchUsers();
        fetchVaadMonthlyData();
      }
    };

    window.addEventListener('buildingChanged', handleBuildingChange);
    window.addEventListener('userDataChanged', handleBuildingChange);

    return () => {
      window.removeEventListener('buildingChanged', handleBuildingChange);
      window.removeEventListener('userDataChanged', handleBuildingChange);
    };
  }, [currentView]);

  useEffect(() => {
    if (currentView === "list") {
      fetchPayments();
    }
    if (currentView === "form" || currentView === "edit") {
      fetchUsers();
      fetchVaadMonthlyData();
    }
  }, [currentView]);

  // Initialize on component mount (handles page refresh)
  useEffect(() => {
    // Always fetch payments on mount to populate groupedPayments
    fetchPayments();

    // If we're on the form view, also fetch users and vaad data
    if (currentView === "form" || currentView === "edit") {
      fetchUsers();
      fetchVaadMonthlyData();
    }
  }, []); // Empty dependency array - runs only on mount

  // Fetch VaadMonthly data
  const fetchVaadMonthlyData = async () => {
    try {
      setIsLoadingVaadMonthly(true);
      setVaadMonthlyError("");

      const userData = JSON.parse(authStorage.getItem('user'));
      const currentBuildingId = userData?.buildingId;

      if (!currentBuildingId) {
        setVaadMonthlyError("לא נמצא מזהה בניין");
        return;
      }

      const response = await getListVaadMonthlyByBuildingId(currentBuildingId);


      const vaadMonthlyMap = {};

      if (response && response.userData) {

        response.userData.forEach(userDataItem => {

          const possibleUserIds = [
            userDataItem.userID,
            userDataItem.userId,
            userDataItem.UserID,
            userDataItem.userid,
            userDataItem.id,
            userDataItem.Id,
            userDataItem.ID
          ];

          const userId = possibleUserIds.find(id => id !== undefined && id !== null);
          const vaadAmount = userDataItem.vaadMonthly || userDataItem.VaadMonthly || 0;
          const email = userDataItem.email || userDataItem.Email;


          if (userId) {
            vaadMonthlyMap[userId] = vaadAmount;
          }

          if (email) {
            vaadMonthlyMap[email.toLowerCase()] = vaadAmount;
          }

          const fullName = userDataItem.fullName || userDataItem.FullName;
          if (fullName) {
            vaadMonthlyMap[fullName.toLowerCase()] = vaadAmount;
          }
        });
      }

      setVaadMonthlyData(vaadMonthlyMap);
    } catch (error) {
      setVaadMonthlyError("שגיאה בטעינת נתוני תשלום חודשי");
      setVaadMonthlyData({});
    } finally {
      setIsLoadingVaadMonthly(false);
    }
  };

  // Auto-update email when tenant is selected
  useEffect(() => {
    if (selectedTenant && selectedTenant.email && (currentView === "form" || currentView === "edit")) {
      setEmail(selectedTenant.email);
    }
  }, [selectedTenant, currentView]);

  // Handle tenant selection after users are loaded during edit
  useEffect(() => {
    if (currentView === "edit" && users.length > 0 && originalPaymentData && !selectedTenant) {
      findAndSelectTenant(originalPaymentData);
    }
  }, [users, currentView, originalPaymentData, selectedTenant]);
  

  // Update grouped payments when payments change
  useEffect(() => {
    if (payments.length > 0) {
      const grouped = groupPaymentsByApartmentAndYear(payments);
      setGroupedPayments(grouped);
    } else {
      setGroupedPayments([]);
    }
  }, [payments]);

  // Close export dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (isExportDropdownOpen && exportDropdownRef.current && !exportDropdownRef.current.contains(event.target)) {
        setIsExportDropdownOpen(false);
      }
      if (isMobileDropdownOpen && mobileDropdownRef.current && !mobileDropdownRef.current.contains(event.target)) {
        setIsMobileDropdownOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isExportDropdownOpen, isMobileDropdownOpen]);

  // Fetch payments from backend
  const fetchPayments = async () => {
    try {
      setIsLoadingPayments(true);
      setPaymentsError("");

      const userData = JSON.parse(authStorage.getItem('user'));
      const buildingId = userData?.buildingId;
      setBuildingId(buildingId);
      if (!buildingId) {
        setPaymentsError("לא נמצא מזהה בניין");
        return;
      }

      const response = await getListPaymentsByBuildingId(buildingId);

      // One-time payments have their own screen (Pages/OneTimePayments)
      setPayments((response || []).filter((p) => !(p.paymentType || p.PaymentType || '').includes('חד פעמי')));
    } catch (error) {
      setPaymentsError("שגיאה בטעינת רשימת התשלומים");
      setPayments([]);
    } finally {
      setIsLoadingPayments(false);
    }
  };

  const fetchUsers = async () => {
    try {
      setIsLoadingUsers(true);
      setUsersError("");

      const userData = JSON.parse(authStorage.getItem('user'));
      const currentBuildingId = userData?.buildingId;

      if (!currentBuildingId) {
        setUsersError("לא נמצא מזהה בניין");
        return;
      }

      const response = await getListUsers(currentBuildingId);

      // Filter to show only tenants (IsTenant = "כן")
      const tenants = response.filter(user =>
        user.IsTenant === "כן" || user.isTenant === "כן" ||
        user.IsTenant === true || user.isTenant === true
      );
      setUsers(tenants);
    } catch (error) {
      setUsersError("שגיאה בטעינת רשימת הדיירים");
      setUsers([]);
    } finally {
      setIsLoadingUsers(false);
    }
  };

  const handleViewDetails = (groupedPayment) => {
    setSelectedPaymentForView(groupedPayment);
    setViewModalVisible(true);
  };

  // "סמן כנפרע" / "סמן כלא נפרע" for one check payment (details dialog)
  const handlePaymentCheckStatus = async (payment, status) => {
    if (payment?.check) {
      const checkId = checkIdOf(payment.check);
      setUpdatingCheckId(`check-${checkId}`);
      try {
        await updatePaymentCheck(checkId, status);
        // The check is on every row of its batch; a row is "pending" while any of its checks is
        setPayments((prev) => prev.map((p) => {
          const rowChecks = checksOf(p);
          if (!rowChecks.some((c) => checkIdOf(c) === checkId)) return p;
          const nextChecks = rowChecks.map((c) => (checkIdOf(c) === checkId ? { ...c, status, Status: status } : c));
          const rowStatus = nextChecks.every((c) => (c.status ?? c.Status) === 'cleared') ? 'cleared' : 'pending';
          return { ...p, checks: nextChecks, Checks: nextChecks, checkStatus: rowStatus, CheckStatus: rowStatus };
        }));
        toast.success(status === "cleared" ? "הצ׳ק סומן כנפרע" : "הצ׳ק סומן כלא נפרע");
      } catch (error) {
        toast.error("עדכון סטטוס הצ׳ק נכשל", error.message);
      } finally {
        setUpdatingCheckId(null);
      }
      return;
    }
    const id = paymentIdOf(payment);
    if (!id) return;
    setUpdatingCheckId(id);
    try {
      await updatePaymentCheckStatus(id, status);
      setPayments((prev) => prev.map((p) => (paymentIdOf(p) === id ? { ...p, checkStatus: status, CheckStatus: status } : p)));
      toast.success(status === "cleared" ? "הצ׳ק סומן כנפרע" : "הצ׳ק סומן כלא נפרע");
    } catch (error) {
      toast.error("עדכון סטטוס הצ׳ק נכשל", error.message);
    } finally {
      setUpdatingCheckId(null);
    }
  };

  const handleCloseViewModal = () => {
    setViewModalVisible(false);
    setSelectedPaymentForView(null);
  };

  // Updated handleEditPayment to handle new payment methods
  const handleEditPayment = async (groupedPayment) => {
    const latestPayment = groupedPayment.paymentDetails
      .sort((a, b) => new Date(b.date || b.Date) - new Date(a.date || a.Date))[0];


    const PaymentId = latestPayment.id || latestPayment.paymentId || latestPayment.Id || latestPayment.PaymentId || latestPayment.paymentID;

    if (!PaymentId) {
      toast.error('לא נמצא מזהה תשלום');
      return;
    }

    setEditingPaymentId(PaymentId);
    // Store both latestPayment and groupedPayment info for later use
    setOriginalPaymentData({
      ...latestPayment,
      groupTenantEmail: groupedPayment.tenantEmail || groupedPayment.TenantEmail,
      groupTenantEmails: groupedPayment.tenantEmails
    });
    setSelectedTenant(null);

    setTenantId("");
    setApartmentNumber(latestPayment.apartmentNumber || latestPayment.ApartmentNumber || groupedPayment.apartmentNumber || "");
    setBuildingNumber(latestPayment.buildingNumber || latestPayment.BuildingNumber || groupedPayment.buildingNumber || "");
    setAmount((latestPayment.amount || latestPayment.Amount)?.toString() || "");

    // Get email from payment, group, or tenantEmails array
    const paymentEmail = latestPayment.tenantEmail || latestPayment.TenantEmail || latestPayment.userEmail || latestPayment.UserEmail;
    const groupEmail = groupedPayment.tenantEmail || groupedPayment.TenantEmail;
    const firstTenantEmail = groupedPayment.tenantEmails?.length > 0 ? groupedPayment.tenantEmails[0] : null;
    setEmail(paymentEmail || groupEmail || firstTenantEmail || "");

    setAdditionalPaymentDetails(latestPayment.additionalDetails || latestPayment.AdditionalDetails || "");
    setMonthMethodIds({});
    // The checks of the payment's batch (rows paid by check before the multi-check form have one, from the row itself)
    const storedChecks = checksOf(latestPayment);
    setChecks(storedChecks.length > 0
      ? checkRowsFrom(storedChecks)
      : (latestPayment.paymentMethod || latestPayment.PaymentMethod) === CHECK_METHOD
        ? [newCheckRow({
            checkNumber: latestPayment.checkNumber || latestPayment.CheckNumber || '',
            amount: String(latestPayment.amount ?? latestPayment.Amount ?? ''),
            dueDate: isoDay(latestPayment.date || latestPayment.Date),
            status: (latestPayment.checkStatus || latestPayment.CheckStatus) === 'cleared' ? 'cleared' : 'pending',
          })]
        : []);

    // Updated payment method mapping
    const method = latestPayment.paymentMethod || latestPayment.PaymentMethod;
    setPaymentMethod(paymentMethodIdOf(method));

    const paymentDate = latestPayment.date || latestPayment.Date;
    if (paymentDate) {
      const date = new Date(paymentDate);
      const allMonthsInGroup = groupedPayment.months.map(month =>
        String(month).padStart(2, '0')
      );
      setSelectedMonths(allMonthsInGroup);
      // Set alreadyPaidMonths so we can detect newly selected months when updating
      setAlreadyPaidMonths(allMonthsInGroup);
      setPaymentYear(date.getFullYear().toString());
    }

    setCurrentView("edit");
  };

  const findAndSelectTenant = (payment) => {

    const paymentTenantEmail = payment.tenantEmail || payment.TenantEmail || payment.userEmail || payment.UserEmail;
    const paymentApartmentNumber = payment.apartmentNumber || payment.ApartmentNumber;
    const paymentTenantName = payment.tenantName || payment.TenantName;

    const matchingTenant = users.find(user => {
      const emailMatch = user.email && paymentTenantEmail &&
        user.email.toLowerCase() === paymentTenantEmail.toLowerCase();
      const apartmentMatch = user.apartmentNumber && paymentApartmentNumber &&
        user.apartmentNumber.toString() === paymentApartmentNumber.toString();
      const nameMatch = user.fullName && paymentTenantName &&
        user.fullName.toLowerCase() === paymentTenantName.toLowerCase();

      return emailMatch || (apartmentMatch && nameMatch) || nameMatch;
    });


    if (matchingTenant) {
      setSelectedTenant(matchingTenant);

      if (vaadMonthlyData[matchingTenant.userId] && !amount) {
        const vaadAmount = vaadMonthlyData[matchingTenant.userId];
        setAmount(vaadAmount.toString());
      }

    } else {
      setEmail(paymentTenantEmail || "");
    }
  };

  const handleCancelEdit = () => {
    resetFormFields();
    setEditingPaymentId(null);
    setOriginalPaymentData(null);
    setCurrentView("list");
  };

  // UPDATED: handleUpdatePayment for single month updates
  const handleUpdatePayment = async () => {
    if (paymentMethod === "check") {
      const error = checksError(checks);
      if (error) {
        toast.error('פרטי הצ׳קים חסרים', error);
        return;
      }
    }
    setIsProcessing(true);

    try {
      const userData = JSON.parse(authStorage.getItem('user'));
      const buildingId = userData?.buildingId;

      const formError = paymentFormError(buildingId);
      if (formError) {
        toast.error('יש לתקן את פרטי התשלום', formError);
        setIsProcessing(false);
        return;
      }

      // Get email from multiple sources - current email, original payment, or group (optional)
      const tenantEmail = email ||
        originalPaymentData?.tenantEmail ||
        originalPaymentData?.TenantEmail ||
        originalPaymentData?.userEmail ||
        originalPaymentData?.UserEmail ||
        originalPaymentData?.groupTenantEmail ||
        (originalPaymentData?.groupTenantEmails?.length > 0 ? originalPaymentData.groupTenantEmails[0] : null) ||
        "";

      // Get the month from the original payment being edited
      const originalMonth = originalPaymentData?.paymentMonth || originalPaymentData?.PaymentMonth;
      const selectedMonth = originalMonth ? parseInt(originalMonth) : (selectedMonths.length > 0 ? parseInt(selectedMonths[0]) : 1);

      const updatedPaymentData = {
        PaymentId: editingPaymentId,
        BuildingId: buildingId,
        ApartmentNumber: String(apartmentNumber),
        BuildingNumber: String(buildingNumber ?? ''),
        Date: new Date(`${paymentYear}-${String(selectedMonth).padStart(2, '0')}-01T12:00:00`).toISOString(),
        Amount: toNumber(amount),
        PaymentMethod: getPaymentMethodName(paymentMethod),
        PaymentType: "ועד בית",
        AdditionalDetails: additionalPaymentDetails,
        CheckNumber: paymentMethod === "check" ? checks.map((c) => String(c.checkNumber || '').trim()).filter(Boolean).join(', ') : null,
        CheckStatus: null,
        Checks: paymentMethod === "check" ? checksPayload() : null,
        TenantEmail: tenantEmail,
        CardLastFour: null,
        PaymentMonth: selectedMonth,
        PaymentYear: toInt(paymentYear)
      };

      const response = await UpdatePaymentVaad(updatedPaymentData);

      if (response.success) {
        await fetchPayments();
        window.dispatchEvent(new Event('buildingAlertsChanged'));
        setIsProcessing(false);
        setJustSaved(true);
        const emailSavedMessage = response.emailSaved ? 'הקבלה עודכנה ונשמרה במערכת' : 'הקבלה עודכנה';
        toast.success('התשלום עודכן בהצלחה', `${savedSummary(toNumber(amount), [selectedMonth])}\n${emailSavedMessage}`);

        setTimeout(() => {
          setJustSaved(false);
          resetFormFields();
          setEditingPaymentId(null);
          setOriginalPaymentData(null);
          setCurrentView("list");
        }, 1000);
      } else {
        throw new Error('התשלום לא עודכן. אנא נסה שוב.');
      }

    } catch (error) {
      setIsProcessing(false);
      toast.error('שגיאה בעדכון התשלום', error.message);
    }
  };

  // Updated resetFormFields - removed credit card fields
  const resetFormFields = () => {
    setSelectedTenant(null);
    setTenantId("");
    setApartmentNumber("");
    setBuildingNumber("");
    setAmount("");
    setEmail("");
    setAdditionalPaymentDetails("");
    setSelectedMonths([]);
    setAlreadyPaidMonths([]);
    setPaymentYear(new Date().getFullYear().toString());
    setPaymentMethod("check");
    setMonthMethodIds({});
    setChecks([]);
    setVaadMonthlyError("");
  };

  // Handler for creating a new payment
  const openNewPaymentForm = () => {
    resetFormFields();
    setCurrentView("form");
  };

  // First vaad payment of the building: the monthly fee per apartment (building default) must be set first.
  // Sends the vaad once to גבייה ותשלומים → גבייה חודשית; after saving there it comes back here with the form open.
  // If the settings cannot be read, the form opens as usual (never blocks payments on a network error).
  const handleNewPayment = async () => {
    const id = buildingId || getBuildingId();
    if (id) {
      let settings = null;
      try { settings = await getBillingSettings(id); } catch { settings = null; }
      if (settings && !(settings.defaultVaadMonthly > 0)) {
        toast.info('לפני תשלום ועד בית ראשון', 'יש להגדיר סכום חודשי לדירה (ברירת מחדל) בהגדרות הגבייה');
        navigate('/app/settings', {
          state: { activeTab: 'billing', requireDefaultVaadMonthly: true, returnTo: location.pathname },
        });
        return;
      }
    }
    openNewPaymentForm();
  };

  // Back from the billing settings after the monthly fee was set: open the new payment form
  useEffect(() => {
    if (location.state?.openNewPayment) {
      window.history.replaceState({}, document.title);
      openNewPaymentForm();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.key]);

  // A row without payments has no details to show: open the payment form for its apartment
  const handleOpenGroup = (group) => {
    if (group.paymentDetails.length > 0) { handleViewDetails(group); return; }
    setFormApartment(String(group.apartmentNumber));
    handleNewPayment();
  };
  // Phone card: "הוסף תשלום" for the apartment and the year of the card
  const handleAddToGroup = async (group) => {
    setFormApartment(String(group.apartmentNumber).trim());
    await handleNewPayment();
    setPaymentYear(String(group.year));
  };
  useEffect(() => {
    if (!formApartment || currentView !== "form" || users.length === 0 || isLoadingUsers || isLoadingVaadMonthly) return;
    const tenant = users.find((u) => String(u.apartmentNumber ?? '').trim() === formApartment);
    if (tenant) handleTenantSelection(tenant);
    setFormApartment("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formApartment, currentView, users, isLoadingUsers, isLoadingVaadMonthly]);

  // Filter grouped payments based on search term and apartment filter
  const unpaidGroups = showUnpaidOnly || isPhone ? unpaidThisMonth(groupedPayments, residents) : [];
  // Phones: also the apartments that paid nothing this year, so the list of the year is all the apartments (also in January)
  const allGroups = isPhone
    ? [...groupedPayments, ...withoutPayments(groupedPayments, residents, thisYear)].sort((a, b) => byApartment(a, b) || b.year - a.year)
    : groupedPayments;
  const listedGroups = showUnpaidOnly ? unpaidGroups : showPendingChecksOnly ? groupedPayments : allGroups;
  const searchedGroupedPayments = listedGroups
    .map(group => {
      // "צ׳קים שלא נפרעו": only the payments made by a check that was not cleared yet
      const filteredPayments = (group.paymentDetails || []).filter((payment) => !showPendingChecksOnly || isPendingCheck(payment));

      // If no payments match the filter, return null to filter it out later (the other lists also have apartments without any)
      if (filteredPayments.length === 0 && showPendingChecksOnly) {
        return null;
      }

      // Recalculate group totals based on filtered payments
      const totalAmount = filteredPayments.reduce((sum, p) => sum + (p.amount || p.Amount || 0), 0);
      const months = new Set(filteredPayments.map(p => new Date(p.date || p.Date).getMonth() + 1));
      const paymentMethods = new Set(filteredPayments.map(p => p.paymentMethod || p.PaymentMethod));

      return {
        ...group,
        paymentDetails: filteredPayments,
        yearPayments: group.paymentDetails || [], // not filtered: the 12 months of the phone card
        pendingChecks: filteredPayments.filter(isPendingCheck).length,
        totalAmount,
        months: Array.from(months).sort((a, b) => a - b),
        paymentMethods: Array.from(paymentMethods)
      };
    })
    .filter(group => {
      if (!group) return false;

      // Year filter (chips above the table)
      if (yearFilter !== 'all' && String(group.year) !== yearFilter) return false;

      // Search term filter
      const matchesSearch = !searchTerm || (() => {
        const searchLower = searchTerm.toLowerCase();
        return (
          group.tenantName?.toLowerCase().includes(searchLower) ||
          group.apartmentNumber?.toString().includes(searchTerm) ||
          group.totalAmount?.toString().includes(searchTerm) ||
          group.paymentMethods.some(method => method.toLowerCase().includes(searchLower)) ||
          group.year?.toString().includes(searchTerm)
        );
      })();

      // Apartment filter
      const matchesApartment = !selectedApartmentFilter ||
        group.apartmentNumber?.toString() === selectedApartmentFilter;

      return matchesSearch && matchesApartment;
    });

  // "חיפוש בכל העמודות" drawer, on top of the search box and the filters
  const columnSearch = useColumnSearch(searchedGroupedPayments, [
    { key: 'year', label: 'שנה', value: (g) => g.year, type: 'chips' },
    { key: 'tenant', label: 'דייר', value: (g) => g.tenantName || g.tenantEmail },
    { key: 'apartment', label: 'דירה', value: (g) => g.apartmentNumber, exact: true },
    { key: 'months', label: 'חודשים ששולמו', value: (g) => g.months.map((m) => months[m - 1]?.label), type: 'chips', options: months.map((m) => m.label) },
    { key: 'amount', label: 'סה״כ סכום', value: (g) => [ils(g.totalAmount), g.totalAmount] },
    { key: 'method', label: 'אמצעי תשלום', value: (g) => [...g.paymentMethods.filter(Boolean), ...(g.pendingChecks > 0 ? ['צ׳ק שלא נפרע'] : [])], type: 'chips' },
    { key: 'email', label: 'אישור במייל', value: (g) => (g.emailsSent ? 'נשלח' : 'לא נשלח'), type: 'chips' },
  ]);
  const filteredGroupedPayments = columnSearch.rows;
  useEffect(() => { setCurrentPage(1); }, [columnSearch.key]);

  // Get unique apartment numbers for filter dropdown
  const getUniqueApartmentNumbers = () => {
    const apartmentNumbers = listedGroups.map(group => group.apartmentNumber?.toString()).filter(Boolean);
    return [...new Set(apartmentNumbers)].sort((a, b) => parseInt(a) - parseInt(b));
  };

  // Pagination calculations
  const totalPages = Math.ceil(filteredGroupedPayments.length / itemsPerPage);
  const indexOfLastPayment = currentPage * itemsPerPage;
  const indexOfFirstPayment = indexOfLastPayment - itemsPerPage;
  const currentGroupedPayments = filteredGroupedPayments.slice(indexOfFirstPayment, indexOfLastPayment);

  const paginate = (pageNumber) => {
    if (pageNumber > 0 && pageNumber <= totalPages) {
      setCurrentPage(pageNumber);
    }
  };

  const generatePageNumbers = () => {
    const pageNumbers = [];
    const maxVisiblePages = 5;

    if (totalPages <= maxVisiblePages) {
      for (let i = 1; i <= totalPages; i++) {
        pageNumbers.push(i);
      }
    } else {
      const halfVisible = Math.floor(maxVisiblePages / 2);
      let startPage = Math.max(1, currentPage - halfVisible);
      let endPage = Math.min(totalPages, startPage + maxVisiblePages - 1);

      if (endPage - startPage < maxVisiblePages - 1) {
        startPage = Math.max(1, endPage - maxVisiblePages + 1);
      }

      for (let i = startPage; i <= endPage; i++) {
        pageNumbers.push(i);
      }
    }

    return pageNumbers;
  };

  const formatDate = (dateString) => {
    if (!dateString) return "";
    const date = new Date(dateString);
    return date.toLocaleDateString('he-IL', {
      year: 'numeric',
      month: '2-digit'
    });
  };

  const getBuildingId = () => {
    const userData = JSON.parse(authStorage.getItem('user') || '{}');
    return userData?.buildingId || '';
  };

  const getNewlySelectedMonths = () => {
    // Ensure selectedMonths is always an array to prevent filter errors
    const monthsArray = Array.isArray(selectedMonths) ? selectedMonths : [];
    return monthsArray.filter(month => !alreadyPaidMonths.includes(month));
  };

  const getNewlySelectedMonthNames = () => {
    const newMonths = getNewlySelectedMonths();
    return newMonths
      .map(value => months.find(month => month.value === value)?.label)
      .filter(Boolean)
      .join(', ');
  };

  const formatAmount = (amount) => {
    return `₪${amount?.toLocaleString('he-IL') || '0'}`;
  };

  // String version for exports, API calls, etc.
  const formatMonthsString = (months) => {
    const monthsArray = Array.isArray(months) ? months : [];
    // Ensure months are padded with leading zeros
    return monthsArray.map(m => String(m).padStart(2, '0')).join(', ');
  };

  // JSX version for UI display in grid format
  const formatMonthsNumeric = (months, keyPrefix = 'default') => {
    // Return JSX element for grid layout (4 rows x 3 columns)
    const monthsArray = Array.isArray(months) ? months : [];

    if (monthsArray.length === 0) {
      return <span key={`empty-${keyPrefix}`}>-</span>;
    }

    // Create a unique identifier for this specific call
    const uniqueId = `${keyPrefix}-${Math.random().toString(36).substr(2, 9)}`;

    return (
      <div key={`grid-${uniqueId}`} className="grid grid-cols-6 gap-gutter-xs">
        {monthsArray.map((month, index) => (
          <span key={`month-${uniqueId}-${month}-${index}`} className="px-gutter-xs py-[2px] rounded border border-light-outline-variant bg-light-surface-container-low text-center font-mono text-mono-md tabular-nums text-light-on-surface">
            {month}
          </span>
        ))}
      </div>
    );
  };

  const handleTenantSelection = (tenant) => {

    setSelectedTenant(tenant);

    if (currentView !== "edit" || !apartmentNumber) {
      setApartmentNumber(tenant.apartmentNumber || "");
    }

    const paidMonths = calculateAlreadyPaidMonths(
      tenant.email,
      tenant.apartmentNumber || apartmentNumber,
      paymentYear
    );
    setAlreadyPaidMonths(paidMonths);

    setSelectedMonths(paidMonths);

    let vaadAmount = null;

    const possibleUserIds = [
      tenant.userID,
      tenant.userId,
      tenant.UserID,
      tenant.userid,
      tenant.id,
      tenant.Id,
      tenant.ID
    ];

    for (const userId of possibleUserIds) {
      if (userId && vaadMonthlyData[userId]) {
        vaadAmount = vaadMonthlyData[userId];
        break;
      }
    }

    if (!vaadAmount && tenant.email) {
      const emailKey = tenant.email.toLowerCase();
      if (vaadMonthlyData[emailKey]) {
        vaadAmount = vaadMonthlyData[emailKey];
      }
    }

    if (!vaadAmount && tenant.fullName) {
      const nameKey = tenant.fullName.toLowerCase();
      if (vaadMonthlyData[nameKey]) {
        vaadAmount = vaadMonthlyData[nameKey];
      }
    }

    if (vaadAmount && vaadAmount > 0) {
      setAmount(vaadAmount.toString());
    }
  };

  // Another resident or year starts with no marked months; a refresh of the payments keeps the marks
  const monthsOwnerRef = useRef("");
  useEffect(() => {
    const owner = apartmentNumber && paymentYear ? `${apartmentNumber}|${paymentYear}|${selectedTenant?.userID ?? selectedTenant?.userId ?? selectedTenant?.email ?? ''}` : "";
    const sameOwner = owner !== "" && monthsOwnerRef.current === owner;
    monthsOwnerRef.current = owner;
    if (apartmentNumber && paymentYear) {
      const tenantEmail = selectedTenant?.email || null;

      const paidMonths = calculateAlreadyPaidMonths(
        tenantEmail,
        apartmentNumber,
        paymentYear
      );

      setAlreadyPaidMonths(paidMonths);

      setSelectedMonths((prev) => sameOwner
        ? [...new Set([...paidMonths, ...prev.filter((m) => !alreadyPaidMonths.includes(m))])].sort()
        : paidMonths);
    } else {
      // Clear paid months if we don't have apartment or year
      setAlreadyPaidMonths([]);
    }
  }, [apartmentNumber, paymentYear, selectedTenant, groupedPayments]);

  // Additional useEffect to ensure alreadyPaidMonths are always included in selectedMonths
  useEffect(() => {
    if (alreadyPaidMonths.length > 0) {
      setSelectedMonths(prev => {
        const newlySelected = prev.filter(month => !alreadyPaidMonths.includes(month));
        const combined = [...new Set([...alreadyPaidMonths, ...newlySelected])].sort();
        return combined;
      });
    }
  }, [alreadyPaidMonths]);

  const resetForm = () => {
    setIsPaymentComplete(false);
    setCompletedPaymentData(null);
    resetFormFields();
    setCurrentView("list");
  };

  // Handle WhatsApp share for completed payment
  const handleCompletedPaymentWhatsApp = async () => {
    if (!completedPaymentData) {
      toast.error('אין נתוני תשלום זמינים לשיתוף');
      return;
    }

    try {
      // Create a grouped payment object similar to what handleWhatsAppShare expects
      const groupedPayment = {
        months: completedPaymentData.months,
        year: completedPaymentData.year,  // Add year here
        paymentDetails: completedPaymentData.paymentDetails,
        tenantName: completedPaymentData.tenantName,
        tenantId: completedPaymentData.tenantId,
        apartmentNumber: completedPaymentData.apartmentNumber,
        buildingNumber: completedPaymentData.buildingNumber,
        paymentMethod: completedPaymentData.paymentMethod,
        additionalDetails: completedPaymentData.additionalDetails,
        checkNumber: completedPaymentData.checkNumber,
        email: completedPaymentData.email,
        totalAmount: completedPaymentData.totalAmount,
        monthlyAmount: completedPaymentData.monthlyAmount
      };

      // Use the existing handleWhatsAppShare function
      await handleWhatsAppShare(groupedPayment);
    } catch (error) {
      console.error('Error sharing to WhatsApp:', error);
      toast.error('שגיאה בשיתוף ל-WhatsApp', error?.message);
    }
  };

  const generateYearOptions = () => {
    const currentYear = new Date().getFullYear();
    const years = [];
    for (let year = currentYear + 2; year >= currentYear - 4; year--) {
      years.push(year);
    }
    return years;
  };

  // UPDATED: Helper functions for button text and processing messages
  // "₪900 · ינואר, פברואר 2026" for the toast after saving
  const savedSummary = (total, monthNumbers) => {
    const names = monthNumbers.map((n) => months.find((m) => parseInt(m.value) === parseInt(n))?.label).filter(Boolean);
    return `${ilsExact(total)} · ${names.join(', ')} ${paymentYear}`;
  };

  const getProcessingMessage = () => {
    const newMonthsCount = getNewlySelectedMonths().length;
    if (newMonthsCount > 1) {
      return `שומר ${newMonthsCount} תשלומים...`;
    } else {
      return "שומר תשלום...";
    }
  };

  const getSubmitButtonText = () => {
    if (isProcessing) {
      return getProcessingMessage();
    }

    const newMonthsCount = getNewlySelectedMonths().length;
    const total = calculateTotalAmount();
    return (
      <>
        <span>{newMonthsCount > 1 ? "שלם עכשיו וקבל קבלות" : "שלם עכשיו וקבל קבלה"}</span>
        {total > 0 && <span dir="ltr" className="font-mono tabular-nums">({ilsExact(total)})</span>}
      </>
    );
  };

  // View Details Modal Component
  const ViewDetailsModal = () => {
    if (!viewModalVisible || !selectedPaymentForView) return null;

    // Use the current data (a check marked as cleared updates the list while the dialog is open)
    const byId = new Map(payments.map((p) => [paymentIdOf(p), p]));
    const group = {
      ...selectedPaymentForView,
      paymentDetails: (selectedPaymentForView.paymentDetails || []).map((p) => byId.get(paymentIdOf(p)) || p),
    };

    return (
      <PaymentDetailsModal
        group={group}
        onCheckStatus={handlePaymentCheckStatus}
        updatingCheckId={updatingCheckId}
        onClose={handleCloseViewModal}
        onEdit={() => {
          handleCloseViewModal();
          handleEditPayment(group);
        }}
        onViewReceipts={() => { // every payment has a receipt
          handleCloseViewModal();
          setReceiptsOf({ apartmentNumber: group.apartmentNumber, year: group.year });
        }}
        onWhatsApp={() => handleWhatsAppShare(group)}
      />
    );
  };

  // UPDATED: Payment success view to reflect multiple payments
  // ---- View model for the redesigned page (PaymentsView.jsx) ----
  const isFormOpen = !isPaymentComplete && (currentView === "form" || currentView === "edit");
  const isEditMode = currentView === "edit";

  const findMonthlyAmountFor = (tenant) => {
    if (!tenant) return null;
    const ids = [tenant.userID, tenant.userId, tenant.UserID, tenant.userid, tenant.id, tenant.Id, tenant.ID];
    for (const id of ids) {
      if (id && vaadMonthlyData[id]) return vaadMonthlyData[id];
    }
    if (tenant.email && vaadMonthlyData[tenant.email.toLowerCase()]) return vaadMonthlyData[tenant.email.toLowerCase()];
    if (tenant.fullName && vaadMonthlyData[tenant.fullName.toLowerCase()]) return vaadMonthlyData[tenant.fullName.toLowerCase()];
    return null;
  };
  const autoAmount = findMonthlyAmountFor(selectedTenant);

  const tenantKey = (user, index) => String(user.userId ?? user.userID ?? user.email ?? `idx-${index}`);
  const sortedUsers = [...users].sort((a, b) => (parseInt(a.apartmentNumber) || 0) - (parseInt(b.apartmentNumber) || 0));
  // Two-line rows (name / "דירה X • קומה Y"), searchable by name, apartment or floor.
  const tenantOptions = sortedUsers.map((user, index) => tenantOption(user, tenantKey(user, index)));
  const selectedTenantIndex = selectedTenant ? sortedUsers.indexOf(selectedTenant) : -1;
  const selectedTenantKey = selectedTenant
    ? tenantKey(selectedTenant, selectedTenantIndex >= 0 ? selectedTenantIndex : 0)
    : "";

  const newMonths = getNewlySelectedMonths();
  // Months being paid now and their methods (edit: the one record being edited)
  const formMonths = isEditMode ? [] : newMonths;
  const formMethodIds = isEditMode ? [paymentMethod] : formMonths.map(monthMethodId);
  const showChecks = isFormOpen && formMethodIds.includes("check");
  const distinctMethodIds = [...new Set(formMethodIds)];
  // Live totals per method, in the order of the method buttons
  const methodTotals = newPaymentMethods
    .map((m) => ({ ...m, count: isEditMode ? 0 : formMethodIds.filter((id) => id === m.id).length }))
    .filter((m) => m.count > 0);
  const methodMix = !isEditMode && distinctMethodIds.length > 1
    ? {
        label: `משולב (${distinctMethodIds.map((id) => methodShort(getPaymentMethodName(id))).join(' + ')})`,
        detail: distinctMethodIds
          .map((id) => `${formMethodIds.filter((x) => x === id).length} ${methodShort(getPaymentMethodName(id))}`)
          .join(' · '),
      }
    : null;
  const monthlyAmountValue = parseFloat(amount) || 0;
  // Edit: the other months of the same batch paid by check count toward the checks' expected total
  const editedBatch = originalPaymentData?.referenceNumber || originalPaymentData?.ReferenceNumber;
  const otherBatchCheckAmount = !isEditMode || !editedBatch ? 0 : payments
    .filter((p) => isCheckPayment(p) && paymentIdOf(p) !== editingPaymentId &&
      (p.referenceNumber || p.ReferenceNumber) === editedBatch &&
      String(p.apartmentNumber || p.ApartmentNumber) === String(apartmentNumber))
    .reduce((sum, p) => sum + (parseFloat(p.amount ?? p.Amount) || 0), 0);
  const checksExpectedTotal = isEditMode
    ? (paymentMethod === "check" ? monthlyAmountValue : 0) + otherBatchCheckAmount
    : formMethodIds.filter((id) => id === "check").length * monthlyAmountValue;
  // One check for all the check months, until the user changes its amount or adds another check
  useEffect(() => {
    if (!showChecks || isEditMode) return;
    const sum = checksExpectedTotal > 0 ? String(Math.round(checksExpectedTotal * 100) / 100) : '';
    setChecks((prev) => {
      if (prev.length === 0) return [newCheckRow({ amount: sum, autoAmount: sum })];
      const [first] = prev;
      return prev.length === 1 && first.amount === first.autoAmount && first.amount !== sum ? [{ ...first, amount: sum, autoAmount: sum }] : prev;
    });
  }, [showChecks, isEditMode, checksExpectedTotal]);
  const paidMonthValues = (read) => isFormOpen
    ? calculatePaidMonths(
        formTenantEmail(), apartmentNumber, paymentYear, read)
    : {};
  const paidMonthMethods = paidMonthValues((p) => p.paymentMethod || p.PaymentMethod);
  // "pending" / "cleared" for months paid by check
  const paidMonthChecks = paidMonthValues((p) => (isCheckPayment(p) ? checkStatusOf(p) : null));
  // Missing fields are marked in the form on submit (ui/fieldErrors), so the button stays clickable
  const submitDisabled = isProcessing || paidBusy || justSaved;

  const availableYears = [...new Set(groupedPayments.map((g) => g.year).filter(Boolean))]
    .sort((a, b) => b - a)
    .slice(0, 3);

  const resetToFirstPage = (fn) => (value) => {
    fn(value);
    setCurrentPage(1);
  };
  // The two filter flags are shown as one set of mutually exclusive pills.
  const listMode = showPendingChecksOnly ? "pendingChecks" : showUnpaidOnly ? "unpaid" : "all";
  const pendingChecksCount = payments.filter(isPendingCheck).length;
  const setListMode = (mode) => {
    setShowPendingChecksOnly(mode === "pendingChecks");
    setShowUnpaidOnly(mode === "unpaid");
    if (mode === "unpaid") setYearFilter(defaultYear); // the list is about this month: an older year would leave it empty
    else if (isPhone && mode !== listMode) setYearFilter(mode === "pendingChecks" ? "all" : defaultYear); // the open checks of every year
    setCurrentPage(1);
  };
  const hasActiveFilters = columnSearch.active || !!searchTerm || !!selectedApartmentFilter || yearFilter !== defaultYear || listMode !== "all";
  const filteredTotalAmount = filteredGroupedPayments.reduce((sum, g) => sum + (Number(g.totalAmount) || 0), 0);
  const filteredPaymentsCount = filteredGroupedPayments.reduce((sum, g) => sum + (g.paymentDetails?.length || 0), 0);

  const startAnotherPayment = () => {
    setIsPaymentComplete(false);
    setCompletedPaymentData(null);
    handleNewPayment();
  };

  // Root is the table page itself (Layout gives a [data-table-page] root the full height of <main>);
  // the modals below are portals / fixed overlays.
  return (
    <>
      <PaymentsListView
        totalCount={listedGroups.length}
        summary={`סה״כ ${ils(filteredTotalAmount)} · ${filteredPaymentsCount.toLocaleString('he-IL')} תשלומים`}
        search={searchTerm}
        onSearch={resetToFirstPage(setSearchTerm)}
        columnSearch={columnSearch}
        years={availableYears}
        yearFilter={yearFilter}
        onYearFilter={resetToFirstPage(setYearFilter)}
        mode={listMode}
        onMode={setListMode}
        apartments={getUniqueApartmentNumbers()}
        apartmentFilter={selectedApartmentFilter}
        onApartmentFilter={resetToFirstPage(setSelectedApartmentFilter)}
        hasActiveFilters={hasActiveFilters}
        onClearFilters={() => {
          columnSearch.clear();
          setSearchTerm("");
          setSelectedApartmentFilter("");
          setShowUnpaidOnly(false);
          setShowPendingChecksOnly(false);
          setYearFilter(defaultYear);
          setCurrentPage(1);
        }}
        isLoading={isLoadingPayments || (showUnpaidOnly && residents === null && !residentsError)}
        error={paymentsError || (showUnpaidOnly && residents === null ? residentsError : "")}
        onRetry={() => { if (paymentsError) fetchPayments(); if (residentsError) loadResidents(); }}
        groups={currentGroupedPayments}
        allGroups={filteredGroupedPayments}
        pagination={{
          page: currentPage,
          totalPages: Math.max(totalPages, 1),
          pageSize: itemsPerPage,
          setPageSize: (n) => {
            setItemsPerPage(n);
            setCurrentPage(1);
          },
          setPage: paginate,
          total: filteredGroupedPayments.length,
        }}
        onOpenGroup={handleOpenGroup}
        phone={isPhone ? {
          years: [...new Set([thisYear, ...availableYears])].sort((a, b) => b - a).slice(0, 3),
          // "לא שילמו" is only about the current year
          onYear: (year) => { if (showUnpaidOnly && year !== defaultYear) setShowUnpaidOnly(false); resetToFirstPage(setYearFilter)(year); },
          count: allGroups.filter((g) => yearFilter === "all" || String(g.year) === yearFilter).length,
          unpaidCount: residents === null ? undefined : unpaidGroups.length,
        } : null}
        onAddToGroup={handleAddToGroup}
        pageActions={{
          onNewPayment: handleNewPayment,
          onExportAll: () => exportToExcel(true),
          onExportPage: () => exportToExcel(false),
          isExporting,
          onOpenYearly: () => setShowStatusOverview(true),
          onOpenExcelUpload: () => setShowExcelUpload(true),
        }}
        pendingChecksCount={pendingChecksCount}
      />

      {isFormOpen && (
        <PaymentFormModal
          isEdit={isEditMode}
          onClose={() => { setFormApartment(""); if (isEditMode) handleCancelEdit(); else setCurrentView("list"); }}
          canEscape={!isProcessing && !paidBusy && !justSaved}
          subtitle={selectedTenant ? [apartmentNumber && `דירה ${apartmentNumber}`, monthlyAmountValue > 0 && `${ils(monthlyAmountValue)} לחודש`].filter(Boolean).join(' · ') : ''}
          tenants={{
            options: tenantOptions,
            selectedKey: selectedTenantKey,
            onSelect: (key) => {
              const index = tenantOptions.findIndex((o) => o.value === key);
              if (index >= 0) handleTenantSelection(sortedUsers[index]);
            },
            isLoading: isLoadingUsers,
            error: usersError,
          }}
          paymentYear={paymentYear}
          onPaymentYear={handlePaymentYearChange}
          yearOptions={generateYearOptions()}
          months={months}
          alreadyPaidMonths={alreadyPaidMonths}
          selectedMonths={selectedMonths}
          onPaintMonth={handleMonthPaint}
          onSelectAllMonths={handleSelectAllMonths}
          canSelectAll={freeMonths.length > 0}
          onClearMonths={handleClearMonths}
          canClearMonths={newMonths.length > 0}
          onChangePaidMethod={handleChangePaidMethod}
          onCancelPaid={handleCancelPaid}
          paidBusy={paidBusy}
          isProcessing={isProcessing}
          justSaved={justSaved}
          amount={amount}
          onAmount={setAmount}
          amountInfo={{
            auto: autoAmount && autoAmount > 0 ? autoAmount : 0,
            isLoading: isLoadingVaadMonthly,
            error: vaadMonthlyError,
            showMissing: !!selectedTenant && !isLoadingVaadMonthly && !(autoAmount > 0),
          }}
          methodTotals={methodTotals}
          monthlyAmount={monthlyAmountValue}
          paymentMethod={paymentMethod}
          // Credit card is not offered; an existing credit payment still shows (and can keep) its method
          paymentMethods={isEditMode && paymentMethod === 'credit' ? paymentMethods : newPaymentMethods}
          paidMethodOptions={newPaymentMethods}
          onPaymentMethod={handlePaymentMethodChange}
          monthMethodId={monthMethodId}
          paidMonthMethods={paidMonthMethods}
          paidMonthChecks={paidMonthChecks}
          showChecks={showChecks}
          checks={checks}
          onChecks={setChecks}
          checksExpectedTotal={checksExpectedTotal}
          email={email}
          onEmail={setEmail}
          notes={additionalPaymentDetails}
          onNotes={setAdditionalPaymentDetails}
          submitLabel={isEditMode ? (isProcessing ? "שומר תשלום..." : "עדכן תשלום") : getSubmitButtonText()}
          submitDisabled={submitDisabled}
          onSubmit={isEditMode ? handleUpdatePayment : handleSubmit}
        />
      )}

      {isPaymentComplete && (
        <PaymentSuccessModal
          onBack={resetForm}
          onNewPayment={startAnotherPayment}
          onWhatsApp={handleCompletedPaymentWhatsApp}
          total={calculateTotalAmount()}
          period={[getNewlySelectedMonthNames(), paymentYear].filter(Boolean).join(" ")}
          details={{
            tenantName: selectedTenant?.fullName,
            apartment: apartmentNumber,
            building: buildingNumber,
            type: "תשלום וועד בית",
            method: methodMix ? methodMix.label : getPaymentMethodName(distinctMethodIds[0] || paymentMethod),
            checkNumber: completedPaymentData?.checkNumber || "",
            monthly: parseFloat(amount) || 0,
            monthsCount: newMonths.length,
            paymentsCount: completedPaymentData?.paymentDetails?.length ?? newMonths.length,
            notes: additionalPaymentDetails,
            email,
          }}
        />
      )}

      <ViewDetailsModal />
      {receiptsOf && (
        <ReceiptsDialog
          groups={groupedPayments.filter((g) => g.apartmentNumber === receiptsOf.apartmentNumber)}
          initialYear={receiptsOf.year}
          onClose={closeReceipts}
        />
      )}

      {showExcelUpload && (
        <PaymentExcelUpload
          onClose={() => setShowExcelUpload(false)}
          onPaymentsCreated={() => {
            setShowExcelUpload(false);
            fetchPayments(); // Refresh payments list after upload
          }}
          buildingId={buildingId || getBuildingId()}
        />
      )}

      {showStatusOverview && (
        <PaymentStatusOverview
          onClose={() => setShowStatusOverview(false)}
          buildingId={buildingId || getBuildingId()}
        />
      )}
    </>
  );
}
