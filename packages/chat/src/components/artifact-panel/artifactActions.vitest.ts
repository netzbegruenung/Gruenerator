import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useArtifactLiveStore, type ThreadArtifactRef } from '../../stores/artifactLiveStore';
import { useChatConfigStore } from '../../stores/chatConfigStore';

const notifyError = vi.fn();
vi.mock('../../lib/notify', () => ({ notifyError: (...a: unknown[]) => notifyError(...a) }));

import {
  artifactActionTarget,
  canRenameArtifact,
  duplicateArtifact,
  renameArtifact,
  useDuplicatingStore,
} from './artifactActions';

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

  it('PATCHes a chat deck (canvas subtype) and updates its title in panel and history', async () => {
    const deck = { ...docArtifact, id: 'document-c1', documentId: 'c1', subtype: 'canvas' };
    useArtifactLiveStore.getState().setActiveArtifact(deck);
    const fetch = useFetch(200);
    const ok = await renameArtifact({ kind: 'canvas', canvasId: 'c1', title: 'Alt' }, 'Neu');
    expect(ok).toBe(true);
    expect(fetch).toHaveBeenCalledWith(
      '/api/canvas/c1',
      expect.objectContaining({ method: 'PATCH' })
    );
    expect(useArtifactLiveStore.getState().activeArtifact?.title).toBe('Neu');
    const entry = useArtifactLiveStore.getState().history[0];
    expect(entry.kind === 'artifact' && entry.artifact.title).toBe('Neu');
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
    useFetch(201, { id: 'd2', title: 'Alt (Kopie)' });
    expect(await duplicateArtifact({ kind: 'document', documentId: 'd1', title: 'Alt' })).toBe(
      true
    );
    const active = useArtifactLiveStore.getState().activeArtifact;
    expect(active).toMatchObject({ documentId: 'd2', url: '/office/d2', title: 'Alt (Kopie)' });
  });

  it('tells the host about a canvas copy (newCanvasId) and stays on the original', async () => {
    useFetch(201, { newCanvasId: 'c2' });
    const onCanvasDuplicated = vi.fn();
    useChatConfigStore.setState({ onCanvasDuplicated });
    expect(await duplicateArtifact({ kind: 'canvas', canvasId: 'c1', title: '' })).toBe(true);
    expect(onCanvasDuplicated).toHaveBeenCalledWith('c2');
    expect(useArtifactLiveStore.getState().activeArtifact?.id).toBe('document-d1');
  });

  it('takes the copy url from the document shape, not by replacing the id', async () => {
    useArtifactLiveStore.getState().setActiveArtifact({ ...docArtifact, url: '/office/d1?x=d1' });
    useFetch(201, { id: 'd2', title: 'T', document_subtype: 'sheets' });
    await duplicateArtifact({ kind: 'document', documentId: 'd1', title: 'Alt' });
    expect(useArtifactLiveStore.getState().activeArtifact).toMatchObject({
      url: '/office/d2',
      subtype: 'sheets',
    });
  });

  it('is pending while the request runs and ignores a second click', async () => {
    let release: (r: Response) => void = () => {};
    const fetch = vi.fn(() => new Promise<Response>((r) => (release = r)));
    useChatConfigStore.setState({ fetch });
    const first = duplicateArtifact({ kind: 'canvas', canvasId: 'c1', title: '' });
    expect(useDuplicatingStore.getState().pending).toBe(true);
    expect(await duplicateArtifact({ kind: 'canvas', canvasId: 'c1', title: '' })).toBe(false);
    release(new Response('{}', { status: 201 }));
    await first;
    expect(useDuplicatingStore.getState().pending).toBe(false);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});

describe('canRenameArtifact', () => {
  it('allows documents and canvas decks, not sharepic variants', () => {
    expect(canRenameArtifact({ kind: 'artifact', artifact: docArtifact })).toBe(true);
    expect(
      canRenameArtifact({ kind: 'artifact', artifact: { ...docArtifact, subtype: 'canvas' } })
    ).toBe(true);
    expect(
      canRenameArtifact({
        kind: 'sharepic',
        variant: { variantId: 'v', canvasId: 'c', canvasType: 'dreizeilen', initialProps: {} },
      })
    ).toBe(false);
  });
});
