import { getSessionDebugBuffer } from '../sessionDebug';

import { withMonitoring } from './monitoring';

export type AuthStage =
  | 'api-401-unexpected'
  | 'partial-logout'
  | 'partial-logout-check-failed'
  | 'redirect-loop'
  | 'session-teardown'
  | 'login-flow';

interface AuthIssueOptions {
  stage: AuthStage;
  cause: unknown;
  extras?: Record<string, unknown>;
  /**
   * Extra tags. Use for the low-cardinality dimensions worth slicing an issue
   * by in GlitchTip — anything else belongs in `extras`.
   */
  tags?: Record<string, string>;
  /**
   * Severity. Defaults to `error`. Pass `warning` for the expected-but-still-
   * worth-recording cases (an ordinary session expiry is not an incident) so
   * the genuine anomalies stay visible above them.
   */
  level?: 'warning' | 'error';
  /**
   * Appended to the default `['auth', stage, errorName]` fingerprint. Keeps
   * causally different events in separate issues instead of one 27-event pile.
   */
  fingerprintExtra?: string[];
}

// Same benign-suppression list as the backend helper, kept in sync because
// the frontend sees the same noise classes (logged-out 401s, expired
// JWTs from background pollers, client-aborted requests during navigation).
const BENIGN_ERROR_NAMES = new Set(['AbortError', 'TokenExpiredError', 'JWTExpired']);

const BENIGN_MESSAGE_PATTERNS: RegExp[] = [
  /please_restart_the_process/i,
  /login code is invalid or expired/i,
  /the user aborted a request/i,
];

function isBenignAuthError(cause: unknown): boolean {
  if (cause == null || typeof cause !== 'object') return false;
  const c = cause as { code?: string; name?: string; message?: string };
  if (c.name != null && BENIGN_ERROR_NAMES.has(c.name)) return true;
  if (c.code === 'ERR_CANCELED' || c.code === 'ECONNABORTED') return true;
  if (c.message != null && BENIGN_MESSAGE_PATTERNS.some((re) => re.test(c.message!))) return true;
  return false;
}

function errorName(cause: unknown): string {
  if (cause instanceof Error) return cause.name || 'Error';
  if (cause != null && typeof cause === 'object') {
    const c = cause as { name?: string; code?: string };
    return c.name ?? c.code ?? 'unknown';
  }
  return 'unknown';
}

function errorMessage(cause: unknown): string {
  if (cause instanceof Error) return cause.message;
  if (typeof cause === 'string') return cause;
  if (cause != null && typeof cause === 'object') {
    const c = cause as { message?: string };
    if (typeof c.message === 'string') return c.message;
  }
  return 'unknown error';
}

/**
 * Send a frontend auth failure to Sentry/GlitchTip with stage tag + symptom
 * fingerprint, mirror to `console.warn` so the local dev console still shows
 * it. Suppresses benign noise (client aborts, expired tokens, OAuth replays)
 * via {@link isBenignAuthError}.
 *
 * Mirror of `apps/api/utils/observability/captureAuthIssue.ts` — keep
 * stage names and benign-filter rules in sync so a single GlitchTip query
 * across `auth.stage` works for both transports.
 */
export function captureAuthIssue(opts: AuthIssueOptions): void {
  if (isBenignAuthError(opts.cause)) return;

  const name = errorName(opts.cause);

  // Read now: the SDK may still be loading, and the page may have moved on by then.
  const { href, pathname } = window.location;
  // The full session-debug timeline, so one incident report carries its whole
  // lead-up (probe verdicts, 401s per stack, cache mutations).
  const sessionDebugBuffer = [...getSessionDebugBuffer()];

  withMonitoring(({ withScope, captureException }) =>
    withScope((scope) => {
      scope.setTag('auth.stage', opts.stage);
      scope.setTag('auth.transport', 'web');
      if (opts.tags) {
        for (const [key, value] of Object.entries(opts.tags)) scope.setTag(key, value);
      }
      scope.setLevel(opts.level ?? 'error');
      scope.setFingerprint(['auth', opts.stage, name, ...(opts.fingerprintExtra ?? [])]);
      if (opts.extras) scope.setExtras(opts.extras);
      scope.setExtra('href', href);
      scope.setExtra('pathname', pathname);
      scope.setExtra('sessionDebugBuffer', sessionDebugBuffer);
      captureException(opts.cause);
    })
  );

  console.warn(`[auth/${opts.stage}] ${errorMessage(opts.cause)}`, opts.extras ?? '');
}
