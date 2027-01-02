import { registerDesktopSaver } from '@gruenerator/shared';
import * as Sentry from '@sentry/react';
import React, { useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import {
  createRoutesFromChildren,
  matchRoutes,
  useLocation,
  useNavigationType,
} from 'react-router-dom';

import './assets/styles/index.css';
import './assets/styles/products/greendesk.css';
import App from './App';
import { installBrandFonts } from './assets/styles/common/brandFonts';
import { trackFocusModality } from './components/utils/focusModality';
import { IS_GRUENERATOR } from './config/product';
import { DesktopRenderSignal } from './features/desktop/components/DesktopRenderSignal';
import { FrontendReadySignal } from './features/desktop/components/FrontendReadySignal';
import { redactConfirmToken } from './features/mail-inbox/redactConfirmToken';
import { reportKilledTab } from './lib/observability/reportKilledTab';
import { installDesktopApiRequests } from './utils/desktopApiRequests';
import { isDesktopApp } from './utils/platform';
import { registerServiceWorker } from './utils/registerServiceWorker';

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
// in Sentry's ignoreErrors below) while the reload proceeds regardless.
window.addEventListener('vite:preloadError', () => {
  const reloadedFor = sessionStorage.getItem('vite:preloadError:reloaded');
  if (reloadedFor === window.location.href) return;
  sessionStorage.setItem('vite:preloadError:reloaded', window.location.href);
  window.location.reload();
});

// Initialize error monitoring (GlitchTip via Sentry SDK)
const sentryDsn = import.meta.env.VITE_SENTRY_DSN as string | undefined;
if (sentryDsn) {
  Sentry.init({
    dsn: sentryDsn,
    environment: import.meta.env.MODE as string,
    enabled: import.meta.env.PROD,
    // Route-template names (/notebook/:slug) instead of raw URLs carrying resource names.
    integrations: [
      Sentry.reactRouterV7BrowserTracingIntegration({
        useEffect,
        useLocation,
        useNavigationType,
        createRoutesFromChildren,
        matchRoutes,
      }),
    ],
    tracesSampleRate: 0.1,
    // The Mail-Eingang confirm token is in addresses, which events and their breadcrumbs carry.
    beforeSend: redactConfirmToken,
    beforeSendTransaction: redactConfirmToken,
    // GlitchTip ingests transactions but drops the streamed `span` envelope
    // items that are the v11 default, so tracing would silently go dark.
    traceLifecycle: 'static',
    // v11 collects user info (incl. IP), cookies and bodies unless told
    // otherwise. Pin the v10 default (the old `sendDefaultPii: false`).
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: {
        request: { deny: ['forwarded', '-ip', 'remote-', 'via', '-user'] },
        response: { deny: ['forwarded', '-ip', 'remote-', 'via', '-user'] },
      },
      httpBodies: [],
      urlQueryParams: { deny: ['forwarded', '-ip', 'remote-', 'via', '-user'] },
      genAI: { inputs: false, outputs: false },
      databaseQueryData: false,
      queues: false,
      graphQL: { document: false, variables: false },
    },
    ignoreErrors: [
      'ResizeObserver loop limit exceeded',
      'ResizeObserver loop completed with undelivered notifications',
      'NetworkError',
      'Failed to fetch',
      'Load failed', // Safari equivalent of "Failed to fetch"
      'network error', // Chrome streaming-body drop (mid-SSE TCP close)
      'Error in input stream', // Firefox streaming-body drop (mid-SSE TCP close)
      /Loading chunk [\d]+ failed/,
      'Importing a module script failed',
      'Failed to fetch dynamically imported module',
      'error loading dynamically imported module',
      // React.lazy rendering `payload._result.default` after a __vitePreload race
      // (reload interrupting an in-flight chunk fetch) resolved it to `undefined`
      // instead of rejecting. Self-heals via ErrorBoundary.isChunkLoadError's
      // auto-reload; kept here as a backstop in case it still reaches Sentry.
      /can't access property "default", .+\._result is undefined/,
      "Cannot read properties of undefined (reading 'default')",
      "Can't find variable: EmptyRanges", // Safari ES2022 class field TDZ bug (fixed by safari15 build target)
      'Thread not found', // @assistant-ui race condition on thread delete/switch — handled gracefully
      /feature named `.+` was not found/, // DuckDuckGo browser internal privacy feature errors
      'invalid origin', // DuckDuckGo iOS WKWebView internal error
      'Invalid call to runtime.sendMessage', // DuckDuckGo iOS content-script messaging — no extension tab in WKWebView
      // WebKit's WKUserContentController rejects a pending
      // `webkit.messageHandlers.*` reply with this when the web view is deallocated
      // first (tab discarded / app backgrounded). The bridge belongs to the iOS
      // browser's own injected scripts — our only native bridge is
      // `ReactNativeWebView.postMessage`, which is fire-and-forget and has no reply
      // to reject. Arrives with no stack and nothing to act on.
      'The WKWebView was deallocated before the message was delivered',
      'Unable to preload CSS', // stale deploy; recovered via vite:preloadError reload above
      // Microsoft's link scanner (Outlook SafeLinks / Defender, CefSharp on Azure)
      // rejects a promise with this plain string when its own bridge loses an
      // object while crawling a shared link. Not ours: we have no CefSharp bridge.
      /Object Not Found Matching Id:\d+, MethodName:\w+, ParamCount:\d+/,
    ],
    denyUrls: [
      /^webkit-masked-url:\/\//, // Safari masks browser-extension frames behind this scheme
      /^(safari|safari-web|chrome|moz)-extension:\/\//,
    ],
  });
} else {
  console.info('Error tracking DSN not configured. Error tracking disabled.');
}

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
void whenAppCssReady().then(() =>
  root.render(
    // <React.StrictMode>
    <>
      <Sentry.ErrorBoundary
        fallback={({ error }) => (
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
      </Sentry.ErrorBoundary>
      <DesktopRenderSignal />
    </>
    // </React.StrictMode>
  )
);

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
