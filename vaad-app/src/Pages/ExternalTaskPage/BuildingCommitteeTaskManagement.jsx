import { authStorage } from '../../utils/authStorage';
import { useState, useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import styles from './TaskManagement.module.css';
import { addTask, updateTask, deleteTask, getTasks } from '../../Fetch/fetchTasks';
import { getAllSuppliers } from '../../Fetch/fetchSupplier';
import { Edit, Trash, MoreVertical, ExternalLink, Link, Mail } from 'lucide-react'; // Add these imports
import { validateFields } from '../../utils/formValidation';
import DatePicker from '../../components/ui/DatePicker';
import SearchableSelect from '../../components/ui/SearchableSelect';
import { CompactPager } from '../../components/ui/TablePage';
import Spinner from '../../components/ui/Spinner';
import { Dialog, btnOutline, inputBase } from '../../components/ui/kit';
import { toast, confirmAction } from '../../components/ui/feedback';
import SkeletonLoader, { skeletonBar } from '../../components/ui/SkeletonLoader';
import { generateExternalTaskLink, copyToClipboard, shareTaskViaWhatsApp, shareTaskViaEmail, getTaskShareText } from './ExternalLinkUtils'; // Import external link utilities

export default function BuildingCommitteeTaskManagement({ buildingId = 1 }) {
  const location = useLocation();
  const isInitialLoad = useRef(true);
  const loadingRef = useRef(false); // Prevent multiple simultaneous loads

  const [tasks, setTasks] = useState([]);
    const [building, setBuilding] = useState([]);
  const [filteredTasks, setFilteredTasks] = useState([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [showNewTaskForm, setShowNewTaskForm] = useState(false);
  const [editingTask, setEditingTask] = useState(null);
  const [loading, setLoading] = useState(false);
  const [taskAction, setTaskAction] = useState(null); // { id, label } of the task whose share / link / delete request runs
  const [error, setError] = useState("");
  const [manualCopyUrl, setManualCopyUrl] = useState(''); // shown when the clipboard is unavailable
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
  const [isMobile, setIsMobile] = useState(false);
  const [statusFilter, setStatusFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');

  // CONSOLIDATED INITIALIZATION - Single useEffect for all initial setup
  useEffect(() => {

    const initializeComponent = async () => {
      try {
        // 1. Set up mobile detection
        const checkMobile = () => setIsMobile(window.innerWidth <= 768);
        checkMobile();
        window.addEventListener('resize', checkMobile);

        // 2. Get building ID from localStorage
        const userData = JSON.parse(authStorage.getItem('user'));
        const currentBuildingId = userData?.buildingId || buildingId;
        setBuilding(userData.currentBuilding);
        setActiveBuildingId(currentBuildingId);
        setNewTask(prev => ({ ...prev, BuildingID: currentBuildingId }));

        // 3. Load suppliers
        loadSuppliers();

        // 4. Load tasks with delay to ensure state is stable
        setTimeout(() => {
          loadTasks(currentBuildingId);
        }, 100);

        // 5. Set up building change listeners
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

        // Cleanup function
        return () => {
          window.removeEventListener('resize', checkMobile);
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
  }, []); // Empty dependency array - runs once only

  // SEPARATE EFFECT FOR NAVIGATION HANDLING
  useEffect(() => {
    if (!location.state?.fromNotifications || !location.state?.editingTask) {
      return;
    }

    const navigationTask = location.state.editingTask;

    // Wait for tasks to be loaded before opening edit form
    const handleNavigationTask = () => {
      if (tasks.length === 0) {
        return;
      }


      const taskWithPascalCase = {
        TasksID: navigationTask.TasksID || navigationTask.tasksID,
        Description: navigationTask.Description || navigationTask.description || "",
        Status: navigationTask.Status || navigationTask.status || "",
        Priority: navigationTask.Priority || navigationTask.priority || "",
        Date: navigationTask.Date || navigationTask.date ?
          new Date(navigationTask.Date || navigationTask.date).toISOString().split('T')[0] : "",
        TaskUser: navigationTask.TaskUser || navigationTask.taskUser || "",
        TaskImageURL: navigationTask.TaskImageURL || navigationTask.taskImageURL || "",
        BuildingID: navigationTask.BuildingID || navigationTask.buildingID || activeBuildingId
      };

      setEditingTask(taskWithPascalCase);
      setShowNewTaskForm(false);

      const relevant = findRelevantVendors(taskWithPascalCase.Description);
      setSuggestedVendors(relevant);

      // Clear navigation state
      window.history.replaceState({}, document.title);
    };

    // If tasks are loaded, handle immediately
    if (tasks.length > 0) {
      handleNavigationTask();
    } else {
      // Otherwise wait with a reasonable timeout
      const timeoutId = setTimeout(handleNavigationTask, 2000);
      return () => clearTimeout(timeoutId);
    }
  }, [tasks.length, location.state, activeBuildingId]);

  // FILTERING EFFECT - Separate and stable
  useEffect(() => {

    let results = [...tasks]; // Create a copy to avoid mutations

    // Apply search filter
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

    // Apply status filter
    if (statusFilter) {
      results = results.filter(task =>
        (task.Status || task.status) === statusFilter
      );
    }

    // Apply priority filter
    if (priorityFilter) {
      results = results.filter(task =>
        (task.Priority || task.priority) === priorityFilter
      );
    }

    setFilteredTasks(results);
    setCurrentPage(1);
  }, [tasks, searchTerm, statusFilter, priorityFilter]);

  // MODAL KEYBOARD HANDLING
  useEffect(() => {
    const handleIOSKeyboard = () => {
      if (/iPad|iPhone|iPod/.test(navigator.userAgent)) {
        const modalBody = document.querySelector(`.${styles.modalBody}`);
        const inputs = document.querySelectorAll(`.${styles.formGroup} input, .${styles.formGroup} select`);

        inputs.forEach(input => {
          input.addEventListener('focus', () => {
            setTimeout(() => {
              if (modalBody) {
                input.scrollIntoView({
                  behavior: 'smooth',
                  block: 'center',
                  inline: 'nearest'
                });
              }
            }, 300);
          });

          input.addEventListener('blur', () => {
            setTimeout(() => {
              window.scrollTo(0, 0);
            }, 300);
          });
        });
      }
    };

    if (showNewTaskForm || editingTask) {
      handleIOSKeyboard();
    }

    return () => {
      const inputs = document.querySelectorAll(`.${styles.formGroup} input, .${styles.formGroup} select`);
      inputs.forEach(input => {
        input.removeEventListener('focus', handleIOSKeyboard);
        input.removeEventListener('blur', handleIOSKeyboard);
      });
    };
  }, [showNewTaskForm, editingTask, styles.modalBody, styles.formGroup]);

  // ESC KEY HANDLING
  useEffect(() => {
    const handleEscKey = (event) => {
      if (event.key === 'Escape') {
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

  // IMPROVED LOAD TASKS FUNCTION
  const loadTasks = async (buildingIdToUse = activeBuildingId) => {
    if (!buildingIdToUse) {
      return;
    }

    // Prevent multiple simultaneous loads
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

        // Update tasks state
        setTasks(tasksData);

        // Clear any previous errors
        setError("");
      } else {
        const errorMsg = "שגיאה בטעינת המשימות: " + (response.message || "שגיאה לא ידועה");
        setError(errorMsg);
        // Don't clear tasks on error, keep existing data
      }
    } catch (err) {
      const errorMsg = "שגיאה בטעינת המשימות: " + err.message;
      setError(errorMsg);
      // Don't clear tasks on error, keep existing data
    } finally {
      loadingRef.current = false;
      setLoading(false);
    }
  };

  // Find relevant vendors based on task description using suppliers from database with priority scoring
  const findRelevantVendors = (description) => {
    if (!description || !suppliers.length) return [];

    const descriptionLower = description.toLowerCase().trim();
    const descriptionWords = descriptionLower.split(/\s+/);

    // Score and filter suppliers based on relevance
    const scoredSuppliers = suppliers.map(supplier => {
      const serviceType = supplier.serviceType || '';
      const serviceTypes = serviceType.split(';').map(type => type.trim().toLowerCase()).filter(type => type);

      let score = 0;
      let matchedServices = [];

      // Check each service type against description
      serviceTypes.forEach(service => {
        if (service) {
          // Exact match in description (highest priority)
          if (descriptionLower.includes(service)) {
            score += 10;
            matchedServices.push(service);
          }
          // Check if any word in description matches service type
          else if (descriptionWords.some(word => word.includes(service) || service.includes(word))) {
            score += 5;
            matchedServices.push(service);
          }
          // Check if service type contains any word from description
          else if (descriptionWords.some(word => service.includes(word))) {
            score += 3;
            matchedServices.push(service);
          }
        }
      });

      // Bonus points for multiple matching services
      if (matchedServices.length > 1) {
        score += matchedServices.length * 2;
      }

      // Bonus for supplier name relevance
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
  },[building])

  // Send WhatsApp message with task details and external link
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
        }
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
      
      // Detect if user is on mobile device (enhanced detection)
      const isMobileDevice = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent) || 
                            (navigator.maxTouchPoints && navigator.maxTouchPoints > 2 && /MacIntel/.test(navigator.platform)) ||
                            window.innerWidth <= 768;
      
      if (isMobileDevice) {
        // Mobile: Try to open native WhatsApp app first
        const nativeUrl = `whatsapp://send?text=${encodedMessage}`;
        const webUrl = `https://web.whatsapp.com/send?text=${encodedMessage}`;
        
        // Try native app by changing window location
        window.location.href = nativeUrl;
        
        // Fallback to web version if native app doesn't open
        setTimeout(() => {
          if (!document.hidden && document.visibilityState === 'visible') {
            window.open(webUrl, '_blank', 'noopener,noreferrer');
          }
        }, 2500);
      } else {
        // Desktop: Open WhatsApp Web in new tab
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
        // Fallback - show the URL in a dialog for manual copy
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
    setNewTask({
      Description: "",
      Status: "פתוח",
      Priority: "בינוני",
      Date: "",
      TaskUser: "",
      TaskImageURL: "",
      BuildingID: activeBuildingId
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
        BuildingID: activeBuildingId,
        Date: newTask.Date ? new Date(newTask.Date).toISOString() : null
      };

      const response = await addTask(taskToAdd);
      if (response.success) {
        await loadTasks(activeBuildingId);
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
    if (!(await confirmAction({ title: 'מחיקת משימה', message: 'המשימה תימחק לצמיתות.', confirmLabel: 'מחק משימה' }))) {
      return;
    }

    try {
      setTaskAction({ id: taskId, label: 'מוחק...' });
      setError("");
      const response = await deleteTask({ TasksID: taskId });
      if (response.success) {
        await loadTasks(activeBuildingId);
        toast.success('המשימה נמחקה בהצלחה');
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
      Date: task.Date || task.date ? new Date(task.Date || task.date).toISOString().split('T')[0] : "",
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
        const aValue = a[key] || a[key.toLowerCase()] || "";
        const bValue = b[key] || b[key.toLowerCase()] || "";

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

  // Format date for display
  const formatDate = (dateString) => {
    if (!dateString) return "";
    try {
      return new Date(dateString).toLocaleDateString('he-IL');
    } catch {
      return dateString;
    }
  };

  // Get priority color class
  const getPriorityClass = (priority) => {
    switch (priority) {
      case 'גבוה': return styles.priorityHigh;
      case 'בינוני': return styles.priorityMedium;
      case 'נמוך': return styles.priorityLow;
      default: return '';
    }
  };

  // Get status color class
  const getStatusClass = (status) => {
    switch (status) {
      case 'פתוח': return styles.statusOpen;
      case 'בטיפול': return styles.statusInProgress;
      case 'הושלם': return styles.statusCompleted;
      default: return '';
    }
  };

  // NEW: Action Dropdown Component (similar to Event component)
  const ActionDropdown = ({ task }) => {
    const [isOpen, setIsOpen] = useState(false);
    const dropdownRef = useRef(null);

    useEffect(() => {
      const handleClickOutside = (event) => {
        if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
          setIsOpen(false);
        }
      };

      document.addEventListener('mousedown', handleClickOutside);
      return () => {
        document.removeEventListener('mousedown', handleClickOutside);
      };
    }, []);

    const isCompleted = (task.Status || task.status) === 'הושלם';
    const busyLabel = taskAction && taskAction.id === (task.TasksID || task.tasksID) ? taskAction.label : null;
    const loading = isBusy;

    const actions = [
      {
        label: '📱 שתף WhatsApp',
        onClick: () => handleWhatsAppShare(task),
        disabled: loading,
        title: 'שתף ב-WhatsApp' + (isCompleted ? ' (כולל הודעה שהמשימה הושלמה)' : ' עם קישור לעדכון')
      },
      {
        label: <><ExternalLink size={16} /> קישור חיצוני</>,
        onClick: () => handleGenerateExternalLink(task),
        disabled: loading || isCompleted,
        title: isCompleted ? 'המשימה הושלמה - אין צורך בקישור עדכון' : 'צור קישור חיצוני לעדכון המשימה',
        className: isCompleted ? styles.disabledAction : ''
      },
      {
        label: <><Mail size={16} /> שתף באימייל</>,
        onClick: () => handleEmailShare(task),
        disabled: loading || isCompleted,
        title: isCompleted ? 'המשימה הושלמה - אין צורך בשיתוף' : 'שתף באימייל עם קישור לעדכון',
        className: isCompleted ? styles.disabledAction : ''
      },
      {
        label: <><Edit size={16} /> ערוך</>,
        onClick: () => startEditTask(task),
        disabled: loading
      },
      {
        label: <><Trash size={16} /> מחק</>,
        onClick: () => handleDeleteTask(task.TasksID || task.tasksID),
        disabled: loading,
        className: styles.dangerAction
      }
    ];

    return (
      <div className={styles.dropdown} ref={dropdownRef}>
        <button
          className={`${styles.dropdownTrigger} ${loading ? styles.disabled : ''}`}
          onClick={() => setIsOpen(!isOpen)}
          disabled={loading}
          aria-busy={!!busyLabel || undefined}
          aria-label={busyLabel || 'פעולות'}
          title={busyLabel || undefined}
        >
          {busyLabel ? <Spinner size="sm" decorative /> : <MoreVertical size={16} />}
        </button>
        {isOpen && (
          <div className={styles.dropdownMenu}>
            {actions.map((action, index) => (
              <button
                key={index}
                className={`${styles.dropdownItem} ${action.className || ''} ${action.disabled ? styles.disabled : ''}`}
                onClick={() => {
                  if (!action.disabled) {
                    action.onClick();
                    setIsOpen(false);
                  }
                }}
                disabled={action.disabled}
                title={action.title}
              >
                {action.label}
              </button>
            ))}
          </div>
        )}
      </div>
    );
  };

  const isBusy = loading || !!taskAction;
  const isListLoading = loading && !showNewTaskForm && !editingTask;
  const statSkeleton = <span className={`${skeletonBar} inline-block align-middle h-7 w-10 rounded-sm`} aria-hidden="true" />;

  // Statistics
  const totalTasks = tasks.length;
  const openTasks = tasks.filter(task => (task.Status || task.status) === 'פתוח').length;
  const inProgressTasks = tasks.filter(task => (task.Status || task.status) === 'בטיפול').length;
  const completedTasks = tasks.filter(task => (task.Status || task.status) === 'הושלם').length;

  // Render mobile cards
  const renderMobileCards = () => {
    if (currentItems.length === 0) {
      return (
        <div className={styles.emptyState}>
          {searchTerm || statusFilter || priorityFilter ? 'לא נמצאו משימות התואמות לחיפוש' : 'אין משימות'}
        </div>
      );
    }

    return (
      <div className={styles.mobileCardsContainer}>
        <div className={styles.cardsGrid}>
          {currentItems.map((task, index) => (
            <div key={task.TasksID || task.tasksID || `task-${index}`} className={styles.dataCard}>
              <div className={styles.cardHeader}>
                <div className={styles.cardTitle}>
                  <span className={styles.cardIcon}>#</span>
                  <span>משימה {task.TasksID || task.tasksID}</span>
                </div>
                <div className={styles.cardHeaderActions}>
                  <span className={`${styles.statusBadge} ${getStatusClass(task.Status || task.status)}`}>
                    {task.Status || task.status}
                  </span>
                  <ActionDropdown task={task} />
                </div>
              </div>

              <div className={styles.cardBody}>
                <div className={styles.cardInfo}>
                  <span className={styles.infoLabel}>תיאור:</span>
                  <span className={styles.infoValue}>{task.Description || task.description}</span>
                </div>

                <div className={styles.cardInfo}>
                  <span className={styles.infoLabel}>עדיפות:</span>
                  <span className={`${styles.priorityBadge} ${getPriorityClass(task.Priority || task.priority)}`}>
                    {task.Priority || task.priority}
                  </span>
                </div>

                <div className={styles.cardInfo}>
                  <span className={styles.infoLabel}>תאריך יעד:</span>
                  <span className={styles.infoValue}>{formatDate(task.Date || task.date)}</span>
                </div>

                <div className={styles.cardInfo}>
                  <span className={styles.infoLabel}>אחראי:</span>
                  <span className={styles.infoValue}>{task.TaskUser || task.taskUser}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  };

  // Render desktop table
  const renderDesktopTable = () => {
    return (
      <div className={styles.tableContainer}>
        <table className={styles.tasksTable}>
          <thead>
            <tr>
              <th onClick={() => requestSort('TasksID')}>
                מספר {sortConfig.key === 'TasksID' && (sortConfig.direction === 'ascending' ? '↑' : '↓')}
              </th>
              <th onClick={() => requestSort('Description')}>
                תיאור {sortConfig.key === 'Description' && (sortConfig.direction === 'ascending' ? '↑' : '↓')}
              </th>
              <th onClick={() => requestSort('Status')}>
                סטטוס {sortConfig.key === 'Status' && (sortConfig.direction === 'ascending' ? '↑' : '↓')}
              </th>
              <th onClick={() => requestSort('Priority')}>
                עדיפות {sortConfig.key === 'Priority' && (sortConfig.direction === 'ascending' ? '↑' : '↓')}
              </th>
              <th onClick={() => requestSort('Date')}>
                תאריך יעד {sortConfig.key === 'Date' && (sortConfig.direction === 'ascending' ? '↑' : '↓')}
              </th>
              <th onClick={() => requestSort('TaskUser')}>
                אחראי {sortConfig.key === 'TaskUser' && (sortConfig.direction === 'ascending' ? '↑' : '↓')}
              </th>
              <th>פעולות</th>
            </tr>
          </thead>
          <tbody>
            {currentItems.length > 0 ? (
              currentItems.map((task, index) => (
                <tr key={task.TasksID || task.tasksID || `task-${index}`}>
                  <td className={styles.taskNumber}>#{task.TasksID || task.tasksID}</td>
                  <td className={styles.taskDescription}>{task.Description || task.description}</td>
                  <td>
                    <span className={`${styles.statusBadge} ${getStatusClass(task.Status || task.status)}`}>
                      {task.Status || task.status}
                    </span>
                  </td>
                  <td>
                    <span className={`${styles.priorityBadge} ${getPriorityClass(task.Priority || task.priority)}`}>
                      {task.Priority || task.priority}
                    </span>
                  </td>
                  <td>{formatDate(task.Date || task.date)}</td>
                  <td className={styles.taskUser}>{task.TaskUser || task.taskUser}</td>
                  <td className={styles.actionsCell}>
                    <ActionDropdown task={task} />
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan="7" className={styles.emptyState}>
                  {searchTerm || statusFilter || priorityFilter ? 'לא נמצאו משימות התואמות לחיפוש' : 'אין משימות'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    );
  };

  // Render modal content
  const renderModal = () => {
    if (!showNewTaskForm && !editingTask) return null;

    return (
      <div className={styles.modalOverlay} onClick={handleBackdropClick}>
        <div className={styles.modalContent}>
          {/* Modal Header */}
          <div className={styles.modalHeader}>
            <h3>{editingTask ? "עריכת משימה" : "הוספת משימה חדשה"}</h3>
            <button className={styles.modalCloseButton} onClick={closeModal} type="button">
              ✕
            </button>
          </div>

          {/* Error Message */}
          {error && (
            <div className={styles.errorMessage}>
              {error}
            </div>
          )}

          {/* Modal Body */}
          <div className={styles.modalBody}>
            <div className={styles.formGrid}>
              <div className={styles.formGroup}>
                <label>תיאור:</label>
                <input
                  type="text"
                  name="Description"
                  value={editingTask ? editingTask.Description || "" : newTask.Description}
                  onChange={handleTaskInputChange}
                  placeholder="הכנס תיאור משימה"
                  required
                />
              </div>

              <div className={styles.formGroup}>
                <label>סטטוס:</label>
                <SearchableSelect
                  name="Status"
                  value={editingTask ? editingTask.Status || "" : newTask.Status}
                  onChange={handleTaskInputChange}
                  aria-label="סטטוס"
                  triggerClassName="min-h-[44px]"
                >
                  <option value="פתוח">פתוח</option>
                  <option value="בטיפול">בטיפול</option>
                  <option value="הושלם">הושלם</option>
                </SearchableSelect>
              </div>

              <div className={styles.formGroup}>
                <label>עדיפות:</label>
                <SearchableSelect
                  name="Priority"
                  value={editingTask ? editingTask.Priority || "" : newTask.Priority}
                  onChange={handleTaskInputChange}
                  aria-label="עדיפות"
                  triggerClassName="min-h-[44px]"
                >
                  <option value="נמוך">נמוך</option>
                  <option value="בינוני">בינוני</option>
                  <option value="גבוה">גבוה</option>
                </SearchableSelect>
              </div>

              <div className={styles.formGroup}>
                <label>תאריך יעד:</label>
                <DatePicker
                  name="Date"
                  value={editingTask ? editingTask.Date || "" : newTask.Date}
                  onChange={handleTaskInputChange}
                  required
                  aria-label="תאריך יעד"
                  inputClassName="min-h-[44px]"
                />
              </div>

              <div className={styles.formGroup}>
                <label>אחראי:</label>
                <input
                  type="text"
                  name="TaskUser"
                  value={editingTask ? editingTask.TaskUser || "" : newTask.TaskUser}
                  onChange={handleTaskInputChange}
                  placeholder="שם האחראי"
                  required
                />
              </div>

              <div className={styles.formGroup}>
                <label>קישור תמונה:</label>
                <input
                  type="url"
                  name="TaskImageURL"
                  value={editingTask ? editingTask.TaskImageURL || "" : newTask.TaskImageURL}
                  onChange={handleTaskInputChange}
                  placeholder="קישור לתמונה (אופציונלי)"
                />
              </div>
            </div>

            {/* Suggested Vendors */}
            <div className={styles.suggestedVendors}>
              <h4>ספקים מומלצים ({suggestedVendors.length}):</h4>

              {suggestedVendors.length > 0 ? (
                <>
                  {suggestedVendors.length > 2 && (
                    <div className={styles.scrollHint}>
                      <span className={styles.scrollIcon}>⬇</span>
                      <span>גלול למטה לראות עוד ספקים ({suggestedVendors.length - 2} נוספים)</span>
                    </div>
                  )}
                  <div className={`${styles.vendorsGrid} ${suggestedVendors.length > 2 ? styles.vendorsGridScrollable : ''}`}>
                    {suggestedVendors.map((vendor, index) => (
                      <div
                        key={vendor.supplierID || vendor.id || index}
                        className={`${styles.vendorCard} ${vendor.isHighPriority ? styles.highPriorityVendor : ''}`}
                      >
                        <div className={styles.vendorHeader}>
                          <div className={styles.vendorName}>{vendor.name}</div>
                          <div className={styles.priorityIndicator}>
                            {vendor.isHighPriority ? (
                              <span className={styles.highPriority}>התאמה גבוהה</span>
                            ) : (
                              <span className={styles.normalPriority}>התאמה רגילה</span>
                            )}
                            <span className={styles.scoreIndicator}>{vendor.relevanceScore} נק'</span>
                            <span className={`${styles.supplierPriorityBadge} ${vendor.supplierPriority <= 3 ? styles.highSupplierPriority : vendor.supplierPriority <= 6 ? styles.mediumSupplierPriority : styles.lowSupplierPriority}`}>
                              עדיפות: {vendor.supplierPriority || 10}
                            </span>
                          </div>
                        </div>

                        <div className={styles.vendorServices}>
                          <strong>שירותים תואמים:</strong>
                          <div className={styles.matchedServices}>
                            {vendor.matchedServices && vendor.matchedServices.length > 0 ? (
                              vendor.matchedServices.map((service, idx) => (
                                <span key={idx} className={styles.serviceTag}>
                                  {service}
                                </span>
                              ))
                            ) : (
                              <span>כל השירותים: {vendor.serviceType}</span>
                            )}
                          </div>
                        </div>

                        <div className={styles.vendorContact}>
                          {vendor.contactPerson && <div><strong>איש קשר:</strong> {vendor.contactPerson}</div>}
                          {vendor.phone && (
                            <div>
                              <strong>טלפון:</strong>{' '}
                              <a
                                href={`tel:${vendor.phone.replace(/\s|-/g, '')}`}
                                className={styles.phoneLink}
                                title={`התקשר ל-${vendor.phone}`}
                              >
                                {vendor.phone}
                              </a>
                            </div>
                          )}
                          {vendor.email && (
                            <div>
                              <strong>אימייל:</strong>{' '}
                              <a
                                href={`mailto:${vendor.email}`}
                                className={styles.emailLink}
                                title={`שלח אימייל ל-${vendor.email}`}
                              >
                                {vendor.email}
                              </a>
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <div className={styles.noVendorsMessage}>
                  <div className={styles.noVendorsIcon}>🔍</div>
                  <div className={styles.noVendorsText}>
                    <p><strong>לא נמצאו ספקים מתאימים</strong></p>
                    <p>הכנס תיאור מפורט יותר כדי לקבל המלצות על ספקים רלוונטיים</p>
                  </div>
                </div>
              )}

              {/* Priority Legend - Always Display */}
              <div className={styles.priorityLegend}>
                {suggestedVendors.length > 0 ? (
                  <>
                    <div className={styles.legendItem}>
                      <span className={styles.highPriorityDot}></span>
                      <span>התאמה גבוהה - ספקים עם התאמה מדויקת לתיאור המשימה</span>
                    </div>
                    <div className={styles.legendItem}>
                      <span className={styles.normalPriorityDot}></span>
                      <span>התאמה רגילה - ספקים עם התאמה חלקית לתיאור המשימה</span>
                    </div>
                  </>
                ) : (
                  <div className={styles.legendItemEmpty}>
                    <span className={styles.legendEmptyIcon}>💡</span>
                    <span>המערכת תציג כאן הסבר על רמות ההתאמה כשיימצאו ספקים מתאימים</span>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Modal Footer */}
          <div className={styles.modalFooter}>
            <button
              className={styles.saveButton}
              onClick={editingTask ? handleUpdateTask : handleAddTask}
              disabled={loading}
              aria-busy={loading || undefined}
              style={loading ? { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8, cursor: 'wait' } : undefined}
              type="button"
            >
              {loading && <Spinner size="sm" tone="onPrimary" decorative />}
              {loading ? (editingTask ? "שומר שינויים..." : "יוצר משימה...") : (editingTask ? "עדכן משימה" : "הוסף משימה")}
            </button>

            <button
              className={styles.cancelButton}
              onClick={closeModal}
              disabled={loading}
              type="button"
            >
              ביטול
            </button>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className={styles.taskManagementContainer}>
      {/* Header with Statistics */}
      <div className={styles.header}>
        <h1>ניהול משימות ועד בית</h1>
        <div className={styles.stats}>
          <div className={styles.statCard}>
            <div>
              <h3>סה"כ משימות</h3>
              <p className={styles.statValue}>{isListLoading ? statSkeleton : totalTasks}</p>
            </div>
          </div>
          <div className={styles.statCard}>
            <div>
              <h3>משימות פתוחות</h3>
              <p className={styles.statValue}>{isListLoading ? statSkeleton : openTasks}</p>
            </div>
          </div>
          <div className={styles.statCard}>
            <div>
              <h3>בטיפול</h3>
              <p className={styles.statValue}>{isListLoading ? statSkeleton : inProgressTasks}</p>
            </div>
          </div>
          <div className={styles.statCard}>
            <div>
              <h3>הושלמו</h3>
              <p className={styles.statValue}>{isListLoading ? statSkeleton : completedTasks}</p>
            </div>
          </div>
        </div>
      </div>

      {error && !showNewTaskForm && !editingTask && (
        <div className={styles.errorMessage}>
          {error}
        </div>
      )}

      {/* Actions and Filters */}
      <div className={styles.actions}>
        <div className={styles.filtersContainer}>
          <div className={styles.searchBar}>
            <input
              type="text"
              placeholder="חיפוש משימות..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>

          <div className={styles.filterGroup}>
            <SearchableSelect
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="סינון לפי סטטוס"
              className="w-full"
              triggerClassName="min-h-[44px]"
            >
              <option value="">כל הסטטוסים</option>
              <option value="פתוח">פתוח</option>
              <option value="בטיפול">בטיפול</option>
              <option value="הושלם">הושלם</option>
            </SearchableSelect>
          </div>

          <div className={styles.filterGroup}>
            <SearchableSelect
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value)}
              aria-label="סינון לפי עדיפות"
              className="w-full"
              triggerClassName="min-h-[44px]"
            >
              <option value="">כל העדיפויות</option>
              <option value="גבוה">גבוה</option>
              <option value="בינוני">בינוני</option>
              <option value="נמוך">נמוך</option>
            </SearchableSelect>
          </div>

          {(searchTerm || statusFilter || priorityFilter) && (
            <button
              className={styles.clearFiltersButton}
              onClick={clearFilters}
              title="נקה מסננים"
            >
              נקה
            </button>
          )}
        </div>

        <button
          className={styles.addButton}
          onClick={() => {
            setShowNewTaskForm(true);
            setSuggestedVendors([]);
          }}
          disabled={loading}
        >
          משימה חדשה +
        </button>
      </div>

      {/* Mobile Sort Options */}
      {isMobile && (
        <div className={styles.mobileSortContainer}>
          <label>מיון לפי:</label>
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
      )}

      {/* Tasks Display */}
      {isListLoading ? (
        <SkeletonLoader label="טוען משימות..." variant={isMobile ? 'list' : 'table'} columns={7} rows={itemsPerPage} />
      ) : (
        <>
          {isMobile ? renderMobileCards() : renderDesktopTable()}
        </>
      )}

      {/* Pagination */}
      {filteredTasks.length > 0 && (
        <div className={styles.pagination}>
          <div className={styles.paginationControls}>
            <CompactPager page={currentPage} totalPages={totalPages} pageSize={itemsPerPage} total={filteredTasks.length} onPageChange={paginate} disabled={loading} />
          </div>

          <div className={styles.resultsPerPage}>
            <span>משימות בעמוד:</span>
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

          <div className={styles.totalInfo}>
            מציג {indexOfFirstItem + 1}-{Math.min(indexOfLastItem, filteredTasks.length)} מתוך {filteredTasks.length} משימות
          </div>
        </div>
      )}

      {/* Modal */}
      {renderModal()}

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
    </div>
  );
}