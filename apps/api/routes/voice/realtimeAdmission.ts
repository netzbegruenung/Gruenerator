/**
 * What a metered product adds to a realtime session. The HTTP quota sits on
 * `app.post`, which an upgrade never passes, and one slot must not buy hours
 * of transcription.
 */
import {
  countRequest,
  DAILY_LIMIT_CODE,
  DAILY_LIMIT_MESSAGE,
  type DailyAiQuotaDeps,
} from '../../middleware/dailyAiQuota.js';
import { createLogger } from '../../utils/logger.js';

import type { ProductDefinition } from '@gruenerator/shared/products';
import type { WebSocket as WsWebSocket } from 'ws';

const log = createLogger('voiceAdmission');

export interface RealtimeDeps {
  product: ProductDefinition;
  quota: DailyAiQuotaDeps;
}

export interface Refusal {
  type: 'error';
  message: string;
  code?: string;
}

export const METERED_SESSION_MS = 5 * 60_000;
/** PCM s16le at 16 kHz, with a margin so the timer ends an honest session. */
const METERED_SESSION_BYTES = (METERED_SESSION_MS / 1000) * 16_000 * 2 * 1.2;

/** Takes one slot of the daily quota; `null` when the session may start. */
export async function refuseSession(
  { product, quota }: RealtimeDeps,
  userId: string
): Promise<Refusal | null> {
  if (!product.metered) return null;
  try {
    if ((await countRequest(quota, userId)) <= quota.limit) return null;
    return { type: 'error', message: DAILY_LIMIT_MESSAGE, code: DAILY_LIMIT_CODE };
  } catch (error) {
    log.error('[voiceAdmission] counter unavailable:', error);
    return { type: 'error', message: 'Service temporarily unavailable' };
  }
}

/** Ends a metered session after five minutes, or that much audio sent faster. */
export function limitSession(ws: WsWebSocket, product: ProductDefinition): void {
  if (!product.metered) return;
  let bytes = 0;
  const timer = setTimeout(() => ws.close(1000), METERED_SESSION_MS);
  ws.on('message', (data: Buffer | ArrayBuffer, isBinary: boolean) => {
    if (!isBinary) return;
    bytes += data.byteLength;
    if (bytes > METERED_SESSION_BYTES) ws.terminate();
  });
  ws.on('close', () => clearTimeout(timer));
}
