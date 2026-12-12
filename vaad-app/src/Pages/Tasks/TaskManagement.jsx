import { useState, useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { addTask, updateTask, deleteTask, getTasks } from '../../Fetch/fetchTasks';
import { getAllSuppliers, commonServiceTypes } from '../../Fetch/fetchSupplier';
import { uploadImage, deleteImage, getImage, validateFile, formatFileSize } from '../../Fetch/fetchUploadImage';
import { Icon, Dialog, KpiCard, EmptyState, Spinner, btnPrimary, btnOutline, iconButton, inputBase, menuItem } from '../../components/ui/kit';
import DatePicker from '../../components/ui/DatePicker';
import SearchableSelect from '../../components/ui/SearchableSelect';

// External link utilities - Create this file if it doesn't exist
const generateExternalTaskLink = async (buildingId, taskId) => {
  try {
    const API_URL = process.env.REACT_APP_API_URL || 'https://localhost:7204';
    
    const response = await fetch(`${API_URL}/api/ExternalTask/GenerateLink`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        buildingId: buildingId,
        taskId: taskId
      }),
    });

    if (!response.ok) {
      throw new Error('שגיאה ביצירת הקישור החיצוני');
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

const STATUS_ORDER = ['פתוח', 'בטיפול', 'הושלם'];
const STATUS_META = {
  'פתוח': { column: 'ממתינות לטיפול', icon: 'radio_button_unchecked', iconColor: 'text-light-on-surface-variant', badge: 'bg-light-surface-container text-light-on-surface-variant' },
  'בטיפול': { column: 'בטיפול', icon: 'pending', iconColor: 'text-light-tertiary', badge: 'bg-light-tertiary-container text-light-on-tertiary-container' },
  'הושלם': { column: 'הושלמו', icon: 'task_alt', iconColor: 'text-light-primary', badge: 'bg-light-surface-container text-light-primary' }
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
  const [filteredTasks, setFilteredTasks] = useState([]);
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
  const [itemsPerPage, setItemsPerPage] = useState(5);
  const [currentPage, setCurrentPage] = useState(1);
  const [sortConfig, setSortConfig] = useState({ key: null, direction: 'ascending' });
  const [viewMode, setViewMode] = useState('board');
  const [statusFilter, setStatusFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');
  const [showAllVendors, setShowAllVendors] = useState(false);
  const [isVendorsCollapsed, setIsVendorsCollapsed] = useState(false);
  
  // Image upload states
  const [isUploading, setIsUploading] = useState(false);
  const [selectedTaskImage, setSelectedTaskImage] = useState(null);
  const fileInputRef = useRef(null);
  const cameraInputRef = useRef(null);

  // CONSOLIDATED INITIALIZATION
  useEffect(() => {

    const initializeComponent = async () => {
      try {
        const userData = JSON.parse(localStorage.getItem('user'));
        const currentBuildingId = userData?.buildingId || buildingId;
        setBuilding(userData.currentBuilding);
        setActiveBuildingId(currentBuildingId);
        setNewTask(prev => ({ ...prev, BuildingID: currentBuildingId }));

        loadSuppliers();

        setTimeout(() => {
          loadTasks(currentBuildingId);
        }, 100);

        const handleBuildingChange = () => {
          const newUserData = JSON.parse(localStorage.getItem('user'));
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
    setCurrentPage(1);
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
        if (document.querySelector('[data-ui-popover]')) return;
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
      setLoading(true);
      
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
          alert('שגיאה ביצירת קישור חיצוני: ' + error.message + '\nהודעת WhatsApp תישלח ללא קישור.');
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
      alert('שגיאה בשיתוף ב-WhatsApp: ' + error.message);
    } finally {
      setLoading(false);
    }
  };

  // Generate and copy external task link
  const handleGenerateExternalLink = async (task) => {
    try {
      setLoading(true);
      const buildingId = task.BuildingID || task.buildingID || activeBuildingId;
      const taskId = task.TasksID || task.tasksID;

      const externalUrl = await generateExternalTaskLink(buildingId, taskId);
      
      const success = await copyToClipboard(externalUrl);
      
      if (success) {
        alert('קישור חיצוני הועתק ללוח! כעת ניתן לשלוח אותו לכל מי שצריך לעדכן את המשימה.');
      } else {
        prompt('קישור חיצוני (העתק ידנית):', externalUrl);
      }
    } catch (error) {
      alert('שגיאה ביצירת הקישור החיצוני: ' + error.message);
    } finally {
      setLoading(false);
    }
  };

  // Share task via email with external link
  const handleEmailShare = async (task) => {
    try {
      setLoading(true);
      const buildingId = task.BuildingID || task.buildingID || activeBuildingId;
      const taskId = task.TasksID || task.tasksID;

      const externalUrl = await generateExternalTaskLink(buildingId, taskId);
      shareTaskViaEmail(task, building, externalUrl);
    } catch (error) {
      alert('שגיאה בשיתוף באימייל: ' + error.message);
    } finally {
      setLoading(false);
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
    if (!taskData.Description?.trim()) {
      return "תיאור המשימה הוא שדה חובה";
    }
    if (!taskData.Date) {
      return "תאריך יעד הוא שדה חובה";
    }
    if (!taskData.TaskUser?.trim()) {
      return "שם האחראי הוא שדה חובה";
    }
    return null;
  };

  // Add new task
  const handleAddTask = async () => {
    const validationError = validateTaskData(newTask);
    if (validationError) {
      alert(validationError);
      return;
    }

    try {
      setLoading(true);
      setError("");

      const taskToAdd = {
        ...newTask,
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
        alert("המשימה נוספה בהצלחה");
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
    const validationError = validateTaskData(editingTask);
    if (validationError) {
      alert(validationError);
      return;
    }

    try {
      setLoading(true);
      setError("");

      const taskToUpdate = {
        ...editingTask,
        Date: editingTask.Date ? new Date(editingTask.Date).toISOString() : null
      };

      const response = await updateTask(taskToUpdate);
      if (response.success) {
        await loadTasks(activeBuildingId);
        closeModal();
        alert("המשימה עודכנה בהצלחה");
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
    if (!window.confirm("האם אתה בטוח שברצונך למחוק את המשימה?")) {
      return;
    }

    try {
      setLoading(true);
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
        alert("המשימה והקבצים הקשורים נמחקו בהצלחה");
      } else {
        setError("שגיאה במחיקת המשימה: " + (response.message || "שגיאה לא ידועה"));
      }
    } catch (err) {
      setError("שגיאה במחיקת המשימה: " + err.message);
    } finally {
      setLoading(false);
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

  // Pagination calculations
  const totalPages = Math.ceil(filteredTasks.length / itemsPerPage);
  const indexOfLastItem = currentPage * itemsPerPage;
  const indexOfFirstItem = indexOfLastItem - itemsPerPage;
  const currentItems = filteredTasks.slice(indexOfFirstItem, indexOfLastItem);

  // Change page
  const paginate = (pageNumber) => setCurrentPage(pageNumber);

  // File upload handlers
  const handleFileUpload = async (event) => {
    const file = event.target.files[0];
    if (!file) return;

    const userData = JSON.parse(localStorage.getItem('user'));
    const currentBuildingId = activeBuildingId ?? userData?.buildingId;

    if (currentBuildingId === null || currentBuildingId === undefined) {
      alert('שגיאה: לא נמצא מזהה בניין. אנא התחבר מחדש.');
      return;
    }

    // Validate file
    const validation = validateFile(file);
    if (!validation.valid) {
      alert(validation.error);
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

        alert('הקובץ הועלה בהצלחה!');
      }
    } catch (error) {
      console.error('Error uploading file:', error);
      alert('שגיאה בהעלאת הקובץ: ' + error.message);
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

    const userData = JSON.parse(localStorage.getItem('user'));
    const currentBuildingId = activeBuildingId ?? userData?.buildingId;

    if (currentBuildingId === null || currentBuildingId === undefined) {
      alert('שגיאה: לא נמצא מזהה בניין. אנא התחבר מחדש.');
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

        alert('התמונה נשמרה בהצלחה!');
      }
    } catch (error) {
      console.error('Error uploading camera image:', error);
      alert('שגיאה בשמירת התמונה: ' + error.message);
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

      alert('הקובץ הוסר בהצלחה!');
    } catch (error) {
      console.error('Error removing file:', error);
      alert('שגיאה בהסרת הקובץ: ' + error.message);
    }
  };

  const viewTaskImage = async () => {
    const currentTask = editingTask || newTask;
    const imagePath = currentTask.uploadedFile?.path || currentTask.TaskImageURL;
    
    if (!imagePath) {
      alert('אין תמונה להצגה');
      return;
    }

    try {
      // Use the same approach as expenses - fetch image and create blob URL
      const response = await getImage(imagePath);

      if (response.ok) {
        const blob = await response.blob();
        const blobUrl = URL.createObjectURL(blob);
        setSelectedTaskImage(blobUrl);
      } else {
        alert('שגיאה בטעינת התמונה');
      }
    } catch (error) {
      console.error('Error viewing image:', error);
      alert('שגיאה בהצגת התמונה: ' + error.message);
    }
  };

  const removeExistingImage = async () => {
    if (!editingTask || !editingTask.TaskImageURL) {
      alert('אין תמונה קיימת להסרה');
      return;
    }

    const confirmDelete = window.confirm('האם אתה בטוח שברצונך למחוק את התמונה הקיימת?');
    if (!confirmDelete) return;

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

      alert('התמונה הקיימת הוסרה בהצלחה!');
    } catch (error) {
      console.error('Error removing existing image:', error);
      alert('שגיאה בהסרת התמונה הקיימת: ' + error.message);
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

  // Action Menu (sheet with share / edit / delete)
  const ActionMenu = ({ task, onEdit, onDelete, onWhatsAppShare, onGenerateLink, onEmailShare, loading }) => {
    const [isOpen, setIsOpen] = useState(false);
    const isCompleted = taskStatus(task) === 'הושלם';

    const actions = [
      {
        label: 'שיתוף ב-WhatsApp',
        icon: 'share',
        onClick: () => onWhatsAppShare(task),
        disabled: loading,
        title: 'שתף ב-WhatsApp' + (isCompleted ? ' (כולל הודעה שהמשימה הושלמה)' : ' עם קישור לעדכון')
      },
      {
        label: 'העתקת קישור חיצוני לעדכון',
        icon: 'link',
        onClick: () => onGenerateLink(task),
        disabled: loading || isCompleted,
        title: isCompleted ? 'המשימה הושלמה - אין צורך בקישור עדכון' : 'צור קישור חיצוני לעדכון המשימה'
      },
      {
        label: 'שיתוף באימייל',
        icon: 'mail',
        onClick: () => onEmailShare(task),
        disabled: loading || isCompleted,
        title: isCompleted ? 'המשימה הושלמה - אין צורך בשיתוף' : 'שתף באימייל עם קישור לעדכון'
      },
      { label: 'עריכת משימה', icon: 'edit', onClick: () => onEdit(task), disabled: loading },
      { label: 'מחיקה', icon: 'delete', onClick: () => onDelete(taskId(task)), disabled: loading, isDanger: true }
    ];

    const handleActionClick = (action) => {
      if (!action.disabled) {
        action.onClick();
        setIsOpen(false);
      }
    };

    return (
      <>
        <button
          type="button"
          className={iconButton}
          onClick={(e) => { e.stopPropagation(); setIsOpen(true); }}
          disabled={loading}
          aria-label="פתח תפריט פעולות"
          title="פעולות"
        >
          <Icon name="more_vert" />
        </button>

        {isOpen && (
          <Dialog
            title={task.Description || task.description || 'משימה'}
            subtitle={`משימה #${taskId(task)} · ${taskStatus(task) || ''}`}
            icon="assignment"
            onClose={() => setIsOpen(false)}
          >
            <div className="flex flex-col gap-gutter-xs" onClick={(e) => e.stopPropagation()}>
              {actions.map((action, index) => (
                <button
                  key={index}
                  type="button"
                  onClick={() => handleActionClick(action)}
                  disabled={action.disabled}
                  title={action.title}
                  className={`${menuItem} py-gutter-md ${action.isDanger ? '!text-light-error hover:!bg-light-error-container' : ''}`}
                >
                  <Icon name={action.icon} className={action.isDanger ? 'text-light-error' : 'text-light-primary'} />
                  {action.label}
                </button>
              ))}
            </div>
          </Dialog>
        )}
      </>
    );
  };

  // Statistics
  const totalTasks = tasks.length;
  const openTasks = tasks.filter(task => taskStatus(task) === 'פתוח').length;
  const inProgressTasks = tasks.filter(task => taskStatus(task) === 'בטיפול').length;
  const completedTasks = tasks.filter(task => taskStatus(task) === 'הושלם').length;
  const urgentTasks = tasks.filter(task => taskStatus(task) !== 'הושלם' && (taskPriority(task) === 'גבוה' || isOverdue(task))).length;

  const hasFilters = !!(searchTerm || statusFilter || priorityFilter);
  const emptyText = hasFilters ? 'לא נמצאו משימות התואמות לחיפוש' : 'אין משימות עדיין';
  const actionProps = {
    onEdit: startEditTask,
    onDelete: handleDeleteTask,
    onWhatsAppShare: handleWhatsAppShare,
    onGenerateLink: handleGenerateExternalLink,
    onEmailShare: handleEmailShare,
    loading
  };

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

  const TaskCard = ({ task, showStatus = false }) => {
    const urgent = taskStatus(task) !== 'הושלם' && taskPriority(task) === 'גבוה';
    const inProgress = taskStatus(task) === 'בטיפול';
    return (
      <article
        className={`group rounded-md bg-light-surface-container-lowest border flex flex-col transition-colors duration-state-change hover:border-light-primary/50 ${
          urgent ? 'border-light-error/40' : inProgress ? 'border-light-tertiary/40' : 'border-light-outline-variant'
        }`}
      >
        <div className="p-gutter-md lg:p-gutter-lg flex flex-col gap-gutter-sm">
          <div className="flex items-center justify-between gap-gutter-xs">
            <span className="flex items-center gap-gutter-xs min-w-0">
              {showStatus ? <StatusBadge status={taskStatus(task)} /> : <PriorityBadge task={task} />}
              {showStatus && taskPriority(task) === 'גבוה' && <PriorityBadge task={task} />}
            </span>
            <DueDate task={task} />
          </div>
          <button
            type="button"
            onClick={() => startEditTask(task)}
            className="text-right font-headline text-title-md text-light-on-surface hover:text-light-primary break-words"
          >
            {task.Description || task.description}
          </button>
          <div className="flex items-center justify-between gap-gutter-sm pt-gutter-xs border-t border-light-outline-variant/60">
            <span className="flex items-center gap-gutter-xs font-label text-label-sm text-light-on-surface-variant min-w-0">
              <Icon name="person" className="text-[14px]" />
              <span className="truncate">{task.TaskUser || task.taskUser || 'ללא אחראי'}</span>
            </span>
            <span className="flex items-center gap-gutter-xs shrink-0">
              {(task.TaskImageURL || task.taskImageURL) && (
                <Icon name="attach_file" className="text-[16px] text-light-on-surface-variant" />
              )}
              <span className="font-mono text-label-sm text-light-on-surface-variant tabular-nums">#{taskId(task)}</span>
              <ActionMenu task={task} {...actionProps} />
            </span>
          </div>
        </div>
      </article>
    );
  };

  // Board (desktop): one column per status
  const renderBoard = () => (
    <section aria-label="לוח משימות" className="hidden lg:grid grid-cols-3 gap-gutter-lg items-start">
      {STATUS_ORDER.map(status => {
        const meta = STATUS_META[status];
        const items = filteredTasks.filter(task => taskStatus(task) === status);
        return (
          <div key={status} className="bg-light-surface-container-low/60 border border-light-outline-variant rounded-md p-gutter-lg flex flex-col gap-gutter-md">
            <div className="flex items-center justify-between pb-gutter-sm border-b border-light-outline-variant">
              <span className="flex items-center gap-gutter-xs font-headline text-title-md text-light-on-surface">
                <Icon name={meta.icon} className={meta.iconColor} />
                {meta.column}
              </span>
              <span className="px-gutter-sm py-[2px] rounded-full bg-light-surface-container text-light-on-surface-variant font-label text-label-sm tabular-nums">{items.length}</span>
            </div>
            {items.length > 0 ? (
              items.map((task, index) => <TaskCard key={taskId(task) || `task-${index}`} task={task} />)
            ) : (
              <p className="py-gutter-lg text-center font-label text-label-md text-light-on-surface-variant">
                {hasFilters ? 'אין משימות תואמות' : 'אין משימות'}
              </p>
            )}
          </div>
        );
      })}
    </section>
  );

  const sortHeader = (key, label) => {
    const active = sortConfig.key === key;
    return (
      <th
        scope="col"
        onClick={() => requestSort(key)}
        aria-sort={active ? (sortConfig.direction === 'ascending' ? 'ascending' : 'descending') : undefined}
        className={`group px-gutter-lg py-gutter-md font-label text-label-md whitespace-nowrap cursor-pointer select-none ${active ? 'text-light-primary' : 'text-light-on-surface-variant hover:text-light-on-surface'}`}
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

  // List view: table on desktop, cards on mobile
  const renderList = () => (
    <section className={`${viewMode === 'board' ? 'lg:hidden' : ''} flex flex-col gap-gutter-md md:gap-0 md:bg-light-surface-container-lowest md:border md:border-light-outline-variant md:rounded-md md:overflow-hidden`}>
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full text-right border-collapse">
          <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
            <tr>
              {sortHeader('TasksID', 'מספר')}
              {sortHeader('Description', 'תיאור')}
              {sortHeader('Status', 'סטטוס')}
              {sortHeader('Priority', 'עדיפות')}
              {sortHeader('Date', 'תאריך יעד')}
              {sortHeader('TaskUser', 'אחראי')}
              <th scope="col" className="px-gutter-lg py-gutter-md font-label text-label-md text-light-on-surface-variant">פעולות</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-light-outline-variant">
            {currentItems.length > 0 ? (
              currentItems.map((task, index) => (
                <tr key={taskId(task) || `task-${index}`} className="hover:bg-light-surface-container-low/50 transition-colors duration-state-change">
                  <td className="px-gutter-lg py-gutter-md font-mono text-mono-md text-light-on-surface-variant tabular-nums">#{taskId(task)}</td>
                  <td className="px-gutter-lg py-gutter-md min-w-[220px]">
                    <button type="button" onClick={() => startEditTask(task)} className="text-right font-label text-label-lg text-light-on-surface hover:text-light-primary">
                      {task.Description || task.description}
                    </button>
                  </td>
                  <td className="px-gutter-lg py-gutter-md"><StatusBadge status={taskStatus(task)} /></td>
                  <td className="px-gutter-lg py-gutter-md"><PriorityBadge task={task} /></td>
                  <td className="px-gutter-lg py-gutter-md whitespace-nowrap"><DueDate task={task} /></td>
                  <td className="px-gutter-lg py-gutter-md font-body text-body-md text-light-on-surface">{task.TaskUser || task.taskUser}</td>
                  <td className="px-gutter-lg py-gutter-md">
                    <div className="flex items-center gap-gutter-xs">
                      <button type="button" className={iconButton} onClick={() => startEditTask(task)} disabled={loading} aria-label="ערוך משימה" title="עריכה">
                        <Icon name="edit" />
                      </button>
                      <ActionMenu task={task} {...actionProps} />
                    </div>
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan="7" className="px-gutter-lg">
                  <EmptyState icon={hasFilters ? 'search_off' : 'assignment'} text={emptyText} />
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="md:hidden flex flex-col gap-gutter-sm">
        {currentItems.length > 0 ? (
          currentItems.map((task, index) => <TaskCard key={taskId(task) || `task-${index}`} task={task} showStatus />)
        ) : (
          <div className="rounded-md border border-dashed border-light-outline-variant">
            <EmptyState icon={hasFilters ? 'search_off' : 'assignment'} text={emptyText} />
          </div>
        )}
      </div>

      {filteredTasks.length > 0 && (
        <nav aria-label="ניווט בין עמודים" className="md:px-gutter-lg md:py-gutter-md md:border-t md:border-light-outline-variant flex flex-wrap items-center justify-between gap-gutter-md">
          <span className="font-label text-label-md text-light-on-surface-variant tabular-nums">
            מציג {indexOfFirstItem + 1}–{Math.min(indexOfLastItem, filteredTasks.length)} מתוך {filteredTasks.length} משימות
          </span>
          <div className="flex items-center gap-gutter-md">
            <div className="flex items-center gap-gutter-xs">
              <span className="font-label text-label-md text-light-on-surface-variant whitespace-nowrap">בעמוד:</span>
              <SearchableSelect
                value={itemsPerPage}
                onChange={(e) => {
                  setItemsPerPage(Number(e.target.value));
                  setCurrentPage(1);
                }}
                disabled={loading}
                aria-label="משימות בעמוד"
                mono
                className="w-[80px]"
              >
                <option value={5}>5</option>
                <option value={10}>10</option>
                <option value={20}>20</option>
              </SearchableSelect>
            </div>
            <div className="flex items-center gap-gutter-xs">
              <button type="button" onClick={() => paginate(currentPage - 1)} disabled={currentPage === 1 || loading} className={iconButton} aria-label="עמוד קודם">
                <Icon name="chevron_right" />
              </button>
              <span className="font-mono text-label-md text-light-on-surface tabular-nums px-gutter-xs whitespace-nowrap">{currentPage} / {totalPages}</span>
              <button type="button" onClick={() => paginate(currentPage + 1)} disabled={currentPage === totalPages || loading} className={iconButton} aria-label="עמוד הבא">
                <Icon name="chevron_left" />
              </button>
            </div>
          </div>
        </nav>
      )}
    </section>
  );

  // Add / edit task dialog
  const renderModal = () => {
    if (!showNewTaskForm && !editingTask) return null;
    const current = editingTask || newTask;
    const uploaded = current.uploadedFile;
    const fieldLabel = 'font-label text-label-lg text-light-on-surface';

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
            <button type="button" className={`${btnOutline} flex-1 sm:flex-none`} onClick={closeModal} disabled={loading}>ביטול</button>
            <button type="button" className={`${btnPrimary} flex-1 sm:flex-none`} onClick={editingTask ? handleUpdateTask : handleAddTask} disabled={loading}>
              {loading ? <Spinner className="w-4 h-4 border-2 border-light-on-primary" /> : <Icon name="check" />}
              {loading ? 'שומר...' : (editingTask ? 'עדכן משימה' : 'הוסף משימה')}
            </button>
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
                className={`${inputBase} min-h-[44px]`}
              />
            </div>
          </div>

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
                  <Spinner className="w-4 h-4 border-2 border-light-primary" />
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
                    <button type="button" onClick={viewTaskImage} className={iconButton} title="צפה בקובץ" aria-label="צפה בקובץ"><Icon name="visibility" /></button>
                    <button type="button" onClick={removeUploadedFile} className={`${iconButton} hover:!text-light-error`} title="הסר קובץ" aria-label="הסר קובץ"><Icon name="delete" /></button>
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
                    <button type="button" onClick={viewTaskImage} className={iconButton} title="צפה בתמונה" aria-label="צפה בתמונה"><Icon name="visibility" /></button>
                    <button type="button" onClick={removeExistingImage} className={`${iconButton} hover:!text-light-error`} title="מחק תמונה קיימת" aria-label="מחק תמונה קיימת"><Icon name="delete" /></button>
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

  const STATUS_PILLS = [
    { value: '', label: 'הכל', count: totalTasks },
    { value: 'פתוח', label: 'פתוחות', count: openTasks },
    { value: 'בטיפול', label: 'בטיפול', count: inProgressTasks },
    { value: 'הושלם', label: 'הושלמו', count: completedTasks }
  ];

  return (
    <div className="tw flex flex-col gap-gutter-lg lg:gap-gutter-xl text-light-on-surface font-body" dir="rtl">
      {/* Title & primary action */}
      <div className="flex flex-wrap items-center justify-between gap-gutter-lg">
        <div className="flex flex-col gap-gutter-xs">
          <h1 className="font-headline text-headline-md lg:text-headline-lg text-light-on-surface">משימות ותחזוקה</h1>
          <p className="font-body text-body-md text-light-on-surface-variant">ניהול משימות ועד הבית, מעקב אחראים וספקים מומלצים</p>
        </div>
        <button
          type="button"
          className={btnPrimary}
          onClick={() => {
            setShowNewTaskForm(true);
            setSuggestedVendors([]);
          }}
          disabled={loading}
        >
          <Icon name="add_task" />
          הוסף משימה
        </button>
      </div>

      {/* KPI cards */}
      <section aria-label="סיכום משימות" className="hidden md:grid grid-cols-3 gap-gutter-lg items-stretch">
        <KpiCard label="משימות פתוחות" value={openTasks + inProgressTasks} icon="assignment" sub={`${openTasks} ממתינות · ${inProgressTasks} בטיפול`} />
        <KpiCard label="דחופות / באיחור" value={urgentTasks} icon="priority_high" tone={urgentTasks > 0 ? 'error' : 'neutral'} />
        <KpiCard label="הושלמו" value={completedTasks} icon="task_alt" tone="primary" sub={`מתוך ${totalTasks} משימות`} />
      </section>
      <section aria-label="סיכום משימות" className="grid md:hidden grid-cols-2 gap-gutter-sm">
        <div className="p-gutter-md rounded-md bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-gutter-xs">
          <span className="font-label text-label-sm text-light-on-surface-variant">משימות פתוחות</span>
          <span className="font-headline text-headline-md text-light-on-surface tabular-nums">{openTasks + inProgressTasks}</span>
        </div>
        <div className={`p-gutter-md rounded-md bg-light-surface-container-lowest border flex flex-col gap-gutter-xs ${urgentTasks > 0 ? 'border-light-error/40' : 'border-light-outline-variant'}`}>
          <span className="font-label text-label-sm text-light-on-surface-variant">דחופות / באיחור</span>
          <span className={`font-headline text-headline-md tabular-nums ${urgentTasks > 0 ? 'text-light-error' : 'text-light-on-surface'}`}>{urgentTasks}</span>
        </div>
      </section>

      {error && !showNewTaskForm && !editingTask && (
        <div role="alert" className="p-gutter-md rounded-md bg-light-error-container text-light-on-error-container font-label text-label-lg flex items-start gap-gutter-sm">
          <Icon name="error" />
          <span>{error}</span>
        </div>
      )}

      {/* Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center gap-gutter-sm">
        <div className="flex items-center gap-gutter-sm flex-1 min-w-0">
          <div className="relative flex-1 min-w-0 lg:max-w-sm">
            <Icon name="search" className="text-light-on-surface-variant absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              placeholder="חיפוש לפי תיאור, אחראי או מספר..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              aria-label="חיפוש משימות"
              className={`${inputBase} pr-10`}
            />
          </div>
          <SearchableSelect
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            aria-label="סינון לפי עדיפות"
            className="w-36 shrink-0"
            triggerClassName="min-h-[40px]"
          >
            <option value="">כל העדיפויות</option>
            <option value="גבוה">גבוה</option>
            <option value="בינוני">בינוני</option>
            <option value="נמוך">נמוך</option>
          </SearchableSelect>
        </div>

        <div className="flex items-center justify-between lg:justify-end gap-gutter-sm">
          <div className={`flex items-center gap-gutter-xs overflow-x-auto pb-1 lg:pb-0 ${viewMode === 'board' ? 'lg:hidden' : ''}`} role="group" aria-label="סינון לפי סטטוס">
            {STATUS_PILLS.map(pill => {
              const active = statusFilter === pill.value;
              return (
                <button
                  key={pill.label}
                  type="button"
                  onClick={() => setStatusFilter(pill.value)}
                  aria-pressed={active}
                  className={`shrink-0 px-gutter-md py-gutter-xs rounded-full font-label text-label-md transition-colors duration-state-change ${
                    active ? 'bg-light-primary text-light-on-primary' : 'bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface-variant hover:bg-light-surface-container-low'
                  }`}
                >
                  {pill.label} <span className="tabular-nums">({pill.count})</span>
                </button>
              );
            })}
          </div>
          {hasFilters && (
            <button type="button" onClick={clearFilters} className={`${btnOutline} shrink-0 text-light-on-surface-variant`} title="נקה מסננים">
              <Icon name="filter_alt_off" />
              <span className="hidden sm:inline font-label text-label-md">נקה</span>
            </button>
          )}
          <div className="hidden lg:inline-flex items-center gap-gutter-xs p-gutter-xs rounded-md bg-light-surface-container border border-light-outline-variant" role="group" aria-label="תצוגה">
            {[['board', 'view_kanban', 'לוח'], ['list', 'view_list', 'רשימה']].map(([mode, icon, label]) => (
              <button
                key={mode}
                type="button"
                onClick={() => setViewMode(mode)}
                aria-pressed={viewMode === mode}
                className={`inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded font-label text-label-md transition-colors duration-state-change ${
                  viewMode === mode ? 'bg-light-primary text-light-on-primary' : 'text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                <Icon name={icon} />
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Mobile sort */}
      <div className="flex md:hidden items-center gap-gutter-sm">
        <span className="font-label text-label-md text-light-on-surface-variant whitespace-nowrap">מיון לפי:</span>
        <SearchableSelect
          value={sortConfig.key || ''}
          onChange={(e) => requestSort(e.target.value)}
          aria-label="מיון לפי"
          className="flex-1"
        >
          <option value="">בחר מיון</option>
          <option value="TasksID">מספר משימה</option>
          <option value="Description">תיאור</option>
          <option value="Status">סטטוס</option>
          <option value="Priority">עדיפות</option>
          <option value="Date">תאריך יעד</option>
          <option value="TaskUser">אחראי</option>
        </SearchableSelect>
      </div>

      {/* Tasks */}
      {loading && !showNewTaskForm && !editingTask ? (
        <div role="status" className="flex flex-col items-center justify-center gap-gutter-md py-section rounded-md border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface-variant">
          <Spinner />
          <p className="font-label text-label-lg">טוען משימות...</p>
        </div>
      ) : (
        <>
          {viewMode === 'board' && renderBoard()}
          {renderList()}
        </>
      )}

      {/* Modal */}
      {renderModal()}

      {/* Task Image Modal */}
      {selectedTaskImage && (
        <Dialog title="תמונת משימה" icon="image" onClose={() => setSelectedTaskImage(null)} size="sm:max-w-3xl">
          <div className="flex items-center justify-center rounded-md bg-light-surface-container-low p-gutter-sm">
            <img src={selectedTaskImage} alt="תמונת משימה" className="max-w-full max-h-[70vh] object-contain rounded" />
          </div>
        </Dialog>
      )}
    </div>
  );
}
