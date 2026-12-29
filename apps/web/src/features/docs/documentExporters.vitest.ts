// @vitest-environment jsdom
import { BlockNoteEditor, defaultInlineContentSpecs, type PartialBlock } from '@blocknote/core';
import { docsEditorSchema } from '@gruenerator/docs';
import { createElement, Fragment, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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

type DocsBlock = PartialBlock<
  Schema['blockSchema'],
  Schema['inlineContentSchema'],
  Schema['styleSchema']
>;

function documentOf(blocks: DocsBlock[]) {
  const editor = BlockNoteEditor.create({ schema: docsEditorSchema });
  editor.replaceBlocks(editor.document, blocks);
  return editor.document;
}

// The document's visible text: every w:t of the docx element tree, without the
// attributes (an image's alt text repeats its caption there).
async function docxText(blocks: DocsBlock[]): Promise<string> {
  const paragraphs = await createDocxExporter().transformBlocks(documentOf(blocks));
  const texts: string[] = [];
  const walk = (node: unknown): void => {
    if (!node || typeof node !== 'object') return;
    const { rootKey, root } = node as { rootKey?: string; root?: unknown };
    if (rootKey === 'w:t' && Array.isArray(root)) {
      texts.push(...root.filter((part): part is string => typeof part === 'string'));
    }
    // Only the `root` tree is serialised; docx keeps copies under other keys.
    if (Array.isArray(node)) node.forEach(walk);
    else walk(root);
  };
  walk(paragraphs);
  return texts.join('|');
}

async function odtMarkup(exporter: ReturnType<typeof createOdtExporter>, blocks: DocsBlock[]) {
  const nodes = await exporter.transformBlocks(documentOf(blocks));
  return renderToStaticMarkup(createElement(Fragment, null, ...nodes));
}

const odtText = async (blocks: DocsBlock[]) =>
  (await odtMarkup(createOdtExporter(), blocks)).replace(/<[^>]*>/g, '|').replace(/\|+/g, '|');

const count = (haystack: string, needle: string) => haystack.split(needle).length - 1;

const IMAGE: DocsBlock = {
  type: 'image',
  props: { url: PNG_DATA_URL, caption: 'Am Fluss', credit: 'Foto: Anna' },
};
const ARTICLE: DocsBlock[] = [
  IMAGE,
  { type: 'quote', content: 'Wir bauen.', props: { cite: 'Anna, Sprecherin' } },
  { type: 'infoBox', content: 'Baubeginn: Mai' },
];

describe.each([
  ['DOCX', docxText],
  ['ODT', odtText],
])('%s export of article details', (format, exportText) => {
  beforeEach(() => {
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn(async () => ({ width: 1, height: 1, close: () => {} }))
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  it('writes caption, credit, quote source and info box once each, in order', async () => {
    const out = await exportText(ARTICLE);
    const texts = ['Am Fluss', 'Foto: Anna', '— Anna, Sprecherin', 'Baubeginn: Mai'];
    for (const text of texts) expect(count(out, text), text).toBe(1);
    const positions = texts.map((text) => out.indexOf(text));
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
  });

  it('writes a credit without a caption', async () => {
    const out = await exportText([
      { type: 'image', props: { url: PNG_DATA_URL, credit: 'Foto: Anna' } },
    ]);
    expect(count(out, 'Foto: Anna')).toBe(1);
  });

  it('keeps the rest of the document when an image cannot be loaded', async () => {
    vi.stubGlobal('fetch', async () => {
      throw new TypeError('Failed to fetch');
    });
    const url = 'https://example.org/bild.png';
    const out = await exportText([
      { type: 'image', props: { url, name: 'Radweg', caption: 'Am Fluss', credit: 'Foto: Anna' } },
      { type: 'paragraph', content: 'Danach' },
    ]);
    for (const text of ['Am Fluss', 'Foto: Anna', 'Danach']) expect(count(out, text), text).toBe(1);
    // docx builds a hyperlink's text only while packing, so only ODT shows it here.
    if (format === 'ODT') expect(out).toContain('Datei öffnen');
  });

  it('keeps formatting and lines in cited quotes and info boxes', async () => {
    const out = await exportText([
      {
        type: 'quote',
        content: [{ type: 'text', text: 'fett', styles: { bold: true } }],
        props: { cite: 'Anna' },
      },
      {
        type: 'infoBox',
        content: [
          { type: 'text', text: 'Beginn: Mai\nEnde: Juni ', styles: {} },
          { type: 'text', text: 'kursiv', styles: { italic: true } },
        ],
      },
    ]);
    for (const text of ['fett', '— Anna', 'Beginn: Mai', 'Ende: Juni', 'kursiv']) {
      expect(count(out, text), text).toBe(1);
    }
  });

  it('writes the source of a nested quote once', async () => {
    const out = await exportText([
      {
        type: 'paragraph',
        content: 'oben',
        children: [{ type: 'quote', content: 'unten', props: { cite: 'Anna' } }],
      },
    ]);
    expect(count(out, '— Anna')).toBe(1);
  });

  it('exports an empty info box', async () => {
    await expect(exportText([{ type: 'infoBox' }])).resolves.toBeDefined();
  });
});

describe('info box frame', () => {
  it('borders the DOCX paragraph and shades it with the background colour', async () => {
    const [box] = await createDocxExporter().transformBlocks(
      documentOf([{ type: 'infoBox', content: 'x', props: { backgroundColor: 'blue' } }])
    );
    const out = JSON.stringify(box);
    for (const side of ['w:top', 'w:left', 'w:bottom', 'w:right']) expect(out).toContain(side);
    expect(out).toContain('"rootKey":"w:shd"');
  });

  it('borders the ODT paragraph', async () => {
    const exporter = createOdtExporter();
    const markup = await odtMarkup(exporter, [{ type: 'infoBox', content: 'x' }]);
    const styleName = /text:style-name="([^"]+)"/.exec(markup)![1]!;
    const { automaticStyles } = exporter as unknown as {
      automaticStyles: Map<string, ReactNode>;
    };
    expect(renderToStaticMarkup(automaticStyles.get(styleName))).toContain('fo:border=');
  });
});

describe('nested quote in ODT', () => {
  it('indents quote and source alike', async () => {
    const markup = await odtMarkup(createOdtExporter(), [
      {
        type: 'paragraph',
        content: 'oben',
        children: [{ type: 'quote', content: 'unten', props: { cite: 'Anna' } }],
      },
    ]);
    expect(count(markup, '<text:tab>')).toBe(2);
  });
});

describe('image that cannot be decoded', () => {
  it('keeps caption and credit next to the DOCX file link', async () => {
    const out = await docxText([
      {
        type: 'image',
        props: { url: 'data:text/plain,x', caption: 'Am Fluss', credit: 'Foto: Anna' },
      },
    ]);
    expect(count(out, 'Am Fluss')).toBe(1);
    expect(count(out, 'Foto: Anna')).toBe(1);
  });
});

describe('images of the document', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('are loaded from their own address, never through a foreign proxy', async () => {
    const png = await (await fetch(PNG_DATA_URL)).blob();
    const requested: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      requested.push(String(url));
      return new Response(png);
    });
    const url = '/api/share/abc/preview';
    await createDocxExporter().resolveFile(url);
    await createOdtExporter().resolveFile(url);
    expect(requested).toEqual([url, url]);
  });
});
