// sw.js - Fixed service worker with better error handling
const CACHE_NAME = 'vaad-app-v1';
const API_CACHE_NAME = 'vaad-api-v1';

// List of files to cache - verify these URLs exist
const STATIC_CACHE_URLS = [
  '/',
  // '/static/js/bundle.js',    // Comment out until verified
  // '/static/css/main.css',    // Comment out until verified
  // '/manifest.json'           // Comment out until verified
];

// Helper function to cache URLs individually with error handling
async function cacheUrlsSafely(cache, urls) {
  const results = await Promise.allSettled(
    urls.map(async url => {
      try {
        const response = await fetch(url);
        if (!response.ok) {
          throw new Error(`Failed to fetch ${url}: ${response.status} ${response.statusText}`);
        }
        await cache.put(url, response);
        console.log(`[SW] Successfully cached: ${url}`);
        return { url, success: true };
      } catch (error) {
        console.error(`[SW] Failed to cache ${url}:`, error.message);
        return { url, success: false, error: error.message };
      }
    })
  );
  
  const successful = results.filter(r => r.value?.success).length;
  const failed = results.filter(r => !r.value?.success).length;
  
  console.log(`[SW] Caching complete: ${successful} successful, ${failed} failed`);
  
  if (failed > 0) {
    console.warn('[SW] Some resources failed to cache, but continuing installation');
    results.forEach(result => {
      if (!result.value?.success) {
        console.warn(`[SW] Failed URL: ${result.value?.url} - ${result.value?.error}`);
      }
    });
  }
}

// Install event - cache static assets with error handling
self.addEventListener('install', event => {
  console.log('[SW] Installing...');
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => {
        console.log('[SW] Caching static assets');
        return cacheUrlsSafely(cache, STATIC_CACHE_URLS);
      })
      .then(() => {
        console.log('[SW] Installation complete');
        // Skip waiting to activate immediately
        return self.skipWaiting();
      })
      .catch(error => {
        console.error('[SW] Installation failed:', error);
        // Don't prevent installation even if caching fails
      })
  );
});

// Activate event - clean up old caches
self.addEventListener('activate', event => {
  console.log('[SW] Activating...');
  event.waitUntil(
    caches.keys()
      .then(cacheNames => {
        return Promise.all(
          cacheNames.map(cacheName => {
            if (cacheName !== CACHE_NAME && cacheName !== API_CACHE_NAME) {
              console.log('[SW] Deleting old cache:', cacheName);
              return caches.delete(cacheName);
            }
          })
        );
      })
      .then(() => {
        console.log('[SW] Activation complete');
        // Take control of all clients immediately
        return self.clients.claim();
      })
  );
});

// Fetch event - handle requests
self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);

  // Skip non-GET requests
  if (request.method !== 'GET') {
    return;
  }

  // Skip Chrome extensions and other non-http(s) protocols
  if (!url.protocol.startsWith('http')) {
    return;
  }

  // Handle API requests
  if (url.pathname.startsWith('/api/')) {
    event.respondWith(handleApiRequest(request));
    return;
  }

  // Handle navigation requests (SPA routes)
  if (request.mode === 'navigate') {
    event.respondWith(handleNavigationRequest(request));
    return;
  }

  // Handle static assets
  event.respondWith(handleStaticRequest(request));
});

// Handle API requests - network first with cache fallback
async function handleApiRequest(request) {
  try {
    // Always try network first for API requests
    const response = await fetch(request);
    
    // Cache successful responses
    if (response.ok) {
      const cache = await caches.open(API_CACHE_NAME);
      cache.put(request, response.clone());
    }
    
    return response;
  } catch (error) {
    console.log('[SW] API network failed, trying cache:', request.url);
    
    // Try cache as fallback
    const cachedResponse = await caches.match(request);
    if (cachedResponse) {
      return cachedResponse;
    }
    
    // Return error response
    return new Response(
      JSON.stringify({ 
        error: 'Network error', 
        message: 'Unable to connect to server' 
      }), 
      {
        status: 503,
        statusText: 'Service Unavailable',
        headers: { 'Content-Type': 'application/json' }
      }
    );
  }
}

// Handle navigation requests - ALWAYS return index.html for SPA routing
async function handleNavigationRequest(request) {
  try {
    console.log('[SW] Handling navigation request:', request.url);
    
    // For SPA, always try to serve index.html from network first
    const networkResponse = await fetch('/');
    
    if (networkResponse.ok) {
      // Cache the fresh index.html
      const cache = await caches.open(CACHE_NAME);
      cache.put('/', networkResponse.clone());
      return networkResponse;
    }
    
    throw new Error('Network failed');
  } catch (error) {
    console.log('[SW] Navigation network failed, trying cached index.html');
    
    // Fallback to cached index.html
    const cachedResponse = await caches.match('/');
    if (cachedResponse) {
      return cachedResponse;
    }
    
    // Last resort - return a basic HTML page
    return new Response(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>App Offline</title>
          <meta charset="utf-8">
          <meta name="viewport" content="width=device-width, initial-scale=1">
          <style>
            body { 
              font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif;
              margin: 0; 
              padding: 50px 20px; 
              text-align: center; 
              background: #f5f5f5; 
            }
            .container { 
              max-width: 400px; 
              margin: 0 auto; 
              background: white; 
              padding: 40px; 
              border-radius: 8px; 
              box-shadow: 0 2px 10px rgba(0,0,0,0.1); 
            }
            button { 
              background: #007bff; 
              color: white; 
              border: none; 
              padding: 12px 24px; 
              border-radius: 4px; 
              cursor: pointer; 
              font-size: 16px; 
              margin-top: 20px; 
            }
            button:hover { background: #0056b3; }
          </style>
        </head>
        <body>
          <div class="container">
            <h1>App is Offline</h1>
            <p>Please check your connection and try again.</p>
            <button onclick="window.location.reload()">Retry</button>
          </div>
        </body>
      </html>
    `, {
      headers: { 'Content-Type': 'text/html' }
    });
  }
}

// Handle static assets - cache first with network fallback
async function handleStaticRequest(request) {
  try {
    // Try cache first for static assets
    const cachedResponse = await caches.match(request);
    if (cachedResponse) {
      return cachedResponse;
    }

    // Try network
    const networkResponse = await fetch(request);
    
    // Cache successful responses
    if (networkResponse.ok) {
      const cache = await caches.open(CACHE_NAME);
      cache.put(request, networkResponse.clone());
    }
    
    return networkResponse;
  } catch (error) {
    console.error('[SW] Static asset failed:', request.url);
    
    // Return a generic error response
    return new Response('Resource not available offline', { 
      status: 503, 
      statusText: 'Service Unavailable' 
    });
  }
}

// Listen for skip waiting message
self.addEventListener('message', event => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

// Debug function to check which URLs are causing issues
self.addEventListener('message', event => {
  if (event.data && event.data.type === 'CHECK_CACHE_URLS') {
    checkCacheUrls().then(results => {
      self.clients.matchAll().then(clients => {
        clients.forEach(client => {
          client.postMessage({
            type: 'CACHE_URL_RESULTS',
            results: results
          });
        });
      });
    });
  }
});

async function checkCacheUrls() {
  const results = [];
  
  for (const url of STATIC_CACHE_URLS) {
    try {
      const response = await fetch(url);
      results.push({
        url: url,
        status: response.status,
        ok: response.ok,
        statusText: response.statusText
      });
    } catch (error) {
      results.push({
        url: url,
        status: 'FETCH_ERROR',
        ok: false,
        error: error.message
      });
    }
  }
  
  return results;
}