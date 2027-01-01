/**
 * One JSON POST against an external search/fetch API: timeout, circuit breaker
 * and a typed error, so each provider client only states what is its own
 * (endpoint, body, what an unusable answer looks like).
 *
 * What counts against the breaker is an OUTAGE — a hang, a network error, 429
 * or 5xx: "come back later". Any other 4xx is our own bug and must stay loud,
 * not be muffled by an open circuit. A 2xx whose body the caller rejects
 * (`validate`) counts too: GreenPT signals throttling as HTTP 200 with an empty
 * list, and that is indistinguishable from a dead provider for the user.
 */

import { type CircuitBreaker } from './searchRetryStrategy.js';

export class ProviderHttpError extends Error {
  constructor(
    readonly provider: string,
    message: string,
    /** HTTP status, or null when no response arrived (timeout, network, open circuit). */
    readonly status: number | null,
    readonly timedOut: boolean
  ) {
    super(`${provider}: ${message}`);
    this.name = 'ProviderHttpError';
  }
}

export interface PostJsonOptions<T> {
  provider: string;
  url: string;
  apiKey: string;
  body: unknown;
  timeoutMs: number;
  breaker: CircuitBreaker;
  /** An Error when a 2xx body is unusable — counted as an outage and thrown. */
  validate?: (body: T) => Error | null;
}

function isOutageStatus(status: number): boolean {
  return status === 429 || status >= 500;
}

export async function postJson<T>(opts: PostJsonOptions<T>): Promise<T> {
  const { provider, breaker } = opts;
  if (breaker.isOpen()) {
    throw new ProviderHttpError(
      provider,
      'circuit open — provider considered unavailable',
      null,
      false
    );
  }

  let res: Response;
  try {
    res = await fetch(opts.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${opts.apiKey}` },
      body: JSON.stringify(opts.body),
      signal: AbortSignal.timeout(opts.timeoutMs),
    });
  } catch (error) {
    breaker.recordFailure();
    const timedOut = error instanceof Error && error.name === 'TimeoutError';
    throw new ProviderHttpError(
      provider,
      timedOut
        ? `timed out after ${opts.timeoutMs}ms`
        : `request failed: ${error instanceof Error ? error.message : String(error)}`,
      null,
      timedOut
    );
  }

  if (!res.ok) {
    if (isOutageStatus(res.status)) breaker.recordFailure();
    const text = await res.text().catch(() => '');
    throw new ProviderHttpError(
      provider,
      `HTTP ${res.status}: ${text.slice(0, 200)}`,
      res.status,
      false
    );
  }

  const body = (await res.json()) as T;
  const invalid = opts.validate?.(body) ?? null;
  if (invalid) {
    breaker.recordFailure();
    throw invalid;
  }
  breaker.recordSuccess();
  return body;
}
