// src/components/SubscriptionAlert/SubscriptionAlert.jsx
import React, { useState } from 'react';
import { AlertTriangle, Clock, CreditCard, X, RefreshCw } from 'lucide-react';
import { useSubscription } from '../../hooks/useSubscription';
import styles from './SubscriptionAlert.module.css';
import Spinner from '../../components/ui/Spinner';

/**
 * SubscriptionAlert Component
 * Displays subscription status alerts and trial warnings
 * @param {Object} props - Component props
 * @param {string} props.variant - Display variant: 'banner', 'card', 'inline'
 * @param {boolean} props.showActions - Whether to show action buttons
 * @param {boolean} props.dismissible - Whether the alert can be dismissed
 * @param {Function} props.onDismiss - Callback when alert is dismissed
 * @param {boolean} props.autoRefresh - Enable automatic subscription checks
 * @returns {JSX.Element} SubscriptionAlert component
 */
export const SubscriptionAlert = ({
    variant = 'card',
    showActions = true,
    dismissible = false,
    onDismiss,
    autoRefresh = false
}) => {
    const [isDismissed, setIsDismissed] = useState(false);
    
    const {
        subscriptionData,
        isLoading,
        error,
        getSubscriptionStatus,
        needsAttention,
        checkSubscription,
        redirectToPayment,
        clearError
    } = useSubscription({
        autoCheck: true,
        checkInterval: autoRefresh ? 30 : 0, // Check every 30 minutes if autoRefresh enabled
        redirectOnExpiry: false
    });

    const handleDismiss = () => {
        setIsDismissed(true);
        if (onDismiss) {
            onDismiss();
        }
    };

    const handleRefresh = async () => {
        try {
            await checkSubscription();
            clearError();
        } catch (err) {
        }
    };

    const handleGoToPayment = () => {
        const status = getSubscriptionStatus();
        if (status) {
            const reason = status.status === 'expired' ? 'trial_expired' : 'trial_ending';
            redirectToPayment(reason);
        }
    };

    // Don't render if dismissed or no subscription data that needs attention
    if (isDismissed || !needsAttention()) {
        return null;
    }

    const status = getSubscriptionStatus();
    if (!status) return null;

    const getIcon = () => {
        switch (status.status) {
            case 'expired':
                return <CreditCard size={20} className={styles.icon} />;
            case 'critical':
                return <AlertTriangle size={20} className={styles.icon} />;
            case 'warning':
                return <Clock size={20} className={styles.icon} />;
            default:
                return <Clock size={20} className={styles.icon} />;
        }
    };

    const getActionText = () => {
        switch (status.status) {
            case 'expired':
                return 'בחר תוכנית תשלום';
            case 'critical':
                return 'הרחב עכשיו';
            case 'warning':
                return 'הרחב תוכנית';
            default:
                return 'צפה בתוכניות';
        }
    };

    const containerClass = `${styles.alert} ${styles[variant]} ${styles[status.severity]}`;

    return (
        <div className={containerClass}>
            {/* Alert Content */}
            <div className={styles.content}>
                <div className={styles.iconContainer}>
                    {getIcon()}
                </div>
                
                <div className={styles.messageContainer}>
                    <div className={styles.message}>
                        {status.message}
                    </div>
                    
                    {subscriptionData && (
                        <div className={styles.details}>
                            תאריך סיום: {new Date(subscriptionData.trialEndDate).toLocaleDateString('he-IL')}
                        </div>
                    )}
                    
                    {error && (
                        <div className={styles.error}>
                            שגיאה: {error}
                        </div>
                    )}

                    {/* Loading indicator when there is no refresh button to show it */}
                    {isLoading && !showActions && variant !== 'banner' && (
                        <div className="flex items-center gap-2" role="status">
                            <Spinner size="sm" decorative />
                            <span>בודק סטטוס מנוי...</span>
                        </div>
                    )}
                </div>

                {/* Actions */}
                {showActions && (
                    <div className={styles.actions}>
                        <button
                            onClick={handleGoToPayment}
                            className={`${styles.actionButton} ${styles.primary}`}
                            disabled={isLoading}
                        >
                            {getActionText()}
                        </button>
                        
                        <button
                            onClick={handleRefresh}
                            className={`${styles.actionButton} ${styles.secondary}`}
                            disabled={isLoading}
                            aria-busy={isLoading || undefined}
                            title="רענן סטטוס מנוי"
                        >
                            {isLoading ? <Spinner size="sm" decorative /> : <RefreshCw size={16} />}
                        </button>
                    </div>
                )}

                {/* Dismiss Button */}
                {dismissible && (
                    <button
                        onClick={handleDismiss}
                        className={styles.dismissButton}
                        title="סגור התראה"
                    >
                        <X size={16} />
                    </button>
                )}
            </div>
        </div>
    );
};

/**
 * SubscriptionBanner Component
 * Fixed banner variant for top-of-page alerts
 */
export const SubscriptionBanner = ({ onDismiss, autoRefresh = true }) => {
    return (
        <SubscriptionAlert
            variant="banner"
            showActions={true}
            dismissible={true}
            onDismiss={onDismiss}
            autoRefresh={autoRefresh}
        />
    );
};

/**
 * SubscriptionCard Component
 * Card variant for dashboard or sidebar
 */
export const SubscriptionCard = ({ showActions = true }) => {
    return (
        <SubscriptionAlert
            variant="card"
            showActions={showActions}
            dismissible={false}
            autoRefresh={false}
        />
    );
};

/**
 * SubscriptionInline Component
 * Inline variant for within forms or content
 */
export const SubscriptionInline = ({ onDismiss }) => {
    return (
        <SubscriptionAlert
            variant="inline"
            showActions={false}
            dismissible={!!onDismiss}
            onDismiss={onDismiss}
            autoRefresh={false}
        />
    );
};

export default SubscriptionAlert;