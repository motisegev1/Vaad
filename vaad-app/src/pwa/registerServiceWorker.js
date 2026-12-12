// Registers public/sw.js. Called once from src/index.js.
//
// Production only: in development a service worker serves stale cached bundles, which hides code
// changes and makes the dev server's hot reload fall into an endless full-page reload loop. So in
// development it is never registered, and one that an earlier run installed is removed.
export function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;

  if (process.env.NODE_ENV !== 'production') {
    removeDevServiceWorker();
    return;
  }

  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register(`${process.env.PUBLIC_URL}/sw.js`)
      .then((registration) => {
        registration.addEventListener('updatefound', () => {
          const newWorker = registration.installing;
          if (!newWorker) return;
          newWorker.addEventListener('statechange', () => {
            // A new version is ready while an older one controls the page (PWAStatus listens to this).
            if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
              window.dispatchEvent(new CustomEvent('swUpdateAvailable', { detail: { registration } }));
            }
          });
        });
      })
      .catch(() => {
        // The app works without a service worker; it just isn't available offline.
      });
  });
}

function removeDevServiceWorker() {
  navigator.serviceWorker.getRegistrations().then(async (registrations) => {
    if (window.caches) {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k.startsWith('vaad-') || k.startsWith('bildi-')).map((k) => caches.delete(k)));
    }
    if (registrations.length === 0) return;
    await Promise.all(registrations.map((r) => r.unregister()));
    // Reload once so the page is no longer controlled by the old worker
    if (!sessionStorage.getItem('devSwCleared')) {
      sessionStorage.setItem('devSwCleared', '1');
      window.location.reload();
    }
  });
}
