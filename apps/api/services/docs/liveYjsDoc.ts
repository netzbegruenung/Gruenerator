import * as Y from 'yjs';

import { createLogger } from '../../utils/logger.js';
import { hocuspocusInternalOrNull } from '../collab/hocuspocusInternal.js';

import { loadYjsDoc } from './yjsDocLoader.js';

const log = createLogger('liveYjsDoc');

/**
 * Current state of a document: the open Hocuspocus room if there is one (its
 * edits reach Postgres only after the store debounce, a few seconds), else the
 * persisted state. Any problem with the internal API (not configured, down,
 * no state) falls back to Postgres, so a read never gets worse than before.
 */
export async function loadLiveYjsDoc(documentId: string): Promise<Y.Doc | null> {
  try {
    const live = (await hocuspocusInternalOrNull(
      'GET',
      `/internal/doc/${encodeURIComponent(documentId)}/yjs`
    )) as { update?: unknown } | null;
    if (live && typeof live.update === 'string') {
      const doc = new Y.Doc();
      Y.applyUpdate(doc, new Uint8Array(Buffer.from(live.update, 'base64')));
      return doc;
    }
  } catch (error) {
    log.warn(`Live state of ${documentId} unavailable, using Postgres: ${String(error)}`);
  }
  return loadYjsDoc(documentId);
}
