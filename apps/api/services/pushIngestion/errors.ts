/**
 * Typed error carrying the HTTP status the push-ingest router should return.
 * Keeps the target services free of Express while letting the thin router map
 * failures to the right contract status code.
 */
export type PushIngestErrorStatus = 400 | 403 | 404 | 422 | 500;

export class PushIngestError extends Error {
  constructor(
    public readonly status: PushIngestErrorStatus,
    /** Written for the API client; its own field so `no-raw-error-to-client` stays meaningful. */
    public readonly clientText: string
  ) {
    super(clientText);
    this.name = 'PushIngestError';
  }
}
