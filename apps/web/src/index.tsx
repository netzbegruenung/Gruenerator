import { registerDesktopSaver } from '@gruenerator/shared';
import { createRoot } from 'react-dom/client';

import './assets/styles/index.css';
import './assets/styles/products/greendesk.css';
import App from './App';
import { installBrandFonts } from './assets/styles/common/brandFonts';
import { trackFocusModality } from './components/utils/focusModality';
import { IS_GRUENERATOR } from './config/product';
import { DesktopRenderSignal } from './features/desktop/components/DesktopRenderSignal';
import { FrontendReadySignal } from './features/desktop/components/FrontendReadySignal';
import { loadMonitoringLater, watchEarlyErrors } from './lib/observability/monitoring';
import { reportKilledTab } from './lib/observability/reportKilledTab';
import { RootErrorBoundary } from './lib/observability/RootErrorBoundary';
import { installDesktopApiRequests } from './utils/desktopApiRequests';
import { isDesktopApp } from './utils/platform';
import { registerServiceWorker } from './utils/registerServiceWorker';

// First, so nothing below can fail unseen. The SDK itself loads after the first render.
watchEarlyErrors();

// Before React renders: the composer autofocuses itself, so the attribute has
// to be on <html> ahead of the first paint.
trackFocusModality();

// The party's house fonts are the Grünerator's alone.
if (IS_GRUENERATOR) installBrandFonts();
installDesktopApiRequests();

// The canvas editor's host data (stickers, emoji, logos, brand packs) is
// registered by features/image-studio/canvasHost.ts, which every canvas entry
// point imports first. Not here: it kept ~100 KB in the entry (#5891).

// Tauri's webview ignores `<a download>`; route every shared export through the
// native save dialog. Lazy, so the plugins never reach the web bundle's hot path.
if (isDesktopApp()) {
  registerDesktopSaver((blob, filename) =>
    import('./utils/desktopSave').then((m) => m.saveBlobToDisk(blob, filename))
  );
}

// Stale deploy: cached HTML/chunks reference hashed assets that no longer exist.
// Reload once per URL to pick up the new build; a second failure surfaces normally.
// Deliberately do NOT call event.preventDefault(): Vite's __vitePreload helper
// resolves the underlying import() with `undefined` (instead of rethrowing) when
// the default is prevented, which React.lazy then renders as `payload._result.default`
// on `undefined` — "can't access property 'default', e._result is undefined" — before
// this reload() below has taken effect. Letting it rethrow keeps the lazy promise
// rejected with a normal "Failed to fetch dynamically imported module" error (already
// in monitoringClient's ignoreErrors) while the reload proceeds regardless.
window.addEventListener('vite:preloadError', () => {
  const reloadedFor = sessionStorage.getItem('vite:preloadError:reloaded');
  if (reloadedFor === window.location.href) return;
  sessionStorage.setItem('vite:preloadError:reloaded', window.location.href);
  window.location.reload();
});

reportKilledTab();

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Root element not found');
}

// The production build loads the global stylesheet without blocking the first
// paint (nonBlockingEntryCssPlugin in vite.config.ts), so the inline app shell
// shows immediately. React must still not paint before it is applied.
function whenAppCssReady(): Promise<void> {
  const links = Array.from(document.querySelectorAll<HTMLLinkElement>('link[data-app-css]'));
  return Promise.all(
    links.map((link) => {
      const apply = () => {
        link.media = 'all';
      };
      if (link.media === 'all') return Promise.resolve();
      if (link.sheet) {
        apply();
        return Promise.resolve();
      }
      return new Promise<void>((resolve) => {
        const done = () => {
          apply();
          resolve();
        };
        // On error React still renders, unstyled, rather than never.
        link.addEventListener('load', done, { once: true });
        link.addEventListener('error', done, { once: true });
      });
    })
  ).then(() => undefined);
}

const root = createRoot(rootElement);
void whenAppCssReady().then(() => {
  root.render(
    // <React.StrictMode>
    <>
      <RootErrorBoundary
        fallback={(error) => (
          <div style={{ padding: '2rem', fontFamily: 'system-ui, sans-serif' }}>
            <h1>Etwas ist schiefgelaufen</h1>
            <p>Bitte lade die Seite neu. Wenn der Fehler bleibt, kontaktiere den Support.</p>
            <pre style={{ whiteSpace: 'pre-wrap', color: '#888', marginTop: '1rem' }}>
              {error instanceof Error ? error.message : String(error)}
            </pre>
          </div>
        )}
      >
        <App />
        <FrontendReadySignal />
      </RootErrorBoundary>
      <DesktopRenderSignal />
    </>
    // </React.StrictMode>
  );
  loadMonitoringLater();
});

// Core Web Vitals as Umami events, only with analytics consent (the same key
// the Umami loader in index.html reads). Lazy so it stays out of the entry.
let analyticsConsent = false;
try {
  analyticsConsent = localStorage.getItem('analyticsConsent') === 'true';
} catch {
  // storage blocked: no consent, nothing to report
}
if (analyticsConsent && import.meta.env.PROD) {
  void import('./utils/reportWebVitals').then((m) => m.reportWebVitals());
}

// Register Service Worker for illustration caching (production only)
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  registerServiceWorker().catch((err) => {
    console.error('[App] Service Worker registration failed:', err);
  });
}
