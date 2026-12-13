import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import './index.css';

// Inside native Capacitor APK, assets are already bundled offline in assets/public/.
// Never register a PWA Service Worker in Capacitor WebView, and purge any legacy SW/caches
// left over from older versions so APK updates take effect immediately on first launch!
const isNativeCapacitor = Boolean(
  (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.()
);

if (isNativeCapacitor) {
  void (async () => {
    let hadLegacySw = false;
    try {
      if ('serviceWorker' in navigator) {
        if (navigator.serviceWorker.controller) {
          hadLegacySw = true;
        }
        const regs = await navigator.serviceWorker.getRegistrations();
        if (regs.length > 0) {
          hadLegacySw = true;
          await Promise.all(regs.map((r) => r.unregister().catch(() => false)));
        }
      }
      if ('caches' in window) {
        const keys = await window.caches.keys();
        if (keys.length > 0) {
          await Promise.all(keys.map((k) => window.caches.delete(k).catch(() => false)));
        }
      }
      if (hadLegacySw && !sessionStorage.getItem('kotobamm_sw_purged_reload')) {
        sessionStorage.setItem('kotobamm_sw_purged_reload', '1');
        window.location.reload();
      }
    } catch {
      // Non-fatal
    }
  })();
} else if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    const base = import.meta.env.BASE_URL || '/';
    void navigator.serviceWorker.register(`${base}sw.js`, { scope: base }).catch(() => {});
  });
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>
);
