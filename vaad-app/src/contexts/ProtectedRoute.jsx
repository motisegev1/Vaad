// components/ProtectedRoute.jsx - Route protection with role-based access
import React from 'react';
import { useAuth } from '../contexts/AuthContext';
import Spinner from '../components/ui/Spinner';

const ProtectedRoute = ({ 
    children, 
    requiredRole = null, 
    requiredPermission = false,
    requiredBuildingId = null,
    fallback = null 
}) => {
    const { 
        isAuthenticated, 
        isLoading, 
        hasRole, 
        hasPermission, 
        hasAccessToBuilding,
        user 
    } = useAuth();

    // Show loading spinner while checking authentication
    if (isLoading) {
        return (
            <div dir="rtl" className="min-h-screen w-full flex items-center justify-center bg-light-background dark:bg-dark-background">
                <Spinner />
            </div>
        );
    }

    // Check if user is authenticated
    if (!isAuthenticated) {
        return fallback || (
            <div className="access-denied">
                <h2>נדרשת התחברות</h2>
                <p>אנא התחבר למערכת כדי לגשת לדף זה.</p>
                <button onClick={() => window.location.href = '/login'}>
                    התחבר
                </button>
            </div>
        );
    }

    // Check role-based access
    if (requiredRole && !hasRole(requiredRole)) {
        return fallback || (
            <div className="access-denied">
                <h2>אין הרשאה</h2>
                <p>אין לך הרשאה לגשת לדף זה. נדרש תפקיד: {requiredRole}</p>
            </div>
        );
    }

    // Check permission-based access (manager or vaad)
    if (requiredPermission && !hasPermission()) {
        return fallback || (
            <div className="access-denied">
                <h2>אין הרשאה</h2>
                <p>אין לך הרשאה לגשת לדף זה. נדרשות הרשאות מנהל או ועד.</p>
            </div>
        );
    }

    // Check building-specific access
    if (requiredBuildingId && !hasAccessToBuilding(requiredBuildingId)) {
        return fallback || (
            <div className="access-denied">
                <h2>אין גישה לבניין</h2>
                <p>אין לך גישה לבניין זה.</p>
            </div>
        );
    }

    // All checks passed, render children
    return children;
};

// Higher-order component for role protection
export const withRoleProtection = (requiredRole) => (WrappedComponent) => {
    return function RoleProtectedComponent(props) {
        return (
            <ProtectedRoute requiredRole={requiredRole}>
                <WrappedComponent {...props} />
            </ProtectedRoute>
        );
    };
};

// Higher-order component for permission protection
export const withPermissionProtection = (WrappedComponent) => {
    return function PermissionProtectedComponent(props) {
        return (
            <ProtectedRoute requiredPermission={true}>
                <WrappedComponent {...props} />
            </ProtectedRoute>
        );
    };
};

// Higher-order component for building-specific protection
export const withBuildingProtection = (buildingId) => (WrappedComponent) => {
    return function BuildingProtectedComponent(props) {
        return (
            <ProtectedRoute requiredBuildingId={buildingId}>
                <WrappedComponent {...props} />
            </ProtectedRoute>
        );
    };
};

// Conditional rendering component based on permissions
export const RoleBasedComponent = ({ 
    role, 
    permission, 
    buildingId, 
    children, 
    fallback = null 
}) => {
    const { hasRole, hasPermission, hasAccessToBuilding } = useAuth();

    let hasAccess = true;

    if (role && !hasRole(role)) {
        hasAccess = false;
    }

    if (permission && !hasPermission()) {
        hasAccess = false;
    }

    if (buildingId && !hasAccessToBuilding(buildingId)) {
        hasAccess = false;
    }

    if (!hasAccess) {
        return fallback;
    }

    return children;
};

// Usage examples:

// Basic authentication check
export const AuthenticatedRoute = ({ children }) => (
    <ProtectedRoute>
        {children}
    </ProtectedRoute>
);

// Manager only route
export const ManagerOnlyRoute = ({ children }) => (
    <ProtectedRoute requiredRole="manager">
        {children}
    </ProtectedRoute>
);

// Vaad only route
export const VaadOnlyRoute = ({ children }) => (
    <ProtectedRoute requiredRole="vaad">
        {children}
    </ProtectedRoute>
);

// Manager or Vaad route
export const AdminRoute = ({ children }) => (
    <ProtectedRoute requiredPermission={true}>
        {children}
    </ProtectedRoute>
);

export default ProtectedRoute;

/* 
Usage Examples:

1. Basic protection:
<ProtectedRoute>
    <Dashboard />
</ProtectedRoute>

2. Role-based protection:
<ProtectedRoute requiredRole="manager">
    <UserManagement />
</ProtectedRoute>

3. Permission-based protection:
<ProtectedRoute requiredPermission={true}>
    <AdminPanel />
</ProtectedRoute>

4. Building-specific protection:
<ProtectedRoute requiredBuildingId={buildingId}>
    <BuildingDashboard />
</ProtectedRoute>

5. Conditional rendering:
<RoleBasedComponent role="manager">
    <button>Delete User</button>
</RoleBasedComponent>

6. HOC usage:
const ProtectedUserManagement = withRoleProtection('manager')(UserManagement);

7. Multiple conditions:
<ProtectedRoute 
    requiredRole="manager" 
    requiredBuildingId={buildingId}
    fallback={<div>Custom access denied message</div>}
>
    <Component />
</ProtectedRoute>
*/