import type * as MonitoringClientModule from './monitoringClient';
import type { ErrorInfo } from 'react';

/**
 * The boot-side half of error monitoring. The Sentry SDK is about 45 KB of
 * compressed JavaScript, so it loads after the first render (#5891); until then
 * this module holds what would have been reported. Code on the boot path
 * reports through here and never imports `@sentry/react` itself.
 */
type MonitoringClient = typeof MonitoringClientModule;
type ExceptionContext = Parameters<MonitoringClient['captureException']>[1];
type MessageContext = Parameters<MonitoringClient['captureMessage']>[1];

const DSN = import.meta.env.VITE_SENTRY_DSN as string | undefined;
const ENABLED = Boolean(DSN) && import.meta.env.PROD;

let resolveClient: (client: MonitoringClient) => void;
/** Settles once the SDK is initialised; never where monitoring is off. */
export const monitoringReady = new Promise<MonitoringClient>((resolve) => {
  resolveClient = resolve;
});

const earlyErrors: ErrorEvent[] = [];
const earlyRejections: PromiseRejectionEvent[] = [];
const onEarlyError = (event: ErrorEvent) => {
  earlyErrors.push(event);
  void loadMonitoring();
};
const onEarlyRejection = (event: PromiseRejectionEvent) => {
  earlyRejections.push(event);
  void loadMonitoring();
};

const unhandled = (handler: 'onerror' | 'onunhandledrejection') => ({
  mechanism: { handled: false, type: `auto.browser.global_handlers.${handler}` },
});

let loading: Promise<void> | null = null;

/** Loads and initialises the SDK, then hands it the errors caught so far. */
export function loadMonitoring(): Promise<void> {
  if (!ENABLED || !DSN) return Promise.resolve();
  loading ??= import('./monitoringClient').then(
    (client) => {
      client.initMonitoring(DSN);
      window.removeEventListener('error', onEarlyError);
      window.removeEventListener('unhandledrejection', onEarlyRejection);
      // The SDK keeps its own replay functions to itself, so these go in as plain
      // exceptions with the marks its global handlers would have set.
      for (const e of earlyErrors.splice(0)) {
        client.captureException(e.error ?? e.message, unhandled('onerror'));
      }
      for (const e of earlyRejections.splice(0)) {
        client.captureException(e.reason, unhandled('onunhandledrejection'));
      }
      resolveClient(client);
    },
    () => {
      // Offline or blocked: the next report tries again.
      loading = null;
    }
  );
  return loading;
}

/** Call before anything can fail. */
export function watchEarlyErrors(): void {
  if (!ENABLED) {
    if (!DSN) console.info('Error tracking DSN not configured. Error tracking disabled.');
    return;
  }
  // The SDK raises this too; Chrome's default of 10 frames cuts React stacks short.
  Error.stackTraceLimit = 50;
  window.addEventListener('error', onEarlyError);
  window.addEventListener('unhandledrejection', onEarlyRejection);
}

/**
 * Call after the first render. The wait keeps the download off the line while the
 * first page still fetches its own chunks; the main thread is idle then, so
 * `requestIdleCallback` would fire right into it. A failure loads the SDK at once.
 */
export function loadMonitoringLater(): void {
  if (ENABLED) setTimeout(() => void loadMonitoring(), 3000);
}

/** Runs `report` with the SDK, loading it right away if it is not there yet. */
export function withMonitoring(report: (client: MonitoringClient) => void): void {
  if (!ENABLED) return;
  void loadMonitoring();
  void monitoringReady.then(report);
}

export function captureException(error: unknown, context?: ExceptionContext): void {
  withMonitoring((client) => client.captureException(error, context));
}

export function captureMessage(message: string, context?: MessageContext): void {
  withMonitoring((client) => client.captureMessage(message, context));
}

/** For error boundaries: links React's component stack to the error. */
export function captureReactError(error: unknown, info: ErrorInfo): void {
  withMonitoring((client) =>
    client.captureReactException(error, info, {
      mechanism: { handled: true, type: 'auto.function.react.error_boundary' },
    })
  );
}
