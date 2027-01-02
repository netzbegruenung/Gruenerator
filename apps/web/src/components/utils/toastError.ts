import { ApiError, isServerRestarting } from '@gruenerator/shared/api';
import { toast } from '@gruenerator/ui';

import { captureException } from '../../lib/observability/monitoring';

import {
  defaultErrorMessage,
  getErrorMessage,
  mutationFallbackErrorMessage,
} from './errorMessages';

import type { AxiosError } from 'axios';

/**
 * Stable toast IDs for dedup — 12 parallel failed requests collapse into 1 toast.
 */
const TOAST_IDS = {
  rateLimited: 'api-error-429',
  network: 'api-error-network',
  serverError: 'api-error-5xx',
  authUnavailable: 'api-error-auth-unavailable',
  vectorStoreUnavailable: 'api-error-vector-store-unavailable',
  generic: 'api-error-generic',
} as const;

/**
 * Errors reach this layer in two shapes: raw AxiosErrors (status under
 * `response.status`) and ApiErrors thrown by `handleApiError` in apiClient.ts
 * (plain Errors carrying `.status`, `.errorId` and the original AxiosError
 * under `.originalError`). Both must resolve, or the 401/404 skip and the
 * status-based messages silently fall back to the generic toast.
 */
interface ApiErrorLike {
  status?: number;
  errorId?: string;
  message?: string;
  response?: AxiosError['response'];
  originalError?: AxiosError;
}

interface ApiErrorBody {
  error?: string;
  message?: string;
  errorId?: string;
}

function resolveStatus(error: unknown): number | undefined {
  const e = error as ApiErrorLike | undefined;
  return e?.response?.status ?? e?.status ?? e?.originalError?.response?.status;
}

function resolveBody(error: unknown): ApiErrorBody | null {
  const e = error as ApiErrorLike | undefined;
  const data = e?.response?.data ?? e?.originalError?.response?.data;
  return typeof data === 'object' && data !== null ? (data as ApiErrorBody) : null;
}

function readRetryAfterSeconds(error: unknown): number | null {
  const e = error as ApiErrorLike | undefined;
  const headers = e?.response?.headers ?? e?.originalError?.response?.headers;
  if (!headers) return null;
  const raw: unknown = headers['retry-after'] ?? headers['Retry-After'];
  if (!raw) return null;
  const asNumber = Number(raw);
  if (Number.isFinite(asNumber) && asNumber > 0) return Math.ceil(asNumber);
  const asDate = Date.parse(String(raw));
  if (Number.isFinite(asDate)) {
    const seconds = Math.ceil((asDate - Date.now()) / 1000);
    return seconds > 0 ? seconds : null;
  }
  return null;
}

function pickToastId(status: number | undefined): string {
  if (status === 429) return TOAST_IDS.rateLimited;
  if (status === undefined) return TOAST_IDS.network;
  if (status >= 500) return TOAST_IDS.serverError;
  return TOAST_IDS.generic;
}

interface ToastApiErrorOptions {
  /**
   * 'query' (default) covers reads, including silent background refetches —
   * an unclassified failure there is skipped (see below). 'mutation' covers
   * user-initiated writes, which must always give feedback on failure.
   */
  source?: 'query' | 'mutation';
}

/**
 * Cooldown between Sentry reports for the *same* unclassified error signature
 * — polling queries (`useNotifications` @ 60s, `useMonitor` @ 5min) don't set
 * `meta.silent`, so a persistently failing poll would otherwise fire a fresh
 * captureException every cycle indefinitely. 10 minutes still surfaces a
 * recurring issue quickly without spamming event volume.
 */
const SENTRY_REPORT_COOLDOWN_MS = 10 * 60 * 1000;
const lastSentryReportAt = new Map<string, number>();

/**
 * Deliberately excludes the raw backend message: for validation-style errors
 * it can carry per-request detail (the invalid value, a generated ID, …), so
 * keying on it would mint a fresh, never-reused entry for nearly every
 * request — defeating the throttle for exactly the errors most likely to
 * repeat, and growing `lastSentryReportAt` unbounded. `errorCode`/`name` are
 * the backend's own classification and stay stable across retries of the
 * same failure.
 */
function sentryReportKey(error: unknown, status: number | undefined, source: string): string {
  const e = error as (ApiErrorLike & { name?: string; errorCode?: string }) | undefined;
  const stableIdentifier = e?.errorCode || e?.name || 'unknown';
  return `${source}:${status ?? 'network'}:${stableIdentifier}`;
}

function shouldReportToSentry(key: string): boolean {
  const now = Date.now();

  // Evict expired entries on every call instead of on a timer — bounds map
  // growth to "signatures seen in the last cooldown window" without needing
  // a separate cleanup interval to manage.
  for (const [existingKey, reportedAt] of lastSentryReportAt) {
    if (now - reportedAt >= SENTRY_REPORT_COOLDOWN_MS) {
      lastSentryReportAt.delete(existingKey);
    }
  }

  const last = lastSentryReportAt.get(key);
  if (last !== undefined && now - last < SENTRY_REPORT_COOLDOWN_MS) return false;
  lastSentryReportAt.set(key, now);
  return true;
}

/**
 * Surface an API error as a user-visible toast, using the shared German
 * error-message dictionary. Multiple concurrent failures with the same
 * category collapse into a single toast via sonner's id-based dedup.
 */
export function toastApiError(error: unknown, options: ToastApiErrorOptions = {}): void {
  const { source = 'query' } = options;
  const status = resolveStatus(error);

  // 401 is handled by the auth-redirect layer (apiClient interceptor + AuthRoute).
  // Toasting "Authentifizierungsfehler" on every logged-out page load is noise.
  // 404 typically reflects a stale or wrong URL — callers show inline empty states.
  if (status === 401 || status === 404) return;

  // Conflicts are expected rejections. Keep reads quiet and tell users why
  // their action failed without reporting the conflict to GlitchTip.
  if (status === 409) {
    if (source === 'mutation') {
      toast.error('Aktion fehlgeschlagen', {
        id: TOAST_IDS.generic,
        description:
          resolveBody(error)?.message ||
          (error instanceof ApiError && error.message) ||
          'Die Aktion konnte wegen eines Konflikts nicht ausgeführt werden.',
      });
    }
    return;
  }

  // Backend restart: the restart notice is already up and refetches everything
  // once the API is back, so a failed read is neither news nor a bug report.
  // Mutations still toast — a save that silently failed would read as success.
  if (source === 'query' && isServerRestarting() && (status === undefined || status >= 500)) {
    return;
  }

  const body = resolveBody(error);

  // The backend's "auth backend is down" signal (authMiddleware 503). The
  // session is NOT expired — say so explicitly, the generic 5xx wording
  // would read like data loss.
  if (status === 503 && body?.error === 'auth_unavailable') {
    const { title, message } = getErrorMessage({ code: 'auth_unavailable' });
    toast.error(title, {
      id: TOAST_IDS.authUnavailable,
      description: message,
    });
    return;
  }

  // Qdrant is down (listCollections 503). Same wording as the /wissen notice,
  // instead of the generic 503 toast that would contradict it.
  if (status === 503 && (error as { code?: unknown })?.code === 'vector_store_unavailable') {
    const { title, message } = getErrorMessage({ code: 'vector_store_unavailable' });
    toast.error(title, {
      id: TOAST_IDS.vectorStoreUnavailable,
      description: message,
    });
    return;
  }

  let errorInfo = getErrorMessage(error);

  if (errorInfo === defaultErrorMessage) {
    // console.error alone is invisible in production — no captureConsole
    // integration is configured (see monitoringClient.ts). Report it
    // explicitly so an unclassified error is still debuggable via
    // Sentry/GlitchTip even when we intentionally don't toast it. Throttled
    // per signature so a persistently failing background poll doesn't spam
    // Sentry once per refetch cycle.
    const reportKey = sentryReportKey(error, status, source);
    if (shouldReportToSentry(reportKey)) {
      captureException(error, {
        tags: { toastSource: source, toastSkipped: source === 'query' },
      });
    }

    if (source === 'query') {
      // Unclassified errors have no specific title/message to show, and a
      // background/read failure isn't something the user needs to act on —
      // "Unerwarteter Fehler" is not actionable and just makes them anxious.
      console.error('Unclassified API error (no toast shown):', error);
      return;
    }
    // Mutations are user-initiated (save/delete/etc.) — silence would read as
    // success. Show a plain, non-alarming outcome instead of the scary default.
    console.error('Unclassified mutation error:', error);
    errorInfo = mutationFallbackErrorMessage;
  }

  const { title, message } = errorInfo;
  const retryAfter = status === 429 ? readRetryAfterSeconds(error) : null;

  // Prefer the backend-provided human message over the static dictionary —
  // it knows WHY the request failed ("Datei zu groß", "Notebook nicht
  // gefunden", …). The errorId lets support find the exact log line.
  const apiError = error as ApiErrorLike | undefined;
  const backendMessage =
    (typeof body?.message === 'string' && body.message) ||
    (apiError?.errorId && typeof apiError.message === 'string' ? apiError.message : null);
  const errorId = body?.errorId ?? apiError?.errorId;

  let description: string;
  if (retryAfter !== null) {
    description = `Bitte versuche es in ${retryAfter} Sekunden erneut.`;
  } else {
    description = backendMessage || message;
    if (errorId) {
      description += `\nFehler-ID: ${errorId}`;
    }
  }

  toast.error(title, {
    id: pickToastId(status),
    description,
  });
}
