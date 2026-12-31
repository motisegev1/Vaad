import { authStorage } from '../../utils/authStorage';
import { useState, useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { addTask, updateTask, deleteTask, getTasks } from '../../Fetch/fetchTasks';
import { getAllSuppliers, commonServiceTypes } from '../../Fetch/fetchSupplier';
import { uploadImage, deleteImage, getImage, validateFile, formatFileSize } from '../../Fetch/fetchUploadImage';
import { Icon, Dialog, Spinner, SpinnerBlock, SkeletonLoader, Button, btnOutline, iconButton, inputBase } from '../../components/ui/kit';
import { TablePage, TableToolbar, SegmentedPills, TableCard, ScrollTable, table, clickableRow, TableEmptyRow, usePagination, PaginationFooter, useLazyList, LazyListFooter, ToolbarMenu, useColumnSearch } from '../../components/ui/TablePage';
import { toast, confirmAction } from '../../components/ui/feedback';
import DatePicker from '../../components/ui/DatePicker';
import { checkRequired } from '../../components/ui/fieldErrors';
import { authenticatedFetchWithRefresh } from '../../utils/enhancedTokenManager';
import { apiError } from '../../utils/apiError';
import { validateFields } from '../../utils/formValidation';
import SearchableSelect from '../../components/ui/SearchableSelect';

// External link utilities - Create this file if it doesn't exist
const generateExternalTaskLink = async (buildingId, taskId) => {
  try {
    const API_URL = process.env.REACT_APP_API_URL || 'https://localhost:7204';
    
    // Requires the logged-in manager's token (the server signs the link for the task's building)
    const response = await authenticatedFetchWithRefresh(`${API_URL}/api/ExternalTask/GenerateLink`, {
      method: 'POST',
      body: JSON.stringify({
        buildingId: buildingId,
        taskId: taskId
      }),
    });

    if (!response.ok) {
      throw await apiError(response, 'שגיאה ביצירת הקישור החיצוני');
    }

    const data = await response.json();

    if (data.success) {
      return data.externalUrl;
    } else {
      throw new Error(data.message || 'שגיאה ביצירת הקישור החיצוני');
    }
  } catch (error) {
    throw error;
  }
};

const copyToClipboard = async (text) => {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    } else {
      const textArea = document.createElement('textarea');
      textArea.value = text;
      textArea.style.position = 'fixed';
      textArea.style.left = '-999999px';
      textArea.style.top = '-999999px';
      document.body.appendChild(textArea);
      textArea.focus();
      textArea.select();
      
      const success = document.execCommand('copy');
      document.body.removeChild(textArea);
      
      return success;
    }
  } catch (error) {
    return false;
  }
};

const shareTaskViaEmail = (task, building, externalUrl) => {
  const taskDescription = task.Description || task.description || 'משימה';
  const taskStatus = task.Status || task.status || 'לא ידוע';
  const taskPriority = task.Priority || task.priority || 'לא ידוע';
  const taskDate = task.Date || task.date || 'לא נקבע';
  const taskUser = task.TaskUser || task.taskUser || 'לא נקבע';
  const taskId = task.TasksID || task.tasksID || 'לא ידוע';

  const formatDate = (dateString) => {
    if (!dateString) return '';
    try {
      return new Date(dateString).toLocaleDateString('he-IL');
    } catch {
      return dateString;
    }
  };

  const subject = `משימה #${taskId} - ${building?.address || building?.Address || 'ועד הבית'}`;
  
  const body = `שלום,

אנא עיין במשימה הבאה מועד הבית:

פרטי המשימה:
• בניין: ${building?.address || building?.Address || 'לא ידוע'}
• מספר משימה: #${taskId}
• תיאור: ${taskDescription}
• עדיפות: ${taskPriority}
• סטטוס נוכחי: ${taskStatus}
• תאריך יעד: ${formatDate(taskDate)}
• אחראי נוכחי: ${taskUser}

לעדכון המשימה, אנא לחץ על הקישור הבא:
${externalUrl}

באמצעות הקישור ניתן לעדכן את סטטוס המשימה ולהוסיף הערות ללא צורך בהרשמה למערכת.

תודה רבה,
ועד הבית`;

  const emailUrl = `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  window.location.href = emailUrl;
};

const STATUS_META = {
  'פתוח': { column: 'ממתינות לטיפול', icon: 'radio_button_unchecked', iconColor: 'text-light-on-surface-variant', badge: 'bg-light-surface-container text-light-on-surface-variant' },
  'בטיפול': { column: 'בטיפול', icon: 'pending', iconColor: 'text-light-tertiary', badge: 'bg-light-tertiary-container text-light-on-tertiary-container' },
  'הושלם': { column: 'הושלמו', icon: 'task_alt', iconColor: 'text-light-positive', badge: 'bg-light-positive-soft text-light-on-positive-soft' }
};

// yyyy-mm-dd in local time (toISOString would shift the date back a day in Israel)
const toDateInputValue = (value) => {
  if (!value) return "";
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const d = new Date(value);
  if (isNaN(d.getTime())) return "";
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

export default function BuildingCommitteeTaskManagement({ buildingId = 1 }) {
  const location = useLocation();
  const isInitialLoad = useRef(true);
  const loadingRef = useRef(false);

  const [tasks, setTasks] = useState([]);
  const [building, setBuilding] = useState([]);
  const [searchedTasks, setFilteredTasks] = useState([]); // after the search box and the filters
  const [searchTerm, setSearchTerm] = useState("");
  const [showNewTaskForm, setShowNewTaskForm] = useState(false);
  const [editingTask, setEditingTask] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [activeBuildingId, setActiveBuildingId] = useState(buildingId);
  const [newTask, setNewTask] = useState({
    Description: "",
    Status: "פתוח",
    Priority: "בינוני",
    Date: "",
    TaskUser: "",
    TaskImageURL: "",
    BuildingID: buildingId
  });
  const [suggestedVendors, setSuggestedVendors] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [sortConfig, setSortConfig] = useState({ key: null, direction: 'ascending' });
  const [isExporting, setIsExporting] = useState(false);
  const [statusFilter, setStatusFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');
  const [showAllVendors, setShowAllVendors] = useState(false);
  const [isVendorsCollapsed, setIsVendorsCollapsed] = useState(false);
  
  // Image upload states
  const [isUploading, setIsUploading] = useState(false);
  const [selectedTaskImage, setSelectedTaskImage] = useState(null);
  const [imageLoading, setImageLoading] = useState(false);
  const [fileAction, setFileAction] = useState(null); // 'remove' | 'removeExisting' while the request runs
  const [taskAction, setTaskAction] = useState(null); // { id, label } of the task whose share / link / delete request runs
  const fileInputRef = useRef(null);
  const cameraInputRef = useRef(null);
  const [manualCopyUrl, setManualCopyUrl] = useState(''); // shown when the clipboard is unavailable

  // CONSOLIDATED INITIALIZATION
  useEffect(() => {

    const initializeComponent = async () => {
      try {
        const userData = JSON.parse(authStorage.getItem('user'));
        const currentBuildingId = userData?.buildingId || buildingId;
        setBuilding(userData.currentBuilding);
        setActiveBuildingId(currentBuildingId);
        setNewTask(prev => ({ ...prev, BuildingID: currentBuildingId }));

        loadSuppliers();

        setTimeout(() => {
          loadTasks(currentBuildingId);
        }, 100);

        const handleBuildingChange = () => {
          const newUserData = JSON.parse(authStorage.getItem('user'));
          const newBuildingId = newUserData?.buildingId;

          if (newBuildingId && newBuildingId !== currentBuildingId) {
            setActiveBuildingId(newBuildingId);
            setNewTask(prev => ({ ...prev, BuildingID: newBuildingId }));
            loadTasks(newBuildingId);
          }
        };

        window.addEventListener('buildingChanged', handleBuildingChange);
        window.addEventListener('userDataChanged', handleBuildingChange);

        return () => {
          window.removeEventListener('buildingChanged', handleBuildingChange);
          window.removeEventListener('userDataChanged', handleBuildingChange);
        };

      } catch (error) {
        setError('שגיאה באתחול הרכיב');
      }
    };

    if (isInitialLoad.current) {
      isInitialLoad.current = false;
      initializeComponent();
    }
  }, []);

  // NAVIGATION HANDLING
  useEffect(() => {
    if (!location.state?.fromNotifications || !location.state?.editingTask) {
      return;
    }

    const navigationTask = location.state.editingTask;

    const handleNavigationTask = () => {
      if (tasks.length === 0) {
        return;
      }


      const taskWithPascalCase = {
        TasksID: navigationTask.TasksID || navigationTask.tasksID,
        Description: navigationTask.Description || navigationTask.description || "",
        Status: navigationTask.Status || navigationTask.status || "",
        Priority: navigationTask.Priority || navigationTask.priority || "",
        Date: toDateInputValue(navigationTask.Date || navigationTask.date),
        TaskUser: navigationTask.TaskUser || navigationTask.taskUser || "",
        TaskImageURL: navigationTask.TaskImageURL || navigationTask.taskImageURL || "",
        BuildingID: navigationTask.BuildingID || navigationTask.buildingID || activeBuildingId
      };

      setEditingTask(taskWithPascalCase);
      setShowNewTaskForm(false);

      const relevant = findRelevantVendors(taskWithPascalCase.Description);
      setSuggestedVendors(relevant);

      window.history.replaceState({}, document.title);
    };

    if (tasks.length > 0) {
      handleNavigationTask();
    } else {
      const timeoutId = setTimeout(handleNavigationTask, 2000);
      return () => clearTimeout(timeoutId);
    }
  }, [tasks.length, location.state, activeBuildingId]);

  // FILTERING EFFECT
  useEffect(() => {

    let results = [...tasks];

    if (searchTerm.trim()) {
      const searchLower = searchTerm.toLowerCase();
      results = results.filter(task => {
        const description = (task.Description || task.description || "").toString().toLowerCase();
        const status = (task.Status || task.status || "").toString().toLowerCase();
        const taskUser = (task.TaskUser || task.taskUser || "").toString().toLowerCase();
        const priority = (task.Priority || task.priority || "").toString().toLowerCase();
        const taskId = (task.TasksID || task.tasksID || "").toString().toLowerCase();

        return description.includes(searchLower) ||
          status.includes(searchLower) ||
          taskUser.includes(searchLower) ||
          priority.includes(searchLower) ||
          taskId.includes(searchLower);
      });
    }

    if (statusFilter) {
      results = results.filter(task =>
        (task.Status || task.status) === statusFilter
      );
    }

    if (priorityFilter) {
      results = results.filter(task =>
        (task.Priority || task.priority) === priorityFilter
      );
    }

    setFilteredTasks(results);
  }, [tasks, searchTerm, statusFilter, priorityFilter]);

  // Keep focused fields visible above the iOS keyboard
  useEffect(() => {
    if (!(showNewTaskForm || editingTask) || !/iPad|iPhone|iPod/.test(navigator.userAgent)) return;
    const onFocusIn = (e) => {
      const target = e.target;
      if (!target.closest || !target.closest('[data-task-form]')) return;
      if (!/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      setTimeout(() => target.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' }), 300);
    };
    document.addEventListener('focusin', onFocusIn);
    return () => document.removeEventListener('focusin', onFocusIn);
  }, [showNewTaskForm, editingTask]);

  // ESC KEY HANDLING
  useEffect(() => {
    const handleEscKey = (event) => {
      if (event.key === 'Escape') {
        if (event.defaultPrevented || document.querySelector('[data-ui-popover]')) return;
        closeModal();
      }
    };

    if (showNewTaskForm || editingTask) {
      document.addEventListener('keydown', handleEscKey);
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = 'unset';
    }

    return () => {
      document.removeEventListener('keydown', handleEscKey);
      document.body.style.overflow = 'unset';
    };
  }, [showNewTaskForm, editingTask]);

  // Load suppliers from database
  const loadSuppliers = async () => {
    try {
      const response = await getAllSuppliers();
      setSuppliers(response || []);
    } catch (error) {
      setSuppliers([]);
    }
  };

  // LOAD TASKS FUNCTION
  const loadTasks = async (buildingIdToUse = activeBuildingId) => {
    if (!buildingIdToUse) {
      return;
    }

    if (loadingRef.current) {
      return;
    }

    try {
      loadingRef.current = true;
      setLoading(true);
      setError("");


      const response = await getTasks(buildingIdToUse);

      if (response.success) {
        const tasksData = response.tasks || [];
        
        // Prevent duplicate tasks by filtering unique TasksID
        const uniqueTasks = tasksData.filter((task, index, self) => 
          index === self.findIndex(t => (t.TasksID || t.tasksID) === (task.TasksID || task.tasksID))
        );
        
        if (uniqueTasks.length !== tasksData.length) {
        }
        
        setTasks(uniqueTasks);
        setError("");
      } else {
        const errorMsg = "שגיאה בטעינת המשימות: " + (response.message || "שגיאה לא ידועה");
        setError(errorMsg);
      }
    } catch (err) {
      const errorMsg = "שגיאה בטעינת המשימות: " + err.message;
      setError(errorMsg);
    } finally {
      loadingRef.current = false;
      setLoading(false);
    }
  };

  // Find relevant vendors based on task description
  const findRelevantVendors = (description) => {
    if (!description || !suppliers.length) return [];

    const descriptionLower = description.toLowerCase().trim();
    const descriptionWords = descriptionLower.split(/\s+/);

    const scoredSuppliers = suppliers.map(supplier => {
      const serviceType = supplier.serviceType || '';
      const serviceTypes = serviceType.split(';').map(type => type.trim().toLowerCase()).filter(type => type);

      let score = 0;
      let matchedServices = [];

      serviceTypes.forEach(service => {
        if (service && descriptionWords.some(word => word.includes(service) || service.includes(word))) {
          score += 10;
          matchedServices.push(service);
        }
      });

      if (matchedServices.length === 0) {
        serviceTypes.forEach(service => {
          if (service && descriptionLower.includes(service)) {
            score += 5;
            matchedServices.push(service);
          }
        });
      }

      if (matchedServices.length > 1) {
        score += matchedServices.length * 2;
      }

      const supplierNameLower = (supplier.name || '').toLowerCase();
      if (descriptionWords.some(word => supplierNameLower.includes(word))) {
        score += 2;
      }

      return {
        ...supplier,
        relevanceScore: score,
        matchedServices: matchedServices,
        isHighPriority: score >= 10,
        supplierPriority: supplier.priority || 10
      };
    })
      .filter(supplier => supplier.relevanceScore > 0)
      .sort((a, b) => {
        if (b.relevanceScore !== a.relevanceScore) {
          return b.relevanceScore - a.relevanceScore;
        }
        if (a.supplierPriority !== b.supplierPriority) {
          return a.supplierPriority - b.supplierPriority;
        }
        if (b.matchedServices.length !== a.matchedServices.length) {
          return b.matchedServices.length - a.matchedServices.length;
        }
        return (a.name || '').localeCompare(b.name || '');
      });

    return scoredSuppliers;
  };

  useEffect(() => {
  }, [building])

  // WHATSAPP SHARE WITH EXTERNAL LINK
  const handleWhatsAppShare = async (task) => {
    try {
      setTaskAction({ id: task.TasksID || task.tasksID, label: 'מכין הודעת WhatsApp...' });
      
      const taskDescription = task.Description || task.description || 'משימה';
      const taskStatus = task.Status || task.status || 'לא ידוע';
      const taskPriority = task.Priority || task.priority || 'לא ידוע';
      const taskDate = task.Date || task.date || 'לא נקבע';
      const taskUser = task.TaskUser || task.taskUser || 'לא נקבע';
      const taskId = task.TasksID || task.tasksID || 'לא ידוע';
      const isCompleted = taskStatus === 'הושלם';

      // Generate external link only if task is not completed
      let externalUrl = '';
      if (!isCompleted) {
        try {
          const buildingId = task.BuildingID || task.buildingID || activeBuildingId;
          
          externalUrl = await generateExternalTaskLink(buildingId, taskId);
        } catch (error) {
          toast.error('שגיאה ביצירת קישור חיצוני', error.message + '\nהודעת WhatsApp תישלח ללא קישור.');
        }
      } else {
      }

      const message = `📋 דוח משימה מועד הבית

🏢 בניין: ${building?.address || building?.Address || 'לא ידוע'}
🆔 מספר משימה: #${taskId}

📝 תיאור: ${taskDescription}
⚡ עדיפות: ${taskPriority}
📊 סטטוס: ${taskStatus}
📅 תאריך יעד: ${formatDate(taskDate)}
👤 אחראי: ${taskUser}

${suggestedVendors.length > 0 ? 
`🔧 ספקים מומלצים:
${suggestedVendors.slice(0, 3).map(vendor => 
  `• ${vendor.name}${vendor.phone ? ` - ${vendor.phone}` : ''}`
).join('\n')}

` : ''}${externalUrl ? `🔗 קישור לעדכון המשימה:
${externalUrl}

💡 באמצעות הקישור ניתן לעדכן את סטטוס המשימה ולהוסיף הערות.

` : ''}${isCompleted ? '✅ המשימה הושלמה - אין צורך בעדכון נוסף.' : 'נא לטפל בהקדם האפשרי.'}

תודה רבה!`;


      const encodedMessage = encodeURIComponent(message);
      
      const isMobileDevice = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent) || 
                            (navigator.maxTouchPoints && navigator.maxTouchPoints > 2 && /MacIntel/.test(navigator.platform)) ||
                            window.innerWidth <= 768;
      
      if (isMobileDevice) {
        const nativeUrl = `whatsapp://send?text=${encodedMessage}`;
        const webUrl = `https://web.whatsapp.com/send?text=${encodedMessage}`;
        
        window.location.href = nativeUrl;
        
        setTimeout(() => {
          if (!document.hidden && document.visibilityState === 'visible') {
            window.open(webUrl, '_blank', 'noopener,noreferrer');
          }
        }, 2500);
      } else {
        const whatsappUrl = `https://web.whatsapp.com/send?text=${encodedMessage}`;
        window.open(whatsappUrl, '_blank', 'noopener,noreferrer');
      }
    } catch (error) {
      toast.error('שגיאה בשיתוף ב-WhatsApp', error.message);
    } finally {
      setTaskAction(null);
    }
  };

  // Generate and copy external task link
  const handleGenerateExternalLink = async (task) => {
    try {
      setTaskAction({ id: task.TasksID || task.tasksID, label: 'יוצר קישור...' });
      const buildingId = task.BuildingID || task.buildingID || activeBuildingId;
      const taskId = task.TasksID || task.tasksID;

      const externalUrl = await generateExternalTaskLink(buildingId, taskId);
      
      const success = await copyToClipboard(externalUrl);
      
      if (success) {
        toast.success('הקישור החיצוני הועתק ללוח', 'כעת ניתן לשלוח אותו לכל מי שצריך לעדכן את המשימה.');
      } else {
        setManualCopyUrl(externalUrl);
      }
    } catch (error) {
      toast.error('שגיאה ביצירת הקישור החיצוני', error.message);
    } finally {
      setTaskAction(null);
    }
  };

  // Share task via email with external link
  const handleEmailShare = async (task) => {
    try {
      setTaskAction({ id: task.TasksID || task.tasksID, label: 'מכין אימייל...' });
      const buildingId = task.BuildingID || task.buildingID || activeBuildingId;
      const taskId = task.TasksID || task.tasksID;

      const externalUrl = await generateExternalTaskLink(buildingId, taskId);
      shareTaskViaEmail(task, building, externalUrl);
    } catch (error) {
      toast.error('שגיאה בשיתוף באימייל', error.message);
    } finally {
      setTaskAction(null);
    }
  };

  // Handle form input changes
  const handleTaskInputChange = (e) => {
    const { name, value } = e.target;
    const taskData = editingTask ? editingTask : newTask;
    const setTaskData = editingTask ? setEditingTask : setNewTask;

    setTaskData({ ...taskData, [name]: value });

    if (name === "Description") {
      const relevant = findRelevantVendors(value);
      setSuggestedVendors(relevant);
    }
  };

  // Clear filters function
  const clearFilters = () => {
    setSearchTerm('');
    setStatusFilter('');
    setPriorityFilter('');
  };

  // Close modal function
  const closeModal = () => {
    setShowNewTaskForm(false);
    setEditingTask(null);
    setSuggestedVendors([]);
    setShowAllVendors(false);
    setIsVendorsCollapsed(false);
    setNewTask({
      Description: "",
      Status: "פתוח",
      Priority: "בינוני",
      Date: "",
      TaskUser: "",
      TaskImageURL: "",
      BuildingID: activeBuildingId,
      uploadedFile: null
    });
  };

  // Handle modal backdrop click
  const handleBackdropClick = (e) => {
    if (e.target === e.currentTarget) {
      closeModal();
    }
  };

  // Validate task data
  const validateTaskData = (taskData) => {
    // Lengths are the database column sizes
    const { firstError } = validateFields(taskData, {
      Description: { label: 'תיאור המשימה', required: true, maxLength: 1000 },
      Date: { label: 'תאריך יעד', type: 'date', required: true },
      TaskUser: { label: 'שם האחראי', required: true, maxLength: 100 },
    });
    return firstError || null;
  };

  // Add new task
  const handleAddTask = async () => {
    if (!checkRequired(document.querySelector('[data-task-form]'))) return;
    const validationError = validateTaskData(newTask);
    if (validationError) {
      toast.info('חסרים פרטים', validationError);
      return;
    }

    try {
      setLoading(true);
      setError("");

      const taskToAdd = {
        ...newTask,
        Description: newTask.Description.trim(),
        TaskUser: newTask.TaskUser.trim(),
        BuildingID: activeBuildingId,
        Date: newTask.Date ? new Date(newTask.Date).toISOString() : null
      };

      const response = await addTask(taskToAdd);
      if (response.success) {
        // Add the new task to the existing list instead of reloading everything
        const newTaskData = response.task || { ...taskToAdd, TasksID: response.taskId || Date.now() };
        setTasks(prevTasks => {
          // Check if task already exists to prevent duplicates
          const existingTaskIndex = prevTasks.findIndex(t => 
            (t.TasksID || t.tasksID) === (newTaskData.TasksID || newTaskData.tasksID)
          );
          
          if (existingTaskIndex >= 0) {
            return prevTasks;
          }
          
          return [newTaskData, ...prevTasks];
        });
        
        closeModal();
        toast.success('המשימה נוספה בהצלחה');
      } else {
        setError("שגיאה בהוספת המשימה: " + (response.message || "שגיאה לא ידועה"));
      }
    } catch (err) {
      setError("שגיאה בהוספת המשימה: " + err.message);
    } finally {
      setLoading(false);
    }
  };

  // Update existing task
  const handleUpdateTask = async () => {
    if (!checkRequired(document.querySelector('[data-task-form]'))) return;
    const validationError = validateTaskData(editingTask);
    if (validationError) {
      toast.info('חסרים פרטים', validationError);
      return;
    }

    try {
      setLoading(true);
      setError("");

      const taskToUpdate = {
        ...editingTask,
        Description: editingTask.Description.trim(),
        TaskUser: editingTask.TaskUser.trim(),
        Date: editingTask.Date ? new Date(editingTask.Date).toISOString() : null
      };

      const response = await updateTask(taskToUpdate);
      if (response.success) {
        await loadTasks(activeBuildingId);
        closeModal();
        toast.success('המשימה עודכנה בהצלחה');
      } else {
        setError("שגיאה בעדכון המשימה: " + (response.message || "שגיאה לא ידועה"));
      }
    } catch (err) {
      setError("שגיאה בעדכון המשימה: " + err.message);
    } finally {
      setLoading(false);
    }
  };

  // Delete task
  const handleDeleteTask = async (taskId) => {
    const confirmed = await confirmAction({
      title: 'מחיקת משימה',
      message: 'המשימה והקבצים המצורפים אליה יימחקו לצמיתות.',
      confirmLabel: 'מחק משימה'
    });
    if (!confirmed) {
      return;
    }

    try {
      setTaskAction({ id: taskId, label: 'מוחק...' });
      setError("");

      // Find the task to get its image path before deletion
      const taskToDelete = tasks.find(task => 
        (task.TasksID || task.tasksID) === taskId
      );

      // Delete associated image file if exists
      if (taskToDelete && (taskToDelete.TaskImageURL || taskToDelete.taskImageURL)) {
        const imagePath = taskToDelete.TaskImageURL || taskToDelete.taskImageURL;
        try {
          await deleteImage(imagePath, activeBuildingId);
          console.log('Associated image file deleted:', imagePath);
        } catch (imageError) {
          console.warn('Failed to delete associated image file:', imageError);
          // Don't stop the task deletion if image deletion fails
        }
      }

      // Delete the task from database
      const response = await deleteTask({ TasksID: taskId });
      if (response.success) {
        await loadTasks(activeBuildingId);
        closeModal();
        toast.success('המשימה נמחקה', 'המשימה והקבצים הקשורים נמחקו בהצלחה.');
      } else {
        setError("שגיאה במחיקת המשימה: " + (response.message || "שגיאה לא ידועה"));
      }
    } catch (err) {
      setError("שגיאה במחיקת המשימה: " + err.message);
    } finally {
      setTaskAction(null);
    }
  };

  // Start editing task
  const startEditTask = (task) => {
    const taskWithPascalCase = {
      TasksID: task.TasksID || task.tasksID,
      Description: task.Description || task.description || "",
      Status: task.Status || task.status || "",
      Priority: task.Priority || task.priority || "",
      Date: toDateInputValue(task.Date || task.date),
      TaskUser: task.TaskUser || task.taskUser || "",
      TaskImageURL: task.TaskImageURL || task.taskImageURL || "",
      BuildingID: task.BuildingID || task.buildingID || activeBuildingId
    };

    setEditingTask(taskWithPascalCase);
    setShowNewTaskForm(false);
    const relevant = findRelevantVendors(taskWithPascalCase.Description);
    setSuggestedVendors(relevant);
  };

  // Sort tasks
  const requestSort = (key) => {
    let direction = 'ascending';
    if (sortConfig.key === key && sortConfig.direction === 'ascending') {
      direction = 'descending';
    }
    setSortConfig({ key, direction });

    setFilteredTasks(prevTasks => {
      return [...prevTasks].sort((a, b) => {
        // API returns camelCase (tasksID, taskUser); the keys here are PascalCase
        const camelKey = key.charAt(0).toLowerCase() + key.slice(1);
        const aValue = a[key] || a[camelKey] || "";
        const bValue = b[key] || b[camelKey] || "";

        if (aValue < bValue) {
          return direction === 'ascending' ? -1 : 1;
        }
        if (aValue > bValue) {
          return direction === 'ascending' ? 1 : -1;
        }
        return 0;
      });
    });
  };

  // File upload handlers
  const handleFileUpload = async (event) => {
    const file = event.target.files[0];
    if (!file) return;

    const userData = JSON.parse(authStorage.getItem('user'));
    const currentBuildingId = activeBuildingId ?? userData?.buildingId;

    if (currentBuildingId === null || currentBuildingId === undefined) {
      toast.error('לא נמצא מזהה בניין', 'אנא התחבר מחדש.');
      return;
    }

    // Validate file
    const validation = validateFile(file);
    if (!validation.valid) {
      toast.error('הקובץ אינו תקין', validation.error);
      return;
    }

    setIsUploading(true);

    try {
      const result = await uploadImage(file, currentBuildingId, 'משימה - העלאת קובץ', 'tasks');

      if (result.success) {
        // Update the current task (either new task or editing task)
        const uploadedFile = {
          name: file.name,
          size: file.size,
          path: result.data.filePath,
          url: result.data.relativePath
        };

        if (editingTask) {
          setEditingTask(prev => ({
            ...prev,
            TaskImageURL: result.data.filePath,
            uploadedFile: uploadedFile
          }));
        } else {
          setNewTask(prev => ({
            ...prev,
            TaskImageURL: result.data.filePath,
            uploadedFile: uploadedFile
          }));
        }

        toast.success('הקובץ הועלה בהצלחה');
      }
    } catch (error) {
      console.error('Error uploading file:', error);
      toast.error('שגיאה בהעלאת הקובץ', error.message);
    } finally {
      setIsUploading(false);
      // Reset file input
      if (event.target) {
        event.target.value = '';
      }
    }
  };

  const handleCameraCapture = async (event) => {
    const file = event.target.files[0];
    if (!file) return;

    const userData = JSON.parse(authStorage.getItem('user'));
    const currentBuildingId = activeBuildingId ?? userData?.buildingId;

    if (currentBuildingId === null || currentBuildingId === undefined) {
      toast.error('לא נמצא מזהה בניין', 'אנא התחבר מחדש.');
      return;
    }

    setIsUploading(true);

    try {
      const result = await uploadImage(file, currentBuildingId, 'משימה - צילום תמונה', 'tasks');

      if (result.success) {
        // Update the current task (either new task or editing task)
        const uploadedFile = {
          name: file.name,
          size: file.size,
          path: result.data.filePath,
          url: result.data.relativePath
        };

        if (editingTask) {
          setEditingTask(prev => ({
            ...prev,
            TaskImageURL: result.data.filePath,
            uploadedFile: uploadedFile
          }));
        } else {
          setNewTask(prev => ({
            ...prev,
            TaskImageURL: result.data.filePath,
            uploadedFile: uploadedFile
          }));
        }

        toast.success('התמונה נשמרה בהצלחה');
      }
    } catch (error) {
      console.error('Error uploading camera image:', error);
      toast.error('שגיאה בשמירת התמונה', error.message);
    } finally {
      setIsUploading(false);
      // Reset file input
      if (event.target) {
        event.target.value = '';
      }
    }
  };

  const removeUploadedFile = async () => {
    const currentTask = editingTask || newTask;
    if (!currentTask.uploadedFile) return;

    setFileAction('remove');
    try {
      // Delete from server
      await deleteImage(currentTask.uploadedFile.path, activeBuildingId);

      // Update the current task
      if (editingTask) {
        setEditingTask(prev => ({
          ...prev,
          TaskImageURL: "",
          uploadedFile: null
        }));
      } else {
        setNewTask(prev => ({
          ...prev,
          TaskImageURL: "",
          uploadedFile: null
        }));
      }

      toast.success('הקובץ הוסר בהצלחה');
    } catch (error) {
      console.error('Error removing file:', error);
      toast.error('שגיאה בהסרת הקובץ', error.message);
    } finally {
      setFileAction(null);
    }
  };

  const viewTaskImage = async () => {
    const currentTask = editingTask || newTask;
    const imagePath = currentTask.uploadedFile?.path || currentTask.TaskImageURL;
    
    if (!imagePath) {
      toast.info('אין תמונה להצגה');
      return;
    }

    setImageLoading(true);
    try {
      // Use the same approach as expenses - fetch image and create blob URL
      const response = await getImage(imagePath);

      if (response.ok) {
        const blob = await response.blob();
        const blobUrl = URL.createObjectURL(blob);
        setSelectedTaskImage(blobUrl);
      } else {
        toast.error('שגיאה בטעינת התמונה');
      }
    } catch (error) {
      console.error('Error viewing image:', error);
      toast.error('שגיאה בהצגת התמונה', error.message);
    } finally {
      setImageLoading(false);
    }
  };

  const removeExistingImage = async () => {
    if (!editingTask || !editingTask.TaskImageURL) {
      toast.info('אין תמונה קיימת להסרה');
      return;
    }

    const confirmDelete = await confirmAction({
      title: 'מחיקת תמונה',
      message: 'התמונה הקיימת של המשימה תימחק לצמיתות.',
      confirmLabel: 'מחק תמונה'
    });
    if (!confirmDelete) return;

    setFileAction('removeExisting');
    try {
      // Delete from server using the same deleteImage function
      await deleteImage(editingTask.TaskImageURL, activeBuildingId);

      // Update the editing task to remove the image URL
      setEditingTask(prev => ({
        ...prev,
        TaskImageURL: ""
      }));

      // Also update the task in the tasks list for immediate UI feedback
      setTasks(prevTasks => 
        prevTasks.map(task => 
          (task.TasksID || task.tasksID) === (editingTask.TasksID || editingTask.tasksID)
            ? { ...task, TaskImageURL: "", taskImageURL: "" }
            : task
        )
      );

      toast.success('התמונה הקיימת הוסרה בהצלחה');
    } catch (error) {
      console.error('Error removing existing image:', error);
      toast.error('שגיאה בהסרת התמונה הקיימת', error.message);
    } finally {
      setFileAction(null);
    }
  };

  // Format date for display
  const formatDate = (dateString) => {
    if (!dateString) return "";
    try {
      return new Date(dateString).toLocaleDateString('he-IL');
    } catch {
      return dateString;
    }
  };

  const taskId = (task) => task.TasksID || task.tasksID;
  const taskStatus = (task) => task.Status || task.status;
  const taskPriority = (task) => task.Priority || task.priority;
  const taskDate = (task) => task.Date || task.date;
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const isOverdue = (task) => {
    const d = taskDate(task);
    return !!d && taskStatus(task) !== 'הושלם' && new Date(d) < todayStart;
  };

  // Statistics
  const totalTasks = tasks.length;
  const openTasks = tasks.filter(task => taskStatus(task) === 'פתוח').length;
  const inProgressTasks = tasks.filter(task => taskStatus(task) === 'בטיפול').length;
  const completedTasks = tasks.filter(task => taskStatus(task) === 'הושלם').length;
  const urgentTasks = tasks.filter(task => taskStatus(task) !== 'הושלם' && (taskPriority(task) === 'גבוה' || isOverdue(task))).length;

  const hasFilters = !!(searchTerm || statusFilter || priorityFilter);
  const busyLabel = taskAction && editingTask && taskAction.id === editingTask.TasksID ? taskAction.label : '';

  const PriorityBadge = ({ task }) => {
    const priority = taskPriority(task);
    const tone = priority === 'גבוה'
      ? 'bg-light-error-container text-light-on-error-container'
      : priority === 'בינוני'
        ? 'bg-light-surface-container text-light-secondary'
        : 'bg-light-surface-container-low border border-light-outline-variant text-light-on-surface-variant';
    return (
      <span className={`inline-flex items-center px-gutter-sm py-[2px] rounded-full font-label text-label-sm whitespace-nowrap ${tone}`}>
        {priority === 'גבוה' ? 'דחוף' : `עדיפות ${priority || '-'}`}
      </span>
    );
  };

  const StatusBadge = ({ status }) => {
    const meta = STATUS_META[status] || STATUS_META['פתוח'];
    return (
      <span className={`inline-flex items-center gap-[2px] px-gutter-sm py-[2px] rounded-full font-label text-label-sm whitespace-nowrap ${meta.badge}`}>
        <Icon name={meta.icon} className="text-[14px]" />
        {status || '-'}
      </span>
    );
  };

  const DueDate = ({ task }) => {
    const overdue = isOverdue(task);
    return (
      <span className={`inline-flex items-center gap-[2px] font-mono text-label-sm tabular-nums ${overdue ? 'text-light-error' : 'text-light-on-surface-variant'}`} title={overdue ? 'תאריך היעד עבר' : 'תאריך יעד'}>
        {overdue && <Icon name="schedule" className="text-[14px]" />}
        <span dir="ltr">{formatDate(taskDate(task)) || '-'}</span>
      </span>
    );
  };

  // Category: the service type of the best-matching supplier (tasks have no category field)
  const categoryOf = (task) => {
    const best = findRelevantVendors(task.Description || task.description || '')[0];
    return best?.matchedServices?.[0] || '';
  };

  // "חיפוש בכל העמודות" drawer, on top of the search box and the filters
  const columnSearch = useColumnSearch(searchedTasks, [
    { key: 'description', label: 'תיאור', value: t => t.Description || t.description },
    { key: 'status', label: 'סטטוס', value: t => t.Status || t.status, type: 'chips', options: ['פתוח', 'בטיפול', 'הושלם'] },
    { key: 'priority', label: 'עדיפות', value: t => t.Priority || t.priority, type: 'chips', options: ['גבוה', 'בינוני', 'נמוך'] },
    { key: 'category', label: 'קטגוריה', value: t => categoryOf(t) || 'כללי', type: 'chips' },
    { key: 'user', label: 'אחראי / ספק', value: t => t.TaskUser || t.taskUser },
    { key: 'date', label: 'תאריך יעד', value: t => formatDate(t.Date || t.date) },
    { key: 'id', label: 'מספר משימה', value: t => t.TasksID || t.tasksID, exact: true }
  ]);
  const filteredTasks = columnSearch.rows;
  const emptyText = hasFilters || columnSearch.active ? 'לא נמצאו משימות התואמות לחיפוש' : 'אין משימות עדיין';

  // Pagination (resets to page 1 when search / filters / sort change)
  const pager = usePagination(filteredTasks, { resetKeys: [searchTerm, statusFilter, priorityFilter, sortConfig.key, sortConfig.direction, columnSearch.key] });
  // Mobile (below md): cards load 50 at a time on scroll instead of paging
  const lazy = useLazyList(filteredTasks, { resetKeys: [searchTerm, statusFilter, priorityFilter, sortConfig.key, sortConfig.direction, columnSearch.key] });

  const sortHeader = (key, label, extra = '') => {
    const active = sortConfig.key === key;
    return (
      <th
        scope="col"
        onClick={() => requestSort(key)}
        aria-sort={active ? (sortConfig.direction === 'ascending' ? 'ascending' : 'descending') : undefined}
        className={`${table.th} group cursor-pointer select-none ${active ? '!text-light-primary' : 'hover:text-light-on-surface'} ${extra}`}
      >
        <span className="inline-flex items-center gap-[2px]">
          {label}
          <Icon
            name={active ? (sortConfig.direction === 'ascending' ? 'arrow_upward' : 'arrow_downward') : 'unfold_more'}
            className={`text-[16px] ${active ? '' : 'opacity-0 group-hover:opacity-100 transition-opacity'}`}
          />
        </span>
      </th>
    );
  };

  // Full table: row click opens the edit dialog (edit, share and delete live there)
  const renderTable = () => (
    <ScrollTable className="hidden md:flex">
      <thead className={table.thead}>
        <tr>
          {sortHeader('Date', 'תאריך יעד', 'w-32')}
          {sortHeader('Description', 'משימה ותיאור')}
          {sortHeader('Status', 'סטטוס', 'w-32')}
          <th scope="col" className={`${table.th} w-40`}>קטגוריה</th>
          {sortHeader('TaskUser', 'אחראי/ספק', 'w-48')}
        </tr>
      </thead>
      <tbody className={table.tbody}>
        {pager.pageItems.length > 0 ? (
          pager.pageItems.map((task, index) => {
            const category = categoryOf(task);
            const hasFile = !!(task.TaskImageURL || task.taskImageURL);
            return (
              <tr
                key={taskId(task) || `task-${index}`}
                {...clickableRow(() => startEditTask(task), `פתח משימה #${taskId(task)}`)}
                className={table.tr}
              >
                <td className={`${table.td} whitespace-nowrap`}><DueDate task={task} /></td>
                <td className={`${table.td} min-w-[260px]`}>
                  <div className="flex flex-col gap-[2px] min-w-0">
                    <span className="font-label text-label-lg text-light-on-surface break-words">{task.Description || task.description}</span>
                    <span className="flex flex-wrap items-center gap-gutter-xs font-mono text-label-sm text-light-on-surface-variant tabular-nums">
                      #{taskId(task)}
                      {taskPriority(task) === 'גבוה' && taskStatus(task) !== 'הושלם' && <PriorityBadge task={task} />}
                      {hasFile && <Icon name="attach_file" className="text-[14px]" />}
                    </span>
                  </div>
                </td>
                <td className={table.td}><StatusBadge status={taskStatus(task)} /></td>
                <td className={`${table.td} text-light-on-surface-variant`}>
                  {category ? (
                    <span className="inline-flex items-center px-gutter-sm py-[2px] rounded-full bg-light-surface-container-low border border-light-outline-variant font-label text-label-sm whitespace-nowrap">{category}</span>
                  ) : 'כללי'}
                </td>
                <td className={`${table.td} text-light-on-surface`}>
                  <span className="inline-flex items-center gap-gutter-xs min-w-0">
                    <Icon name="person" className="text-[16px] text-light-on-surface-variant" />
                    <span className="truncate">{task.TaskUser || task.taskUser || 'ללא אחראי'}</span>
                  </span>
                </td>
              </tr>
            );
          })
        ) : (
          <TableEmptyRow colSpan={5}>{emptyText}</TableEmptyRow>
        )}
      </tbody>
    </ScrollTable>
  );

  // Mobile cards (below md): same fields as a table row, the whole card opens the edit dialog.
  // Loaded 50 at a time as the user scrolls (no pagination footer on mobile).
  const renderMobileCards = () => (
    <div className="md:hidden flex flex-col gap-gutter-sm p-gutter-sm">
      {lazy.visibleItems.length > 0 ? (
        <>
          {lazy.visibleItems.map((task, index) => {
            const category = categoryOf(task);
            const hasFile = !!(task.TaskImageURL || task.taskImageURL);
            return (
              <article
                key={taskId(task) || `task-${index}`}
                {...clickableRow(() => startEditTask(task), `פתח משימה #${taskId(task)}`)}
                className="flex flex-col gap-gutter-sm p-gutter-md rounded-lg border border-light-outline-variant bg-light-surface-container-lowest cursor-pointer hover:bg-light-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary/40 transition-colors"
              >
                <div className="flex items-start justify-between gap-gutter-sm">
                  <div className="flex flex-col gap-[2px] min-w-0">
                    <span className="font-label text-label-lg text-light-on-surface break-words">{task.Description || task.description}</span>
                    <span className="flex flex-wrap items-center gap-gutter-xs font-mono text-label-sm text-light-on-surface-variant tabular-nums">
                      #{taskId(task)}
                      {taskPriority(task) === 'גבוה' && taskStatus(task) !== 'הושלם' && <PriorityBadge task={task} />}
                      {hasFile && <Icon name="attach_file" className="text-[14px]" />}
                    </span>
                  </div>
                  <span className="shrink-0"><StatusBadge status={taskStatus(task)} /></span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-gutter-sm pt-gutter-sm border-t border-light-outline-variant text-body-md">
                  <span className="inline-flex items-center gap-gutter-xs min-w-0 text-light-on-surface">
                    <Icon name="person" className="text-[16px] text-light-on-surface-variant" />
                    <span className="truncate">{task.TaskUser || task.taskUser || 'ללא אחראי'}</span>
                  </span>
                  <span className="inline-flex items-center gap-gutter-sm">
                    {category && (
                      <span className="inline-flex items-center px-gutter-sm py-[2px] rounded-full bg-light-surface-container-low border border-light-outline-variant font-label text-label-sm whitespace-nowrap text-light-on-surface-variant">{category}</span>
                    )}
                    <span className="whitespace-nowrap"><DueDate task={task} /></span>
                  </span>
                </div>
              </article>
            );
          })}
          <LazyListFooter {...lazy} />
        </>
      ) : (
        <p className={table.empty}>{emptyText}</p>
      )}
    </div>
  );

  // Add / edit task dialog
  const renderModal = () => {
    if (!showNewTaskForm && !editingTask) return null;
    const current = editingTask || newTask;
    const uploaded = current.uploadedFile;
    const fieldLabel = 'font-label text-label-lg text-light-on-surface';
    // Share actions use the saved task (not unsaved form edits)
    const savedTask = editingTask ? (tasks.find(t => taskId(t) === editingTask.TasksID) || editingTask) : null;
    const savedCompleted = savedTask ? taskStatus(savedTask) === 'הושלם' : false;
    const actionsDisabled = loading || !!taskAction;

    return (
      <Dialog
        title={editingTask ? 'עריכת משימה' : 'הוספת משימה חדשה'}
        subtitle={editingTask ? `משימה #${editingTask.TasksID}` : 'משימה לוועד הבית, עם אחראי ותאריך יעד'}
        icon={editingTask ? 'edit_note' : 'add_task'}
        onClose={closeModal}
        closeDisabled={loading}
        size="sm:max-w-3xl"
        bodyClassName="p-gutter-lg lg:p-gutter-xl"
        footer={(
          <>
            {editingTask && (
              <Button data-edit
                variant="outline"
                icon="delete"
                iconClassName="text-light-error"
                className="flex-1 sm:flex-none sm:me-auto !text-light-error hover:!bg-light-error-container"
                onClick={() => handleDeleteTask(editingTask.TasksID)}
                disabled={loading || (!!taskAction && taskAction.label !== 'מוחק...')}
                loading={!!taskAction && taskAction.label === 'מוחק...'}
                loadingText="מוחק..."
              >
                מחיקת משימה
              </Button>
            )}
            <button type="button" className={`${btnOutline} flex-1 sm:flex-none`} onClick={closeModal} disabled={loading}>ביטול</button>
            <Button data-edit
              className="flex-1 sm:flex-none"
              onClick={editingTask ? handleUpdateTask : handleAddTask}
              loading={loading}
              loadingText={editingTask ? 'שומר שינויים...' : 'יוצר משימה...'}
              icon="check"
            >
              {editingTask ? 'עדכן משימה' : 'הוסף משימה'}
            </Button>
          </>
        )}
      >
        <div data-task-form="" className="flex flex-col gap-gutter-lg">
          {error && (
            <div role="alert" className="p-gutter-md rounded-md bg-light-error-container text-light-on-error-container font-label text-label-lg flex items-start gap-gutter-sm">
              <Icon name="error" />
              <span>{error}</span>
            </div>
          )}

          <div className="p-gutter-lg rounded-md bg-light-surface-container-low/50 border border-light-outline-variant grid grid-cols-1 md:grid-cols-2 gap-gutter-lg">
            <div className="md:col-span-2 flex flex-col gap-gutter-xs">
              <label htmlFor="task-description" className={fieldLabel}>תיאור <span className="text-light-error">*</span></label>
              <input
                id="task-description"
                type="text"
                name="Description"
                value={editingTask ? editingTask.Description || '' : newTask.Description}
                onChange={handleTaskInputChange}
                placeholder="מה צריך לעשות?"
                required
                data-required-message="שדה חובה — יש למלא תיאור למשימה"
                className={`${inputBase} min-h-[44px]`}
              />
            </div>

            <div className="flex flex-col gap-gutter-xs">
              <label className={fieldLabel}>סטטוס</label>
              <SearchableSelect
                name="Status"
                value={editingTask ? editingTask.Status || '' : newTask.Status}
                onChange={handleTaskInputChange}
                aria-label="סטטוס"
                className="w-full"
                triggerClassName="min-h-[44px]"
              >
                <option value="פתוח">פתוח</option>
                <option value="בטיפול">בטיפול</option>
                <option value="הושלם">הושלם</option>
              </SearchableSelect>
            </div>

            <div className="flex flex-col gap-gutter-xs">
              <label className={fieldLabel}>עדיפות</label>
              <SearchableSelect
                name="Priority"
                value={editingTask ? editingTask.Priority || '' : newTask.Priority}
                onChange={handleTaskInputChange}
                aria-label="עדיפות"
                className="w-full"
                triggerClassName="min-h-[44px]"
              >
                <option value="נמוך">נמוך</option>
                <option value="בינוני">בינוני</option>
                <option value="גבוה">גבוה</option>
              </SearchableSelect>
            </div>

            <div className="flex flex-col gap-gutter-xs">
              <label className={fieldLabel}>תאריך יעד <span className="text-light-error">*</span></label>
              <DatePicker
                name="Date"
                value={editingTask ? editingTask.Date || '' : newTask.Date}
                onChange={handleTaskInputChange}
                required
                aria-label="תאריך יעד"
                inputClassName="min-h-[44px]"
              />
            </div>

            <div className="flex flex-col gap-gutter-xs">
              <label htmlFor="task-user" className={fieldLabel}>אחראי <span className="text-light-error">*</span></label>
              <input
                id="task-user"
                type="text"
                name="TaskUser"
                value={editingTask ? editingTask.TaskUser || '' : newTask.TaskUser}
                onChange={handleTaskInputChange}
                placeholder="שם האחראי"
                required
                data-required-message="שדה חובה — יש למלא שם אחראי"
                className={`${inputBase} min-h-[44px]`}
              />
            </div>
          </div>

          {/* Share / external update link (moved here from the row action menu) */}
          {editingTask && (
            <div className="flex flex-col gap-gutter-sm">
              <span className="flex items-center gap-gutter-xs font-title text-title-md text-light-on-surface">
                <Icon name="share" className="text-light-primary" />
                שיתוף ושליחה לספק
              </span>
              <div className="flex flex-wrap items-center gap-gutter-sm">
                <button
                  type="button"
                  className={btnOutline}
                  onClick={() => handleWhatsAppShare(savedTask)}
                  disabled={actionsDisabled}
                  title={'שתף ב-WhatsApp' + (savedCompleted ? ' (כולל הודעה שהמשימה הושלמה)' : ' עם קישור לעדכון')}
                >
                  <Icon name="share" className="text-light-primary" />
                  שיתוף ב-WhatsApp
                </button>
                <button data-edit
                  type="button"
                  className={btnOutline}
                  onClick={() => handleGenerateExternalLink(savedTask)}
                  disabled={actionsDisabled || savedCompleted}
                  title={savedCompleted ? 'המשימה הושלמה - אין צורך בקישור עדכון' : 'צור קישור חיצוני לעדכון המשימה'}
                >
                  <Icon name="link" className="text-light-primary" />
                  העתקת קישור חיצוני לעדכון
                </button>
                <button
                  type="button"
                  className={btnOutline}
                  onClick={() => handleEmailShare(savedTask)}
                  disabled={actionsDisabled || savedCompleted}
                  title={savedCompleted ? 'המשימה הושלמה - אין צורך בשיתוף' : 'שתף באימייל עם קישור לעדכון'}
                >
                  <Icon name="mail" className="text-light-primary" />
                  שיתוף באימייל
                </button>
              </div>
              {busyLabel && busyLabel !== 'מוחק...' && (
                <div role="status" className="flex items-center gap-gutter-sm font-label text-label-md text-light-primary">
                  <Spinner size="sm" decorative />
                  {busyLabel}
                </div>
              )}
            </div>
          )}

          {/* Image upload */}
          <div className="flex flex-col gap-gutter-sm">
            <span className={fieldLabel}>תמונה או קובץ מצורף</span>
            <input type="file" ref={fileInputRef} onChange={handleFileUpload} accept="image/*,.pdf" className="hidden" />
            <input type="file" ref={cameraInputRef} onChange={handleCameraCapture} accept="image/*" capture="environment" className="hidden" />

            <div className="p-gutter-lg rounded-md border border-dashed border-light-outline-variant bg-light-surface-container-low/30 flex flex-col items-center gap-gutter-md">
              <div className="flex flex-wrap items-center justify-center gap-gutter-md">
                <button type="button" onClick={() => fileInputRef.current?.click()} className={btnOutline} disabled={isUploading}>
                  <Icon name="upload_file" className="text-light-primary" />
                  בחר קובץ
                </button>
                <button type="button" onClick={() => cameraInputRef.current?.click()} className={btnOutline} disabled={isUploading}>
                  <Icon name="photo_camera" className="text-light-primary" />
                  צלם תמונה
                </button>
              </div>

              {isUploading && (
                <div role="status" className="flex items-center gap-gutter-sm font-label text-label-lg text-light-primary">
                  <Spinner size="sm" decorative />
                  מעלה קובץ לשרת...
                </div>
              )}

              {uploaded && (
                <div className="w-full max-w-md p-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-lowest flex items-center justify-between gap-gutter-sm">
                  <div className="flex items-center gap-gutter-sm min-w-0">
                    <Icon name="attach_file" className="text-light-primary" />
                    <span className="font-label text-label-lg text-light-on-surface truncate">{uploaded.name}</span>
                    <span className="font-mono text-label-sm text-light-on-surface-variant shrink-0" dir="ltr">{formatFileSize(uploaded.size)}</span>
                  </div>
                  <div className="flex items-center gap-gutter-xs">
                    <button type="button" onClick={viewTaskImage} disabled={imageLoading} className={iconButton} title="צפה בקובץ" aria-label="צפה בקובץ"><Icon name="visibility" /></button>
                    <button type="button" onClick={removeUploadedFile} disabled={!!fileAction} aria-busy={fileAction === 'remove' || undefined} className={`${iconButton} hover:!text-light-error`} title={fileAction === 'remove' ? 'מסיר קובץ...' : 'הסר קובץ'} aria-label={fileAction === 'remove' ? 'מסיר קובץ...' : 'הסר קובץ'}>
                      {fileAction === 'remove' ? <Spinner size="sm" tone="error" decorative /> : <Icon name="delete" />}
                    </button>
                  </div>
                </div>
              )}

              {editingTask && editingTask.TaskImageURL && !editingTask.uploadedFile && (
                <div className="w-full max-w-md p-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-lowest flex items-center justify-between gap-gutter-sm">
                  <div className="flex items-center gap-gutter-sm min-w-0">
                    <Icon name="image" className="text-light-primary" />
                    <span className="font-label text-label-lg text-light-on-surface">תמונה קיימת</span>
                  </div>
                  <div className="flex items-center gap-gutter-xs">
                    <button type="button" onClick={viewTaskImage} disabled={imageLoading} className={iconButton} title="צפה בתמונה" aria-label="צפה בתמונה"><Icon name="visibility" /></button>
                    <button data-edit type="button" onClick={removeExistingImage} disabled={!!fileAction} aria-busy={fileAction === 'removeExisting' || undefined} className={`${iconButton} hover:!text-light-error`} title={fileAction === 'removeExisting' ? 'מוחק תמונה...' : 'מחק תמונה קיימת'} aria-label={fileAction === 'removeExisting' ? 'מוחק תמונה...' : 'מחק תמונה קיימת'}>
                      {fileAction === 'removeExisting' ? <Spinner size="sm" tone="error" decorative /> : <Icon name="delete" />}
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="flex flex-col gap-gutter-xs">
              <label htmlFor="task-image-url" className="font-label text-label-md text-light-on-surface-variant">או הדבק קישור לתמונה</label>
              <input
                id="task-image-url"
                type="url"
                name="TaskImageURL"
                dir="ltr"
                value={editingTask ? editingTask.TaskImageURL || '' : newTask.TaskImageURL}
                onChange={handleTaskInputChange}
                placeholder="https://..."
                disabled={isUploading}
                className={`${inputBase} text-right`}
              />
            </div>
          </div>

          {/* Suggested vendors (create mode only) */}
          {!editingTask && (
            <div className="flex flex-col gap-gutter-sm">
              <div className="flex items-center justify-between gap-gutter-sm">
                <span className="flex items-center gap-gutter-xs font-title text-title-md text-light-on-surface">
                  <Icon name="storefront" className="text-light-primary" />
                  ספקים מומלצים
                  <span className="px-gutter-sm py-[2px] rounded-full bg-light-surface-container font-label text-label-sm text-light-on-surface-variant tabular-nums">{suggestedVendors.length}</span>
                </span>
                {suggestedVendors.length > 0 && (
                  <button type="button" onClick={() => setIsVendorsCollapsed(!isVendorsCollapsed)} className="inline-flex items-center gap-[2px] font-label text-label-md text-light-primary hover:underline">
                    <Icon name={isVendorsCollapsed ? 'expand_more' : 'expand_less'} />
                    {isVendorsCollapsed ? 'הצג ספקים' : 'הסתר ספקים'}
                  </button>
                )}
              </div>

              {suggestedVendors.length === 0 ? (
                <p className="p-gutter-md rounded-md bg-light-surface-container-low font-label text-label-md text-light-on-surface-variant flex items-start gap-gutter-sm">
                  <Icon name="lightbulb" className="text-light-primary" />
                  כתבו תיאור מפורט (למשל "תיקון מעלית" או "ניקיון חדר מדרגות") כדי לקבל המלצות על ספקים מתאימים מרשימת הספקים.
                </p>
              ) : !isVendorsCollapsed && (
                <>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-sm">
                    {(showAllVendors ? suggestedVendors : suggestedVendors.slice(0, 3)).map((vendor, index) => (
                      <div
                        key={vendor.supplierID || vendor.id || index}
                        className={`p-gutter-md rounded-md border bg-light-surface-container-lowest flex flex-col gap-gutter-xs ${vendor.isHighPriority ? 'border-light-primary/50' : 'border-light-outline-variant'}`}
                      >
                        <div className="flex items-start justify-between gap-gutter-xs">
                          <span className="font-label text-label-lg text-light-on-surface">{vendor.name}</span>
                          <span className={`shrink-0 px-gutter-sm py-[2px] rounded-full font-label text-label-sm ${vendor.isHighPriority ? 'bg-light-primary text-light-on-primary' : 'bg-light-surface-container text-light-on-surface-variant'}`}>
                            {vendor.isHighPriority ? 'התאמה גבוהה' : 'התאמה חלקית'}
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-[4px]">
                          {vendor.matchedServices && vendor.matchedServices.length > 0 ? (
                            vendor.matchedServices.map((service, idx) => (
                              <span key={idx} className="px-gutter-sm py-[1px] rounded-full bg-light-surface-container-low font-label text-label-sm text-light-on-surface-variant">{service}</span>
                            ))
                          ) : (
                            <span className="font-label text-label-sm text-light-on-surface-variant">{vendor.serviceType}</span>
                          )}
                        </div>
                        {vendor.contactPerson && <span className="font-label text-label-sm text-light-on-surface-variant">איש קשר: {vendor.contactPerson}</span>}
                        <div className="flex flex-wrap items-center gap-gutter-sm">
                          {vendor.phone && (
                            <a href={`tel:${vendor.phone.replace(/\s|-/g, '')}`} className="inline-flex items-center gap-[2px] font-mono text-label-md text-light-primary hover:underline" title={`התקשר ל-${vendor.phone}`} dir="ltr">
                              <Icon name="call" className="text-[14px]" />
                              {vendor.phone}
                            </a>
                          )}
                          {vendor.email && (
                            <a href={`mailto:${vendor.email}`} className="inline-flex items-center gap-[2px] font-label text-label-md text-light-primary hover:underline truncate" title={`שלח אימייל ל-${vendor.email}`}>
                              <Icon name="mail" className="text-[14px]" />
                              אימייל
                            </a>
                          )}
                        </div>
                        <span className="font-mono text-label-sm text-light-on-surface-variant tabular-nums">
                          ציון {vendor.relevanceScore} · עדיפות ספק {vendor.supplierPriority || 10}
                        </span>
                      </div>
                    ))}
                  </div>
                  {suggestedVendors.length > 3 && (
                    <button type="button" onClick={() => setShowAllVendors(!showAllVendors)} className="self-start font-label text-label-md text-light-primary hover:underline">
                      {showAllVendors ? 'הצג פחות ספקים' : `הצג עוד ${suggestedVendors.length - 3} ספקים`}
                    </button>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </Dialog>
    );
  };

  const isListLoading = loading && !showNewTaskForm && !editingTask;

  // Export the filtered (and sorted) tasks to Excel
  const exportToExcel = async () => {
    if (!filteredTasks.length) {
      toast.info('אין משימות לייצוא');
      return;
    }
    setIsExporting(true);
    try {
      const XLSX = await import('xlsx');
      const rows = filteredTasks.map(task => ({
        'מספר משימה': taskId(task),
        'תאריך יעד': formatDate(taskDate(task)),
        'תיאור': task.Description || task.description || '',
        'סטטוס': taskStatus(task) || '',
        'עדיפות': taskPriority(task) || '',
        'קטגוריה': categoryOf(task) || 'כללי',
        'אחראי/ספק': task.TaskUser || task.taskUser || ''
      }));
      const wb = XLSX.utils.book_new();
      const ws = XLSX.utils.json_to_sheet(rows);
      ws['!cols'] = [{ wch: 12 }, { wch: 12 }, { wch: 50 }, { wch: 10 }, { wch: 10 }, { wch: 16 }, { wch: 20 }];
      ws['!dir'] = 'rtl';
      XLSX.utils.book_append_sheet(wb, ws, 'משימות');
      XLSX.writeFile(wb, `משימות_${new Date().toLocaleDateString('he-IL').replace(/\//g, '-')}.xlsx`);
    } catch (err) {
      toast.error('שגיאה בייצוא לאקסל', err.message);
    } finally {
      setIsExporting(false);
    }
  };

  const STATUS_PILLS = [
    { value: '', label: 'הכל', count: totalTasks },
    { value: 'פתוח', label: 'פתוח', count: openTasks },
    { value: 'בטיפול', label: 'בטיפול', count: inProgressTasks },
    { value: 'הושלם', label: 'הושלם', count: completedTasks }
  ];

  const footerSummary = isListLoading
    ? undefined
    : `${openTasks + inProgressTasks} פתוחות · ${urgentTasks} דחופות/באיחור`;

  return (
    <>
      <TablePage>
        <TableToolbar
          title="משימות ותחזוקה"
          count={isListLoading ? undefined : totalTasks}
          search={{ value: searchTerm, onChange: setSearchTerm, placeholder: 'חיפוש לפי תיאור, אחראי או מספר...' }}
          columnSearch={columnSearch}
          filters={
            <SegmentedPills
              ariaLabel="סינון לפי סטטוס"
              options={STATUS_PILLS}
              value={statusFilter}
              onChange={setStatusFilter}
            />
          }
          actions={
            <>
              <ToolbarMenu
                busy={isExporting}
                groups={[[
                  { key: 'export-all', icon: 'download', label: `ייצוא הכל לאקסל (${filteredTasks.length})`, onSelect: exportToExcel, disabled: isExporting || isListLoading || filteredTasks.length === 0 }
                ]]}
              />
              <Button data-edit
                icon="add_task"
                onClick={() => {
                  setShowNewTaskForm(true);
                  setSuggestedVendors([]);
                }}
                disabled={loading}
              >
                משימה חדשה
              </Button>
            </>
          }
        >
          <SearchableSelect
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            aria-label="סינון לפי עדיפות"
            className="w-36 shrink-0"
            triggerClassName="min-h-[40px] !rounded-full"
          >
            <option value="">כל העדיפויות</option>
            <option value="גבוה">גבוה</option>
            <option value="בינוני">בינוני</option>
            <option value="נמוך">נמוך</option>
          </SearchableSelect>
          {hasFilters && (
            <button type="button" onClick={clearFilters} className="inline-flex items-center gap-[2px] h-8 px-2 rounded-full font-label text-label-md text-light-on-surface-variant hover:text-light-on-surface hover:bg-light-surface-container-low" title="נקה מסננים">
              <Icon name="filter_alt_off" />
              נקה
            </button>
          )}
        </TableToolbar>

        {error && !showNewTaskForm && !editingTask && (
          <div role="alert" className="shrink-0 p-gutter-md rounded-md bg-light-error-container text-light-on-error-container font-label text-label-lg flex items-start gap-gutter-sm">
            <Icon name="error" />
            <span>{error}</span>
          </div>
        )}

        <TableCard footer={<PaginationFooter {...pager} unit="משימות" summary={footerSummary} desktopOnly />}>
          {isListLoading ? (
            <SkeletonLoader label="טוען משימות..." variant="table" columns={5} rows={8} />
          ) : (
            <>
              {renderTable()}
              {renderMobileCards()}
            </>
          )}
        </TableCard>
      </TablePage>

      {/* Modal */}
      {renderModal()}

      {/* Task Image Modal */}
      {(selectedTaskImage || imageLoading) && (
        <Dialog title="תמונת משימה" icon="image" onClose={() => setSelectedTaskImage(null)} closeDisabled={imageLoading} size="sm:max-w-3xl">
          {imageLoading ? (
            <SpinnerBlock label="טוען תמונה..." />
          ) : (
            <div className="flex items-center justify-center rounded-md bg-light-surface-container-low p-gutter-sm">
              <img src={selectedTaskImage} alt="תמונת משימה" className="max-w-full max-h-[70vh] object-contain rounded" />
            </div>
          )}
        </Dialog>
      )}

      {/* Clipboard unavailable: show the external link for manual copy */}
      {manualCopyUrl && (
        <Dialog
          title="קישור חיצוני"
          subtitle="לא ניתן היה להעתיק אוטומטית - העתיקו את הקישור ידנית"
          icon="link"
          zClass="z-[1100]"
          onClose={() => setManualCopyUrl('')}
          footer={<button type="button" className={`${btnOutline} w-full sm:w-auto`} onClick={() => setManualCopyUrl('')}>סגור</button>}
        >
          <input
            type="text"
            readOnly
            dir="ltr"
            value={manualCopyUrl}
            onFocus={(e) => e.target.select()}
            autoFocus
            aria-label="קישור חיצוני"
            className={`${inputBase} w-full min-h-[44px] font-mono text-label-md`}
          />
        </Dialog>
      )}
    </>
  );
}
