/**
 * Service Worker Registration Utility
 *
 * Registers the illustration cache service worker and provides
 * utilities for controlling and monitoring the cache.
 */

/**
 * Register the illustration cache service worker
 * Only in production mode to avoid conflicts during development
 */
export async function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  // Only register in production and if Service Worker is supported
  if (import.meta.env.DEV || !('serviceWorker' in navigator)) {
    return null;
  }

  try {
    const registration = await navigator.serviceWorker.register('/sw-asset-cache.js', {
      scope: '/',
    });

    // This worker only caches static assets (illustrations, Pyodide, notebook
    // covers) — it never serves the app shell, so an update is invisible to the
    // user and needs neither a confirm() prompt nor a reload. The previous
    // controllerchange → window.location.reload() fired on the FIRST install
    // too (clients.claim() changes the controller), silently reloading the page
    // a few seconds after load for every visitor without a registration —
    // including every visit in browsers that evict service workers.
    registration.addEventListener('updatefound', () => {
      const newWorker = registration.installing;
      if (!newWorker) return;

      newWorker.addEventListener('statechange', () => {
        if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
          newWorker.postMessage({ type: 'SKIP_WAITING' });
        }
      });
    });

    return registration;
  } catch (error) {
    console.error('[SW] Service Worker registration failed:', error);
    return null;
  }
}
