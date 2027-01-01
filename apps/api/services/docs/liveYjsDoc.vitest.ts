import * as Y from 'yjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const internal = vi.hoisted(() => vi.fn());
const persisted = vi.hoisted(() => vi.fn());

vi.mock('../collab/hocuspocusInternal.js', () => ({ hocuspocusInternalOrNull: internal }));
vi.mock('./yjsDocLoader.js', () => ({ loadYjsDoc: persisted }));

import { loadLiveYjsDoc } from './liveYjsDoc.js';

function encoded(value: string): string {
  const doc = new Y.Doc();
  doc.getMap('m').set('v', value);
  return Buffer.from(Y.encodeStateAsUpdate(doc)).toString('base64');
}

beforeEach(() => {
  vi.clearAllMocks();
  const stale = new Y.Doc();
  stale.getMap('m').set('v', 'stale');
  persisted.mockResolvedValue(stale);
});

describe('loadLiveYjsDoc', () => {
  it('prefers the live room over Postgres', async () => {
    internal.mockResolvedValue({ update: encoded('live') });
    const doc = await loadLiveYjsDoc('d1');
    expect(doc?.getMap('m').get('v')).toBe('live');
    expect(internal).toHaveBeenCalledWith('GET', '/internal/doc/d1/yjs');
    expect(persisted).not.toHaveBeenCalled();
  });

  it('falls back to Postgres when the internal API has no state', async () => {
    internal.mockResolvedValue(null);
    expect((await loadLiveYjsDoc('d1'))?.getMap('m').get('v')).toBe('stale');
  });

  it('falls back to Postgres when the internal API fails', async () => {
    internal.mockRejectedValue(new Error('HOCUSPOCUS_INTERNAL_TOKEN not configured'));
    expect((await loadLiveYjsDoc('d1'))?.getMap('m').get('v')).toBe('stale');
  });
});
