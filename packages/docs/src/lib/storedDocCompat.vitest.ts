// @vitest-environment jsdom
import {
  BlockNoteEditor,
  BlockNoteSchema,
  createInlineContentSpec,
  defaultBlockSpecs,
  defaultInlineContentSpecs,
  defaultStyleSpecs,
} from '@blocknote/core';
import { withCollaboration } from '@blocknote/core/yjs';
import * as Y from 'yjs';
import { afterEach, describe, expect, it } from 'vitest';

import fixture055 from './__fixtures__/yjsDoc-blocknote-0.55.json';

/**
 * Every stored document was written by an older BlockNote. Opening it in the
 * current one must not change it: y-prosemirror writes whatever the editor
 * normalises straight back into the shared Y.Doc, so a schema change that drops
 * or rewrites a node on load would rewrite the document for every collaborator,
 * and the next store persists it. The fixture covers every block, style and
 * inline type our schema allows (nesting, toggles, tables with spans and
 * colours, code with and without language, media, mention), written by 0.55.
 *
 * When a BlockNote upgrade turns this red, stop and find out what changed in
 * the stored shape before shipping — do not regenerate the fixture to make it
 * pass. Add a fixture for the new version next to it instead.
 *
 * Understood and accepted shape changes so far:
 * - 0.58 removed the `showPreview` prop from the image/video/audio block
 *   schemas upstream (release notes: "Custom media toolbars no longer support
 *   FilePreviewButton or the showPreview block property"). Documents written
 *   by 0.55 carry `showPreview: true` on their media blocks; the current
 *   schema no longer declares the prop, so the editor drops it on read and
 *   any edit re-serializes those blocks without it. The prop only toggled a
 *   media-toolbar preview button that 0.58 removed entirely, and nothing in
 *   this repo reads it. The fixture stays untouched as the historical record;
 *   `expected055` below encodes the change. A fixture written by 0.58 still
 *   needs to be added next to this one.
 */

// Same ProseMirror node as Mention.tsx; the React render is not needed here.
const Mention = createInlineContentSpec(
  {
    type: 'mention',
    propSchema: { userId: { default: '' }, userName: { default: 'Unbekannt' } },
    content: 'none',
  },
  {
    render: (ic) => {
      const span = document.createElement('span');
      span.textContent = `@${ic.props.userName}`;
      return { dom: span };
    },
  }
);

const schema = BlockNoteSchema.create({
  blockSpecs: defaultBlockSpecs,
  inlineContentSpecs: { ...defaultInlineContentSpecs, mention: Mention },
  styleSpecs: defaultStyleSpecs,
});

function fakeAwareness() {
  const states = new Map<number, Record<string, unknown>>();
  let local: Record<string, unknown> = {};
  return {
    getStates: () => states,
    getLocalState: () => local,
    setLocalStateField: (k: string, v: unknown) => {
      local = { ...local, [k]: v };
    },
    on: () => {},
    off: () => {},
  };
}

const editors: BlockNoteEditor<any, any, any>[] = [];

afterEach(() => {
  editors.splice(0).forEach((e) => e.unmount());
});

// The fixture went through JSON, so `undefined` fields are gone and sparse
// column widths are `null`; compare the editor's blocks in the same form.
const asStored = (blocks: unknown) => JSON.parse(JSON.stringify(blocks)) as unknown;

// The 0.55 fixture carries `showPreview` on its media blocks, a prop the
// current schema no longer declares (see the header comment). Strip it from
// the expectation — everywhere, at any depth — instead of touching the fixture.
const stripShowPreview = (node: unknown): unknown => {
  if (Array.isArray(node)) return node.map(stripShowPreview);
  if (!node || typeof node !== 'object') return node;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
    out[key] =
      key === 'props' && value && typeof value === 'object'
        ? Object.fromEntries(
            Object.entries(value as Record<string, unknown>).filter(([k]) => k !== 'showPreview')
          )
        : stripShowPreview(value);
  }
  return out;
};
const expected055 = stripShowPreview(fixture055.blocks);

function openStored(update: Uint8Array) {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, update);
  const fragment = doc.getXmlFragment(fixture055.fragment);
  const xmlBefore = fragment.toString();
  const writes: Uint8Array[] = [];
  doc.on('update', (u: Uint8Array) => writes.push(u));

  const editor = BlockNoteEditor.create(
    withCollaboration({
      schema,
      tables: { splitCells: true, cellBackgroundColor: true, cellTextColor: true, headers: true },
      collaboration: {
        fragment,
        user: { name: 'Test User', color: '#FF0000' },
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        provider: { awareness: fakeAwareness() } as any,
      },
    })
  );
  editors.push(editor);
  editor.mount(document.createElement('div'));
  return { doc, fragment, editor, xmlBefore, writes };
}

describe('documents stored by an older BlockNote', () => {
  const update = new Uint8Array(Buffer.from(fixture055.update, 'base64'));

  it(`opens a ${fixture055.writtenBy} document without writing to it`, async () => {
    const { fragment, xmlBefore, writes } = openStored(update);
    await new Promise((r) => setTimeout(r, 50));

    expect(writes).toHaveLength(0);
    expect(fragment.toString()).toBe(xmlBefore);
  });

  it(`reads every block of a ${fixture055.writtenBy} document unchanged`, () => {
    const { editor } = openStored(update);
    expect(asStored(editor.document)).toEqual(expected055);
  });

  it('an edit by the current version keeps the stored blocks intact', () => {
    const { doc, editor } = openStored(update);
    editor.insertBlocks(
      [{ type: 'paragraph', content: 'Neu' }],
      editor.document[editor.document.length - 1],
      'after'
    );

    const reopened = openStored(Y.encodeStateAsUpdate(doc)).editor.document;
    expect(asStored(reopened.slice(0, fixture055.blocks.length))).toEqual(expected055);
    expect(reopened).toHaveLength(fixture055.blocks.length + 1);
  });
});
