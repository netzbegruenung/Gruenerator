import {
  captureException,
  captureMessage,
  captureReactException,
  init,
  reactRouterV7BrowserTracingIntegration,
  withScope,
  withSentryReactRouterV7Routing,
} from '@sentry/react';
import { type ReactNode, useEffect } from 'react';
import {
  createRoutesFromChildren,
  matchRoutes,
  useLocation,
  useNavigationType,
} from 'react-router-dom';

import { redactConfirmToken } from '../../features/mail-inbox/redactConfirmToken';

// The lazily loaded half of error monitoring (GlitchTip via the Sentry SDK);
// only `monitoring.ts` imports it. Named imports, so the chunk carries just these.
export { captureException, captureMessage, captureReactException, withScope };

function NoRoutes(_props: { children?: ReactNode }) {
  return null;
}

/** Reports route-template names for the `<Route>` children it gets; see MonitoredRoutes. */
export const RouteNameReporter = withSentryReactRouterV7Routing(NoRoutes);

/** Production builds with a DSN only; `monitoring.ts` decides that. */
export function initMonitoring(dsn: string): void {
  init({
    dsn,
    environment: import.meta.env.MODE as string,
    // Route-template names (/notebook/:slug) instead of raw URLs carrying resource names.
    integrations: [
      reactRouterV7BrowserTracingIntegration({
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
}
