/**
 * Seeded pages read back unchanged (#6572). The API tells a chat sharepic's
 * canvas that the editor never touched from one it did by comparing the live
 * pages with the pages its newest version wrote (`sharepicCanvasFollow.ts`):
 * if the codec changed a value on the way in, every canvas would look edited.
 */
import { isDeepStrictEqual } from 'node:util';

import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';

import { SAMPLE_STATE } from './canvasDoc.testUtils.js';
import { applyDeckChangesToDoc, readMergedState } from './internalApi.js';

const composedPage = (): Record<string, unknown> => ({
  ...SAMPLE_STATE(),
  imageInstances: [
    { id: 'img1', src: '/api/share/x/download', x: 0, y: 0, crop: null, filters: [] },
  ],
  backgroundColor: '#005437',
  hasBackgroundImage: false,
  currentImageSrc: null,
  fontScale: 1.25,
  emptyList: [],
  nested: { a: [{ b: [1, 2, { c: null }] }] },
});

const comparable = (pages: Array<{ configId: string; state: Record<string, unknown> }>) =>
  pages.map((p) => ({ configId: p.configId, state: p.state }));

describe('seeded canvas pages', () => {
  it('read back exactly as written, page by page', () => {
    const written = [
      { id: 'seed-0', configId: 'freeform', state: composedPage() },
      { id: 'seed-1', configId: 'freeform', state: { ...composedPage(), headline: 'Zwei' } },
    ];
    const doc = new Y.Doc();
    applyDeckChangesToDoc(doc, { seedPages: written });
    const read = readMergedState(doc).pages;
    expect(isDeepStrictEqual(comparable(read), comparable(written))).toBe(true);
  });

  it('read back exactly as written after the pages were replaced', () => {
    const doc = new Y.Doc();
    applyDeckChangesToDoc(doc, {
      seedPages: [{ id: 'seed-0', configId: 'freeform', state: composedPage() }],
    });
    const replaced = [{ id: 'seed-0', configId: 'freeform', state: { ...composedPage(), x: 9 } }];
    applyDeckChangesToDoc(doc, { replacePages: replaced });
    expect(isDeepStrictEqual(comparable(readMergedState(doc).pages), comparable(replaced))).toBe(
      true
    );
  });
});
