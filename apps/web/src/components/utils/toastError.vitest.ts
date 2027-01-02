/**
 * Covers `toastApiError`'s `source: 'query' | 'mutation'` branching for
 * unclassified errors — the exact case flagged in PR review as silently
 * dropping mutation feedback before `mutationFallbackErrorMessage` was added.
 * Also locks in the `defaultErrorMessage` identity comparison this branching
 * depends on, so a future `errorMessages.ts` refactor (e.g. spreading instead
 * of returning the shared reference) fails a test instead of silently
 * reintroducing the bug, and confirms unclassified errors reach Sentry —
 * `console.error` alone isn't captured in production (no captureConsole
 * integration in `monitoringClient.ts`).
 */
import { ApiError, reportGatewayDown, reportServerBack } from '@gruenerator/shared/api';
import { toast } from '@gruenerator/ui';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { captureException } from '../../lib/observability/monitoring';

import { toastApiError } from './toastError';

vi.mock('@gruenerator/ui', () => ({
  toast: { error: vi.fn() },
}));

vi.mock('../../lib/observability/monitoring', () => ({
  captureException: vi.fn(),
}));

const toastErrorMock = vi.mocked(toast.error);
const captureExceptionMock = vi.mocked(captureException);

describe('toastApiError', () => {
  beforeEach(() => {
    toastErrorMock.mockClear();
    captureExceptionMock.mockClear();
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  it('stays silent for an unclassified query error (default source), but reports it to Sentry', () => {
    const error = { status: 422 };
    toastApiError(error);

    expect(toastErrorMock).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalledWith(
      'Unclassified API error (no toast shown):',
      expect.anything()
    );
    expect(captureExceptionMock).toHaveBeenCalledWith(
      error,
      expect.objectContaining({ tags: { toastSource: 'query', toastSkipped: true } })
    );
  });

  it('stays silent for an unclassified error explicitly marked as a query', () => {
    toastApiError({ status: 422 }, { source: 'query' });

    expect(toastErrorMock).not.toHaveBeenCalled();
  });

  it('shows the calm fallback toast for an unclassified mutation error, and reports it to Sentry', () => {
    const error = { status: 422 };
    toastApiError(error, { source: 'mutation' });

    expect(toastErrorMock).toHaveBeenCalledTimes(1);
    expect(toastErrorMock).toHaveBeenCalledWith(
      'Aktion fehlgeschlagen',
      expect.objectContaining({ description: expect.stringContaining('nicht funktioniert') })
    );
    expect(captureExceptionMock).toHaveBeenCalledWith(
      error,
      expect.objectContaining({ tags: { toastSource: 'mutation', toastSkipped: false } })
    );
  });

  it('keeps a 409 query silent without reporting it', () => {
    toastApiError(new ApiError(409, 'Bereits gespeichert'));

    expect(toastErrorMock).not.toHaveBeenCalled();
    expect(captureExceptionMock).not.toHaveBeenCalled();
  });

  it.each(['Link bereits gespeichert', 'Verbindung nicht konfiguriert'])(
    'shows the rejection "%s" for a 409 mutation without reporting it',
    (message) => {
      toastApiError(new ApiError(409, message), { source: 'mutation' });

      expect(toastErrorMock).toHaveBeenCalledWith(
        'Aktion fehlgeschlagen',
        expect.objectContaining({ description: message })
      );
      expect(captureExceptionMock).not.toHaveBeenCalled();
    }
  );

  it('still shows the specific toast for a classified status regardless of source, without reporting to Sentry', () => {
    toastApiError({ status: 500 }, { source: 'query' });

    expect(toastErrorMock).toHaveBeenCalledTimes(1);
    expect(toastErrorMock).toHaveBeenCalledWith('Serverfehler', expect.anything());
    expect(captureExceptionMock).not.toHaveBeenCalled();
  });

  it('throttles repeated Sentry reports for the same unclassified error signature (e.g. a persistently failing poll)', () => {
    // Distinct status (418) so this test's report-key never collides with
    // another test's — the throttle map is module state, not reset per test.
    const error = { status: 418 };
    const nowSpy = vi.spyOn(Date, 'now');

    nowSpy.mockReturnValue(1_000_000);
    toastApiError(error, { source: 'query' });
    expect(captureExceptionMock).toHaveBeenCalledTimes(1);

    // Next poll tick, same failure, still well inside the cooldown window.
    nowSpy.mockReturnValue(1_000_000 + 60_000);
    toastApiError(error, { source: 'query' });
    expect(captureExceptionMock).toHaveBeenCalledTimes(1);

    // Cooldown elapsed — the recurring issue is reported again.
    nowSpy.mockReturnValue(1_000_000 + 11 * 60 * 1000);
    toastApiError(error, { source: 'query' });
    expect(captureExceptionMock).toHaveBeenCalledTimes(2);

    nowSpy.mockRestore();
  });

  it('throttles together even when the raw backend message varies per request (validation-style errors)', () => {
    // Distinct status (419) to keep this test's key isolated from others.
    // Same status/source/errorCode but a different `message` each call — the
    // throttle key must not include the raw message, or per-request detail
    // (the invalid value, a generated ID, …) would defeat the dedup entirely.
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(1_000_000);

    toastApiError({ status: 419, errorCode: 'VALIDATION', message: 'Feld "Titel" ist leer' });
    expect(captureExceptionMock).toHaveBeenCalledTimes(1);

    toastApiError({ status: 419, errorCode: 'VALIDATION', message: 'Feld "Datum" ist ungültig' });
    expect(captureExceptionMock).toHaveBeenCalledTimes(1);

    nowSpy.mockRestore();
  });

  /**
   * GlitchTip #590. A 403 from `/api/auth/groups/:id/content` is the designed
   * answer for a non-member, but the group hooks threw a bare `Error` that
   * dropped the status. `getErrorMessage` then fell through to
   * `defaultErrorMessage` — the exact condition guarding `captureException` —
   * so an authorization outcome was filed as an unclassified crash. The pair
   * below pins both halves: carrying the status silences Sentry, and dropping
   * it still does not, which is what makes the first assertion meaningful.
   */
  it('does not report a status-carrying 403 to Sentry — it is classified, not a crash', () => {
    toastApiError(new ApiError(403, 'Du bist nicht Mitglied dieser Gruppe.'), { source: 'query' });

    expect(captureExceptionMock).not.toHaveBeenCalled();
  });

  it('still reports the same failure once the status is dropped (the regression this guards)', () => {
    toastApiError(new Error('Fehler beim Laden der Gruppeninhalte.'), { source: 'query' });

    expect(captureExceptionMock).toHaveBeenCalledTimes(1);
  });
});

/**
 * A stalled request (laptop sleep, network drop) fails as an AxiosError with
 * NO `response` and `code: 'ECONNABORTED'` — axios' XHR adapter emits that
 * code, or `'ETIMEDOUT'` when `transitional.clarifyTimeoutError` is set.
 * Neither is an app bug, so neither may reach Sentry. Regression guard for
 * GlitchTip issue 613 ("AxiosError: timeout of 900000ms exceeded"), where the
 * dictionary keyed timeouts under `ERR_TIMEOUT` — a code axios never emits —
 * so every timeout fell through to the unclassified branch and was reported.
 */
describe('toastApiError — axios timeouts', () => {
  beforeEach(() => {
    toastErrorMock.mockClear();
    captureExceptionMock.mockClear();
  });

  function timeoutError(code: 'ECONNABORTED' | 'ETIMEDOUT') {
    return {
      isAxiosError: true,
      name: 'AxiosError',
      code,
      message: 'timeout of 900000ms exceeded',
    };
  }

  it.each(['ECONNABORTED', 'ETIMEDOUT'] as const)(
    'classifies a %s timeout on a query and does not report it to Sentry',
    (code) => {
      toastApiError(timeoutError(code), { source: 'query' });

      expect(captureExceptionMock).not.toHaveBeenCalled();
      expect(toastErrorMock).toHaveBeenCalledWith('Zeitüberschreitung', expect.anything());
    }
  );

  it('shows the timeout toast — not the generic fallback — for a mutation', () => {
    toastApiError(timeoutError('ECONNABORTED'), { source: 'mutation' });

    expect(captureExceptionMock).not.toHaveBeenCalled();
    expect(toastErrorMock).toHaveBeenCalledWith(
      'Zeitüberschreitung',
      expect.objectContaining({ description: expect.stringContaining('zu lange gedauert') })
    );
  });
});

describe('toastApiError — vector store unavailable', () => {
  beforeEach(() => {
    toastErrorMock.mockClear();
  });

  it('shows the specific Wissensdatenbank toast instead of the generic 503 one', () => {
    toastApiError(new ApiError(503, 'Failed to fetch Q&A collections', 'vector_store_unavailable'));

    expect(toastErrorMock).toHaveBeenCalledTimes(1);
    expect(toastErrorMock).toHaveBeenCalledWith(
      'Wissensdatenbank nicht erreichbar',
      expect.objectContaining({ id: 'api-error-vector-store-unavailable' })
    );
  });

  it('keeps the generic 503 toast for other 503s', () => {
    toastApiError(new ApiError(503, 'down'));

    expect(toastErrorMock).not.toHaveBeenCalledWith(
      'Wissensdatenbank nicht erreichbar',
      expect.anything()
    );
  });
});

describe('toastApiError during a backend restart', () => {
  beforeEach(() => {
    toastErrorMock.mockClear();
    captureExceptionMock.mockClear();
    vi.useFakeTimers();
    reportGatewayDown();
  });

  afterEach(() => {
    reportServerBack();
    vi.advanceTimersByTime(10_001);
    vi.useRealTimers();
  });

  it('neither toasts nor reports a failed read — the restart notice covers it', () => {
    toastApiError(new ApiError(502, 'Agents konnten nicht geladen werden.'), { source: 'query' });
    toastApiError({ message: 'Network Error' }, { source: 'query' });

    expect(toastErrorMock).not.toHaveBeenCalled();
    expect(captureExceptionMock).not.toHaveBeenCalled();
  });

  it('still tells the user when a save failed', () => {
    toastApiError(new ApiError(502, 'x'), { source: 'mutation' });

    expect(toastErrorMock).toHaveBeenCalledTimes(1);
  });
});
