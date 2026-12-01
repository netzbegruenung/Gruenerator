import {
  YDOC_KEYS,
  buildStateMap,
  readStateKey,
  stateKeyClasses,
  writeStateKeys,
} from '@ggraphic/core/ydoc';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';

import { copyWhiteboardDoc, isLegacyExcalidrawDoc, whiteboardTexts } from './whiteboardDoc';

const HOST_KEYS = ['stickyNotes', 'penStrokes', 'connectors', 'boardSections'];
const options = (lift: boolean) => ({ classes: stateKeyClasses(HOST_KEYS), lift });

const sticky = (id: string, text: string) => ({
  id,
  x: 0,
  y: 0,
  width: 100,
  height: 100,
  color: 'yellow',
  text,
});

/** A whiteboard doc; `structured` stores version 4 (one Y.Map per element), else plain JSON. */
function whiteboardDoc(state: Record<string, unknown>, structured: boolean): Y.Doc {
  const doc = new Y.Doc();
  doc.transact(() => {
    const meta = doc.getMap<unknown>(YDOC_KEYS.meta);
    meta.set(YDOC_KEYS.schemaVersion, structured ? 4 : 3);
    const page = new Y.Map<unknown>();
    page.set(YDOC_KEYS.id, 'p1');
    page.set(YDOC_KEYS.configId, 'whiteboard');
    page.set(YDOC_KEYS.state, buildStateMap(state, options(structured)));
    doc.getMap<unknown>(YDOC_KEYS.pagesById).set('p1', page);
  });
  return doc;
}

const STATE = {
  stickyNotes: [sticky('n1', ' Erste '), sticky('n2', 'Zweite')],
  boardSections: [{ id: 's1', title: 'Bereich', x: 0, y: 0, width: 1, height: 1 }],
  connectors: [{ id: 'c1', label: '' }],
  penStrokes: [{ id: 'p1', points: [0, 0, 1, 1] }],
  layerOrder: ['s1', 'n2', 'n1'],
};

describe.each([
  ['structured (v4)', true],
  ['plain (older)', false],
])('whiteboardTexts, %s storage', (_name, structured) => {
  it('returns texts in layer order', () => {
    expect(whiteboardTexts(whiteboardDoc(STATE, structured), null)).toEqual([
      'Bereich',
      'Zweite',
      'Erste',
    ]);
  });

  it('caps at limit', () => {
    expect(whiteboardTexts(whiteboardDoc(STATE, structured), 2)).toEqual(['Bereich', 'Zweite']);
  });

  it('reads text instances, connector labels; unlisted elements follow in collection order', () => {
    const doc = whiteboardDoc(
      {
        stickyNotes: [sticky('n1', 'Notiz')],
        additionalTexts: [{ id: 't1', text: 'Text' }],
        connectors: [{ id: 'c1', label: 'Pfeil' }],
        layerOrder: ['c1'],
      },
      structured
    );
    expect(whiteboardTexts(doc, null)).toEqual(['Pfeil', 'Notiz', 'Text']);
  });

  it('reads an element written later through the codec', () => {
    const doc = whiteboardDoc(STATE, structured);
    const stateY = (doc.getMap<unknown>(YDOC_KEYS.pagesById).get('p1') as Y.Map<unknown>).get(
      YDOC_KEYS.state
    ) as Y.Map<unknown>;
    writeStateKeys(
      stateY,
      { stickyNotes: [...STATE.stickyNotes, sticky('n3', 'Dritte')] },
      options(structured)
    );
    expect(whiteboardTexts(doc, null)).toContain('Dritte');
  });
});

describe('whiteboardTexts, empty', () => {
  it('returns [] for an empty doc', () => {
    expect(whiteboardTexts(new Y.Doc(), null)).toEqual([]);
  });
});

// Removed with the Excalidraw cleanup PR.
describe('legacy Excalidraw fallback', () => {
  const legacyDoc = (): Y.Doc => {
    const doc = new Y.Doc();
    doc
      .getArray<unknown>('elements')
      .push([
        { el: { type: 'text', text: ' Alt ' } },
        { el: { type: 'text', text: 'weg', isDeleted: true } },
        { el: { type: 'rect' } },
        { el: { type: 'text', text: 'Zwei' } },
      ]);
    return doc;
  };

  it('reads non-deleted element texts when there is no ggraphic whiteboard page', () => {
    expect(whiteboardTexts(legacyDoc(), null)).toEqual(['Alt', 'Zwei']);
    expect(whiteboardTexts(legacyDoc(), 1)).toEqual(['Alt']);
  });

  it('prefers the ggraphic page when both exist', () => {
    const doc = whiteboardDoc(STATE, true);
    doc.getArray<unknown>('elements').push([{ el: { type: 'text', text: 'Alt' } }]);
    expect(whiteboardTexts(doc, null)).toEqual(['Bereich', 'Zweite', 'Erste']);
  });

  it('detects a legacy drawing by a live element, and not once a whiteboard page exists', () => {
    expect(isLegacyExcalidrawDoc(legacyDoc())).toBe(true);
    expect(isLegacyExcalidrawDoc(new Y.Doc())).toBe(false);

    const deleted = new Y.Doc();
    deleted.getArray<unknown>('elements').push([{ el: { type: 'text', isDeleted: true } }]);
    expect(isLegacyExcalidrawDoc(deleted)).toBe(false);

    const doc = whiteboardDoc(STATE, true);
    doc.getArray<unknown>('elements').push([{ el: { type: 'text', text: 'Alt' } }]);
    expect(isLegacyExcalidrawDoc(doc)).toBe(false);
  });
});

describe('copyWhiteboardDoc', () => {
  /** The copy as a second replica would receive it: through the wire encoding. */
  const roundTrip = (doc: Y.Doc) => {
    const out = new Y.Doc();
    Y.applyUpdate(out, Y.encodeStateAsUpdate(doc));
    return out;
  };
  const pageState = (doc: Y.Doc) =>
    (doc.getMap<Y.Map<unknown>>(YDOC_KEYS.pagesById).get('p1') as Y.Map<unknown>).get(
      YDOC_KEYS.state
    ) as Y.Map<unknown>;

  it('carries structured v4 elements over per element and reads them back identically', () => {
    const source = whiteboardDoc(STATE, true);
    const copy = roundTrip(copyWhiteboardDoc(source));

    expect(pageState(source).get('stickyNotes')).toBeInstanceOf(Y.Map);
    expect(pageState(copy).get('stickyNotes')).toBeInstanceOf(Y.Map);
    for (const key of Object.keys(STATE)) {
      expect(readStateKey(pageState(copy), key)).toEqual(readStateKey(pageState(source), key));
    }
    expect(whiteboardTexts(copy, null)).toEqual(whiteboardTexts(source, null));
    expect(copy.getMap(YDOC_KEYS.meta).get(YDOC_KEYS.schemaVersion)).toBe(4);
  });

  it('is independent of the source afterwards', () => {
    const source = whiteboardDoc(STATE, true);
    const copy = copyWhiteboardDoc(source);
    pageState(source).doc?.transact(() => {
      writeStateKeys(pageState(source), { stickyNotes: [sticky('n1', 'Neu')] }, options(true));
    });
    expect(whiteboardTexts(copy, null)).toContain('Erste');
  });

  it('copies plain storage and leaves the legacy root behind', () => {
    const source = whiteboardDoc(STATE, false);
    source.getArray('elements').push([{ el: { text: 'Alt', isDeleted: false } }]);
    const copy = copyWhiteboardDoc(source);
    expect(copy.getMap(YDOC_KEYS.meta).get(YDOC_KEYS.schemaVersion)).toBe(3);
    expect(whiteboardTexts(copy, null)).toEqual(whiteboardTexts(source, null));
    expect(copy.share.has('elements')).toBe(false);
  });
});
