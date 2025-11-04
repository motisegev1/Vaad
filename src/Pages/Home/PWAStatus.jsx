import React, { useState, useEffect } from 'react';
import { Wifi, WifiOff, Download, RefreshCw, Smartphone } from 'lucide-react';

const PWAStatus = () => {
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [isInstalled, setIsInstalled] = useState(false);
  const [swRegistration, setSwRegistration] = useState(null);

  useEffect(() => {
    // Check if app is running in standalone mode (installed)
    const checkIfInstalled = () => {
      const isStandalone = window.matchMedia('(display-mode: standalone)').matches || 
                          window.navigator.standalone ||
                          document.referrer.includes('android-app://');
      setIsInstalled(isStandalone);
    };

    // Handle online/offline status
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    // Listen for service worker update events
    const handleSwUpdate = (event) => {
      setSwRegistration(event.detail.registration);
      setUpdateAvailable(true);
    };

    // Handle service worker updates
    const handleServiceWorkerUpdate = () => {
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.getRegistration().then(registration => {
          if (registration) {
            setSwRegistration(registration);
            
            // Check for updates
            registration.addEventListener('updatefound', () => {
              const newWorker = registration.installing;
              if (newWorker) {
                newWorker.addEventListener('statechange', () => {
                  if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
                    setUpdateAvailable(true);
                  }
                });
              }
            });
          }
        });
      }
    };

    checkIfInstalled();
    handleServiceWorkerUpdate();

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('swUpdateAvailable', handleSwUpdate);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('swUpdateAvailable', handleSwUpdate);
    };
  }, []);

  const handleUpdate = async () => {
    if (swRegistration && swRegistration.waiting) {
      // Tell the waiting service worker to skip waiting
      swRegistration.waiting.postMessage({ type: 'SKIP_WAITING' });
      
      // Set update as processing
      setUpdateAvailable(false);
      
      // Reload the page after a short delay
      setTimeout(() => {
        window.location.reload();
      }, 1000);
    }
  };

  // Don't show anything if all conditions are normal
  if (isOnline && !updateAvailable && isInstalled) {
    return null;
  }

  return (
    <div className="pwa-status">
      {/* Offline Status */}
      {!isOnline && (
        <div className="pwa-status-item pwa-offline">
          <WifiOff size={16} />
          <span>אין חיבור לאינטרנט - פועל במצב לא מקוון</span>
        </div>
      )}

      {/* Update Available */}
      {updateAvailable && (
        <div className="pwa-status-item pwa-update">
          <RefreshCw size={16} />
          <span>גרסה חדשה זמינה</span>
          <button onClick={handleUpdate} className="pwa-update-button">
            עדכן עכשיו
          </button>
        </div>
      )}

    </div>
  );
};

export default PWAStatus;