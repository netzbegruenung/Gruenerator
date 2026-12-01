import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useArtifactLiveStore, type ThreadArtifactRef } from '../../stores/artifactLiveStore';
import { useChatConfigStore } from '../../stores/chatConfigStore';

const notifyError = vi.fn();
vi.mock('../../lib/notify', () => ({ notifyError: (...a: unknown[]) => notifyError(...a) }));

import { artifactActionTarget, duplicateArtifact, renameArtifact } from './artifactActions';

const docArtifact = {
  id: 'document-d1',
  type: 'document' as const,
  documentId: 'd1',
  subtype: 'doc',
  title: 'Alt',
  url: '/office/d1',
};

function useFetch(status: number, body: unknown = {}) {
  const fetch = vi.fn(async () => new Response(JSON.stringify(body), { status }));
  useChatConfigStore.setState({ fetch });
  return fetch;
}

beforeEach(() => {
  notifyError.mockClear();
  useArtifactLiveStore.setState({ activeArtifact: null, history: [], expanded: false });
  useArtifactLiveStore.getState().setActiveArtifact(docArtifact);
});

describe('artifactActionTarget', () => {
  it('is null for pdf and for sharepics without canvas', () => {
    expect(
      artifactActionTarget({ kind: 'artifact', artifact: { ...docArtifact, subtype: 'pdf' } })
    ).toBeNull();
    const sharepic: ThreadArtifactRef = {
      kind: 'sharepic',
      variant: { variantId: 'v', canvasId: null, canvasType: 'dreizeilen', initialProps: {} },
    };
    expect(artifactActionTarget(sharepic)).toBeNull();
  });
});

describe('renameArtifact', () => {
  it('PUTs the title and updates the active artifact', async () => {
    const fetch = useFetch(200);
    const ok = await renameArtifact({ kind: 'document', documentId: 'd1', title: 'Alt' }, 'Neu');
    expect(ok).toBe(true);
    expect(fetch).toHaveBeenCalledWith(
      '/api/docs/d1',
      expect.objectContaining({ method: 'PUT', body: '{"title":"Neu"}' })
    );
    expect(useArtifactLiveStore.getState().activeArtifact?.title).toBe('Neu');
  });

  it('sends nothing for a blank title', async () => {
    const fetch = useFetch(200);
    expect(await renameArtifact({ kind: 'document', documentId: 'd1', title: 'Alt' }, '   ')).toBe(
      false
    );
    expect(fetch).not.toHaveBeenCalled();
    expect(useArtifactLiveStore.getState().activeArtifact?.title).toBe('Alt');
  });
});

describe('duplicateArtifact', () => {
  it('clones a canvas; 403 toasts and leaves the panel alone', async () => {
    const fetch = useFetch(403, { error: 'Access denied' });
    const ok = await duplicateArtifact({ kind: 'canvas', canvasId: 'c1', title: '' });
    expect(ok).toBe(false);
    expect(fetch).toHaveBeenCalledWith(
      '/api/canvas/c1/clone',
      expect.objectContaining({ method: 'POST' })
    );
    expect(notifyError).toHaveBeenCalled();
    expect(useArtifactLiveStore.getState().activeArtifact?.id).toBe('document-d1');
  });

  it('opens the copy of a document', async () => {
    useFetch(201, { id: 'd2', title: 'Alt (Copy)' });
    expect(await duplicateArtifact({ kind: 'document', documentId: 'd1', title: 'Alt' })).toBe(
      true
    );
    const active = useArtifactLiveStore.getState().activeArtifact;
    expect(active).toMatchObject({ documentId: 'd2', url: '/office/d2', title: 'Alt (Copy)' });
  });
});
