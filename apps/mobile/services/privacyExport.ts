import { apiOrigin } from '../components/chat/searchImagesView';

import { devBypassHeaders } from './devAuth';
import { shareBytesAsFile } from './share';
import { secureStorage } from './storage';

/**
 * „Daten exportieren" (Art. 20 DSGVO): the same ZIP the web downloads, handed
 * to the share sheet so it can go to Files, a mail or a cloud.
 *
 * A plain `fetch`, not the contracts client: the body is binary, and axios'
 * `blob` response type does not survive React Native. A refusal (413 too big,
 * 429 rate limit) arrives as JSON with a sentence for the person.
 */
export async function exportPrivacyData(): Promise<void> {
  const token = await secureStorage.getToken();
  const res = await fetch(`${apiOrigin()}/api/privacy/export`, {
    method: 'POST',
    headers: { ...devBypassHeaders(), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  });
  if (!res.ok) {
    let message = 'Der Export ist fehlgeschlagen.';
    try {
      const body: unknown = await res.json();
      if (
        body &&
        typeof body === 'object' &&
        'message' in body &&
        typeof body.message === 'string'
      ) {
        message = body.message;
      }
    } catch {
      // keep the generic sentence
    }
    throw new Error(message);
  }
  const bytes = new Uint8Array(await res.arrayBuffer());
  const day = new Date().toISOString().slice(0, 10);
  await shareBytesAsFile(bytes, `gruenerator-daten-${day}.zip`, 'Daten exportieren');
}
