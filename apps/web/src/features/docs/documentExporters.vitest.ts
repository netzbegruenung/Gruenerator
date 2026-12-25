// @vitest-environment jsdom
import { BlockNoteEditor, defaultInlineContentSpecs, type PartialBlock } from '@blocknote/core';
import { docsEditorSchema } from '@gruenerator/docs';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createDocxExporter, createOdtExporter } from './documentExporters';

type Schema = typeof docsEditorSchema;
type CustomInlineType = Exclude<
  keyof Schema['inlineContentSchema'],
  keyof typeof defaultInlineContentSpecs
>;

// One sample per custom inline type. A new type in the schema breaks the type
// check here and the key comparison below until it gets a sample (and with it
// an exporter mapping).
const CUSTOM_INLINE_SAMPLES = {
  mention: { type: 'mention', props: { userId: 'u1', userName: 'Erika Muster' } },
} satisfies Record<CustomInlineType, unknown>;

function documentWithEveryCustomType() {
  const editor = BlockNoteEditor.create({ schema: docsEditorSchema });
  const blocks = [
    {
      type: 'paragraph',
      content: ['Hallo ', ...Object.values(CUSTOM_INLINE_SAMPLES), '!'],
    },
  ] as PartialBlock<Schema['blockSchema'], Schema['inlineContentSchema'], Schema['styleSchema']>[];
  editor.replaceBlocks(editor.document, blocks);
  return editor.document;
}

describe('document exporters', () => {
  it('has a sample for every custom inline type of the editor schema', () => {
    const custom = Object.keys(docsEditorSchema.inlineContentSchema).filter(
      (type) => !(type in defaultInlineContentSpecs)
    );
    expect(Object.keys(CUSTOM_INLINE_SAMPLES).sort()).toEqual(custom.sort());
  });

  // transformBlocks is where every inline node is looked up in the mappings;
  // the file packaging after it (fonts, zip) is the same for every document.
  it('exports mentions to DOCX as @name text', async () => {
    const paragraphs = await createDocxExporter().transformBlocks(documentWithEveryCustomType());
    expect(JSON.stringify(paragraphs)).toContain('@Erika Muster');
  });

  it('exports mentions to ODT as @name text', async () => {
    const nodes = await createOdtExporter().transformBlocks(documentWithEveryCustomType());
    expect(renderToStaticMarkup(nodes)).toContain('@Erika Muster');
  });
});

const PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC';

// The exporter's own zip packaging needs a browser-only `buffer/` import, so the
// test reads the docx element tree transformBlocks produces: the image's
// wp:docPr attributes are serialised there as {"key":"descr","value":…}.
async function imageBlocks(props: { name?: string; caption?: string }): Promise<string> {
  vi.stubGlobal(
    'createImageBitmap',
    vi.fn(async () => ({ width: 1, height: 1, close: () => {} }))
  );
  const editor = BlockNoteEditor.create({ schema: docsEditorSchema });
  editor.replaceBlocks(editor.document, [
    { type: 'image', props: { url: PNG_DATA_URL, ...props } },
  ] as PartialBlock<Schema['blockSchema'], Schema['inlineContentSchema'], Schema['styleSchema']>[]);
  return JSON.stringify(await createDocxExporter().transformBlocks(editor.document));
}

describe('docx export image alt text', () => {
  afterEach(() => vi.unstubAllGlobals());

  it("takes the image's own alt (name) before the caption", async () => {
    const out = await imageBlocks({ name: 'Plakat mit Sonnenblume', caption: 'Abb. 1' });
    expect(out).toContain('"key":"descr","value":"Plakat mit Sonnenblume"');
    expect(out).not.toContain('"key":"descr","value":"Abb. 1"');
  });

  it('falls back to the caption without an own alt', async () => {
    expect(await imageBlocks({ caption: 'Abb. 1' })).toContain('"key":"descr","value":"Abb. 1"');
  });

  it('keeps the visible caption paragraph', async () => {
    const out = await imageBlocks({ name: 'Alt', caption: 'Abb. 1' });
    expect(out).toContain('"value":"Caption"');
    expect(out).toMatch(/"rootKey":"w:t".*Abb\. 1/);
  });
});
