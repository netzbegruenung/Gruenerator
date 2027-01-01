import { getGlobalApiClient } from '@gruenerator/shared/api';
import { fetch } from 'expo/fetch';
import { File as ExpoFile, FileMode } from 'expo-file-system';

import { devBypassHeaders } from './devAuth';
import { secureStorage } from './storage';

const TUS = { 'Tus-Resumable': '1.0.0' };
/** What the web app sends at once too; a larger body is up to the server's proxy. */
export const CHUNK_BYTES = 5 * 1024 * 1024;
/** Also bridges the time in the background, where iOS cuts the connection. */
const RETRY_DELAYS_MS = [1000, 3000, 5000, 10_000, 20_000];

/** Trying again will not help. */
class UploadRefused extends Error {}

function refusal(status: number): UploadRefused {
  if (status === 401 || status === 403)
    return new UploadRefused('Deine Anmeldung ist abgelaufen. Bitte melde dich neu an.');
  if (status === 413) return new UploadRefused('Die Datei ist zu groß.');
  if (status === 429)
    return new UploadRefused('Du hast gerade zu viel hochgeladen. Bitte warte ein paar Minuten.');
  return new UploadRefused(`Der Server hat den Upload abgelehnt (Fehler ${status}).`);
}

const metadata = (pairs: Record<string, string>) =>
  Object.entries(pairs)
    // Base64 of the UTF-8 bytes: a file name may carry umlauts.
    .map(([key, value]) => `${key} ${btoa(unescape(encodeURIComponent(value)))}`)
    .join(',');

/**
 * Uploads a recording to `/api/audio/upload` (TUS, like the web app) and returns the
 * uploadId. In chunks read from disk: the file never sits in memory as a whole, and after
 * an interruption it goes on where the server stopped.
 */
export async function uploadAudio(
  { uri, name, mimeType }: { uri: string; name: string; mimeType: string },
  onProgress: (percent: number) => void,
  signal: AbortSignal
): Promise<string> {
  const base = getGlobalApiClient().defaults.baseURL ?? '';
  const send = async (url: string, method: string, headers: object, body?: Uint8Array) => {
    // Read each time: a long upload outlives a token.
    const token = await secureStorage.getToken();
    const res = await fetch(url, {
      method,
      signal,
      headers: {
        ...TUS,
        ...devBypassHeaders(),
        ...(token && { Authorization: `Bearer ${token}` }),
        ...headers,
      },
      ...(body && { body: body as Uint8Array<ArrayBuffer> }),
    });
    // 409: the offset was wrong, 423: the last request still holds the file.
    const isTemporary = res.status >= 500 || res.status === 409 || res.status === 423;
    if (!res.ok && !isTemporary) throw refusal(res.status);
    if (!res.ok) throw new Error(`Upload: ${res.status}`);
    return res;
  };

  const file = new ExpoFile(uri);
  const size = file.size;
  if (!size) throw new UploadRefused('Die Datei ist leer oder nicht mehr da.');

  const withRetry = async <T>(step: (attempt: number) => Promise<T>): Promise<T> => {
    for (let attempt = 0; ; attempt++) {
      try {
        return await step(attempt);
      } catch (error) {
        signal.throwIfAborted();
        if (error instanceof UploadRefused) throw error;
        const delay = RETRY_DELAYS_MS[attempt];
        if (delay === undefined)
          throw new Error('Der Upload ist abgebrochen. Prüfe deine Internetverbindung.');
        await new Promise((resolve) => setTimeout(resolve, delay));
        signal.throwIfAborted();
      }
    }
  };

  const created = await withRetry(() =>
    send(`${base}/audio/upload`, 'POST', {
      'Upload-Length': String(size),
      'Upload-Metadata': metadata({ filename: name, filetype: mimeType }),
    })
  );
  const uploadId = created.headers.get('Location')?.split('/').pop();
  if (!uploadId) throw new Error('Der Upload konnte nicht gestartet werden.');
  const url = `${base}/audio/upload/${uploadId}`;

  const handle = file.open(FileMode.ReadOnly);
  try {
    let offset = 0;
    while (offset < size) {
      offset = await withRetry(async (attempt) => {
        // After a failure only the server knows how much of it arrived.
        const from =
          attempt === 0
            ? offset
            : Number((await send(url, 'HEAD', {})).headers.get('Upload-Offset') ?? 0);
        if (from >= size) return size;
        handle.offset = from;
        const chunk = await handle.readBytes(CHUNK_BYTES);
        const headers = {
          'Content-Type': 'application/offset+octet-stream',
          'Upload-Offset': String(from),
        };
        const res = await send(url, 'PATCH', headers, chunk);
        return Number(res.headers.get('Upload-Offset') ?? from + chunk.length);
      });
      onProgress(Math.round((offset / size) * 100));
    }
  } finally {
    handle.close();
  }
  return uploadId;
}
