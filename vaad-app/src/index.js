import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import App from './App';
// Imported early so the browser's one-time install event is captured before any button mounts
import './pwa/usePWAInstall';
import { registerServiceWorker } from './pwa/registerServiceWorker';
import reportWebVitals from './reportWebVitals';
import { debugStorage } from './utils/debugStorage';
import { testLoginStorage } from './utils/testLoginStorage';
import { setupPerfDebug } from './utils/perfDebug';

setupPerfDebug(); // before the first API call; prints only after vaadDebug.on() or ?debug=1

// Enable storage monitoring in development
if (process.env.NODE_ENV === 'development') {
  debugStorage.monitorStorageChanges();
  debugStorage.testTokenStorage();
}

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

registerServiceWorker();

reportWebVitals();