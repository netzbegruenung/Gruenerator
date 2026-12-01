import { describe, it, expect } from 'vitest';
import * as Y from 'yjs';

import { boardPreview, detectPreviewKind, videoPosterShareToken } from './contentPreviews.js';

describe('detectPreviewKind: video projects', () => {
  it("returns 'video' for a doc with videoMeta and creates no BlockNote root", () => {
    const ydoc = new Y.Doc();
    ydoc.getMap('videoMeta').set('schemaVersion', 1);
    ydoc.getMap('videoOverlays');

    expect(detectPreviewKind(ydoc)).toBe('video');
    expect(ydoc.share.has('default')).toBe(false);
  });
});

describe('videoPosterShareToken', () => {
  const docWith = (overlays: Record<string, unknown>[]) => {
    const ydoc = new Y.Doc();
    ydoc.getMap('videoMeta').set('schemaVersion', 1);
    const map = ydoc.getMap('videoOverlays');
    overlays.forEach((o, i) => map.set(String(i), o));
    return ydoc;
  };

  it('picks the earliest clip, the top track on a tie', () => {
    const ydoc = docWith([
      { type: 'video', src: '/api/share/late/preview', from: 90, row: 0 },
      { type: 'video', src: '/api/share/lower/stream', from: 0, row: 2 },
      { type: 'image', src: '/api/share/top/preview', from: 0, row: 1 },
      { type: 'text', from: 0, row: 0 },
    ]);
    expect(videoPosterShareToken(ydoc)).toBe('top');
  });

  it('ignores media from outside the Mediathek and returns null without any', () => {
    expect(
      videoPosterShareToken(
        docWith([{ type: 'image', src: 'https://images.unsplash.com/x', from: 0, row: 0 }])
      )
    ).toBeNull();
    expect(videoPosterShareToken(new Y.Doc())).toBeNull();
  });
});

describe('detectPreviewKind: pdf editor documents', () => {
  it("returns 'pdf' for a doc with pdfMeta, not 'blocknote'", () => {
    const ydoc = new Y.Doc();
    ydoc.getMap('pdfMeta').set('version', 1);

    expect(detectPreviewKind(ydoc)).toBe('pdf');
    expect(ydoc.share.has('default')).toBe(false);
  });
});

describe('canvas docs are not boards', () => {
  it('a pagesById doc without a whiteboard page keeps its previous kind and has no board preview', () => {
    const ydoc = new Y.Doc();
    const page = new Y.Map<unknown>();
    page.set('configId', 'slider');
    const state = new Y.Map<unknown>();
    state.set('additionalTexts', [{ id: 't1', text: 'Folie' }]);
    page.set('state', state);
    ydoc.getMap<unknown>('pagesById').set('p1', page);

    expect(detectPreviewKind(ydoc)).toBe('blocknote');
    expect(boardPreview(ydoc)).toBeNull();
  });
});

describe('boardPreview: whiteboard notes', () => {
  it('detects a ggraphic whiteboard as a board and previews its texts', () => {
    const ydoc = new Y.Doc();
    const page = new Y.Map<unknown>();
    page.set('configId', 'whiteboard');
    const state = new Y.Map<unknown>();
    state.set('stickyNotes', [{ id: 'n1', text: 'Notiz' }]);
    page.set('state', state);
    ydoc.getMap<unknown>('pagesById').set('p1', page);

    expect(detectPreviewKind(ydoc)).toBe('board');
    expect(boardPreview(ydoc)).toEqual({ notes: ['Notiz'] });
  });

  // Removed with the Excalidraw cleanup PR.
  it('legacy Excalidraw fallback: previews text elements of an old board', () => {
    const ydoc = new Y.Doc();
    ydoc.getArray<unknown>('elements').push([{ el: { type: 'text', text: 'Alt' } }]);
    expect(detectPreviewKind(ydoc)).toBe('board');
    expect(boardPreview(ydoc)).toEqual({ notes: ['Alt'] });
  });
});
