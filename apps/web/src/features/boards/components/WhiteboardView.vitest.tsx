import { YDOC_KEYS } from '@ggraphic/core/ydoc';
import { render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';

import { WhiteboardView } from './WhiteboardView';

function pageCount(ydoc: Y.Doc): number {
  return ydoc.share.has(YDOC_KEYS.pagesById) ? ydoc.getMap(YDOC_KEYS.pagesById).size : 0;
}

function legacyDoc(): Y.Doc {
  const ydoc = new Y.Doc();
  ydoc
    .getArray('elements')
    .push([{ el: { id: 'a', type: 'text', text: 'Alt', isDeleted: false } }]);
  return ydoc;
}

function view(ydoc: Y.Doc, props: { isSynced?: boolean; readOnly?: boolean } = {}) {
  return (
    <WhiteboardView
      ydoc={ydoc}
      provider={null}
      isSynced={props.isSynced ?? true}
      readOnly={props.readOnly ?? false}
      title="Test"
    />
  );
}

describe('WhiteboardView', () => {
  it('keeps a legacy Excalidraw drawing downloadable and never seeds over it', async () => {
    const ydoc = legacyDoc();
    const before = Y.encodeStateAsUpdate(ydoc);
    render(view(ydoc));

    expect(
      await screen.findByText('Whiteboards sind vorübergehend nicht verfügbar')
    ).toBeInTheDocument();
    expect(screen.queryByRole('toolbar')).toBeNull();
    expect(pageCount(ydoc)).toBe(0);
    expect(Y.encodeStateAsUpdate(ydoc)).toEqual(before);
  });

  it('opens the editor on an empty document, seeded with one whiteboard page', async () => {
    const ydoc = new Y.Doc();
    render(view(ydoc));

    expect(
      await screen.findByRole('toolbar', { name: 'Whiteboard-Werkzeuge' })
    ).toBeInTheDocument();
    await waitFor(() => expect(pageCount(ydoc)).toBe(1));
    const page = Array.from(ydoc.getMap<unknown>(YDOC_KEYS.pagesById).values())[0];
    expect(page instanceof Y.Map && page.get(YDOC_KEYS.configId)).toBe('whiteboard');
  });

  it('opens the editor when the legacy elements are all deleted', async () => {
    const ydoc = new Y.Doc();
    ydoc.getArray('elements').push([{ el: { id: 'a', type: 'text', isDeleted: true } }]);
    render(view(ydoc));

    expect(
      await screen.findByRole('toolbar', { name: 'Whiteboard-Werkzeuge' })
    ).toBeInTheDocument();
  });

  it('waits for the sync before it decides or seeds', () => {
    const ydoc = new Y.Doc();
    render(view(ydoc, { isSynced: false }));

    expect(screen.queryByRole('toolbar')).toBeNull();
    expect(pageCount(ydoc)).toBe(0);
  });

  it('tells a viewer of a board nobody has opened that it is still empty', async () => {
    const ydoc = new Y.Doc();
    render(view(ydoc, { readOnly: true }));

    expect(await screen.findByRole('status')).toHaveTextContent('Dieses Whiteboard ist noch leer.');
    expect(screen.queryByRole('toolbar')).toBeNull();
    expect(pageCount(ydoc)).toBe(0);
  });
});
