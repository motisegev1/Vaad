// config/adminConfig.js
export const ADMIN_CONFIG = {
  // API Configuration
  API_BASE_URL: process.env.REACT_APP_API_URL ||'https://localhost:7204',

  
  // Admin Authentication
  ADMIN_TOKEN_KEY: 'adminToken',
  ADMIN_USER_KEY: 'adminUser',
  
  // Dashboard Settings
  DASHBOARD_REFRESH_INTERVAL: 30000, // 30 seconds
  PAGINATION_SIZE: 10,
  
  // Feature Flags
  FEATURES: {
    ENABLE_ANALYTICS: true,
    ENABLE_EXPORT: true,
    ENABLE_NOTIFICATIONS: true,
    ENABLE_DARK_MODE: false
  },
  
  // Payment Status
  PAYMENT_STATUS: {
    PAID: 'paid',
    UNPAID: 'unpaid',
    PARTIAL: 'partial',
    OVERDUE: 'overdue'
  },
  
  // User Roles
  USER_ROLES: {
    ADMIN: 'admin',
    MANAGER: 'manager',
    VAAD: 'vaad',
    TENANT: 'tenant'
  }
};

// utils/apiService.js
class ApiService {
  constructor() {
    this.baseURL = ADMIN_CONFIG.API_BASE_URL;
  }

  getAuthHeaders() {
    const token = localStorage.getItem(ADMIN_CONFIG.ADMIN_TOKEN_KEY);
    return {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`
    };
  }

  async request(endpoint, options = {}) {
    const url = `${this.baseURL}${endpoint}`;
    const config = {
      headers: this.getAuthHeaders(),
      ...options
    };

    try {
      const response = await fetch(url, config);
      
      if (!response.ok) {
        if (response.status === 401) {
          // Token expired, redirect to login
          this.handleUnauthorized();
          throw new Error('Unauthorized');
        }
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      return await response.json();
    } catch (error) {
      throw error;
    }
  }

  handleUnauthorized() {
    localStorage.removeItem(ADMIN_CONFIG.ADMIN_TOKEN_KEY);
    localStorage.removeItem(ADMIN_CONFIG.ADMIN_USER_KEY);
    window.location.reload();
  }

  // Authentication
  async login(credentials) {
    return this.request('/Auth/login', {
      method: 'POST',
      body: JSON.stringify(credentials)
    });
  }

  async refreshToken() {
    return this.request('/Auth/refresh-token', {
      method: 'POST'
    });
  }

  // Buildings
  async getAllBuildings() {
    return this.request('/Building/getAllBuildings');
  }

  async getUserBuildings(userId) {
    return this.request(`/Building/getUserBuildings/${userId}`);
  }

  async createBuilding(buildingData) {
    return this.request('/Building/create', {
      method: 'POST',
      body: JSON.stringify(buildingData)
    });
  }

  // Users
  async getUsersByBuilding(buildingId) {
    return this.request(`/Users/GetUsers/${buildingId}`);
  }

  async getUsersExternalDashboard(buildingId) {
    return this.request(`/Users/GetUsersExternalDashboard/${buildingId}`);
  }

  async addUser(userData) {
    return this.request('/Users/AddUser', {
      method: 'POST',
      body: JSON.stringify(userData)
    });
  }

  async updateUser(userData) {
    return this.request('/Users/UpdateUser', {
      method: 'POST',
      body: JSON.stringify(userData)
    });
  }

  async deleteUser(userData) {
    return this.request('/Users/DeleteUser', {
      method: 'DELETE',
      body: JSON.stringify(userData)
    });
  }

  // Payments
  async getPaymentsByBuilding(buildingId) {
    return this.request('/Payment/getListPaymentsByBuildingId', {
      method: 'POST',
      body: JSON.stringify(buildingId)
    });
  }

  async sendPaymentReminder(reminderData) {
    return this.request('/Payment/send-payment-reminder', {
      method: 'POST',
      body: JSON.stringify(reminderData)
    });
  }

  // Expenses
  async getExpensesByBuilding(buildingId) {
    return this.request(`/Expenses/GetExpenses/${buildingId}`);
  }

  // Announcements
  async getAnnouncementsByBuilding(buildingId) {
    return this.request(`/Announcement/GetAnnouncement?buildingId=${buildingId}`);
  }

  // Tasks
  async getTasksByBuilding(buildingId) {
    return this.request(`/Tasks/GetTasks/${buildingId}`);
  }

  // Events
  async getEventsByBuilding(buildingId) {
    return this.request(`/Event/List/${buildingId}`);
  }
}

export const apiService = new ApiService();

// utils/dateUtils.js
export const formatDate = (date) => {
  return new Date(date).toLocaleDateString('he-IL', {
    year: 'numeric',
    month: 'long',
    day: 'numeric'
  });
};

export const formatDateTime = (date) => {
  return new Date(date).toLocaleString('he-IL', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
};

export const getCurrentMonth = () => {
  return new Date().getMonth() + 1;
};

export const getCurrentYear = () => {
  return new Date().getFullYear();
};

export const getMonthName = (monthNumber) => {
  const months = [
    'ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני',
    'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'
  ];
  return months[monthNumber - 1];
};

// utils/paymentUtils.js
export const calculatePaymentStatus = (user, payments) => {
  const currentMonth = getCurrentMonth();
  const currentYear = getCurrentYear();
  
  const userPayments = payments.filter(payment => 
    payment.userEmail === user.email &&
    new Date(payment.date).getMonth() + 1 === currentMonth &&
    new Date(payment.date).getFullYear() === currentYear
  );

  if (userPayments.length === 0) {
    return ADMIN_CONFIG.PAYMENT_STATUS.UNPAID;
  }

  const totalPaid = userPayments.reduce((sum, payment) => sum + payment.amount, 0);
  const expectedAmount = 500; // This should be dynamic based on building/apartment

  if (totalPaid >= expectedAmount) {
    return ADMIN_CONFIG.PAYMENT_STATUS.PAID;
  } else {
    return ADMIN_CONFIG.PAYMENT_STATUS.PARTIAL;
  }
};

export const getUnpaidUsers = (users, payments) => {
  return users.filter(user => {
    const status = calculatePaymentStatus(user, payments);
    return status === ADMIN_CONFIG.PAYMENT_STATUS.UNPAID;
  });
};

export const getOverdueUsers = (users, payments) => {
  const currentDate = new Date();
  const overdueDate = new Date(currentDate.getFullYear(), currentDate.getMonth() - 1, 10); // 10th of last month

  return users.filter(user => {
    const status = calculatePaymentStatus(user, payments);
    return status === ADMIN_CONFIG.PAYMENT_STATUS.UNPAID && currentDate > overdueDate;
  });
};

// utils/exportUtils.js
export const exportToCSV = (data, filename) => {
  if (!data || data.length === 0) return;

  const headers = Object.keys(data[0]);
  const csvContent = [
    headers.join(','),
    ...data.map(row => headers.map(header => JSON.stringify(row[header])).join(','))
  ].join('\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement('a');
  const url = URL.createObjectURL(blob);
  link.setAttribute('href', url);
  link.setAttribute('download', `${filename}.csv`);
  link.style.visibility = 'hidden';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
};

export const exportUsersToCSV = (users) => {
  const exportData = users.map(user => ({
    'שם מלא': user.fullName,
    'דוא"ל': user.email,
    'טלפון': user.phone,
    'דירה': user.apartmentNumber,
    'כתובת': `${user.buildingAddress}, ${user.buildingCity}`,
    'תפקיד': user.isManager === 'כן' ? 'מנהל' : user.isVaad === 'כן' ? 'ועד' : 'דייר'
  }));

  exportToCSV(exportData, `users_${new Date().toISOString().split('T')[0]}`);
};

export const exportPaymentsToCSV = (payments) => {
  const exportData = payments.map(payment => ({
    'תאריך': formatDate(payment.date),
    'שם דייר': payment.tenantName,
    'דירה': payment.apartmentNumber,
    'כתובת': payment.buildingAddress,
    'סכום': payment.amount,
    'אמצעי תשלום': payment.paymentMethod,
    'סוג תשלום': payment.paymentType
  }));

  exportToCSV(exportData, `payments_${new Date().toISOString().split('T')[0]}`);
};

// hooks/useAdminData.js
import { useState, useEffect, useCallback } from 'react';
import { apiService } from '../utils/apiService';

export const useAdminData = () => {
  const [buildings, setBuildings] = useState([]);
  const [users, setUsers] = useState([]);
  const [payments, setPayments] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [announcements, setAnnouncements] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const fetchBuildings = useCallback(async () => {
    try {
      setLoading(true);
      const buildingsData = await apiService.getAllBuildings();
      setBuildings(Array.isArray(buildingsData) ? buildingsData : []);
    } catch (err) {
      setError('שגיאה בטעינת בניינים');
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchAllData = useCallback(async () => {
    if (buildings.length === 0) return;

    try {
      setLoading(true);
      const allUsers = [];
      const allPayments = [];
      const allExpenses = [];
      const allAnnouncements = [];
      const allTasks = [];
      const allEvents = [];

      for (const building of buildings) {
        try {
          // Fetch users
          const buildingUsers = await apiService.getUsersExternalDashboard(building.buildingID);
          if (Array.isArray(buildingUsers)) {
            allUsers.push(...buildingUsers.map(user => ({
              ...user,
              buildingAddress: building.address,
              buildingCity: building.city,
              buildingId: building.buildingID
            })));
          }

          // Fetch payments
          const buildingPayments = await apiService.getPaymentsByBuilding(building.buildingID);
          if (Array.isArray(buildingPayments)) {
            allPayments.push(...buildingPayments.map(payment => ({
              ...payment,
              buildingAddress: building.address,
              buildingCity: building.city,
              buildingId: building.buildingID
            })));
          }

          // Fetch expenses
          const buildingExpenses = await apiService.getExpensesByBuilding(building.buildingID);
          if (Array.isArray(buildingExpenses?.data)) {
            allExpenses.push(...buildingExpenses.data.map(expense => ({
              ...expense,
              buildingAddress: building.address,
              buildingCity: building.city,
              buildingId: building.buildingID
            })));
          }

          // Fetch announcements
          const buildingAnnouncements = await apiService.getAnnouncementsByBuilding(building.buildingID);
          if (Array.isArray(buildingAnnouncements)) {
            allAnnouncements.push(...buildingAnnouncements.map(announcement => ({
              ...announcement,
              buildingAddress: building.address,
              buildingCity: building.city,
              buildingId: building.buildingID
            })));
          }

          // Fetch tasks
          const buildingTasks = await apiService.getTasksByBuilding(building.buildingID);
          if (Array.isArray(buildingTasks?.tasks)) {
            allTasks.push(...buildingTasks.tasks.map(task => ({
              ...task,
              buildingAddress: building.address,
              buildingCity: building.city,
              buildingId: building.buildingID
            })));
          }

          // Fetch events
          const buildingEvents = await apiService.getEventsByBuilding(building.buildingID);
          if (Array.isArray(buildingEvents)) {
            allEvents.push(...buildingEvents.map(event => ({
              ...event,
              buildingAddress: building.address,
              buildingCity: building.city,
              buildingId: building.buildingID
            })));
          }
        } catch (buildingError) {
        }
      }

      setUsers(allUsers);
      setPayments(allPayments);
      setExpenses(allExpenses);
      setAnnouncements(allAnnouncements);
      setTasks(allTasks);
      setEvents(allEvents);
    } catch (err) {
      setError('שגיאה בטעינת נתונים');
    } finally {
      setLoading(false);
    }
  }, [buildings]);

  const refreshData = useCallback(async () => {
    await fetchBuildings();
    await fetchAllData();
  }, [fetchBuildings, fetchAllData]);

  useEffect(() => {
    fetchBuildings();
  }, [fetchBuildings]);

  useEffect(() => {
    fetchAllData();
  }, [buildings, fetchAllData]);

  // Auto-refresh data every 30 seconds
  useEffect(() => {
    const interval = setInterval(refreshData, ADMIN_CONFIG.DASHBOARD_REFRESH_INTERVAL);
    return () => clearInterval(interval);
  }, [refreshData]);

  return {
    buildings,
    users,
    payments,
    expenses,
    announcements,
    tasks,
    events,
    loading,
    error,
    refreshData
  };
};

// Setup Instructions
/*
SETUP INSTRUCTIONS FOR ADMIN DASHBOARD:

1. Install Required Dependencies:
   npm install react react-dom

2. Create Directory Structure:
   src/
   ├── components/
   │   ├── AdminDashboard.jsx
   │   └── AdminDashboard.module.css
   ├── config/
   │   └── adminConfig.js
   ├── utils/
   │   ├── apiService.js
   │   ├── dateUtils.js
   │   ├── paymentUtils.js
   │   └── exportUtils.js
   ├── hooks/
   │   └── useAdminData.js
   └── App.js

3. Environment Variables (.env):
   REACT_APP_API_URL=https://your-api-domain.com/api

4. Configure Your Domain:
   - Set up admin.buildapp.com subdomain
   - Point it to your React app
   - Configure CORS in your backend for admin.buildapp.com

5. Backend Requirements:
   - Ensure all your controllers are accessible
   - Add admin-specific endpoints if needed
   - Configure JWT authentication
   - Set up proper CORS headers

6. Usage in App.js:
   import AdminDashboard from './components/AdminDashboard';
   import './App.css';

   function App() {
     return (
       <div className="App">
         <AdminDashboard />
       </div>
     );
   }

   export default App;

7. Build and Deploy:
   npm run build
   
   Deploy the build folder to your hosting service
   Configure your web server to serve the React app for admin.buildapp.com

8. Security Considerations:
   - Use HTTPS only
   - Implement proper authentication
   - Add rate limiting
   - Validate all inputs
   - Use environment variables for sensitive data

9. Additional Features to Consider:
   - Add charts and analytics
   - Implement real-time notifications
   - Add bulk operations
   - Create detailed reports
   - Add backup and restore functionality
*/