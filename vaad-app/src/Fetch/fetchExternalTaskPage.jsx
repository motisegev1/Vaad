import { authenticatedFetchWithRefresh } from '../utils/enhancedTokenManager';
import { apiError } from '../utils/apiError';
// Utility functions for external task link generation

const API_URL = process.env.REACT_APP_API_URL || 'https://localhost:7204';

/**
 * Generate external task link
 * @param {number} buildingId - Building ID
 * @param {number} taskId - Task ID
 * @returns {Promise<string>} - External task URL
 */
export const generateExternalTaskLink = async (buildingId, taskId) => {
  try {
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

/**
 * Copy text to clipboard
 * @param {string} text - Text to copy
 * @returns {Promise<boolean>} - Success status
 */
export const copyToClipboard = async (text) => {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      // Modern clipboard API
      await navigator.clipboard.writeText(text);
      return true;
    } else {
      // Fallback for older browsers or non-secure contexts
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

/**
 * Share task via WhatsApp with external link
 * @param {Object} task - Task object
 * @param {Object} building - Building object
 * @param {string} externalUrl - External task URL
 */
export const shareTaskViaWhatsApp = (task, building, externalUrl) => {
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

  const message = `📋 משימה מועד הבית - לטיפול

🏢 בניין: ${building?.address || building?.Address || 'לא ידוע'}
🆔 מספר משימה: #${taskId}

📝 תיאור: ${taskDescription}
⚡ עדיפות: ${taskPriority}
📊 סטטוס נוכחי: ${taskStatus}
📅 תאריך יעד: ${formatDate(taskDate)}
👤 אחראי נוכחי: ${taskUser}

🔗 קישור לעדכון המשימה:
${externalUrl}

💡 באמצעות הקישור ניתן לעדכן את סטטוס המשימה ולהוסיף הערות ללא צורך בהרשמה למערכת.

תודה רבה על הטיפול!`;

  const encodedMessage = encodeURIComponent(message);
  
  // Detect if user is on mobile device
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
};

/**
 * Share task via email with external link
 * @param {Object} task - Task object
 * @param {Object} building - Building object
 * @param {string} externalUrl - External task URL
 */
export const shareTaskViaEmail = (task, building, externalUrl) => {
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

/**
 * Get shareable text for task
 * @param {Object} task - Task object
 * @param {Object} building - Building object
 * @param {string} externalUrl - External task URL
 * @returns {string} - Formatted text for sharing
 */
export const getTaskShareText = (task, building, externalUrl) => {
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

  return `📋 משימה #${taskId} - ${building?.address || building?.Address}

תיאור: ${taskDescription}
עדיפות: ${taskPriority}
סטטוס: ${taskStatus}
תאריך יעד: ${formatDate(taskDate)}
אחראי: ${taskUser}

קישור לעדכון: ${externalUrl}`;
};