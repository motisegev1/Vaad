// components/Navigation/Navigation.jsx
import React, { useState, useEffect } from 'react';
import { Outlet, useNavigate, useLocation } from 'react-router-dom';
import {
    Menu, X, Users, DollarSign, CreditCard, CheckSquare,
    Calendar, Bell, Settings, Home, User, LogOut, HelpCircle, Zap
} from 'lucide-react';
import bildiLogo from '../../img/bildi.png';
import './Navigation.css';

const Navigation = ({ userData, onLogout }) => {
    const [sidebarOpen, setSidebarOpen] = useState(window.innerWidth > 768);
    const [isMobile, setIsMobile] = useState(window.innerWidth <= 768);
    const navigate = useNavigate();
    const location = useLocation();

    // Handle responsive behavior
    useEffect(() => {
        const handleResize = () => {
            const mobile = window.innerWidth <= 768;
            setIsMobile(mobile);
            if (mobile && sidebarOpen) {
                setSidebarOpen(false);
            } else if (!mobile && !sidebarOpen) {
                setSidebarOpen(true);
            }
        };

        window.addEventListener('resize', handleResize);
        return () => window.removeEventListener('resize', handleResize);
    }, [sidebarOpen]);

    // Menu items for authenticated users
    const menuItems = [
        { id: 'dashboard', label: 'דשבורד', icon: <Home size={18} />, path: '/dashboard' },
        { id: 'users', label: 'דיירים', icon: <Users size={18} />, path: '/users' },
        { id: 'payments', label: 'תשלומים', icon: <DollarSign size={18} />, path: '/payments' },
        { id: 'expenses', label: 'הוצאות', icon: <CreditCard size={18} />, path: '/expenses' },
        { id: 'electric-vehicle', label: 'רכבים חשמליים', icon: <Zap size={18} />, path: '/electric-vehicle' },
        { id: 'tasks', label: 'משימות', icon: <CheckSquare size={18} />, path: '/tasks' },
        { id: 'events', label: 'אירועים', icon: <Calendar size={18} />, path: '/events' },
        { id: 'notifications', label: 'התראות', icon: <Bell size={18} />, path: '/notifications' },
        { id: 'issue', label: 'פתיחת קריאה', icon: <HelpCircle size={18} />, path: '/issue' },
        { id: 'settings', label: 'הגדרות', icon: <Settings size={18} />, path: '/settings' },
    ];

    const handleMenuItemClick = (path) => {
        navigate(path);
        if (isMobile) {
            setSidebarOpen(false);
        }
    };

    const handleUserProfileClick = () => {
        navigate('/profile');
        if (isMobile) {
            setSidebarOpen(false);
        }
    };

    const handleLogout = () => {
        onLogout();
        navigate('/');
    };

    return (
        <div className="App">
            <div dir="rtl" className="dashboard-container">
                {/* Background overlay */}
                <div className="dashboard-background"></div>

                {/* Sidebar Navigation */}
                <div className={`sidebar ${sidebarOpen ? 'sidebar-open' : 'sidebar-closed'}`}>
                    <div className="sidebar-header">
                        <button 
                            onClick={() => setSidebarOpen(false)} 
                            className="sidebar-close-button" 
                            aria-label="סגור תפריט"
                        >
                            <X size={24} />
                        </button>
                        <h2 className="sidebar-title">תפריט ניווט</h2>
                    </div>
                    <nav className="sidebar-nav">
                        <ul className="sidebar-menu">
                            {menuItems.map((item) => (
                                <li key={item.id}>
                                    <button
                                        className={`sidebar-menu-item ${
                                            location.pathname === item.path ? 'sidebar-menu-item-active' : ''
                                        }`}
                                        onClick={() => handleMenuItemClick(item.path)}
                                    >
                                        <span className="sidebar-menu-icon">{item.icon}</span>
                                        <span className="sidebar-menu-label">{item.label}</span>
                                    </button>
                                </li>
                            ))}

                            {/* Logout button */}
                            <li className="logout-item">
                                <button
                                    className="sidebar-menu-item logout-button"
                                    onClick={handleLogout}
                                >
                                    <span className="sidebar-menu-icon">
                                        <LogOut size={18} />
                                    </span>
                                    <span className="sidebar-menu-label">התנתקות</span>
                                </button>
                            </li>
                        </ul>
                    </nav>
                </div>

                {/* Main Content Area */}
                <div className="main-content">
                    {/* Top Navigation Header */}
                    <header className="header">
                        <div className="header-container">
                            {/* Left side: Menu controls and user info */}
                            <div className="menu-controls">
                                <button 
                                    onClick={() => setSidebarOpen(true)} 
                                    className="menu-button"
                                    aria-label="פתח תפריט"
                                >
                                    <Menu size={22} />
                                </button>

                                {/* User info */}
                                {userData && (
                                    <div 
                                        className="user-info"
                                        onClick={handleUserProfileClick}
                                        style={{ cursor: 'pointer' }}
                                        title="עדכון פרטי פרופיל"
                                    >
                                        <div className="user-avatar">
                                            <User size={20} />
                                        </div>
                                        <span className="user-name">
                                            {userData.name || "משתמש"}
                                        </span>
                                    </div>
                                )}
                            </div>

                            {/* Right side: Logo */}
                            <div className="logo-container">
                                <img
                                    src={bildiLogo}
                                    alt="וועד AI - ניהול הבניין"
                                    className="logo-image"
                                />
                            </div>
                        </div>
                    </header>

                    {/* Page Content - This is where individual pages will render */}
                    <main className="main-container">
                        <Outlet />
                    </main>
                </div>
            </div>
        </div>
    );
};

export default Navigation;