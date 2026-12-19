import React, { useState, useEffect, useRef, useMemo } from "react";
import { useLocation } from 'react-router-dom';
import { useLanguage } from '../../contexts/LanguageContext';
import { useTranslation } from '../../translations/translations';
import {
  CreditCard,
  Mail,
  FileText,
  Calendar,
  X,
  Clock,
  Download,
  Receipt,
  FolderOpen,
  ExternalLink
} from "lucide-react";
import { getListUsers } from '../../Fetch/fetchUser';
import {
  addPaymentVaad,
  getListPaymentsByBuildingId,
  UpdatePaymentVaad,
  getListVaadMonthlyByBuildingId,
  generateWhatsAppMessage,
  testDownloadUrl,
  validateDownloadUrl,
  checkOneTimePayment
} from '../../Fetch/fetchPayment';

import {
  generatePaymentReceipt,
  downloadPaymentReceipt,
  viewPaymentReceiptInNewTab,
  fetchPaymentReceipts,
  viewEmailContentInNewTab,
  downloadEmailContentFile
} from '../../Fetch/fetchUploadImage';
import { sendWhatsAppMessage } from '../../utils/whatsappUtils';
import PaymentExcelUpload from './PaymentExcelUpload';
import PaymentStatusOverview from './PaymentStatusOverview';
import styles from "./Payment.module.css";
import Spinner, { SpinnerBlock } from '../../components/ui/Spinner';
import { tenantOption } from '../../utils/tenantOption';
import { PaymentsListView, PaymentFormModal, PaymentSuccessModal, PaymentDetailsModal, ils } from "./PaymentsView";
import { useConfirm } from '../../components/ui/TablePage';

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
  const [showOneTimePaymentsOnly, setShowOneTimePaymentsOnly] = useState(false); // Filter for one-time payments
  const location = useLocation();
  // Opened from the dashboard's "show all debtors" link -> start with the unpaid filter on
  const [showUnpaidOnly, setShowUnpaidOnly] = useState(() => !!location.state?.unpaidOnly); // Filter for unpaid payments
  const [showUnpaidOneTimeOnly, setShowUnpaidOneTimeOnly] = useState(false); // Filter for users who haven't paid one-time payment
  const [yearFilter, setYearFilter] = useState("all"); // "all" or a year string
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(25);
  const [paymentsError, setPaymentsError] = useState("");
  const [confirm, confirmDialog] = useConfirm(); // delete confirmation (replaces window.confirm)
  const [vaadMonthlyData, setVaadMonthlyData] = useState({});
  const [isLoadingVaadMonthly, setIsLoadingVaadMonthly] = useState(false);
  const [showExcelUpload, setShowExcelUpload] = useState(false); // For Excel upload modal
  const [showStatusOverview, setShowStatusOverview] = useState(false); // For payment status overview
  const [vaadMonthlyError, setVaadMonthlyError] = useState("");
  const [alreadyPaidMonths, setAlreadyPaidMonths] = useState([]);

  // Receipt-related state
  const [receipts, setReceipts] = useState([]);
  const [isLoadingReceipts, setIsLoadingReceipts] = useState(false);
  const [receiptsError, setReceiptsError] = useState("");
  const [receiptModalVisible, setReceiptModalVisible] = useState(false);
  const [selectedGroupForReceipt, setSelectedGroupForReceipt] = useState(null);

  // Email file-related state
  const [emailFiles, setEmailFiles] = useState([]);
  const [isLoadingEmailFiles, setIsLoadingEmailFiles] = useState(false);
  const [emailFilesError, setEmailFilesError] = useState("");
  const [emailModalVisible, setEmailModalVisible] = useState(false);
  const [selectedGroupForEmail, setSelectedGroupForEmail] = useState(null);

  // Receipt / email file action in progress (e.g. "receipt-view-12"), and the paid month being deleted
  const [fileActionKey, setFileActionKey] = useState(null);
  const [deletingMonth, setDeletingMonth] = useState(null);

  // Export state
  const [isExporting, setIsExporting] = useState(false);
  const [isExportDropdownOpen, setIsExportDropdownOpen] = useState(false);
  const exportDropdownRef = useRef(null);

  // WhatsApp dropdown state for unpaid one-time users
  const [isWhatsappOneTimeDropdownOpen, setIsWhatsappOneTimeDropdownOpen] = useState(false);
  const whatsappOneTimeDropdownRef = useRef(null);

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
  const [checkNumber, setCheckNumber] = useState("");

  // Updated tenant/apartment fields
  const [selectedTenant, setSelectedTenant] = useState(null);
  const [tenantId, setTenantId] = useState("");
  const [apartmentNumber, setApartmentNumber] = useState("");
  const [buildingNumber, setBuildingNumber] = useState("");
  const [buildingId, setBuildingId] = useState("");

  // Month selection
  const [selectedMonths, setSelectedMonths] = useState([]);
  const [paymentYear, setPaymentYear] = useState(new Date().getFullYear().toString());
  const [paymentType, setPaymentType] = useState("regular"); // "regular" or "one_time"

  // One-time payment duplicate warning state
  const [showOneTimeWarning, setShowOneTimeWarning] = useState(false);
  const [existingOneTimePayments, setExistingOneTimePayments] = useState([]);

  // Users dropdown
  const [users, setUsers] = useState([]);
  const [isLoadingUsers, setIsLoadingUsers] = useState(false);
  const [usersError, setUsersError] = useState("");
  const [showSuccessAnimation, setShowSuccessAnimation] = useState(false);

  // Payment methods array - NEW
  const paymentMethods = [
    { id: "cash", name: "מזומן" },
    { id: "check", name: "צ'ק" },
    { id: "bank_transfer", name: "העברה בנקאית" }
  ];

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
        alert('אין נתונים לייצוא');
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
        'יש קבלות': group.hasReceipts ? 'כן' : 'לא',
        'יש קבצי אימייל': group.hasEmailFiles ? 'כן' : 'לא',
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
        { wch: 10 }, // יש קבלות
        { wch: 12 }, // יש קבצי אימייל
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

      alert(message);

    } catch (error) {
      alert('שגיאה בייצוא לאקסל. אנא נסה שוב.');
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
          hasReceipts: false,
          hasEmailFiles: false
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

      if (payment.receiptFilePath || payment.ReceiptFilePath) {
        grouped[key].hasReceipts = true;
      }

      if (payment.emailFilePath || payment.EmailFilePath) {
        grouped[key].hasEmailFiles = true;
      }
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

  const calculateAlreadyPaidMonths = (tenantEmail, apartmentNum, year, currentPaymentType = null) => {
    if (!apartmentNum || !year || !groupedPayments.length) {
      return [];
    }

    const matchingGroup = groupedPayments.find(group => {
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

    if (matchingGroup && matchingGroup.paymentDetails) {
      // Filter payments by payment type if specified
      // For "regular" (ועד בית) - only count non-one-time payments
      // For "one_time" (חד פעמי) - only count one-time payments
      const filteredPayments = matchingGroup.paymentDetails.filter(payment => {
        const paymentTypeValue = payment.paymentType || payment.PaymentType || '';
        const isOneTimePayment = paymentTypeValue.includes('חד פעמי');

        if (currentPaymentType === 'one_time') {
          return isOneTimePayment;
        } else if (currentPaymentType === 'regular') {
          return !isOneTimePayment;
        }
        // If no payment type specified, return all (backward compatibility)
        return true;
      });

      // Extract months from filtered payments
      const paidMonths = new Set();
      filteredPayments.forEach(payment => {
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

  // Handle receipt viewing for a group
  const handleViewReceipt = async (groupedPayment) => {
    setSelectedGroupForReceipt(groupedPayment);
    setReceiptModalVisible(true);
    setIsLoadingReceipts(true);
    setReceiptsError("");

    try {
      const groupReceipts = groupedPayment.paymentDetails
        .filter(payment => payment.receiptFilePath || payment.ReceiptFilePath)
        .map(payment => ({
          paymentId: payment.id || payment.paymentId || payment.Id || payment.PaymentId,
          fileName: payment.receiptFileName || payment.ReceiptFileName,
          filePath: payment.receiptFilePath || payment.ReceiptFilePath,
          amount: payment.amount || payment.Amount,
          date: payment.date || payment.Date,
          paymentType: payment.paymentType || payment.PaymentType
        }));

      setReceipts(groupReceipts);
    } catch (error) {
      setReceiptsError('שגיאה בטעינת הקבלות');
    } finally {
      setIsLoadingReceipts(false);
    }
  };

  const calculateTotalAmount = () => {
    const newMonthsCount = getNewlySelectedMonths().length;
    const monthlyAmount = parseFloat(amount) || 0;
    return monthlyAmount * newMonthsCount;
  };

  const handleCloseReceiptModal = () => {
    setReceiptModalVisible(false);
    setSelectedGroupForReceipt(null);
    setReceipts([]);
    setReceiptsError("");
  };

  // Handle email file viewing for a group
  const handleViewEmail = async (groupedPayment) => {
    setSelectedGroupForEmail(groupedPayment);
    setEmailModalVisible(true);
    setIsLoadingEmailFiles(true);
    setEmailFilesError("");

    try {
      const groupEmailFiles = groupedPayment.paymentDetails
        .filter(payment => payment.emailFilePath || payment.EmailFilePath)
        .map(payment => ({
          paymentId: payment.id || payment.paymentId || payment.Id || payment.PaymentId,
          fileName: payment.emailFileName || payment.EmailFileName,
          filePath: payment.emailFilePath || payment.EmailFilePath,
          generatedAt: payment.emailGeneratedAt || payment.EmailGeneratedAt,
          amount: payment.amount || payment.Amount,
          date: payment.date || payment.Date,
          paymentType: payment.paymentType || payment.PaymentType,
          referenceNumber: payment.referenceNumber || payment.ReferenceNumber
        }));

      setEmailFiles(groupEmailFiles);
    } catch (error) {
      setEmailFilesError('שגיאה בטעינת קבצי האימייל');
    } finally {
      setIsLoadingEmailFiles(false);
    }
  };

  const handleCloseEmailModal = () => {
    setEmailModalVisible(false);
    setSelectedGroupForEmail(null);
    setEmailFiles([]);
    setEmailFilesError("");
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

      // Determine payment type text
      const paymentTypeText = groupedPayment.paymentType === "one_time" ? "תשלום חד פעמי" : "תשלום ועד בית";

      // Create short, clean message (exactly like Dashboard approach)
      let whatsappMessage = `📄 קבלה על ${paymentTypeText} - דירה ${apartmentNumber}\n`;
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
        successMessage = `📱 WhatsApp נפתח לשליחה ל${targetUser.name} (${targetUser.phone})`;
        if (usersWithPhone.length > 1) {
          successMessage += ` (+${usersWithPhone.length - 1} דיירים נוספים)`;
        }
      } else if (groupedPayment.tenantPhone && groupedPayment.tenantPhone.trim() !== '') {
        phoneNumber = groupedPayment.tenantPhone;
        successMessage = `📱 WhatsApp נפתח לשליחה ל${groupedPayment.tenantName} (${phoneNumber})`;
      } else {
        successMessage = `📱 WhatsApp נפתח - בחר איש קשר לשליחה`;
      }

      // 🎯 KEY: Use the SAME working function as Dashboard!
      const whatsappResult = sendWhatsAppMessage(whatsappMessage, phoneNumber);

      // Show result (same as Dashboard)
      if (whatsappResult) {
        setTimeout(() => {
          alert(`✅ הודעת WhatsApp נוצרה בהצלחה!\n\n${successMessage}`);
        }, 500);
      } else {
        alert('⚠️ לא ניתן לפתוח WhatsApp. בדוק הגדרות הדפדפן.');
      }

    } catch (error) {
      console.error('❌ WhatsApp Share Error:', error);
      alert(`❌ שגיאה ביצירת הודעת WhatsApp: ${error.message}`);
    }
  };

    

    







  // Check for existing one-time payments before submitting
  const checkExistingOneTimePayments = async () => {
    try {
      const userData = JSON.parse(localStorage.getItem('user'));
      const buildingIdValue = userData?.buildingId;

      if (!buildingIdValue || !apartmentNumber) {
        return { exists: false };
      }

      const result = await checkOneTimePayment(buildingIdValue, apartmentNumber);
      return result;
    } catch (error) {
      console.error('Error checking one-time payments:', error);
      return { exists: false };
    }
  };

  // Handle pre-submit validation for one-time payments
  const handlePreSubmit = async () => {
    // Only check for one-time payments (not in edit mode)
    if (paymentType === "one_time" && !editingPaymentId) {
      setIsProcessing(true);
      const existingResult = await checkExistingOneTimePayments();
      setIsProcessing(false);

      if (existingResult.exists && existingResult.payments && existingResult.payments.length > 0) {
        // Show warning dialog with existing payment details
        setExistingOneTimePayments(existingResult.payments);
        setShowOneTimeWarning(true);
        return; // Don't submit yet, wait for user confirmation
      }
    }

    // No existing one-time payments or not a one-time payment, proceed with submit
    handleSubmit();
  };

  // Confirm and proceed with one-time payment after user acknowledges warning
  const handleConfirmOneTimePayment = () => {
    setShowOneTimeWarning(false);
    setExistingOneTimePayments([]);
    handleSubmit();
  };

  // Cancel one-time payment submission
  const handleCancelOneTimePayment = () => {
    setShowOneTimeWarning(false);
    setExistingOneTimePayments([]);
  };

  // UPDATED: handleSubmit - creates separate payment record for each month
  const handleSubmit = async () => {
    setIsProcessing(true);

    try {
      const userData = JSON.parse(localStorage.getItem('user'));
      const buildingId = userData?.buildingId;

      // For one-time payments, use selectedMonths directly
      // For regular payments, use getNewlySelectedMonths() to filter out already paid months
      const newMonthsToPayFor = paymentType === "one_time" ? selectedMonths : getNewlySelectedMonths();

      if (newMonthsToPayFor.length === 0) {
        alert('אנא בחר לפחות חודש אחד חדש לתשלום');
        setIsProcessing(false);
        return;
      }

      const monthlyAmount = parseFloat(amount);
      const totalAmount = monthlyAmount * newMonthsToPayFor.length;

      // Array to store successful payment results
      const successfulPayments = [];
      const failedPayments = [];

      // Loop through each selected month and create individual payment records
      for (const month of newMonthsToPayFor) {
        const monthNumber = parseInt(month);

        const paymentData = {
          BuildingId: buildingId,
          ApartmentNumber: apartmentNumber,
          BuildingNumber: buildingNumber,
          Date: new Date(`${paymentYear}-${month.padStart(2, '0')}-01`).toISOString(),
          Amount: monthlyAmount,
          PaymentMethod: getPaymentMethodName(paymentMethod),
          PaymentType: paymentType === "one_time" ? "חד פעמי" : "ועד בית",
          AdditionalDetails: additionalPaymentDetails,
          CheckNumber: paymentMethod === "check" ? checkNumber : null,
          TenantEmail: email,
          // ADD THIS LINE - Get user ID from selected tenant
          TenantId: selectedTenant?.userId || selectedTenant?.UserID || selectedTenant?.userID || null,
          CardLastFour: null,
          PaymentYear: parseInt(paymentYear),
          PaymentMonth: monthNumber,
          Months: [month],
          SelectedMonths: [month]
        };


        try {
          const response = await addPaymentVaad(paymentData);

          if (response.success) {
            // Try to get payment ID from various possible fields
            const paymentId = response.paymentId || response.PaymentId || response.id || response.Id || response.payment_id;

            successfulPayments.push({
              month: monthNumber,
              paymentId: paymentId,
              response: response
            });

            // Generate receipt for this payment if paymentId exists
            if (paymentId) {
              try {
                await generatePaymentReceipt(
                  paymentId,
                  userData?.email || 'info@vaad.com',
                  'ועד הבית',
                  userData?.buildingAddress || ''
                );
              } catch (receiptError) {
              }
            }
          } else {
            failedPayments.push({
              month: monthNumber,
              error: response.message || 'Payment failed'
            });
          }
        } catch (error) {
          failedPayments.push({
            month: monthNumber,
            error: error.message || 'Unknown error'
          });
        }
      }

      setIsProcessing(false);

      // Show results based on success/failure
      if (successfulPayments.length > 0 && failedPayments.length === 0) {
        // All payments successful
        // Show success animation immediately
        setShowSuccessAnimation(true);
        setTimeout(() => {
          setShowSuccessAnimation(false);
        }, 2000);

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
            paymentMethod: getPaymentMethodName(paymentMethod),
            PaymentMethod: getPaymentMethodName(paymentMethod)
          })),
          months: successfulPayments.map(p => p.month), // Use actual paid months, not selectedMonths
          year: paymentYear,  // Add year at the top level
          tenantName: selectedTenant?.fullName,
          tenantId: tenantId,
          apartmentNumber: apartmentNumber,
          buildingNumber: buildingNumber,
          paymentMethod: paymentMethod,
          paymentType: paymentType, // Add payment type for WhatsApp message
          additionalDetails: additionalPaymentDetails,
          checkNumber: checkNumber,
          email: email,
          totalAmount: totalAmount,
          monthlyAmount: monthlyAmount
        });

        // Show success screen after animation completes
        setTimeout(() => {
          setIsPaymentComplete(true);
        }, 2100);

      } else if (successfulPayments.length > 0 && failedPayments.length > 0) {
        // Partial success
        const successMonthNames = successfulPayments.map(p =>
          months.find(m => m.value === String(p.month).padStart(2, '0'))?.label
        ).join(', ');

        const failedMonthNames = failedPayments.map(p =>
          months.find(m => m.value === String(p.month).padStart(2, '0'))?.label
        ).join(', ');

        alert(`תשלומים הושלמו חלקית:\n\n` +
          `הצליחו (${successfulPayments.length}): ${successMonthNames}\n\n` +
          `נכשלו (${failedPayments.length}): ${failedMonthNames}\n\n` +
          `סכום שחויב: ₪${(monthlyAmount * successfulPayments.length).toLocaleString()}\n\n` +
          `אנא נסה שוב עבור החודשים שנכשלו.`);

        // Refresh the payments list to show successful ones
        if (currentView === "list") {
          await fetchPayments();
        }

      } else {
        // All payments failed
        const errorMessages = failedPayments.map(p =>
          `${months.find(m => m.value === String(p.month).padStart(2, '0'))?.label}: ${p.error}`
        ).join('\n');

        alert(`כל התשלומים נכשלו:\n\n${errorMessages}`);
      }

    } catch (error) {
      setIsProcessing(false);
      alert(`שגיאה כללית בביצוע התשלומים: ${error.message}`);
    }
  };

  // Receipt Modal Component
  const ReceiptModal = () => {
    if (!receiptModalVisible || !selectedGroupForReceipt) return null;

    const group = selectedGroupForReceipt;

    return (
      <div className={styles.modalOverlay} onClick={handleCloseReceiptModal}>
        <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
          <div className={styles.modalHeader}>
            <h3 className={styles.modalTitle}>
              <Receipt className={styles.modalTitleIcon} />
              קבלות תשלום - דירה {group.apartmentNumber}
            </h3>
            <button
              onClick={handleCloseReceiptModal}
              className={styles.modalCloseButton}
            >
              <X />
            </button>
          </div>

          <div className={styles.modalContent}>
            {isLoadingReceipts && <SpinnerBlock label="טוען קבלות..." />}

            {receiptsError && (
              <div className={styles.errorContainer}>
                <span className={styles.errorText}>{receiptsError}</span>
              </div>
            )}

            {!isLoadingReceipts && !receiptsError && (
              <>
                <div className={styles.receiptSummary}>
                  <div className={styles.summaryItem}>
                    <span className={styles.summaryLabel}>דירה:</span>
                    <span className={styles.summaryValue}>{group.apartmentNumber}</span>
                  </div>
                  <div className={styles.summaryItem}>
                    <span className={styles.summaryLabel}>שנה:</span>
                    <span className={styles.summaryValue}>{group.year}</span>
                  </div>
                  <div className={styles.summaryItem}>
                    <span className={styles.summaryLabel}>דייר:</span>
                    <span className={styles.summaryValue}>{group.tenantName || group.tenantEmail}</span>
                  </div>
                  <div className={styles.summaryItem}>
                    <span className={styles.summaryLabel}>סה״כ קבלות:</span>
                    <span className={styles.summaryValue}>{receipts.length}</span>
                  </div>
                </div>

                {receipts.length === 0 ? (
                  <div className={styles.emptyState}>
                    <Receipt className={styles.emptyStateIcon} />
                    <p>לא נמצאו קבלות עבור קבוצת תשלומים זו</p>
                  </div>
                ) : (
                  <div className={styles.receiptsGrid}>
                    {receipts.map((receipt, index) => (
                      <div key={`receipt-${receipt.paymentId}-${index}`} className={styles.receiptCard}>
                        <div className={styles.receiptCardHeader}>
                          <div className={styles.receiptCardTitle}>
                            <Receipt className={styles.receiptCardIcon} />
                            <span>קבלה #{receipt.paymentId}</span>
                          </div>
                          <div className={styles.receiptCardAmount}>
                            ₪{receipt.amount?.toLocaleString('he-IL') || '0'}
                          </div>
                        </div>

                        <div className={styles.receiptCardBody}>
                          <div className={styles.receiptCardInfo}>
                            <Calendar size={14} />
                            <span>{new Date(receipt.date).toLocaleDateString('he-IL')}</span>
                          </div>
                          <div className={styles.receiptCardInfo}>
                            <FileText size={14} />
                            <span>{receipt.paymentType}</span>
                          </div>
                          {receipt.fileName && (
                            <div className={styles.receiptCardInfo}>
                              <FolderOpen size={14} />
                              <span className={styles.fileName}>{receipt.fileName}</span>
                            </div>
                          )}
                        </div>

                        <div className={styles.receiptCardActions}>
                          <button
                            className={styles.receiptActionButton}
                            disabled={!!fileActionKey}
                            aria-busy={fileActionKey === `receipt-view-${receipt.paymentId}` || undefined}
                            style={fileActionKey === `receipt-view-${receipt.paymentId}` ? { cursor: 'wait' } : undefined}
                            onClick={async () => {
                              setFileActionKey(`receipt-view-${receipt.paymentId}`);
                              try {
                                await viewPaymentReceiptInNewTab(receipt.paymentId);
                              } catch (error) {
                                alert('שגיאה בצפייה בקבלה');
                              } finally {
                                setFileActionKey(null);
                              }
                            }}
                            title="צפה בקבלה"
                          >
                            {fileActionKey === `receipt-view-${receipt.paymentId}` ? <Spinner size="sm" decorative /> : <ExternalLink size={14} />}
                            {fileActionKey === `receipt-view-${receipt.paymentId}` ? 'פותח...' : 'צפה'}
                          </button>
                          <button
                            className={styles.receiptActionButton}
                            disabled={!!fileActionKey}
                            aria-busy={fileActionKey === `receipt-download-${receipt.paymentId}` || undefined}
                            style={fileActionKey === `receipt-download-${receipt.paymentId}` ? { cursor: 'wait' } : undefined}
                            onClick={async () => {
                              setFileActionKey(`receipt-download-${receipt.paymentId}`);
                              try {
                                await downloadPaymentReceipt(receipt.paymentId);
                              } catch (error) {
                                alert('שגיאה בהורדת הקבלה');
                              } finally {
                                setFileActionKey(null);
                              }
                            }}
                            title="הורד קבלה"
                          >
                            {fileActionKey === `receipt-download-${receipt.paymentId}` ? <Spinner size="sm" decorative /> : <Download size={14} />}
                            {fileActionKey === `receipt-download-${receipt.paymentId}` ? 'מוריד...' : 'הורד'}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    );
  };

  // Email Files Modal Component
  const EmailFilesModal = () => {
    if (!emailModalVisible || !selectedGroupForEmail) return null;

    const group = selectedGroupForEmail;

    return (
      <div className={styles.modalOverlay} onClick={handleCloseEmailModal}>
        <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
          <div className={styles.modalHeader}>
            <h3 className={styles.modalTitle}>
              <Mail className={styles.modalTitleIcon} />
              קבצי אימייל - דירה {group.apartmentNumber}
            </h3>
            <button
              onClick={handleCloseEmailModal}
              className={styles.modalCloseButton}
            >
              <X />
            </button>
          </div>

          <div className={styles.modalContent}>
            {isLoadingEmailFiles && <SpinnerBlock label="טוען קבצי אימייל..." />}

            {emailFilesError && (
              <div className={styles.errorContainer}>
                <span className={styles.errorText}>{emailFilesError}</span>
              </div>
            )}

            {!isLoadingEmailFiles && !emailFilesError && (
              <>
                <div className={styles.receiptSummary}>
                  <div className={styles.summaryItem}>
                    <span className={styles.summaryLabel}>דירה:</span>
                    <span className={styles.summaryValue}>{group.apartmentNumber}</span>
                  </div>
                  <div className={styles.summaryItem}>
                    <span className={styles.summaryLabel}>שנה:</span>
                    <span className={styles.summaryValue}>{group.year}</span>
                  </div>
                  <div className={styles.summaryItem}>
                    <span className={styles.summaryLabel}>דייר:</span>
                    <span className={styles.summaryValue}>{group.tenantName || group.tenantEmail}</span>
                  </div>
                  <div className={styles.summaryItem}>
                    <span className={styles.summaryLabel}>סה״כ קבצי אימייל:</span>
                    <span className={styles.summaryValue}>{emailFiles.length}</span>
                  </div>
                </div>

                {emailFiles.length === 0 ? (
                  <div className={styles.emptyState}>
                    <Mail className={styles.emptyStateIcon} />
                    <p>לא נמצאו קבצי אימייל עבור קבוצת תשלומים זו</p>
                  </div>
                ) : (
                  <div className={styles.receiptsGrid}>
                    {emailFiles.map((emailFile, index) => (
                      <div key={`email-${emailFile.paymentId}-${index}`} className={styles.receiptCard}>
                        <div className={styles.receiptCardHeader}>
                          <div className={styles.receiptCardTitle}>
                            <Mail className={styles.receiptCardIcon} />
                            <span>אימייל #{emailFile.paymentId}</span>
                          </div>
                          <div className={styles.receiptCardAmount}>
                            ₪{emailFile.amount?.toLocaleString('he-IL') || '0'}
                          </div>
                        </div>

                        <div className={styles.receiptCardBody}>
                          <div className={styles.receiptCardInfo}>
                            <Calendar size={14} />
                            <span>{new Date(emailFile.date).toLocaleDateString('he-IL')}</span>
                          </div>
                          <div className={styles.receiptCardInfo}>
                            <FileText size={14} />
                            <span>{emailFile.paymentType}</span>
                          </div>
                          {emailFile.referenceNumber && (
                            <div className={styles.receiptCardInfo}>
                              <Receipt size={14} />
                              <span>{emailFile.referenceNumber}</span>
                            </div>
                          )}
                          {emailFile.fileName && (
                            <div className={styles.receiptCardInfo}>
                              <FolderOpen size={14} />
                              <span className={styles.fileName}>{emailFile.fileName}</span>
                            </div>
                          )}
                          {emailFile.generatedAt && (
                            <div className={styles.receiptCardInfo}>
                              <Clock size={14} />
                              <span>{new Date(emailFile.generatedAt).toLocaleDateString('he-IL')}</span>
                            </div>
                          )}
                        </div>

                        <div className={styles.receiptCardActions}>
                          <button
                            className={styles.receiptActionButton}
                            disabled={!!fileActionKey}
                            aria-busy={fileActionKey === `email-view-${index}` || undefined}
                            style={fileActionKey === `email-view-${index}` ? { cursor: 'wait' } : undefined}
                            onClick={async () => {
                              setFileActionKey(`email-view-${index}`);
                              try {
                                await viewEmailContentInNewTab(emailFile.filePath);
                              } catch (error) {
                                alert('שגיאה בצפייה בקובץ האימייל');
                              } finally {
                                setFileActionKey(null);
                              }
                            }}
                            title="צפה בקובץ אימייל"
                          >
                            {fileActionKey === `email-view-${index}` ? <Spinner size="sm" decorative /> : <ExternalLink size={14} />}
                            {fileActionKey === `email-view-${index}` ? 'פותח...' : 'צפה'}
                          </button>
                          <button
                            className={styles.receiptActionButton}
                            disabled={!!fileActionKey}
                            aria-busy={fileActionKey === `email-download-${index}` || undefined}
                            style={fileActionKey === `email-download-${index}` ? { cursor: 'wait' } : undefined}
                            onClick={async () => {
                              setFileActionKey(`email-download-${index}`);
                              try {
                                await downloadEmailContentFile(emailFile.filePath, emailFile.fileName);
                              } catch (error) {
                                alert('שגיאה בהורדת קובץ האימייל');
                              } finally {
                                setFileActionKey(null);
                              }
                            }}
                            title="הורד קובץ אימייל"
                          >
                            {fileActionKey === `email-download-${index}` ? <Spinner size="sm" decorative /> : <Download size={14} />}
                            {fileActionKey === `email-download-${index}` ? 'מוריד...' : 'הורד'}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    );
  };

  // Month toggle functions
  const handleMonthToggle = (monthValue) => {
    // Only handle unpaid months - paid months are disabled and only trash icon works
    if (alreadyPaidMonths.includes(monthValue)) {
      return; // Do nothing for paid months
    }

    setSelectedMonths(prev => {
      if (prev.includes(monthValue)) {
        return prev.filter(month => month !== monthValue);
      } else {
        return [...prev, monthValue].sort();
      }
    });
  };

  const handleSelectAllMonths = () => {
    const unpaidMonths = months
      .map(month => month.value)
      .filter(monthValue => !alreadyPaidMonths.includes(monthValue));

    const newlySelectedMonths = getNewlySelectedMonths();

    if (newlySelectedMonths.length === unpaidMonths.length) {
      setSelectedMonths(selectedMonths.filter(month => alreadyPaidMonths.includes(month)));
    } else {
      setSelectedMonths([...alreadyPaidMonths, ...unpaidMonths]);
    }
  };

  const handlePaymentTypeChange = (type) => {
    setPaymentType(type);

    // If "one_time" (תשלום חד פעמי) is selected, uncheck all months and only select current month
    if (type === "one_time") {
      const currentMonth = String(new Date().getMonth() + 1).padStart(2, '0');
      setSelectedMonths([currentMonth]);
    }
  };

  const getSelectedMonthNames = () => {
    return selectedMonths
      .map(value => months.find(month => month.value === value)?.label)
      .filter(Boolean)
      .join(', ');
  };

  // Direct delete function with confirmation
  const handleDeleteMonthPaymentDirect = async (monthValue, monthLabel) => {
    const confirmed = await confirm({
      title: `מחיקת התשלום עבור ${monthLabel}`,
      message: `האם אתה בטוח שברצונך למחוק את התשלום עבור ${monthLabel}? פעולה זו תמחק את התשלום מהמסד הנתונים ולא ניתן לבטלה.`,
      confirmLabel: 'מחיקת התשלום',
    });
    
    if (!confirmed) {
      return;
    }

    setDeletingMonth(monthValue);
    try {
      // Find the payment for this specific month from grouped payments
      const payment = getPaymentForMonth(monthValue);
      
      if (!payment) {
        await deletePaymentByApartmentMonthYear(monthValue, monthLabel);
        return;
      }

      const paymentId = payment.id || payment.paymentId || payment.PaymentId || payment.paymentID;

      if (!paymentId) {
        await deletePaymentByApartmentMonthYear(monthValue, monthLabel);
        return;
      }

      // Use the same authenticated fetch method as other API calls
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
        alert(`התשלום עבור ${monthLabel} נמחק בהצלחה`);
        
        // Refresh payments data
        await fetchPayments();
        
        // Update UI state
        setAlreadyPaidMonths(prev => prev.filter(month => month !== monthValue));
        setSelectedMonths(prev => prev.filter(month => month !== monthValue));
        
      } else {
        const errorData = await response.json();
        throw new Error(errorData.message || 'שגיאה במחיקת התשלום');
      }
      
    } catch (error) {
      console.error('Error deleting payment:', error);
      alert(`שגיאה במחיקת התשלום עבור ${monthLabel}: ${error.message}`);
    } finally {
      setDeletingMonth(null);
    }
  };

  // Alternative deletion method if payment ID is not found
  const deletePaymentByApartmentMonthYear = async (monthValue, monthLabel) => {
    try {
      // Try to find payment ID from the raw payments array
      let foundPaymentId = null;
      
      // Search through all payments to find one matching apartment, month, year
      const monthNumber = parseInt(monthValue);
      const targetYear = parseInt(paymentYear);
      
      for (const payment of payments) {
        const paymentDate = new Date(payment.date || payment.Date);
        const paymentMonth = paymentDate.getMonth() + 1;
        const paymentYear = paymentDate.getFullYear();
        const paymentApartment = payment.apartmentNumber || payment.ApartmentNumber;
        
        if (paymentApartment?.toString() === apartmentNumber?.toString() &&
            paymentMonth === monthNumber &&
            paymentYear === targetYear) {
          foundPaymentId = payment.paymentID || payment.PaymentID || payment.id;
          break;
        }
      }
      
      if (foundPaymentId) {
        // Use the same authenticated fetch method as other API calls
        const { authenticatedFetchWithRefresh } = await import('../../utils/enhancedTokenManager');
        
        const response = await authenticatedFetchWithRefresh(`${process.env.REACT_APP_API_URL}/api/Payment/DeleteVaadPayment`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({ PaymentId: foundPaymentId })
        });

        if (response.ok) {
          const result = await response.json();
          alert(`התשלום עבור ${monthLabel} נמחק בהצלחה`);
          
          // Refresh payments data
          await fetchPayments();
          
          // Update UI state
          setAlreadyPaidMonths(prev => prev.filter(month => month !== monthValue));
          setSelectedMonths(prev => prev.filter(month => month !== monthValue));
          
          return;
        } else {
          const errorData = await response.json();
          throw new Error(errorData.message || 'שגיאה במחיקת התשלום');
        }
      }
      
      // If still no payment found, show error
      alert(`לא ניתן למצוא את נתוני התשלום עבור ${monthLabel}. ` +
            `אנא נסה לרענן את הדף ולנסות שוב, או פנה למנהל המערכת.`);

    } catch (error) {
      alert(`שגיאה במחיקת התשלום עבור ${monthLabel}: ${error.message}`);
    }
  };

  // Handle editing a specific month's payment
  const handleEditMonthPayment = async (monthValue) => {
    try {
      // Find the payment for this specific month
      const payment = getPaymentForMonth(monthValue);
      
      if (!payment) {
        alert('לא נמצא תשלום עבור חודש זה');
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
      alert('שגיאה בעריכת התשלום');
    }
  };

  // Handle deleting a specific month's payment
  const handleDeleteMonthPayment = async (monthValue) => {
    try {
      const payment = getPaymentForMonth(monthValue);
      
      if (!payment) {
        alert('לא נמצא תשלום למחיקה');
        return;
      }

      const paymentId = payment.id || payment.paymentId || payment.PaymentId || payment.paymentID;
      
      if (!paymentId) {
        alert('לא נמצא מזהה תשלום למחיקה');
        return;
      }

      const response = await fetch(`${process.env.REACT_APP_API_URL}/api/payments/DeleteVaadPayment`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('authToken')}`
        },
        body: JSON.stringify({ PaymentId: paymentId })
      });

      if (response.ok) {
        const result = await response.json();
        alert('התשלום נמחק בהצלחה');

        await fetchPayments();

        setAlreadyPaidMonths(prev => prev.filter(month => month !== monthValue));
        setSelectedMonths(prev => prev.filter(month => month !== monthValue));

      } else {
        const errorData = await response.json();
        throw new Error(errorData.message || 'שגיאה במחיקת התשלום');
      }

    } catch (error) {
      alert(`שגיאה במחיקת התשלום: ${error.message}`);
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

  // Fetch users when "דיירים שלא שילמו תשלום חד פעמי" filter is activated
  useEffect(() => {
    if (showUnpaidOneTimeOnly && users.length === 0 && !isLoadingUsers) {
      fetchUsers();
    }
  }, [showUnpaidOneTimeOnly]);

  // Fetch VaadMonthly data
  const fetchVaadMonthlyData = async () => {
    try {
      setIsLoadingVaadMonthly(true);
      setVaadMonthlyError("");

      const userData = JSON.parse(localStorage.getItem('user'));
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
      if (isWhatsappOneTimeDropdownOpen && whatsappOneTimeDropdownRef.current && !whatsappOneTimeDropdownRef.current.contains(event.target)) {
        setIsWhatsappOneTimeDropdownOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isExportDropdownOpen, isMobileDropdownOpen, isWhatsappOneTimeDropdownOpen]);

  // Fetch payments from backend
  const fetchPayments = async () => {
    try {
      setIsLoadingPayments(true);
      setPaymentsError("");

      const userData = JSON.parse(localStorage.getItem('user'));
      const buildingId = userData?.buildingId;
      setBuildingId(buildingId);
      if (!buildingId) {
        setPaymentsError("לא נמצא מזהה בניין");
        return;
      }

      const response = await getListPaymentsByBuildingId(buildingId);

      setPayments(response || []);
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

      const userData = JSON.parse(localStorage.getItem('user'));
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

  const handleCloseViewModal = () => {
    setViewModalVisible(false);
    setSelectedPaymentForView(null);
  };

  // Get one-time payment amount from existing payments
  const getOneTimePaymentAmount = () => {
    // Find an existing one-time payment to get the amount
    for (const group of groupedPayments) {
      const oneTimePayment = group.paymentDetails?.find(payment =>
        payment.PaymentType === "חד פעמי" || payment.paymentType === "חד פעמי"
      );
      if (oneTimePayment) {
        return oneTimePayment.amount || oneTimePayment.Amount || 0;
      }
    }
    return 0;
  };

  // Send WhatsApp message with list of users who haven't paid one-time payment
  const sendWhatsAppUnpaidOneTimeList = (includePhones = false) => {
    if (usersWithoutOneTimePayment.length === 0) {
      alert('אין דיירים שלא שילמו תשלום חד פעמי');
      return;
    }

    const userData = JSON.parse(localStorage.getItem('user'));
    const buildingAddress = userData?.buildingAddress || 'הבניין';
    const oneTimeAmount = getOneTimePaymentAmount();
    const totalDebt = oneTimeAmount * usersWithoutOneTimePayment.length;

    let message = `🏠 *דוח דיירים שלא שילמו תשלום חד פעמי*\n`;
    message += `📍 ${buildingAddress}\n`;
    message += `📅 תאריך: ${new Date().toLocaleDateString('he-IL')}\n`;
    message += `${'═'.repeat(30)}\n\n`;

    message += `📊 *סיכום:*\n`;
    message += `• מספר דיירים: ${usersWithoutOneTimePayment.length}\n`;
    if (oneTimeAmount > 0) {
      message += `• סכום לתשלום: ₪${oneTimeAmount.toLocaleString()}\n`;
      message += `• סה"כ חוב: ₪${totalDebt.toLocaleString()}\n`;
    }
    message += `\n`;

    message += `📋 *רשימת דיירים:*\n\n`;

    // Sort users by apartment number
    const sortedUsers = [...usersWithoutOneTimePayment].sort((a, b) => {
      const numA = parseInt(a.ApartmentNumber || a.apartmentNumber) || 0;
      const numB = parseInt(b.ApartmentNumber || b.apartmentNumber) || 0;
      return numA - numB;
    });

    sortedUsers.forEach((user, index) => {
      const userName = user.FullName || user.fullName || `${user.FirstName || user.firstName || ''} ${user.LastName || user.lastName || ''}`.trim() || '-';
      const aptNumber = user.ApartmentNumber || user.apartmentNumber || '-';
      const phone = user.Phone || user.phone || '';

      message += `${index + 1}. *דירה ${aptNumber}*\n`;
      message += `   👤 ${userName}\n`;
      if (oneTimeAmount > 0) {
        message += `   💰 ₪${oneTimeAmount.toLocaleString()}\n`;
      }

      if (includePhones) {
        if (phone) {
          message += `   📞 ${phone}\n`;
        } else {
          message += `   ❌ אין מספר טלפון\n`;
        }
      }
      message += `\n`;
    });

    message += `${'─'.repeat(30)}\n`;
    message += `💻 *נוצר ע"י bildiapp.com*\n`;
    message += `⏰ ${new Date().toLocaleString('he-IL')}`;

    // Send WhatsApp message (no phone number = user chooses contact)
    const whatsappTab = sendWhatsAppMessage(message, null);

    if (!whatsappTab) {
      alert('❌ חלון WhatsApp נחסם על ידי הדפדפן. אנא אשר חלונות קופצים.');
    }
  };

  // Print unpaid one-time payment users list
  const printUnpaidOneTimeList = () => {
    if (usersWithoutOneTimePayment.length === 0) {
      alert('אין דיירים שלא שילמו תשלום חד פעמי');
      return;
    }

    const userData = JSON.parse(localStorage.getItem('user'));
    const buildingAddress = userData?.buildingAddress || 'הבניין';
    const oneTimeAmount = getOneTimePaymentAmount();
    const totalDebt = oneTimeAmount * usersWithoutOneTimePayment.length;

    // Sort users by apartment number
    const sortedUsers = [...usersWithoutOneTimePayment].sort((a, b) => {
      const numA = parseInt(a.ApartmentNumber || a.apartmentNumber) || 0;
      const numB = parseInt(b.ApartmentNumber || b.apartmentNumber) || 0;
      return numA - numB;
    });

    const printContent = `
      <!DOCTYPE html>
      <html dir="rtl" lang="he">
      <head>
        <meta charset="UTF-8">
        <title>דיירים שלא שילמו תשלום חד פעמי</title>
        <style>
          * { box-sizing: border-box; margin: 0; padding: 0; }
          body {
            font-family: 'Segoe UI', Tahoma, Arial, sans-serif;
            padding: 20px;
            direction: rtl;
            color: #333;
          }
          .header {
            text-align: center;
            margin-bottom: 25px;
            padding-bottom: 15px;
            border-bottom: 2px solid #dc3545;
          }
          .header h1 {
            color: #dc3545;
            font-size: 24px;
            margin-bottom: 8px;
          }
          .header .building {
            font-size: 16px;
            color: #666;
            margin-bottom: 5px;
          }
          .header .date {
            font-size: 14px;
            color: #888;
          }
          .summary {
            background: #f8f9fa;
            padding: 15px;
            border-radius: 8px;
            margin-bottom: 20px;
            display: flex;
            justify-content: space-around;
            flex-wrap: wrap;
            gap: 10px;
          }
          .summary-item {
            text-align: center;
          }
          .summary-item .label {
            font-size: 12px;
            color: #666;
          }
          .summary-item .value {
            font-size: 18px;
            font-weight: bold;
            color: #dc3545;
          }
          table {
            width: 100%;
            border-collapse: collapse;
            margin-top: 15px;
          }
          th {
            background: #dc3545;
            color: white;
            padding: 12px 8px;
            text-align: right;
            font-weight: 600;
          }
          td {
            padding: 10px 8px;
            border-bottom: 1px solid #eee;
            text-align: right;
          }
          tr:nth-child(even) { background: #f9f9f9; }
          tr:hover { background: #fff3f3; }
          .row-number {
            width: 40px;
            text-align: center;
            color: #888;
            font-size: 12px;
          }
          .footer {
            margin-top: 30px;
            text-align: center;
            font-size: 12px;
            color: #888;
            padding-top: 15px;
            border-top: 1px solid #eee;
          }
          @media print {
            body { padding: 10px; }
            .header { margin-bottom: 15px; }
          }
        </style>
      </head>
      <body>
        <div class="header">
          <h1>🏠 דיירים שלא שילמו תשלום חד פעמי</h1>
          <div class="building">${buildingAddress}</div>
          <div class="date">תאריך: ${new Date().toLocaleDateString('he-IL')}</div>
        </div>

        <div class="summary">
          <div class="summary-item">
            <div class="label">מספר דיירים</div>
            <div class="value">${usersWithoutOneTimePayment.length}</div>
          </div>
          ${oneTimeAmount > 0 ? `
          <div class="summary-item">
            <div class="label">סכום לתשלום</div>
            <div class="value">₪${oneTimeAmount.toLocaleString()}</div>
          </div>
          <div class="summary-item">
            <div class="label">סה"כ חוב</div>
            <div class="value">₪${totalDebt.toLocaleString()}</div>
          </div>
          ` : ''}
        </div>

        <table>
          <thead>
            <tr>
              <th class="row-number">#</th>
              <th>שם דייר</th>
              <th>דירה</th>
              <th>טלפון</th>
              <th>אימייל</th>
              ${oneTimeAmount > 0 ? '<th>סכום</th>' : ''}
            </tr>
          </thead>
          <tbody>
            ${sortedUsers.map((user, index) => {
              const userName = user.FullName || user.fullName || `${user.FirstName || user.firstName || ''} ${user.LastName || user.lastName || ''}`.trim() || '-';
              const aptNumber = user.ApartmentNumber || user.apartmentNumber || '-';
              const phone = user.Phone || user.phone || '-';
              const email = user.Email || user.email || '-';
              return `
                <tr>
                  <td class="row-number">${index + 1}</td>
                  <td>${userName}</td>
                  <td>${aptNumber}</td>
                  <td>${phone}</td>
                  <td>${email}</td>
                  ${oneTimeAmount > 0 ? `<td>₪${oneTimeAmount.toLocaleString()}</td>` : ''}
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>

        <div class="footer">
          נוצר ע"י bildiapp.com | ${new Date().toLocaleString('he-IL')}
        </div>
      </body>
      </html>
    `;

    const printWindow = window.open('', '_blank');
    if (printWindow) {
      printWindow.document.write(printContent);
      printWindow.document.close();
      printWindow.focus();
      setTimeout(() => {
        printWindow.print();
      }, 250);
    } else {
      alert('❌ חלון ההדפסה נחסם על ידי הדפדפן. אנא אשר חלונות קופצים.');
    }
  };

  // Updated handleEditPayment to handle new payment methods
  const handleEditPayment = async (groupedPayment) => {
    const latestPayment = groupedPayment.paymentDetails
      .sort((a, b) => new Date(b.date || b.Date) - new Date(a.date || a.Date))[0];


    const PaymentId = latestPayment.id || latestPayment.paymentId || latestPayment.Id || latestPayment.PaymentId || latestPayment.paymentID;

    if (!PaymentId) {
      alert('שגיאה: לא נמצא מזהה תשלום');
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
    setCheckNumber(latestPayment.checkNumber || latestPayment.CheckNumber || "");

    const paymentTypeText = latestPayment.paymentType || latestPayment.PaymentType;
    // Set payment type based on the payment's PaymentType field
    if (paymentTypeText === "חד פעמי") {
      setPaymentType("one_time");
    } else {
      setPaymentType("regular");
    }

    // Updated payment method mapping
    const method = latestPayment.paymentMethod || latestPayment.PaymentMethod;
    let methodId = "cash"; // default
    if (method === "צ'ק") {
      methodId = "check";
    } else if (method === "העברה בנקאית") {
      methodId = "bank_transfer";
    } else if (method === "מזומן") {
      methodId = "cash";
    }
    setPaymentMethod(methodId);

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
    setIsProcessing(true);

    try {
      const userData = JSON.parse(localStorage.getItem('user'));
      const buildingId = userData?.buildingId;

      // Get email from multiple sources - current email, original payment, or group (optional)
      const tenantEmail = email ||
        originalPaymentData?.tenantEmail ||
        originalPaymentData?.TenantEmail ||
        originalPaymentData?.userEmail ||
        originalPaymentData?.UserEmail ||
        originalPaymentData?.groupTenantEmail ||
        (originalPaymentData?.groupTenantEmails?.length > 0 ? originalPaymentData.groupTenantEmails[0] : null) ||
        "";

      // Get payment type text based on paymentType state
      const paymentTypeText = paymentType === "one_time" ? "חד פעמי" : "ועד בית";

      // Get the month from the original payment being edited
      const originalMonth = originalPaymentData?.paymentMonth || originalPaymentData?.PaymentMonth;
      const selectedMonth = originalMonth ? parseInt(originalMonth) : (selectedMonths.length > 0 ? parseInt(selectedMonths[0]) : 1);

      const updatedPaymentData = {
        PaymentId: editingPaymentId,
        BuildingId: buildingId,
        ApartmentNumber: apartmentNumber,
        BuildingNumber: buildingNumber,
        Date: new Date(`${paymentYear}-${String(selectedMonth).padStart(2, '0')}-01T12:00:00`).toISOString(),
        Amount: parseFloat(amount),
        PaymentMethod: getPaymentMethodName(paymentMethod),
        PaymentType: paymentTypeText,
        AdditionalDetails: additionalPaymentDetails,
        CheckNumber: paymentMethod === "check" ? checkNumber : null,
        TenantEmail: tenantEmail,
        CardLastFour: null,
        PaymentMonth: selectedMonth,
        PaymentYear: parseInt(paymentYear)
      };

      const response = await UpdatePaymentVaad(updatedPaymentData);

      if (response.success) {
        await fetchPayments();
        setIsProcessing(false);

        setTimeout(() => {
          const emailSavedMessage = response.emailSaved ? 'הקבלה עודכנה ונשמרה במערכת' : 'הקבלה עודכנה';
          alert(`התשלום עודכן בהצלחה!\n${emailSavedMessage}`);
          resetFormFields();
          setEditingPaymentId(null);
          setOriginalPaymentData(null);
          setCurrentView("list");
        }, 1000);
      } else {
        throw new Error(response.message || 'Update failed');
      }

    } catch (error) {
      setIsProcessing(false);

      let errorMessage = 'Unknown error occurred';
      if (error.message) {
        try {
          const errorObj = JSON.parse(error.message);
          errorMessage = errorObj.message || errorObj.title || error.message;
        } catch {
          errorMessage = error.message;
        }
      }

      alert(`שגיאה בעדכון התשלום: ${errorMessage}`);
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
    setPaymentType("regular"); // Default to תשלום ועד בית
    setPaymentMethod("cash");
    setCheckNumber("");
    setVaadMonthlyError("");
  };

  // Handler for creating a new payment
  const handleNewPayment = () => {
    resetFormFields();
    setCurrentView("form");
  };

  // Filter grouped payments based on search term and apartment filter
  const filteredGroupedPayments = groupedPayments
    .map(group => {
      // Filter payments based on payment type
      // By default: show only "ועד בית" payments (exclude "חד פעמי")
      // When checkbox is checked: show only "חד פעמי" payments
      const filteredPayments = group.paymentDetails?.filter(payment => {
        const paymentType = payment.paymentType || payment.PaymentType || payment.type || '';
        // Check for one-time payment - handles "חד פעמי", "תשלום חד פעמי", etc.
        const isOneTimePayment = paymentType.includes("חד פעמי");

        if (showOneTimePaymentsOnly) {
          return isOneTimePayment; // Show only one-time payments
        } else {
          return !isOneTimePayment; // Show only regular payments (ועד בית)
        }
      }) || [];

      // If no payments match the filter, return null to filter it out later
      if (filteredPayments.length === 0) {
        return null;
      }

      // Recalculate group totals based on filtered payments
      const totalAmount = filteredPayments.reduce((sum, p) => sum + (p.amount || p.Amount || 0), 0);
      const months = new Set(filteredPayments.map(p => new Date(p.date || p.Date).getMonth() + 1));
      const paymentMethods = new Set(filteredPayments.map(p => p.paymentMethod || p.PaymentMethod));

      return {
        ...group,
        paymentDetails: filteredPayments,
        totalAmount,
        months: Array.from(months).sort((a, b) => a - b),
        paymentMethods: Array.from(paymentMethods)
      };
    })
    .filter(group => {
      if (!group) return false;

      // Year filter (chips above the table)
      if (yearFilter !== 'all' && String(group.year) !== yearFilter) return false;

      // Unpaid filter - show only apartments that haven't paid for current month in current year
      if (showUnpaidOnly) {
        const currentMonth = new Date().getMonth() + 1;
        const currentYear = new Date().getFullYear();

        // Check if this group is for current year and doesn't have current month payment
        const isCurrentYear = group.year === currentYear;
        const hasCurrentMonthPayment = group.months.includes(currentMonth);

        // Only show if it's current year and doesn't have current month payment
        if (!isCurrentYear || hasCurrentMonthPayment) {
          return false;
        }
      }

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

  // Get apartments that have paid one-time payment
  const apartmentsWithOneTimePayment = useMemo(() => {
    const apartments = new Set();
    groupedPayments.forEach(group => {
      const hasOneTimePayment = group.paymentDetails?.some(payment =>
        payment.PaymentType === "חד פעמי" || payment.paymentType === "חד פעמי"
      );
      if (hasOneTimePayment && group.apartmentNumber) {
        apartments.add(group.apartmentNumber.toString());
      }
    });
    return apartments;
  }, [groupedPayments]);

  // Get users who haven't paid one-time payment
  const usersWithoutOneTimePayment = useMemo(() => {
    if (!showUnpaidOneTimeOnly || !users.length) return [];

    return users.filter(user => {
      const userApartment = user.ApartmentNumber?.toString() || user.apartmentNumber?.toString();
      return userApartment && !apartmentsWithOneTimePayment.has(userApartment);
    });
  }, [users, apartmentsWithOneTimePayment, showUnpaidOneTimeOnly]);

  // Get unique apartment numbers for filter dropdown
  const getUniqueApartmentNumbers = () => {
    const apartmentNumbers = groupedPayments.map(group => group.apartmentNumber?.toString()).filter(Boolean);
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
    const userData = JSON.parse(localStorage.getItem('user') || '{}');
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
      <div key={`grid-${uniqueId}`} className={styles.monthsGrid}>
        {monthsArray.map((month, index) => (
          <span key={`month-${uniqueId}-${month}-${index}`} className={styles.monthItem}>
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
      paymentYear,
      paymentType
    );
    setAlreadyPaidMonths(paidMonths);

    // Initialize selectedMonths based on payment type
    // If "one_time" payment is selected, only select current month
    // Otherwise, initialize with paid months
    if (paymentType === "one_time") {
      const currentMonth = String(new Date().getMonth() + 1).padStart(2, '0');
      setSelectedMonths([currentMonth]);
    } else {
      setSelectedMonths(paidMonths);
    }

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

  useEffect(() => {
    if (apartmentNumber && paymentYear) {
      const tenantEmail = selectedTenant?.email || null;

      const paidMonths = calculateAlreadyPaidMonths(
        tenantEmail,
        apartmentNumber,
        paymentYear,
        paymentType
      );

      setAlreadyPaidMonths(paidMonths);

      if (paymentType === "one_time") {
        const currentMonth = String(new Date().getMonth() + 1).padStart(2, '0');
        setSelectedMonths([currentMonth]);
      } else {
        setSelectedMonths(paidMonths);
      }
    } else {
      // Clear paid months if we don't have apartment or year
      setAlreadyPaidMonths([]);
    }
  }, [apartmentNumber, paymentYear, selectedTenant, groupedPayments, paymentType]);

  // Additional useEffect to ensure alreadyPaidMonths are always included in selectedMonths
  // BUT: If payment type is "one_time", skip this and only keep current month selected
  useEffect(() => {
    if (paymentType === "one_time") {
      return;
    }

    if (alreadyPaidMonths.length > 0) {
      setSelectedMonths(prev => {
        const newlySelected = prev.filter(month => !alreadyPaidMonths.includes(month));
        const combined = [...new Set([...alreadyPaidMonths, ...newlySelected])].sort();
        return combined;
      });
    }
  }, [alreadyPaidMonths, paymentType]);

  const resetForm = () => {
    setIsPaymentComplete(false);
    setCompletedPaymentData(null);
    resetFormFields();
    setCurrentView("list");
  };

  // Handle WhatsApp share for completed payment
  const handleCompletedPaymentWhatsApp = async () => {
    if (!completedPaymentData) {
      alert('❌ אין נתוני תשלום זמינים לשיתוף');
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
        paymentType: completedPaymentData.paymentType, // Add payment type for WhatsApp message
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
      alert('❌ שגיאה בשיתוף ל-WhatsApp');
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
  const getProcessingMessage = () => {
    const newMonthsCount = getNewlySelectedMonths().length;
    if (newMonthsCount > 1) {
      return `יוצר ${newMonthsCount} תשלומים...`;
    } else {
      return "יוצר תשלום...";
    }
  };

  const getSubmitButtonText = () => {
    if (isProcessing) {
      return getProcessingMessage();
    }

    const newMonthsCount = getNewlySelectedMonths().length;
    if (newMonthsCount > 1) {
      return `צור ${newMonthsCount} תשלומים וקבל קבלות`;
    } else {
      return "שלם עכשיו וקבל קבלה";
    }
  };

  // View Details Modal Component
  const ViewDetailsModal = () => {
    if (!viewModalVisible || !selectedPaymentForView) return null;

    const group = selectedPaymentForView;

    return (
      <PaymentDetailsModal
        group={group}
        onClose={handleCloseViewModal}
        onEdit={() => {
          handleCloseViewModal();
          handleEditPayment(group);
        }}
        onViewReceipts={group.hasReceipts ? () => {
          handleCloseViewModal();
          handleViewReceipt(group);
        } : null}
        onViewEmail={group.hasEmailFiles ? () => {
          handleCloseViewModal();
          handleViewEmail(group);
        } : null}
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
  const unpaidMonthsCount = months.filter((m) => !alreadyPaidMonths.includes(m.value)).length;
  const submitDisabled =
    isProcessing ||
    !apartmentNumber ||
    (isEditMode ? selectedMonths.length === 0 : (paymentType === "one_time" ? selectedMonths.length === 0 : newMonths.length === 0)) ||
    !paymentYear ||
    !amount ||
    (!isEditMode && !selectedTenant);

  const availableYears = [...new Set(groupedPayments.map((g) => g.year).filter(Boolean))]
    .sort((a, b) => b - a)
    .slice(0, 3);

  const resetToFirstPage = (fn) => (value) => {
    fn(value);
    setCurrentPage(1);
  };
  // The three filter flags are shown as one set of mutually exclusive pills.
  const listMode = showUnpaidOneTimeOnly ? "unpaidOneTime" : showUnpaidOnly ? "unpaid" : showOneTimePaymentsOnly ? "oneTime" : "all";
  const setListMode = (mode) => {
    setShowUnpaidOnly(mode === "unpaid");
    setShowOneTimePaymentsOnly(mode === "oneTime");
    setShowUnpaidOneTimeOnly(mode === "unpaidOneTime");
    setCurrentPage(1);
  };
  const hasActiveFilters = !!searchTerm || !!selectedApartmentFilter || yearFilter !== "all" || listMode !== "all";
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
        totalCount={groupedPayments.length}
        summary={`סה״כ ${ils(filteredTotalAmount)} · ${filteredPaymentsCount.toLocaleString('he-IL')} תשלומים`}
        search={searchTerm}
        onSearch={resetToFirstPage(setSearchTerm)}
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
          setSearchTerm("");
          setSelectedApartmentFilter("");
          setShowOneTimePaymentsOnly(false);
          setShowUnpaidOnly(false);
          setShowUnpaidOneTimeOnly(false);
          setYearFilter("all");
          setCurrentPage(1);
        }}
        isLoading={isLoadingPayments}
        error={paymentsError}
        onRetry={fetchPayments}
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
        onOpenGroup={handleViewDetails}
        pageActions={{
          onNewPayment: handleNewPayment,
          onExportAll: () => exportToExcel(true),
          onExportPage: () => exportToExcel(false),
          isExporting,
          onOpenYearly: () => setShowStatusOverview(true),
          onOpenExcelUpload: () => setShowExcelUpload(true),
        }}
        unpaidOneTime={{
          isLoading: isLoadingUsers,
          users: usersWithoutOneTimePayment,
          onPrint: printUnpaidOneTimeList,
          onWhatsApp: (withPhones) => sendWhatsAppUnpaidOneTimeList(withPhones),
        }}
      />

      {isFormOpen && (
        <PaymentFormModal
          isEdit={isEditMode}
          onClose={() => (isEditMode ? handleCancelEdit() : setCurrentView("list"))}
          canEscape={!showOneTimeWarning && !isProcessing && !confirmDialog}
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
          paymentType={paymentType}
          onPaymentType={handlePaymentTypeChange}
          paymentYear={paymentYear}
          onPaymentYear={setPaymentYear}
          yearOptions={generateYearOptions()}
          months={months}
          alreadyPaidMonths={alreadyPaidMonths}
          selectedMonths={selectedMonths}
          onToggleMonth={handleMonthToggle}
          onSelectAllMonths={handleSelectAllMonths}
          selectAllLabel={newMonths.length === unpaidMonthsCount ? "בטל בחירת חודשים חדשים" : "בחר כל החודשים הפנויים"}
          onDeletePaidMonth={handleDeleteMonthPaymentDirect}
          deletingMonth={deletingMonth}
          isProcessing={isProcessing}
          amount={amount}
          onAmount={setAmount}
          amountInfo={{
            auto: autoAmount && autoAmount > 0 ? autoAmount : 0,
            isLoading: isLoadingVaadMonthly,
            error: vaadMonthlyError,
            showMissing: !!selectedTenant && !isLoadingVaadMonthly && !(autoAmount > 0),
          }}
          summary={
            amount && newMonths.length > 0
              ? {
                  monthly: parseFloat(amount) || 0,
                  count: newMonths.length,
                  names: getNewlySelectedMonthNames(),
                  total: calculateTotalAmount(),
                  records: isEditMode ? 0 : newMonths.length,
                }
              : null
          }
          paymentMethod={paymentMethod}
          paymentMethods={paymentMethods}
          onPaymentMethod={setPaymentMethod}
          checkNumber={checkNumber}
          onCheckNumber={setCheckNumber}
          email={email}
          onEmail={setEmail}
          notes={additionalPaymentDetails}
          onNotes={setAdditionalPaymentDetails}
          submitLabel={isEditMode ? (isProcessing ? "מעדכן תשלום..." : "עדכן תשלום") : getSubmitButtonText()}
          submitDisabled={submitDisabled}
          onSubmit={isEditMode ? handleUpdatePayment : handlePreSubmit}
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
            type: paymentType === "one_time" ? "תשלום חד פעמי" : "תשלום וועד בית",
            method: getPaymentMethodName(paymentMethod),
            checkNumber: paymentMethod === "check" ? checkNumber : "",
            monthly: parseFloat(amount) || 0,
            monthsCount: newMonths.length,
            paymentsCount: completedPaymentData?.paymentDetails?.length ?? newMonths.length,
            notes: additionalPaymentDetails,
            email,
          }}
        />
      )}

      <ViewDetailsModal />
      <ReceiptModal />
      <EmailFilesModal />

      {/* One-Time Payment Warning Modal (legacy styling, opens above the form modal) */}
      {showOneTimeWarning && (
        <div className={styles.modalOverlay} onClick={handleCancelOneTimePayment}>
          <div className={`${styles.modal} ${styles.warningModal}`} onClick={(e) => e.stopPropagation()}>
            <div className={styles.modalHeader}>
              <h2 className={styles.modalTitle}>⚠️ תשלום חד פעמי קיים</h2>
              <button
                className={styles.modalCloseBtn}
                onClick={handleCancelOneTimePayment}
                aria-label="סגור"
              >
                <X size={20} />
              </button>
            </div>
            <div className={styles.modalContent}>
              <p className={styles.warningText}>
                קיים כבר תשלום חד פעמי עבור דירה זו. להלן פרטי התשלומים הקודמים:
              </p>
              <div className={styles.existingPaymentsList}>
                {existingOneTimePayments.map((payment, index) => (
                  <div key={payment.paymentId || index} className={styles.existingPaymentItem}>
                    <div className={styles.existingPaymentRow}>
                      <span className={styles.existingPaymentLabel}>תאריך:</span>
                      <span className={styles.existingPaymentValue}>
                        {new Date(payment.date).toLocaleDateString('he-IL')}
                      </span>
                    </div>
                    <div className={styles.existingPaymentRow}>
                      <span className={styles.existingPaymentLabel}>סכום:</span>
                      <span className={styles.existingPaymentValue}>₪{payment.amount?.toLocaleString()}</span>
                    </div>
                    <div className={styles.existingPaymentRow}>
                      <span className={styles.existingPaymentLabel}>אמצעי תשלום:</span>
                      <span className={styles.existingPaymentValue}>{payment.paymentMethod}</span>
                    </div>
                    {payment.tenantName && (
                      <div className={styles.existingPaymentRow}>
                        <span className={styles.existingPaymentLabel}>שם הדייר:</span>
                        <span className={styles.existingPaymentValue}>{payment.tenantName}</span>
                      </div>
                    )}
                  </div>
                ))}
              </div>
              <p className={styles.warningQuestion}>
                האם אתה בטוח שברצונך להוסיף תשלום חד פעמי נוסף?
              </p>
            </div>
            <div className={styles.modalFooter}>
              <button
                className={`${styles.button} ${styles.buttonSecondary}`}
                onClick={handleCancelOneTimePayment}
              >
                ביטול
              </button>
              <button
                className={`${styles.button} ${styles.buttonPrimary}`}
                onClick={handleConfirmOneTimePayment}
              >
                המשך בתשלום
              </button>
            </div>
          </div>
        </div>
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

      {/* Success Animation */}
      {showSuccessAnimation && (
        <div className={styles.successOverlay}>
          <div className={styles.successCircle}>
            <svg className={styles.successCheckmark} viewBox="0 0 52 52">
              <path className={styles.checkmarkPath} fill="none" d="M14.1 27.2l7.1 7.2 16.7-16.8"/>
            </svg>
          </div>
        </div>
      )}

      {confirmDialog}
    </>
  );
}
