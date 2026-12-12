import React, { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import './InvoiceScanner.css'; // Import scanner styles
import InvoiceScanner from './InvoiceScanner'; // Import the scanner component
import ExpenseExcelUpload from './ExpenseExcelUpload'; // Import the Excel upload component
import ExpenseForm from './ExpenseForm'; // Add / edit expense dialog
import SearchableSelect from '../../components/ui/SearchableSelect';
import { Icon, Dialog, ToggleRow, btnPrimary, btnOutline, iconButton } from '../../components/ui/kit';
import { addExpenses, updateExpenses, deleteExpenses, getExpenses } from '../../Fetch/fetchExpenses';
import { deleteImage, getImage } from '../../Fetch/fetchUploadImage';

// ---------------------------------------------------------------------------
// UI helpers
// ---------------------------------------------------------------------------

const COLUMN_CONFIG = {
  date: { label: 'תאריך', sortable: true, icon: 'calendar_today' },
  description: { label: 'תיאור', sortable: true, icon: 'notes' },
  category: { label: 'קטגוריה', sortable: true, icon: 'sell' },
  expenseType: { label: 'סוג הוצאה', sortable: true, icon: 'swap_vert' },
  paymentMethod: { label: 'אמצעי תשלום', sortable: true, icon: 'credit_card' },
  vendor: { label: 'ספק', sortable: true, icon: 'storefront' },
  amount: { label: 'סכום (₪)', sortable: true, icon: 'payments' },
  invoice: { label: 'חשבונית', sortable: false, icon: 'receipt_long' },
  actions: { label: 'פעולות', sortable: false, icon: 'more_horiz' }
};

const MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];

const formatAmount = (value) =>
  `₪${(parseFloat(value) || 0).toLocaleString('he-IL', { maximumFractionDigits: 2 })}`;

const formatDate = (value) => (value ? new Date(value).toLocaleDateString('he-IL') : '-');

// yyyy-mm-dd in local time (toISOString would shift to UTC and lose a day in Israel)
const toDateInputValue = (value) => {
  if (!value) return '';
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value)) return value.slice(0, 10);
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const hasInvoiceFile = (expense) => !!(expense.invoiceImage || expense.receiptImageURL);

// Column Settings Modal Component
const ColumnSettingsModal = ({ isOpen, onClose, visibleColumns, toggleColumn, resetColumns, isDragEnabled, toggleDragEnabled }) => {
  if (!isOpen) return null;

  return (
    <Dialog
      title="הגדרות עמודות"
      subtitle="בחר אילו עמודות להציג בטבלה"
      icon="view_column"
      onClose={onClose}
      footer={(
        <>
          <button type="button" onClick={resetColumns} className={btnOutline} title="איפוס להגדרות ברירת המחדל">
            <Icon name="restart_alt" />
            איפוס
          </button>
          <button type="button" onClick={onClose} className={btnPrimary}>
            <Icon name="check" />
            סגור
          </button>
        </>
      )}
    >
      <div className="flex flex-col gap-gutter-md">
        <ToggleRow
          checked={isDragEnabled}
          onChange={toggleDragEnabled}
          icon="drag_indicator"
          label="שינוי סדר עמודות"
          hint={isDragEnabled ? 'מאופשר — גרור כותרות עמודות לשינוי הסדר' : 'כבוי'}
        />
        <div className="flex flex-col gap-gutter-xs">
          {Object.entries(COLUMN_CONFIG).map(([key, { label, icon }]) => (
            <ToggleRow
              key={key}
              checked={!!visibleColumns[key]}
              onChange={() => toggleColumn(key)}
              icon={icon}
              label={label}
            />
          ))}
        </div>
      </div>
    </Dialog>
  );
};

// Sort Menu Component
const SortMenu = ({ isOpen, columnKey, columnLabel, position, onClose, onSort, currentSort }) => {
  if (!isOpen) return null;

  const isCurrentColumn = currentSort.field === columnKey;
  const currentDirection = isCurrentColumn ? currentSort.order : null;
  const left = Math.max(8, Math.min(position.x, window.innerWidth - 248));

  const option = (direction, icon, label) => {
    const active = isCurrentColumn && currentDirection === direction;
    return (
      <button
        type="button"
        onClick={() => {
          onSort(columnKey, direction);
          onClose();
        }}
        className={`w-full flex items-center gap-gutter-sm px-gutter-md py-gutter-sm rounded font-label text-label-lg text-right transition-colors duration-state-change ${
          active ? 'bg-light-surface-container text-light-primary' : 'text-light-on-surface hover:bg-light-surface-container-low'
        }`}
      >
        <Icon name={icon} />
        <span className="flex-1">{label}</span>
        {active && <Icon name="check" className="text-light-primary" />}
      </button>
    );
  };

  return createPortal(
    <>
      <div className="fixed inset-0 z-[999]" onClick={onClose} />
      <div
        className="tw fixed z-[1000] w-60 p-gutter-xs rounded-md border border-light-outline-variant bg-light-surface-container-lowest shadow-lg font-body"
        dir="rtl"
        style={{ top: `${position.y + 4}px`, left: `${left}px` }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-gutter-sm px-gutter-sm py-gutter-xs mb-gutter-xs border-b border-light-outline-variant">
          <span className="font-label text-label-md text-light-on-surface-variant">מיון: {columnLabel}</span>
          <button
            type="button"
            onClick={onClose}
            aria-label="סגור"
            className="w-7 h-7 rounded text-light-on-surface-variant hover:bg-light-surface-container-low inline-flex items-center justify-center"
          >
            <Icon name="close" className="text-[16px]" />
          </button>
        </div>
        {option('asc', 'arrow_upward', 'מיון עולה (א-ת)')}
        {option('desc', 'arrow_downward', 'מיון יורד (ת-א)')}
      </div>
    </>,
    document.body
  );
};

// Mobile expense card (vaad_4) with an action sheet
const MobileExpenseCard = ({ expense, onEdit, onDelete, onViewInvoice }) => {
  const [showMenu, setShowMenu] = useState(false);
  const meta = [expense.category || 'ללא קטגוריה', expense.paymentMethod].filter(Boolean).join(' • ');

  const run = (fn) => () => {
    setShowMenu(false);
    fn();
  };

  return (
    <article className="relative rounded-md bg-light-surface-container-lowest border border-light-outline-variant">
      <button
        type="button"
        onClick={() => setShowMenu(true)}
        className="w-full text-right p-gutter-md flex flex-col gap-gutter-xs active:bg-light-surface-container-low"
        aria-label={`פעולות עבור ${expense.description || 'הוצאה'}`}
      >
        <div className="flex items-start justify-between gap-gutter-sm w-full">
          <span className="font-label text-label-lg text-light-on-surface min-w-0 break-words">{expense.description}</span>
          <span className="font-mono text-mono-md text-light-error tabular-nums shrink-0" dir="ltr">{formatAmount(expense.amount)}</span>
        </div>
        <div className="flex items-center justify-between gap-gutter-sm w-full text-light-on-surface-variant">
          <span className="font-body text-label-md truncate">{meta}</span>
          <span className="font-mono text-label-sm tabular-nums shrink-0" dir="ltr">{formatDate(expense.date)}</span>
        </div>
        {(expense.vendor || hasInvoiceFile(expense)) && (
          <div className="flex items-center gap-gutter-sm w-full text-light-on-surface-variant">
            {expense.vendor && <span className="font-body text-label-md truncate">{expense.vendor}</span>}
            {hasInvoiceFile(expense) && (
              <span className="inline-flex items-center gap-[2px] font-label text-label-sm text-light-primary shrink-0">
                <Icon name="attach_file" className="text-[14px]" />
                חשבונית
              </span>
            )}
          </div>
        )}
      </button>

      {showMenu && (
        <Dialog title={expense.description || 'הוצאה'} subtitle={`${formatAmount(expense.amount)} · ${formatDate(expense.date)}`} onClose={() => setShowMenu(false)}>
          <div className="flex flex-col gap-gutter-xs">
            <button type="button" onClick={run(onEdit)} className="w-full flex items-center gap-gutter-sm px-gutter-md py-gutter-md rounded-md text-right font-label text-label-lg text-light-on-surface hover:bg-light-surface-container-low">
              <Icon name="edit" className="text-light-primary" />
              עריכת הוצאה
            </button>
            {hasInvoiceFile(expense) && (
              <button
                type="button"
                onClick={run(() => onViewInvoice(expense.invoiceImage || expense.receiptImageURL))}
                className="w-full flex items-center gap-gutter-sm px-gutter-md py-gutter-md rounded-md text-right font-label text-label-lg text-light-on-surface hover:bg-light-surface-container-low"
              >
                <Icon name="receipt_long" className="text-light-primary" />
                הצג חשבונית
              </button>
            )}
            <button type="button" onClick={run(onDelete)} className="w-full flex items-center gap-gutter-sm px-gutter-md py-gutter-md rounded-md text-right font-label text-label-lg text-light-error hover:bg-light-error-container">
              <Icon name="delete" />
              מחיקה
            </button>
          </div>
        </Dialog>
      )}
    </article>
  );
};

const Expenses = () => {
  // State variables
  const [expenses, setExpenses] = useState([]);
  const [filteredExpenses, setFilteredExpenses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [buildingId, setBuildingId] = useState(null);
  const [isMobile, setIsMobile] = useState(false);

  const [selectedMonth, setSelectedMonth] = useState('');
  const [selectedYear, setSelectedYear] = useState('');

  // Column visibility state
  const [visibleColumns, setVisibleColumns] = useState(() => {
    const saved = localStorage.getItem('expensesTable_visibleColumns');
    return saved ? JSON.parse(saved) : {
      date: true,
      description: true,
      category: true,
      expenseType: true,
      paymentMethod: true,
      vendor: true,
      amount: true,
      invoice: true,
      actions: true
    };
  });

  // Column order state
  const [columnOrder, setColumnOrder] = useState(() => {
    const saved = localStorage.getItem('expensesTable_columnOrder');
    return saved ? JSON.parse(saved) : ['date', 'description', 'category', 'expenseType', 'paymentMethod', 'vendor', 'amount', 'invoice', 'actions'];
  });

  // Drag and drop enabled state
  const [isDragEnabled, setIsDragEnabled] = useState(() => {
    const saved = localStorage.getItem('expensesTable_dragEnabled');
    return saved ? JSON.parse(saved) : false;
  });

  // Sort menu state
  const [sortMenuState, setSortMenuState] = useState({
    isOpen: false,
    columnKey: null,
    columnLabel: null,
    position: { x: 0, y: 0 }
  });

  const [showColumnSettings, setShowColumnSettings] = useState(false);
  const [showSuccessAnimation, setShowSuccessAnimation] = useState(false);

  const [currentPage, setCurrentPage] = useState(1);
  const [expensesPerPage, setExpensesPerPage] = useState(10);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('');
  const [activeTab, setActiveTab] = useState('all');
  const [editingExpense, setEditingExpense] = useState(null); // Changed from editingId
  const [newExpense, setNewExpense] = useState({
    date: '',
    description: '',
    amount: '',
    category: 'תחזוקה שוטפת',
    expenseType: 'משתנה',
    paymentMethod: 'מזומן', // Added payment method
    vendor: '',
    invoiceNumber: '',
    invoiceImage: '',
    paidTo: '',
    receiptImageURL: '',
    uploadedFile: null
  });
  const [showForm, setShowForm] = useState(false);
  const [showScanner, setShowScanner] = useState(false);
  const [showExpenseUpload, setShowExpenseUpload] = useState(false); // New state for expense upload modal
  const [isExporting, setIsExporting] = useState(false);
  const [selectedInvoiceImage, setSelectedInvoiceImage] = useState(null);
  const [showDropdown, setShowDropdown] = useState(false);
  const [sortOrder, setSortOrder] = useState('date-desc');
  const [sortField, setSortField] = useState('date');
  const [showFilters, setShowFilters] = useState(false);

  // Check payment state
  const [checks, setChecks] = useState([{ checkNumber: '', checkMaturityDate: '', amount: '' }]);

  // Validation state
  const [validationErrors, setValidationErrors] = useState({});

  // File upload related states
  const [isUploading, setIsUploading] = useState(false);
  const fileInputRef = useRef(null);
  const cameraInputRef = useRef(null);

  const getAvailableYears = React.useMemo(() => {
    const years = Array.isArray(expenses)
      ? expenses
        .map(expense => {
          const date = new Date(expense.date);
          return date.getFullYear();
        })
        .filter((year, index, arr) => arr.indexOf(year) === index)
        .sort((a, b) => b - a) // Sort descending (newest first)
      : [];
    return years;
  }, [expenses]);

  const sortExpenses = (expenses, field, order) => {
    return [...expenses].sort((a, b) => {
      let valueA, valueB;

      switch (field) {
        case 'date':
          valueA = new Date(a.date);
          valueB = new Date(b.date);
          break;
        case 'amount':
          valueA = parseFloat(a.amount) || 0;
          valueB = parseFloat(b.amount) || 0;
          break;
        case 'description':
          valueA = (a.description || '').toLowerCase();
          valueB = (b.description || '').toLowerCase();
          break;
        case 'category':
          valueA = (a.category || '').toLowerCase();
          valueB = (b.category || '').toLowerCase();
          break;
        default:
          valueA = a[field] || '';
          valueB = b[field] || '';
      }

      if (order === 'asc') {
        if (valueA < valueB) return -1;
        if (valueA > valueB) return 1;
        return 0;
      } else {
        if (valueA > valueB) return -1;
        if (valueA < valueB) return 1;
        return 0;
      }
    });
  };

  // Categories for dropdown
  const categories = [
    'תחזוקה שוטפת',
    'תיקונים',
    'חשבונות',
    'ביטוח',
    'שיפוצים',
    'אחר'
  ];

  // Expense types for dropdown
  const expenseTypes = [
    'קבועה',
    'משתנה'
  ];

  // Payment methods for dropdown - NEW
  const paymentMethods = [
    'מזומן',
    'צ\'ק',
    'העברה בנקאית',
    'ביט'
  ];

  // Column visibility functions
  const toggleColumn = (columnKey) => {
    const newVisibleColumns = {
      ...visibleColumns,
      [columnKey]: !visibleColumns[columnKey]
    };
    setVisibleColumns(newVisibleColumns);
    localStorage.setItem('expensesTable_visibleColumns', JSON.stringify(newVisibleColumns));
  };

  const resetColumns = () => {
    const defaultColumns = {
      date: true,
      description: true,
      category: true,
      expenseType: true,
      paymentMethod: true,
      vendor: true,
      amount: true,
      invoice: true,
      actions: true
    };
    const defaultOrder = ['date', 'description', 'category', 'expenseType', 'paymentMethod', 'vendor', 'amount', 'invoice', 'actions'];

    setVisibleColumns(defaultColumns);
    setColumnOrder(defaultOrder);
    localStorage.setItem('expensesTable_visibleColumns', JSON.stringify(defaultColumns));
    localStorage.setItem('expensesTable_columnOrder', JSON.stringify(defaultOrder));
  };

  const toggleDragEnabled = () => {
    const newValue = !isDragEnabled;
    setIsDragEnabled(newValue);
    localStorage.setItem('expensesTable_dragEnabled', JSON.stringify(newValue));
  };

  // Drag and drop handlers
  const handleDragStart = (e, columnKey) => {
    if (!isDragEnabled) return;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', columnKey);
  };

  const handleDragOver = (e) => {
    if (!isDragEnabled) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
  };

  const handleDrop = (e, targetColumnKey) => {
    if (!isDragEnabled) return;
    e.preventDefault();

    const sourceColumnKey = e.dataTransfer.getData('text/plain');
    if (sourceColumnKey === targetColumnKey) return;

    const newOrder = [...columnOrder];
    const sourceIndex = newOrder.indexOf(sourceColumnKey);
    const targetIndex = newOrder.indexOf(targetColumnKey);

    // Remove source and insert at target position
    newOrder.splice(sourceIndex, 1);
    newOrder.splice(targetIndex, 0, sourceColumnKey);

    setColumnOrder(newOrder);
    localStorage.setItem('expensesTable_columnOrder', JSON.stringify(newOrder));
  };

  // Statistics calculations
  const totalExpenses = Array.isArray(filteredExpenses) ? filteredExpenses.length : 0;
  const totalAmount = Array.isArray(filteredExpenses)
    ? filteredExpenses.reduce((sum, expense) => sum + (parseFloat(expense.amount) || 0), 0)
    : 0;
  const thisMonthExpenses = Array.isArray(filteredExpenses)
    ? filteredExpenses.filter(expense => {
      const expenseDate = new Date(expense.date);
      const now = new Date();
      return expenseDate.getMonth() === now.getMonth() &&
        expenseDate.getFullYear() === now.getFullYear();
    }).length
    : 0;

  // Get unique categories for dropdown filter
  const uniqueCategories = React.useMemo(() => {
    const cats = Array.isArray(expenses)
      ? expenses
        .map(e => e.category)
        .filter(cat => cat && cat !== '')
        .filter((cat, index, arr) => arr.indexOf(cat) === index)
        .sort()
      : [];
    return cats;
  }, [expenses]);

  // Mobile detection effect
  useEffect(() => {
    const checkMobile = () => {
      setIsMobile(window.innerWidth <= 768);
    };

    checkMobile();
    window.addEventListener('resize', checkMobile);

    return () => window.removeEventListener('resize', checkMobile);
  }, []);

  // Add event listener for building changes
  useEffect(() => {
    const handleBuildingChange = () => {
      fetchExpenses();
    };

    window.addEventListener('buildingChanged', handleBuildingChange);
    window.addEventListener('userDataChanged', handleBuildingChange);

    return () => {
      window.removeEventListener('buildingChanged', handleBuildingChange);
      window.removeEventListener('userDataChanged', handleBuildingChange);
    };
  }, []);

  const handleDropdownToggle = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setShowDropdown(!showDropdown);
  };

  // Close dropdown when clicking outside
  const actionGroupRef = useRef(null);
  useEffect(() => {
    if (!showDropdown) return undefined;

    const handleClickOutside = (event) => {
      if (actionGroupRef.current && !actionGroupRef.current.contains(event.target)) {
        setShowDropdown(false);
      }
    };

    // Small delay to prevent immediate closing
    const timer = setTimeout(() => {
      document.addEventListener('click', handleClickOutside);
    }, 100);

    return () => {
      clearTimeout(timer);
      document.removeEventListener('click', handleClickOutside);
    };
  }, [showDropdown]);

  // Lock page scroll while the add / edit dialog is open (ESC is handled by ExpenseForm)
  useEffect(() => {
    if (!(showForm || editingExpense)) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [showForm, editingExpense]);

  // MODAL KEYBOARD HANDLING (iOS: keep the focused field visible above the keyboard)
  useEffect(() => {
    if (!(showForm || editingExpense) || !/iPad|iPhone|iPod/.test(navigator.userAgent)) return undefined;

    const onFocus = (event) => {
      const target = event.target;
      if (!target.matches || !target.matches('[data-expense-form] input, [data-expense-form] select')) return;
      setTimeout(() => {
        target.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
      }, 300);
    };

    document.addEventListener('focusin', onFocus);
    return () => document.removeEventListener('focusin', onFocus);
  }, [showForm, editingExpense]);

  // Get buildingId from localStorage
  useEffect(() => {
    const userData = JSON.parse(localStorage.getItem('user'));
    const buildingID = userData?.buildingId;

    if (buildingID !== null && buildingID !== undefined) {
      setBuildingId(buildingID);
    } else {
      setError('לא נמצא מזהה בניין. אנא התחבר מחדש.');
      setLoading(false);
    }
  }, []);

  // Filter expenses based on search, category selection, and tab
  useEffect(() => {
    let filtered = Array.isArray(expenses) ? [...expenses] : [];

    // Filter by tab
    if (activeTab !== 'all') {
      filtered = filtered.filter(expense => expense.category === activeTab);
    }

    // Filter by category selection
    if (selectedCategory) {
      filtered = filtered.filter(expense => expense.category === selectedCategory);
    }

    // Filter by month and year - NEW FILTER
    if (selectedMonth || selectedYear) {
      filtered = filtered.filter(expense => {
        if (!expense.date) return false;

        const expenseDate = new Date(expense.date);
        const expenseMonth = expenseDate.getMonth() + 1; // getMonth() returns 0-11, we want 1-12
        const expenseYear = expenseDate.getFullYear();

        let matchesMonth = true;
        let matchesYear = true;

        if (selectedMonth) {
          matchesMonth = expenseMonth === parseInt(selectedMonth);
        }

        if (selectedYear) {
          matchesYear = expenseYear === parseInt(selectedYear);
        }

        return matchesMonth && matchesYear;
      });
    }

    // Filter by search term
    if (searchTerm) {
      filtered = filtered.filter(expense => {
        const searchLower = searchTerm.toLowerCase();
        return (
          expense.description?.toLowerCase().includes(searchLower) ||
          expense.category?.toLowerCase().includes(searchLower) ||
          expense.expenseType?.toLowerCase().includes(searchLower) ||
          expense.paymentMethod?.toLowerCase().includes(searchLower) ||
          expense.amount?.toString().includes(searchTerm) ||
          expense.date?.includes(searchTerm) ||
          (expense.vendor && expense.vendor.toLowerCase().includes(searchLower)) ||
          (expense.invoiceNumber && expense.invoiceNumber.toLowerCase().includes(searchLower)) ||
          (expense.paidTo && expense.paidTo.toLowerCase().includes(searchLower))
        );
      });
    }

    // Apply sorting
    const [field, order] = sortOrder.split('-');
    filtered = sortExpenses(filtered, field, order);

    setFilteredExpenses(filtered);
    setCurrentPage(1);
  }, [searchTerm, selectedCategory, selectedMonth, selectedYear, expenses, activeTab, sortOrder]);

  const handleSort = (field, order) => {
    setSortField(field);
    setSortOrder(`${field}-${order}`);
  };

  const handleColumnHeaderClick = (e, columnKey, columnLabel, isSortable) => {
    if (!isSortable || isDragEnabled) return;

    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    setSortMenuState({
      isOpen: true,
      columnKey: columnKey,
      columnLabel: columnLabel,
      position: {
        x: rect.left,
        y: rect.bottom
      }
    });
  };

  const closeSortMenu = () => {
    setSortMenuState({
      isOpen: false,
      columnKey: null,
      columnLabel: null,
      position: { x: 0, y: 0 }
    });
  };

  // Clear filters function
  const clearFilters = () => {
    setSearchTerm('');
    setSelectedCategory('');
    setSelectedMonth('');
    setSelectedYear('');
  };

  // Show success animation function
  const showSuccessMessage = () => {
    setShowSuccessAnimation(true);
    setTimeout(() => {
      setShowSuccessAnimation(false);
    }, 2000);
  };

  // Close modal function
  const closeModal = () => {
    setShowForm(false);
    setEditingExpense(null);
    setNewExpense({
      date: '',
      description: '',
      amount: '',
      category: 'תחזוקה שוטפת',
      expenseType: 'משתנה',
      paymentMethod: 'מזומן', // Reset payment method
      vendor: '',
      invoiceNumber: '',
      invoiceImage: '',
      paidTo: '',
      receiptImageURL: '',
      uploadedFile: null
    });
    // Reset checks array
    setChecks([{ checkNumber: '', checkMaturityDate: '', amount: '' }]);
    // Clear validation errors
    setValidationErrors({});
    // Clear file inputs
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (cameraInputRef.current) cameraInputRef.current.value = '';
  };

  // handleBackdropClick function removed - now handled by ExpensesModal component

  // Pagination
  const indexOfLastExpense = currentPage * expensesPerPage;
  const indexOfFirstExpense = indexOfLastExpense - expensesPerPage;
  const currentExpenses = filteredExpenses.slice(indexOfFirstExpense, indexOfLastExpense);
  const totalPages = Math.ceil(filteredExpenses.length / expensesPerPage);

  const paginate = (pageNumber) => {
    if (pageNumber > 0 && pageNumber <= totalPages) {
      setCurrentPage(pageNumber);
    }
  };

  // Fetch expenses from database
  const fetchExpenses = async () => {
    if (!buildingId) {
      const userData = JSON.parse(localStorage.getItem('user'));
      const currentBuildingId = userData?.buildingId;

      if (!currentBuildingId) {
        return;
      }

      setBuildingId(currentBuildingId);
    }

    const activeBuildingId = buildingId || JSON.parse(localStorage.getItem('user'))?.buildingId;

    try {
      setLoading(true);
      setError(null);


      const response = await getExpenses(activeBuildingId);
      let expensesData = response?.data || [];

      // Client-side sorting as backup (newest first)
      expensesData = expensesData.sort((a, b) => {
        const dateA = new Date(a.date);
        const dateB = new Date(b.date);

        // Primary sort: by date (newest first)
        if (dateB.getTime() !== dateA.getTime()) {
          return dateB.getTime() - dateA.getTime();
        }

        // Secondary sort: by expenseID (newest first)
        return (b.expenseID || 0) - (a.expenseID || 0);
      });

      if (expensesData.length > 0) {
      }

      setExpenses(expensesData);
    } catch (err) {
      setError('שגיאה בטעינת ההוצאות: ' + err.message);
      setExpenses([]);
    } finally {
      setLoading(false);
    }
  };

  // Load expenses when buildingId changes
  useEffect(() => {
    fetchExpenses();
  }, [buildingId]);

  // Excel Export Function
  const exportToExcel = async (exportAllPages = false) => {
    try {
      setIsExporting(true);

      // Dynamic import of SheetJS
      const XLSX = await import('xlsx');

      // Determine which data to export
      const dataToExport = exportAllPages ? filteredExpenses : currentExpenses;

      if (dataToExport.length === 0) {
        alert('אין נתונים לייצוא');
        return;
      }

      // Prepare data for Excel
      const excelData = dataToExport.map((expense, index) => ({
        'מספר רשומה': index + 1,
        'תאריך': new Date(expense.date).toLocaleDateString('he-IL'),
        'קטגוריה': expense.category || '',
        'תיאור': expense.description || '',
        'סכום': expense.amount || 0,
        'אמצעי תשלום': expense.paymentMethod || '',
        'מספר חשבונית': expense.invoiceNumber || '',
        'שולם ל': expense.paidTo || '',
        'חודש': expense.month || '',
        'שנה': expense.year || '',
        'יש קבלה': expense.receiptImageURL ? 'כן' : 'לא'
      }));

      // Create workbook
      const wb = XLSX.utils.book_new();
      const ws = XLSX.utils.json_to_sheet(excelData);

      // Set column widths
      const colWidths = [
        { wch: 8 },  // מספר רשומה
        { wch: 12 }, // תאריך
        { wch: 15 }, // קטגוריה
        { wch: 30 }, // תיאור
        { wch: 12 }, // סכום
        { wch: 15 }, // אמצעי תשלום
        { wch: 15 }, // מספר חשבונית
        { wch: 20 }, // שולם ל
        { wch: 8 },  // חודש
        { wch: 8 },  // שנה
        { wch: 10 }  // יש קבלה
      ];
      ws['!cols'] = colWidths;

      // Add worksheet to workbook
      const currentDate = new Date().toLocaleDateString('he-IL');
      const sheetName = 'הוצאות';

      XLSX.utils.book_append_sheet(wb, ws, sheetName);

      // Generate filename
      const filename = exportAllPages
        ? `הוצאות_כל_הנתונים_${currentDate.replace(/\//g, '-')}.xlsx`
        : `הוצאות_עמוד_${currentPage}_${currentDate.replace(/\//g, '-')}.xlsx`;

      // Save file
      XLSX.writeFile(wb, filename);

      alert(exportAllPages 
        ? `יוצא בהצלחה! ${dataToExport.length} הוצאות`
        : `יוצא בהצלחה! ${dataToExport.length} הוצאות (עמוד ${currentPage})`
      );

    } catch (error) {
      alert('שגיאה בייצוא הקובץ: ' + error.message);
    } finally {
      setIsExporting(false);
    }
  };

  // File upload handlers and other existing functions...
  const handleFileUpload = async (event) => {
    const file = event.target.files[0];
    if (!file) return;

    const userData = JSON.parse(localStorage.getItem('user'));
    const currentBuildingId = buildingId ?? userData?.buildingId;

    if (currentBuildingId === null || currentBuildingId === undefined) {
      alert('שגיאה: לא נמצא מזהה בניין. אנא התחבר מחדש.');
      return;
    }

    const allowedTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/gif', 'application/pdf'];
    if (!allowedTypes.includes(file.type)) {
      alert('סוג קובץ לא נתמך. אנא בחר תמונה או קובץ PDF.');
      return;
    }

    const maxSize = 10 * 1024 * 1024;
    if (file.size > maxSize) {
      alert('הקובץ גדול מדי. גודל מקסימלי: 10MB');
      return;
    }

    setIsUploading(true);

    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('buildingId', currentBuildingId.toString());

      const token = localStorage.getItem('token');
      if (!token) {
        throw new Error('No authentication token found');
      }

      const response = await fetch(`${process.env.REACT_APP_API_URL || 'https://localhost:7204'}/api/UploadImage/AddImage`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`
        },
        body: formData
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Upload failed: ${response.status} - ${errorText}`);
      }

      const uploadResult = await response.json();

      if (uploadResult.success) {
        const base64 = await convertFileToBase64(file);

        const setExpenseData = editingExpense ? setEditingExpense : setNewExpense;
        setExpenseData(prev => ({
          ...prev,
          receiptImageURL: uploadResult.data.filePath,
          invoiceImage: base64,
          uploadedFile: {
            name: uploadResult.data.fileName,
            size: file.size,
            type: file.type,
            base64: base64,
            path: uploadResult.data.filePath,
            serverData: uploadResult.data
          }
        }));

        alert('קובץ הועלה בהצלחה לשרת!');
      } else {
        throw new Error(uploadResult.message || 'Upload failed');
      }

    } catch (error) {
      if (error.message.includes('401')) {
        alert('שגיאה באימות. אנא התחבר מחדש.');
      } else {
        alert('שגיאה בהעלאת הקובץ: ' + error.message);
      }
    } finally {
      setIsUploading(false);
    }
  };

  const convertFileToBase64 = (file) => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = (error) => reject(error);
      reader.readAsDataURL(file);
    });
  };

  const handleCameraCapture = async (event) => {
    const file = event.target.files[0];
    if (!file) return;

    const userData = JSON.parse(localStorage.getItem('user'));
    const currentBuildingId = buildingId ?? userData?.buildingId;

    if (currentBuildingId === null || currentBuildingId === undefined) {
      alert('שגיאה: לא נמצא מזהה בניין. אנא התחבר מחדש.');
      return;
    }

    setIsUploading(true);

    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('buildingId', currentBuildingId.toString());

      const token = localStorage.getItem('token');
      if (!token) {
        throw new Error('No authentication token found');
      }

      const response = await fetch(`${process.env.REACT_APP_API_URL || 'https://localhost:7204'}/api/UploadImage/AddImage`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`
        },
        body: formData
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Upload failed: ${response.status} - ${errorText}`);
      }

      const uploadResult = await response.json();

      if (uploadResult.success) {
        const base64 = await convertFileToBase64(file);

        const setExpenseData = editingExpense ? setEditingExpense : setNewExpense;
        setExpenseData(prev => ({
          ...prev,
          receiptImageURL: uploadResult.data.filePath,
          invoiceImage: base64,
          uploadedFile: {
            name: uploadResult.data.fileName,
            size: file.size,
            type: file.type,
            base64: base64,
            path: uploadResult.data.filePath,
            serverData: uploadResult.data
          }
        }));

        alert('תמונה נצולמה והועלתה בהצלחה לשרת!');
      } else {
        throw new Error(uploadResult.message || 'Upload failed');
      }

    } catch (error) {
      if (error.message.includes('401')) {
        alert('שגיאה באימות. אנא התחבר מחדש.');
      } else {
        alert('שגיאה בעיבוד התמונה: ' + error.message);
      }
    } finally {
      setIsUploading(false);
    }
  };

  const formatFileSize = (bytes) => {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  };

  const removeUploadedFile = async () => {
    const expenseData = editingExpense || newExpense;
    const setExpenseData = editingExpense ? setEditingExpense : setNewExpense;

    if (expenseData.uploadedFile && expenseData.receiptImageURL) {
      try {
        await deleteImage(expenseData.receiptImageURL, buildingId);
      } catch (error) {
      }
    }

    setExpenseData(prev => ({
      ...prev,
      receiptImageURL: '',
      invoiceImage: '',
      uploadedFile: null
    }));

    if (fileInputRef.current) fileInputRef.current.value = '';
    if (cameraInputRef.current) cameraInputRef.current.value = '';
  };

  const viewInvoiceImage = async (imageData) => {
    try {
      if (imageData.startsWith('data:')) {
        setSelectedInvoiceImage(imageData);
      } else {
        const response = await getImage(imageData);

        if (response.ok) {
          const blob = await response.blob();
          const blobUrl = URL.createObjectURL(blob);
          setSelectedInvoiceImage(blobUrl);
        } else {
          throw new Error('Failed to load image from server');
        }
      }
    } catch (error) {
      alert('שגיאה בטעינת התמונה: ' + error.message);
    }
  };

  const handleAddExpense = async () => {
    // Clear previous validation errors
    setValidationErrors({});

    // Validate main fields
    const errors = {};
    if (!newExpense.date) {
      errors.date = 'שדה חובה';
    }
    if (!newExpense.description) {
      errors.description = 'שדה חובה';
    }
    if (!newExpense.amount || parseFloat(newExpense.amount) <= 0) {
      errors.amount = 'נדרש סכום תקין';
    }

    // Validate check fields if payment method is צ'ק
    if (newExpense.paymentMethod === "צ'ק") {
      const checkErrors = {};
      checks.forEach((check, index) => {
        const checkFieldErrors = {};
        if (!check.checkNumber.trim()) {
          checkFieldErrors.checkNumber = 'נדרש מספר צ\'ק';
        }
        if (!check.checkMaturityDate) {
          checkFieldErrors.checkMaturityDate = 'נדרש תאריך פירעון';
        }
        if (!check.amount || parseFloat(check.amount) <= 0) {
          checkFieldErrors.amount = 'נדרש סכום תקין';
        }
        if (Object.keys(checkFieldErrors).length > 0) {
          checkErrors[`check_${index}`] = checkFieldErrors;
        }
      });
      if (Object.keys(checkErrors).length > 0) {
        errors.checks = checkErrors;
      }
    }

    // If there are validation errors, set them and return
    if (Object.keys(errors).length > 0) {
      setValidationErrors(errors);
      return;
    }

    const activeBuildingId = buildingId || JSON.parse(localStorage.getItem('user'))?.buildingId;

    if (!activeBuildingId) {
      alert('שגיאה: לא נמצא מזהה בניין');
      return;
    }

    try {
      setLoading(true);
      setError("");

      // If payment method is צ'ק, create multiple expenses (one for each check)
      if (newExpense.paymentMethod === "צ'ק" && checks.length > 0) {
        const checkExpenses = checks.map(check => ({
          BuildingID: activeBuildingId,
          Date: newExpense.date ? new Date(newExpense.date).toISOString() : null,
          Description: newExpense.description,
          Amount: parseFloat(newExpense.amount), // Keep original amount as fallback
          Category: newExpense.category,
          ExpenseType: newExpense.expenseType,
          PaymentMethod: newExpense.paymentMethod,
          PaidTo: newExpense.paidTo,
          Vendor: newExpense.vendor,
          InvoiceNumber: newExpense.invoiceNumber,
          ReceiptImageURL: newExpense.receiptImageURL,
          SupplierID: null,
          InvoiceImage: newExpense.invoiceImage,
          CheckNumber: check.checkNumber,
          CheckMaturityDate: check.checkMaturityDate ? new Date(check.checkMaturityDate).toISOString() : null,
          CheckAmount: check.amount ? parseFloat(check.amount) : null
        }));

        // Call the new endpoint for multiple check expenses
        const response = await fetch(`${process.env.REACT_APP_API_URL || 'https://localhost:7204'}/api/Expenses/AddMultipleCheckExpenses`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${localStorage.getItem('token')}`
          },
          body: JSON.stringify(checkExpenses)
        });

        if (!response.ok) {
          throw new Error('Failed to add check expenses');
        }

        const result = await response.json();
        if (!result.success) {
          throw new Error(result.message || 'Failed to add check expenses');
        }
      } else {
        // Regular expense (not check)
        const expenseData = {
          BuildingID: activeBuildingId,
          Date: newExpense.date ? new Date(newExpense.date).toISOString() : null,
          Description: newExpense.description,
          Amount: parseFloat(newExpense.amount),
          Category: newExpense.category,
          ExpenseType: newExpense.expenseType,
          PaymentMethod: newExpense.paymentMethod,
          PaidTo: newExpense.paidTo,
          Vendor: newExpense.vendor,
          InvoiceNumber: newExpense.invoiceNumber,
          ReceiptImageURL: newExpense.receiptImageURL,
          SupplierID: null,
          InvoiceImage: newExpense.invoiceImage,
          StopPermanentPayment: false
        };

        // Only add CheckNumber if payment method is צ'ק
        if (newExpense.paymentMethod === "צ'ק") {
          expenseData.CheckNumber = checks[0]?.checkNumber || null;
        }

        await addExpenses(expenseData);
      }

      closeModal();
      await fetchExpenses();
      showSuccessMessage();

    } catch (err) {
      alert('שגיאה בהוספת ההוצאה: ' + err.message);
    } finally {
      setLoading(false);
    }
  };


  const handleDeleteExpense = async (id) => {
    if (window.confirm('האם אתה בטוח שברצונך למחוק הוצאה זו?')) {
      try {
        const expenseToDelete = expenses.find(expense => expense.expenseID === id);
        await deleteExpenses(id);

        if (expenseToDelete?.receiptImageURL) {
          try {
            await deleteImage(expenseToDelete.receiptImageURL, buildingId);
          } catch (fileError) {
          }
        }

        await fetchExpenses();
      } catch (err) {
        alert('שגיאה במחיקת ההוצאה: ' + err.message);
      }
    }
  };


  const handleEditMode = (id) => {
    const expenseToEdit = expenses.find(expense => expense.expenseID === id);

    if (!expenseToEdit) {
      alert('לא נמצאה הוצאה לעריכה');
      return;
    }

    // Map ALL fields properly, ensuring consistent field names
    const editData = {
      // Core fields
      expenseID: expenseToEdit.expenseID,
      buildingID: expenseToEdit.buildingID,
      date: toDateInputValue(expenseToEdit.date),
      description: expenseToEdit.description || '',
      amount: expenseToEdit.amount || '',
      category: expenseToEdit.category || 'תחזוקה שוטפת',

      // Additional fields with proper defaults
      expenseType: expenseToEdit.expenseType || 'קבועה',
      paymentMethod: expenseToEdit.paymentMethod || 'מזומן',
      paidTo: expenseToEdit.paidTo || '',
      vendor: expenseToEdit.vendor || '',
      invoiceNumber: expenseToEdit.invoiceNumber || '',

      // Image and file fields
      invoiceImage: expenseToEdit.invoiceImage || '',
      receiptImageURL: expenseToEdit.receiptImageURL || '',

      // Additional IDs
      supplierID: expenseToEdit.supplierID || null,

      // File upload state
      uploadedFile: null
    };


    setEditingExpense(editData);
    setShowForm(false);
    if (showScanner) setShowScanner(false);
  };


  const handleSaveEdit = async () => {
    if (!editingExpense.date || !editingExpense.description || !editingExpense.amount) {
      alert('נא למלא את כל השדות הנדרשים');
      return;
    }

    const expenseId = editingExpense.expenseID;

    if (!expenseId) {
      alert('שגיאה: לא נמצא מזהה הוצאה');
      return;
    }

    try {
      setLoading(true);
      setError("");

      // Map all fields correctly, ensuring ExpenseID is properly set
      const updatedExpense = {
        ExpenseID: expenseId,
        BuildingID: editingExpense.buildingID || buildingId || JSON.parse(localStorage.getItem('user'))?.buildingId,
        Date: editingExpense.date ? new Date(editingExpense.date).toISOString() : null,
        Description: editingExpense.description,
        Amount: parseFloat(editingExpense.amount),
        Category: editingExpense.category,
        ExpenseType: editingExpense.expenseType,
        PaymentMethod: editingExpense.paymentMethod,
        PaidTo: editingExpense.paidTo,
        Vendor: editingExpense.vendor,
        InvoiceNumber: editingExpense.invoiceNumber,
        ReceiptImageURL: editingExpense.receiptImageURL,
        SupplierID: editingExpense.supplierID || null,
        InvoiceImage: editingExpense.invoiceImage
      };


      await updateExpenses(updatedExpense);
      closeModal();
      await fetchExpenses();
      showSuccessMessage();

    } catch (err) {
      alert('שגיאה בעדכון ההוצאה: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleExpenseInputChange = useCallback((e) => {
    const { name, value } = e.target;
    const setExpenseData = editingExpense ? setEditingExpense : setNewExpense;

    setExpenseData(prev => ({ ...prev, [name]: value }));

    // Clear validation error for this field when user types
    setValidationErrors(prev => {
      if (prev[name]) {
        const newErrors = { ...prev };
        delete newErrors[name];
        return newErrors;
      }
      return prev;
    });
  }, [editingExpense]);

  const handlePaymentMethodChange = (e) => {
    const { name, value } = e.target;
    const setExpenseData = editingExpense ? setEditingExpense : setNewExpense;

    // Check if trying to select צ'ק without a date
    setExpenseData(prev => {
      if (value === 'צ\'ק' && !prev.date) {
        // Highlight the date field as invalid
        setValidationErrors(errors => ({
          ...errors,
          date: 'נדרש תאריך לפני בחירת צ\'ק'
        }));
        return prev;
      } else {
        // Clear date validation error if it exists
        setValidationErrors(errors => {
          const newErrors = { ...errors };
          delete newErrors.date;
          return newErrors;
        });
      }

      // Reset checks array when payment method changes away from צ'ק or set first check date from main date when switching to צ'ק
      if (value !== 'צ\'ק') {
        setChecks([{ checkNumber: '', checkMaturityDate: '', amount: '' }]);
      } else if (value === 'צ\'ק') {
        // When switching to צ'ק, use the main date for first check
        const mainDate = prev.date || '';
        const mainAmount = prev.amount || '';
        setChecks([{ checkNumber: '', checkMaturityDate: mainDate, amount: mainAmount }]);
      }

      return { ...prev, [name]: value };
    });
  };

  const handleScanComplete = (scannedData) => {
    setNewExpense({
      ...newExpense,
      date: scannedData.date || '',
      description: scannedData.description || '',
      amount: scannedData.amount || '',
      expenseType: scannedData.expenseType || 'קבועה',
      paymentMethod: scannedData.paymentMethod || 'מזומן', // Added payment method from scan
      vendor: scannedData.vendor || '',
      invoiceNumber: scannedData.invoiceNumber || '',
      invoiceImage: scannedData.invoiceImage || ''
    });

    setShowScanner(false);
    setShowForm(true);
  };

  const toggleScanner = () => {
    setShowScanner(!showScanner);
    if (showForm) setShowForm(false);
    if (editingExpense) setEditingExpense(null);
  };

  const closeInvoiceImageModal = () => {
    if (selectedInvoiceImage && selectedInvoiceImage.startsWith('blob:')) {
      URL.revokeObjectURL(selectedInvoiceImage);
    }
    setSelectedInvoiceImage(null);
  };

  const handleAddExpenseClick = () => {
    setShowForm(true);
    setShowDropdown(false);
    if (showScanner) setShowScanner(false);
    if (editingExpense) setEditingExpense(null);
  };

  const handleScannerClick = () => {
    setShowScanner(true);
    setShowDropdown(false);
    if (showForm) setShowForm(false);
    if (editingExpense) setEditingExpense(null);
  };

  // Handle Excel upload click - NEW FUNCTION
  const handleExcelUploadClick = () => {
    setShowExpenseUpload(true);
    setShowDropdown(false);
    if (showForm) setShowForm(false);
    if (showScanner) setShowScanner(false);
    if (editingExpense) setEditingExpense(null);
  };

  // Handle Excel upload completion - NEW FUNCTION
  const handleExpenseUploadComplete = () => {
    setShowExpenseUpload(false);
    setShowDropdown(false);
    fetchExpenses(); // Refresh the expenses list
  };

  // Get building ID for Excel upload - NEW FUNCTION
  const getBuildingId = () => {
    const userData = JSON.parse(localStorage.getItem('user'));
    return userData?.buildingId;
  };

  // Cleanup blob URLs on component unmount
  useEffect(() => {
    return () => {
      if (selectedInvoiceImage && selectedInvoiceImage.startsWith('blob:')) {
        URL.revokeObjectURL(selectedInvoiceImage);
      }
    };
  }, [selectedInvoiceImage]);

  const isFormOpen = showForm || !!editingExpense;
  const activeFilterCount = [selectedMonth, selectedYear, selectedCategory].filter(Boolean).length;
  const hasActiveSearch = !!(searchTerm || selectedCategory || selectedMonth || selectedYear);
  const thisMonthAmount = Array.isArray(filteredExpenses)
    ? filteredExpenses.reduce((sum, expense) => {
      const expenseDate = new Date(expense.date);
      const now = new Date();
      return expenseDate.getMonth() === now.getMonth() && expenseDate.getFullYear() === now.getFullYear()
        ? sum + (parseFloat(expense.amount) || 0)
        : sum;
    }, 0)
    : 0;
  const visibleColumnKeys = columnOrder.filter(key => visibleColumns[key] && COLUMN_CONFIG[key]);
  const emptyText = hasActiveSearch ? 'לא נמצאו הוצאות התואמות לחיפוש' : 'אין הוצאות עדיין';

  // Add / edit expense dialog (rendered over the list)
  const expenseForm = isFormOpen && (
    <ExpenseForm
      expense={editingExpense}
      newExpense={newExpense}
      isEditing={!!editingExpense}
      categories={categories}
      expenseTypes={expenseTypes}
      paymentMethods={paymentMethods}
      checks={checks}
      setChecks={setChecks}
      validationErrors={validationErrors}
      setValidationErrors={setValidationErrors}
      loading={loading}
      error={error}
      isUploading={isUploading}
      fileInputRef={fileInputRef}
      cameraInputRef={cameraInputRef}
      onExpenseInputChange={handleExpenseInputChange}
      onPaymentMethodChange={handlePaymentMethodChange}
      onFileUpload={handleFileUpload}
      onCameraCapture={handleCameraCapture}
      onRemoveUploadedFile={removeUploadedFile}
      onSave={editingExpense ? handleSaveEdit : handleAddExpense}
      onCancel={closeModal}
      formatFileSize={formatFileSize}
      onViewInvoice={viewInvoiceImage}
    />
  );

  const loadingBlock = (
    <div role="status" className="flex flex-col items-center justify-center gap-gutter-md py-section text-light-on-surface-variant">
      <span className="w-8 h-8 rounded-full border-[3px] border-light-primary border-t-transparent animate-spin" aria-hidden="true" />
      <p className="font-label text-label-lg">טוען הוצאות...</p>
    </div>
  );

  // Loading state
  if (loading && !isFormOpen) {
    return (
      <div className="tw text-light-on-surface font-body" dir="rtl">
        <div className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest">{loadingBlock}</div>
      </div>
    );
  }

  // Error state
  if (error && !isFormOpen) {
    return (
      <div className="tw text-light-on-surface font-body" dir="rtl">
        <div role="alert" className="flex flex-col items-center text-center gap-gutter-md py-section px-gutter-lg rounded-md border border-light-outline-variant bg-light-surface-container-lowest">
          <div className="w-12 h-12 rounded-full bg-light-error-container text-light-on-error-container flex items-center justify-center">
            <Icon name="error" className="text-[26px]" />
          </div>
          <h2 className="font-headline text-headline-md text-light-on-surface">שגיאה</h2>
          <p className="font-body text-body-lg text-light-on-surface-variant max-w-md">{error}</p>
          <button type="button" onClick={fetchExpenses} className={btnPrimary}>
            <Icon name="refresh" />
            נסה שוב
          </button>
        </div>
      </div>
    );
  }

  const dropdownItem = 'w-full flex items-center gap-gutter-sm px-gutter-md py-gutter-sm rounded text-right font-label text-label-lg text-light-on-surface hover:bg-light-surface-container-low disabled:opacity-50 disabled:cursor-not-allowed';

  return (
    <div className="tw flex flex-col gap-gutter-lg lg:gap-gutter-xl text-light-on-surface font-body" dir="rtl">
      {/* Title & primary actions */}
      <div className="flex flex-wrap items-center justify-between gap-gutter-lg">
        <div className="flex flex-col gap-gutter-xs">
          <h1 className="font-headline text-headline-md lg:text-headline-lg text-light-on-surface">ניהול הוצאות</h1>
          <p className="font-body text-body-md text-light-on-surface-variant">מעקב חשבוניות, ספקים והוצאות קבועות ומשתנות של הבניין</p>
        </div>
        <div className="flex items-center gap-gutter-sm">
          <button
            type="button"
            className={btnOutline}
            onClick={() => exportToExcel(true)}
            disabled={isExporting || filteredExpenses.length === 0}
            title={`ייצוא ${filteredExpenses.length} הוצאות לאקסל`}
          >
            <Icon name={isExporting ? 'hourglass_top' : 'download'} />
            <span>{isExporting ? 'מייצא...' : 'ייצוא'}</span>
          </button>

          <div ref={actionGroupRef} className="relative flex items-stretch">
            <button type="button" className={`${btnPrimary} rounded-l-none`} onClick={handleAddExpenseClick}>
              <Icon name="add" />
              <span>הוסף הוצאה</span>
            </button>
            <button
              type="button"
              className="inline-flex items-center justify-center px-gutter-sm min-h-[40px] rounded rounded-r-none border-r border-light-on-primary/25 bg-light-primary text-light-on-primary hover:bg-light-primary-container transition-colors duration-state-change"
              onClick={handleDropdownToggle}
              onTouchEnd={handleDropdownToggle}
              title="אפשרויות נוספות"
              aria-label="אפשרויות נוספות"
              aria-haspopup="menu"
              aria-expanded={showDropdown}
            >
              <Icon name="expand_more" className={`transition-transform duration-state-change ${showDropdown ? 'rotate-180' : ''}`} />
            </button>

            {showDropdown && (
              <div role="menu" className="absolute left-0 top-full mt-gutter-xs z-[60] w-64 p-gutter-xs rounded-md border border-light-outline-variant bg-light-surface-container-lowest shadow-lg">
                <button
                  type="button"
                  role="menuitem"
                  className={dropdownItem}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleScannerClick();
                  }}
                >
                  <Icon name="document_scanner" className="text-light-primary" />
                  סריקת חשבונית
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className={dropdownItem}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleExcelUploadClick();
                  }}
                >
                  <Icon name="upload_file" className="text-light-primary" />
                  העלאה מקובץ Excel/CSV
                </button>
                <div className="my-gutter-xs border-t border-light-outline-variant" />
                <button
                  type="button"
                  role="menuitem"
                  className={dropdownItem}
                  onClick={(e) => {
                    e.stopPropagation();
                    exportToExcel(false);
                    setShowDropdown(false);
                  }}
                  disabled={isExporting || currentExpenses.length === 0}
                >
                  <Icon name="table_view" className="text-light-primary" />
                  <span className="flex-1">ייצוא העמוד הנוכחי</span>
                  <span className="font-mono text-label-sm text-light-on-surface-variant tabular-nums">{currentExpenses.length}</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className={dropdownItem}
                  onClick={(e) => {
                    e.stopPropagation();
                    exportToExcel(true);
                    setShowDropdown(false);
                  }}
                  disabled={isExporting || filteredExpenses.length === 0}
                >
                  <Icon name="download" className="text-light-primary" />
                  <span className="flex-1">ייצוא כל הנתונים</span>
                  <span className="font-mono text-label-sm text-light-on-surface-variant tabular-nums">{filteredExpenses.length}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* KPI cards — desktop */}
      <section aria-label="סיכום הוצאות" className="hidden md:grid grid-cols-3 gap-gutter-lg items-stretch">
        <div className="p-gutter-xl rounded-md bg-light-surface-container-lowest border border-light-outline-variant flex items-center justify-between gap-gutter-md">
          <div className="min-w-0 flex flex-col gap-gutter-xs">
            <span className="font-label text-label-md text-light-on-surface-variant">סה״כ הוצאות</span>
            <span className="font-headline text-headline-lg text-light-on-surface tabular-nums">{totalExpenses.toLocaleString('he-IL')}</span>
          </div>
          <div className="w-11 h-11 rounded-md bg-light-surface-container text-light-primary flex items-center justify-center shrink-0">
            <Icon name="receipt_long" className="text-[22px]" />
          </div>
        </div>
        <div className="p-gutter-xl rounded-md bg-light-surface-container-lowest border border-light-outline-variant flex items-center justify-between gap-gutter-md">
          <div className="min-w-0 flex flex-col gap-gutter-xs">
            <span className="font-label text-label-md text-light-on-surface-variant">סכום כולל</span>
            <span className="font-headline text-headline-lg text-light-error tabular-nums truncate" dir="ltr">{formatAmount(totalAmount)}</span>
          </div>
          <div className="w-11 h-11 rounded-md bg-light-error-container text-light-on-error-container flex items-center justify-center shrink-0">
            <Icon name="account_balance_wallet" className="text-[22px]" />
          </div>
        </div>
        <div className="p-gutter-xl rounded-md bg-light-surface-container-lowest border border-light-outline-variant flex items-center justify-between gap-gutter-md">
          <div className="min-w-0 flex flex-col gap-gutter-xs">
            <span className="font-label text-label-md text-light-on-surface-variant">הוצאות החודש</span>
            <span className="font-headline text-headline-lg text-light-primary tabular-nums">{thisMonthExpenses}</span>
            <span className="font-mono text-label-sm text-light-on-surface-variant tabular-nums" dir="ltr">{formatAmount(thisMonthAmount)}</span>
          </div>
          <div className="w-11 h-11 rounded-md bg-light-secondary-container text-light-on-secondary-container flex items-center justify-center shrink-0">
            <Icon name="calendar_month" className="text-[22px]" />
          </div>
        </div>
      </section>

      {/* KPI strip — mobile */}
      <section aria-label="סיכום הוצאות" className="grid md:hidden grid-cols-2 gap-gutter-sm">
        <div className="p-gutter-md rounded-md bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-gutter-xs min-w-0">
          <span className="font-label text-label-sm text-light-on-surface-variant">סכום כולל</span>
          <span className="font-headline text-title-lg text-light-error tabular-nums truncate" dir="ltr">{formatAmount(totalAmount)}</span>
        </div>
        <div className="p-gutter-md rounded-md bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-gutter-xs min-w-0">
          <span className="font-label text-label-sm text-light-on-surface-variant">הוצאות (החודש)</span>
          <span className="font-headline text-title-lg text-light-primary tabular-nums">{totalExpenses} ({thisMonthExpenses})</span>
        </div>
      </section>

      {/* Invoice Scanner */}
      {showScanner && (
        <InvoiceScanner onScanComplete={handleScanComplete} />
      )}

      {/* Expenses list */}
      <section
        aria-label="רשימת הוצאות"
        className="flex flex-col gap-gutter-md md:gap-0 md:bg-light-surface-container-lowest md:border md:border-light-outline-variant md:rounded-md md:overflow-hidden"
      >
        {/* Toolbar */}
        <div className="md:p-gutter-lg md:border-b md:border-light-outline-variant flex flex-wrap items-center justify-between gap-gutter-sm md:gap-gutter-md">
          <div className="flex items-center gap-gutter-sm flex-1 min-w-0">
            <div className="relative flex-1 min-w-0 md:min-w-[240px] md:max-w-sm">
              <Icon name="search" className="text-light-on-surface-variant absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="חיפוש תיאור, ספק או חשבונית..."
                aria-label="חיפוש הוצאות"
                className="w-full min-h-[40px] pr-10 pl-gutter-md py-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-lowest font-body text-body-md text-light-on-surface placeholder:text-light-on-surface-variant focus:outline-none focus:border-light-primary focus:ring-2 focus:ring-light-primary/20"
              />
            </div>
            <button
              type="button"
              onClick={() => setShowFilters(true)}
              className={`${btnOutline} relative bg-light-surface-container-low shrink-0`}
              title="סינון לפי קטגוריה ותאריך"
              aria-label="סינון לפי קטגוריה ותאריך"
            >
              <Icon name="filter_list" />
              <span className="hidden md:inline font-label text-label-md">סנן לפי קטגוריה ותאריך</span>
              {activeFilterCount > 0 && (
                <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-light-primary text-light-on-primary font-mono text-[11px] leading-[18px] text-center tabular-nums">
                  {activeFilterCount}
                </span>
              )}
            </button>
          </div>

          <div className="hidden md:flex items-center gap-gutter-sm">
            {isDragEnabled && (
              <button type="button" onClick={toggleDragEnabled} className={btnPrimary} title="אישור שינויים">
                <Icon name="check" />
                שמור סדר עמודות
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowColumnSettings(true)}
              className={`${btnOutline} text-light-on-surface-variant`}
              title="הגדרות עמודות"
              aria-label="הגדרות עמודות"
            >
              <Icon name="view_column" />
              <span className="font-label text-label-md">עמודות</span>
            </button>
          </div>
        </div>

        {hasActiveSearch && (
          <div className="md:px-gutter-lg md:pt-gutter-md flex flex-wrap items-center gap-gutter-xs">
            {selectedCategory && (
              <button type="button" onClick={() => setSelectedCategory('')} className="inline-flex items-center gap-[2px] px-gutter-sm py-[2px] rounded-full bg-light-surface-container text-light-on-surface font-label text-label-sm hover:bg-light-surface-container-high">
                {selectedCategory}
                <Icon name="close" className="text-[14px]" />
              </button>
            )}
            {selectedMonth && (
              <button type="button" onClick={() => setSelectedMonth('')} className="inline-flex items-center gap-[2px] px-gutter-sm py-[2px] rounded-full bg-light-surface-container text-light-on-surface font-label text-label-sm hover:bg-light-surface-container-high">
                {MONTHS[parseInt(selectedMonth, 10) - 1]}
                <Icon name="close" className="text-[14px]" />
              </button>
            )}
            {selectedYear && (
              <button type="button" onClick={() => setSelectedYear('')} className="inline-flex items-center gap-[2px] px-gutter-sm py-[2px] rounded-full bg-light-surface-container text-light-on-surface font-label text-label-sm tabular-nums hover:bg-light-surface-container-high">
                {selectedYear}
                <Icon name="close" className="text-[14px]" />
              </button>
            )}
            <span className="font-label text-label-md text-light-on-surface-variant">
              {filteredExpenses.length} תוצאות
            </span>
            <button type="button" onClick={clearFilters} className="font-label text-label-md text-light-primary hover:underline">
              נקה הכל
            </button>
          </div>
        )}

        {loading ? (
          loadingBlock
        ) : (
          <>
            {/* Desktop table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-right border-collapse">
                <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                  <tr>
                    {visibleColumnKeys.map(columnKey => {
                      const config = COLUMN_CONFIG[columnKey];
                      const sortable = config.sortable && !isDragEnabled;
                      const isSorted = config.sortable && sortField === columnKey;
                      return (
                        <th
                          key={columnKey}
                          scope="col"
                          onClick={config.sortable ? (e) => handleColumnHeaderClick(e, columnKey, config.label, config.sortable) : undefined}
                          draggable={isDragEnabled}
                          onDragStart={(e) => handleDragStart(e, columnKey)}
                          onDragOver={handleDragOver}
                          onDrop={(e) => handleDrop(e, columnKey)}
                          aria-sort={isSorted ? (sortOrder.includes('desc') ? 'descending' : 'ascending') : undefined}
                          className={`group px-gutter-lg py-gutter-md font-label text-label-md whitespace-nowrap select-none ${
                            isSorted ? 'text-light-primary' : 'text-light-on-surface-variant'
                          } ${sortable ? 'cursor-pointer hover:text-light-on-surface' : ''} ${isDragEnabled ? 'cursor-move bg-light-surface-container' : ''}`}
                        >
                          <span className="inline-flex items-center gap-[2px]">
                            {isDragEnabled && <Icon name="drag_indicator" className="text-[16px] text-light-on-surface-variant" />}
                            {config.label}
                            {isSorted ? (
                              <Icon name={sortOrder.includes('desc') ? 'arrow_downward' : 'arrow_upward'} className="text-[16px]" />
                            ) : sortable ? (
                              <Icon name="unfold_more" className="text-[16px] opacity-0 group-hover:opacity-100 transition-opacity" />
                            ) : null}
                          </span>
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant">
                  {currentExpenses.length > 0 ? (
                    currentExpenses.map(expense => (
                      <tr key={expense.expenseID || expense.id} className="hover:bg-light-surface-container-low/50 transition-colors duration-state-change">
                        {visibleColumnKeys.map(columnKey => {
                          const cell = 'px-gutter-lg py-gutter-md';
                          switch (columnKey) {
                            case 'date':
                              return <td key={columnKey} className={`${cell} font-mono text-mono-md text-light-on-surface-variant tabular-nums whitespace-nowrap`} dir="ltr">{formatDate(expense.date)}</td>;
                            case 'description':
                              return <td key={columnKey} className={`${cell} font-label text-label-lg text-light-on-surface min-w-[200px]`}>{expense.description}</td>;
                            case 'category':
                              return (
                                <td key={columnKey} className={cell}>
                                  {expense.category ? (
                                    <span className="px-gutter-sm py-gutter-xs rounded-full bg-light-surface-container text-light-secondary font-label text-label-sm whitespace-nowrap">{expense.category}</span>
                                  ) : '-'}
                                </td>
                              );
                            case 'expenseType':
                              return <td key={columnKey} className={`${cell} font-body text-body-md text-light-on-surface-variant whitespace-nowrap`}>{expense.expenseType || '-'}</td>;
                            case 'paymentMethod':
                              return <td key={columnKey} className={`${cell} font-body text-body-md text-light-on-surface-variant whitespace-nowrap`}>{expense.paymentMethod || '-'}</td>;
                            case 'vendor':
                              return <td key={columnKey} className={`${cell} font-body text-body-md text-light-on-surface`}>{expense.vendor || '-'}</td>;
                            case 'amount':
                              return <td key={columnKey} className={`${cell} font-mono text-mono-md text-light-error tabular-nums whitespace-nowrap`} dir="ltr">{formatAmount(expense.amount)}</td>;
                            case 'invoice':
                              return (
                                <td key={columnKey} className={cell}>
                                  <div className="flex items-center gap-gutter-sm">
                                    {expense.invoiceNumber && (
                                      <span className="font-mono text-mono-md text-light-on-surface-variant tabular-nums whitespace-nowrap" dir="ltr">#{expense.invoiceNumber}</span>
                                    )}
                                    {hasInvoiceFile(expense) && (
                                      <button
                                        type="button"
                                        className={iconButton}
                                        onClick={() => viewInvoiceImage(expense.invoiceImage || expense.receiptImageURL)}
                                        title={expense.invoiceImage ? 'הצג חשבונית' : 'הצג קובץ מהשרת'}
                                        aria-label="הצג חשבונית"
                                      >
                                        <Icon name="receipt_long" />
                                      </button>
                                    )}
                                    {!expense.invoiceNumber && !hasInvoiceFile(expense) && <span className="text-light-on-surface-variant">-</span>}
                                  </div>
                                </td>
                              );
                            case 'actions':
                              return (
                                <td key={columnKey} className={cell}>
                                  <div className="flex items-center gap-gutter-xs">
                                    <button
                                      type="button"
                                      className={iconButton}
                                      onClick={() => handleEditMode(expense.expenseID)}
                                      disabled={loading}
                                      title="עריכה"
                                      aria-label="ערוך הוצאה"
                                    >
                                      <Icon name="edit" />
                                    </button>
                                    <button
                                      type="button"
                                      className={`${iconButton} hover:!text-light-error hover:!bg-light-error-container`}
                                      onClick={() => handleDeleteExpense(expense.expenseID)}
                                      disabled={loading}
                                      title="מחיקה"
                                      aria-label="מחק הוצאה"
                                    >
                                      <Icon name="delete" />
                                    </button>
                                  </div>
                                </td>
                              );
                            default:
                              return null;
                          }
                        })}
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={Math.max(visibleColumnKeys.length, 1)} className="px-gutter-lg py-section text-center">
                        <div className="flex flex-col items-center gap-gutter-sm text-light-on-surface-variant">
                          <Icon name={hasActiveSearch ? 'search_off' : 'receipt_long'} className="text-[32px]" />
                          <span className="font-label text-label-lg">{emptyText}</span>
                        </div>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Mobile cards */}
            <div className="md:hidden flex flex-col gap-gutter-sm">
              {currentExpenses.length > 0 ? (
                currentExpenses.map(expense => (
                  <MobileExpenseCard
                    key={expense.expenseID || expense.id}
                    expense={expense}
                    onEdit={() => handleEditMode(expense.expenseID)}
                    onDelete={() => handleDeleteExpense(expense.expenseID)}
                    onViewInvoice={viewInvoiceImage}
                  />
                ))
              ) : (
                <div className="flex flex-col items-center gap-gutter-sm py-section rounded-md border border-dashed border-light-outline-variant text-light-on-surface-variant">
                  <Icon name={hasActiveSearch ? 'search_off' : 'receipt_long'} className="text-[32px]" />
                  <span className="font-label text-label-lg">{emptyText}</span>
                </div>
              )}
            </div>

            {/* Pagination */}
            {filteredExpenses.length > 0 && (
              <div className="md:px-gutter-lg md:py-gutter-md md:border-t md:border-light-outline-variant flex flex-wrap items-center justify-between gap-gutter-md">
                <span className="font-label text-label-md text-light-on-surface-variant tabular-nums">
                  מציג {indexOfFirstExpense + 1}–{Math.min(indexOfLastExpense, filteredExpenses.length)} מתוך {filteredExpenses.length} הוצאות
                </span>
                <div className="flex items-center gap-gutter-md">
                  <div className="flex items-center gap-gutter-xs">
                    <span className="font-label text-label-md text-light-on-surface-variant whitespace-nowrap">בעמוד:</span>
                    <SearchableSelect
                      value={expensesPerPage}
                      onChange={(e) => {
                        setExpensesPerPage(Number(e.target.value));
                        setCurrentPage(1);
                      }}
                      aria-label="תוצאות בעמוד"
                      mono
                      className="w-[84px]"
                    >
                      <option value={5}>5</option>
                      <option value={10}>10</option>
                      <option value={15}>15</option>
                      <option value={20}>20</option>
                    </SearchableSelect>
                  </div>
                  <div className="flex items-center gap-gutter-xs">
                    <button
                      type="button"
                      onClick={() => paginate(currentPage - 1)}
                      disabled={currentPage === 1}
                      className={iconButton}
                      aria-label="עמוד קודם"
                    >
                      <Icon name="chevron_right" />
                    </button>
                    <span className="font-mono text-label-md text-light-on-surface tabular-nums px-gutter-xs whitespace-nowrap">
                      {currentPage} / {totalPages}
                    </span>
                    <button
                      type="button"
                      onClick={() => paginate(currentPage + 1)}
                      disabled={currentPage === totalPages}
                      className={iconButton}
                      aria-label="עמוד הבא"
                    >
                      <Icon name="chevron_left" />
                    </button>
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </section>

      {expenseForm}

      {/* Expense Excel Upload Modal */}
      {showExpenseUpload && (
        <ExpenseExcelUpload
          onClose={() => setShowExpenseUpload(false)}
          onExpensesCreated={handleExpenseUploadComplete}
          buildingId={getBuildingId()}
        />
      )}

      {/* Invoice Image Modal */}
      {selectedInvoiceImage && (
        <Dialog title="תמונת חשבונית" icon="receipt_long" onClose={closeInvoiceImageModal} size="sm:max-w-3xl">
          <div className="flex items-center justify-center rounded-md bg-light-surface-container-low p-gutter-sm">
            <img
              src={selectedInvoiceImage}
              alt="תמונת חשבונית"
              className="max-w-full max-h-[70vh] object-contain rounded"
            />
          </div>
        </Dialog>
      )}

      {/* Column Settings Modal */}
      <ColumnSettingsModal
        isOpen={showColumnSettings}
        onClose={() => setShowColumnSettings(false)}
        visibleColumns={visibleColumns}
        toggleColumn={toggleColumn}
        resetColumns={resetColumns}
        isDragEnabled={isDragEnabled}
        toggleDragEnabled={toggleDragEnabled}
      />

      {/* Filters Modal */}
      {showFilters && (
        <Dialog
          title="סינון הוצאות"
          subtitle="לפי קטגוריה, חודש ושנה"
          icon="filter_list"
          onClose={() => setShowFilters(false)}
          footer={(
            <>
              {activeFilterCount > 0 && (
                <button type="button" onClick={clearFilters} className={btnOutline} title="נקה מסננים">
                  <Icon name="restart_alt" />
                  נקה הכל
                </button>
              )}
              <button type="button" onClick={() => setShowFilters(false)} className={btnPrimary}>
                <Icon name="check" />
                החל
              </button>
            </>
          )}
        >
          <div className="flex flex-col gap-gutter-lg">
            <div className="flex flex-col gap-gutter-xs">
              <label className="font-label text-label-lg text-light-on-surface">קטגוריה</label>
              <SearchableSelect
                value={selectedCategory}
                onChange={(e) => setSelectedCategory(e.target.value)}
                aria-label="קטגוריה"
                searchPlaceholder="חיפוש קטגוריה..."
                className="w-full"
                triggerClassName="min-h-[44px]"
              >
                <option value="">כל הקטגוריות</option>
                {uniqueCategories.map(category => (
                  <option key={category} value={category}>{category}</option>
                ))}
              </SearchableSelect>
            </div>

            <div className="grid grid-cols-2 gap-gutter-md">
              <div className="flex flex-col gap-gutter-xs">
                <label className="font-label text-label-lg text-light-on-surface">חודש</label>
                <SearchableSelect
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                  aria-label="חודש"
                  searchPlaceholder="חיפוש חודש..."
                  className="w-full"
                  triggerClassName="min-h-[44px]"
                >
                  <option value="">כל החודשים</option>
                  {MONTHS.map((month, index) => (
                    <option key={month} value={String(index + 1)}>{month}</option>
                  ))}
                </SearchableSelect>
              </div>

              <div className="flex flex-col gap-gutter-xs">
                <label className="font-label text-label-lg text-light-on-surface">שנה</label>
                <SearchableSelect
                  value={selectedYear}
                  onChange={(e) => setSelectedYear(e.target.value)}
                  aria-label="שנה"
                  mono
                  searchPlaceholder="חיפוש שנה..."
                  className="w-full"
                  triggerClassName="min-h-[44px]"
                >
                  <option value="">כל השנים</option>
                  {getAvailableYears.map(year => (
                    <option key={year} value={year}>
                      {year}
                    </option>
                  ))}
                </SearchableSelect>
              </div>
            </div>
          </div>
        </Dialog>
      )}

      {/* Success toast */}
      {showSuccessAnimation && createPortal(
        <div className="tw fixed top-gutter-lg inset-x-0 z-[1100] flex justify-center pointer-events-none" dir="rtl">
          <div role="status" className="flex items-center gap-gutter-sm px-gutter-lg py-gutter-sm rounded-full bg-light-inverse-surface text-light-inverse-on-surface font-label text-label-lg shadow-lg">
            <Icon name="check_circle" className="text-light-inverse-primary" />
            נשמר בהצלחה
          </div>
        </div>,
        document.body
      )}

      {/* Sort Menu */}
      <SortMenu
        isOpen={sortMenuState.isOpen}
        columnKey={sortMenuState.columnKey}
        columnLabel={sortMenuState.columnLabel}
        position={sortMenuState.position}
        onClose={closeSortMenu}
        onSort={handleSort}
        currentSort={{ field: sortField, order: sortOrder.split('-')[1] }}
      />
    </div>
  );
};

export default Expenses;
