import { YDOC_KEYS } from '@ggraphic/core/ydoc';
import { announce } from '@gruenerator/ui';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';

import { WhiteboardEditor } from './WhiteboardEditor';

vi.mock('@gruenerator/ui', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  announce: vi.fn(),
}));

function pages(ydoc: Y.Doc): Y.Map<unknown>[] {
  if (!ydoc.share.has(YDOC_KEYS.pagesById)) return [];
  return Array.from(ydoc.getMap<unknown>(YDOC_KEYS.pagesById).values()).filter(
    (page): page is Y.Map<unknown> => page instanceof Y.Map
  );
}

describe('WhiteboardEditor', () => {
  it('seeds exactly one whiteboard page into an empty document once it has synced', async () => {
    const ydoc = new Y.Doc();
    const { rerender } = render(
      <WhiteboardEditor
        ydoc={ydoc}
        provider={null}
        isSynced={false}
        readOnly={false}
        title="Test"
        lang="de-DE"
        onExported={vi.fn()}
      />
    );
    // No seed before the first sync: two clients would each add a page of their own.
    expect(pages(ydoc)).toHaveLength(0);

    rerender(
      <WhiteboardEditor
        ydoc={ydoc}
        provider={null}
        isSynced
        readOnly={false}
        title="Test"
        lang="de-DE"
        onExported={vi.fn()}
      />
    );
    await waitFor(() => expect(pages(ydoc)).toHaveLength(1));
    expect(pages(ydoc)[0]?.get(YDOC_KEYS.configId)).toBe('whiteboard');
    expect(
      await screen.findByRole('toolbar', { name: 'Whiteboard-Werkzeuge' })
    ).toBeInTheDocument();
  });

  it('gives a viewer only Auswahl and Hand', async () => {
    // A viewer never seeds: the board has to exist already (an editor opened it first).
    const ydoc = new Y.Doc();
    const editor = render(
      <WhiteboardEditor
        ydoc={ydoc}
        provider={null}
        isSynced
        readOnly={false}
        title="Test"
        lang="de-DE"
        onExported={vi.fn()}
      />
    );
    await waitFor(() => expect(pages(ydoc)).toHaveLength(1));
    editor.unmount();

    render(
      <WhiteboardEditor
        ydoc={ydoc}
        provider={null}
        isSynced
        readOnly
        title="Test"
        lang="de-DE"
        onExported={vi.fn()}
      />
    );
    const toolbar = await screen.findByRole('toolbar', { name: 'Whiteboard-Werkzeuge' });
    const names = Array.from(toolbar.querySelectorAll('[data-tool-id]')).map((n) =>
      n.getAttribute('aria-label')
    );
    expect(names).toEqual(['Auswählen', 'Hand']);
  });

  it('speaks what the board does through the app announcer', async () => {
    const ydoc = new Y.Doc();
    render(
      <WhiteboardEditor
        ydoc={ydoc}
        provider={null}
        isSynced
        readOnly={false}
        title="Test"
        lang="de-DE"
        onExported={vi.fn()}
      />
    );
    await waitFor(() => expect(pages(ydoc)).toHaveLength(1));
    fireEvent.click(await screen.findByRole('button', { name: 'Haftnotiz' }));
    const surface = screen.getByRole('application', { name: 'Whiteboard Test' });
    surface.focus();
    fireEvent.keyDown(surface, { key: 'Enter' });
    // Without the prop the board stays silent; the host's one live region speaks for it.
    await waitFor(() => expect(vi.mocked(announce)).toHaveBeenCalled());
  });
});
