/**
 * Fetches a subscribed calendar. The address is a secret of the person, so no
 * error from here carries it, not even as a cause.
 */
import { Sentry } from '../../../lib/sentry.js';
import { isUrlValidationError, safeFetch } from '../../../utils/validation/urlSecurity.js';

const TIMEOUT_MS = 10_000;
export const MAX_ICS_BYTES = 5 * 1024 * 1024;

export class IcsFetchError extends Error {
  /** Written here for the person, never the text of another error. */
  constructor(readonly userMessage: string) {
    super(userMessage);
  }
}

/** `webcal://` is the same address over HTTPS; anything but HTTPS is refused. */
export function calendarAddress(link: string): string | null {
  const url = link.trim().replace(/^webcals?:\/\//i, 'https://');
  return URL.canParse(url) && new URL(url).protocol === 'https:' ? url : null;
}

export async function fetchIcs(link: string, signal?: AbortSignal): Promise<string> {
  const url = calendarAddress(link);
  if (!url) throw new IcsFetchError('Nur Adressen mit https:// oder webcal://');
  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  try {
    // GlitchTip records every outgoing request with its full address otherwise.
    const response = await Sentry.suppressTracing(() =>
      safeFetch(
        url,
        {
          headers: { accept: 'text/calendar' },
          signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
        },
        // Holds for every redirect too.
        { allowedProtocols: ['https:'] }
      )
    );
    if (!response.ok || !response.body) {
      await response.body?.cancel();
      throw new IcsFetchError(`Die Adresse antwortet mit ${response.status}`);
    }
    // Counted as it arrives and after unpacking: Content-Length says neither.
    const chunks: Uint8Array[] = [];
    let size = 0;
    const reader = response.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_ICS_BYTES) {
        await reader.cancel();
        throw new IcsFetchError('Der Kalender ist größer als 5 MB');
      }
      chunks.push(value);
    }
    return Buffer.concat(chunks).toString('utf8');
  } catch (error) {
    if (error instanceof IcsFetchError) throw error;
    throw new IcsFetchError(
      isUrlValidationError(error)
        ? 'Diese Adresse ist nicht erlaubt'
        : 'Die Adresse ist nicht erreichbar'
    );
  }
}
