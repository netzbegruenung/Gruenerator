// @vitest-environment jsdom
import { BlockNoteEditor, type PartialBlock } from '@blocknote/core';
import { describe, expect, it } from 'vitest';

import { docsEditorSchema } from '../components/editor/schema';

import { keepQuoteSourcesInMarkdown } from './quoteSourceMarkdown';

type Schema = typeof docsEditorSchema;
type Block = PartialBlock<
  Schema['blockSchema'],
  Schema['inlineContentSchema'],
  Schema['styleSchema']
>;

const create = () => BlockNoteEditor.create({ schema: docsEditorSchema });

function markdown(blocks: Block[]) {
  const editor = create();
  keepQuoteSourcesInMarkdown(editor);
  editor.replaceBlocks(editor.document, blocks);
  return editor.blocksToMarkdownLossy(editor.document);
}

describe('keepQuoteSourcesInMarkdown', () => {
  it('writes the source as the last line of the quote', () => {
    expect(
      markdown([
        { type: 'quote', content: 'Wir fahren Rad.', props: { cite: 'Anna, Sprecherin' } },
        { type: 'paragraph', content: 'Ende' },
      ])
    ).toBe('> Wir fahren Rad.\n> \n> — Anna, Sprecherin\n\nEnde\n');
  });

  it('keeps the source of a passed quote and of a nested one', () => {
    const editor = create();
    keepQuoteSourcesInMarkdown(editor);
    editor.replaceBlocks(editor.document, [
      {
        type: 'bulletListItem',
        content: 'Punkt',
        children: [{ type: 'quote', content: 'Innen', props: { cite: 'Ben' } }],
      },
    ]);
    expect(editor.blocksToMarkdownLossy(editor.document)).toContain('— Ben');
    expect(editor.blocksToMarkdownLossy(editor.document[0]!.children)).toContain('— Ben');
  });

  it('leaves everything else as BlockNote writes it', () => {
    const blocks: Block[] = [
      { type: 'heading', content: 'Titel' },
      { type: 'quote', content: 'Ohne Quelle' },
      {
        type: 'image',
        props: { url: '/a.jpg', name: 'Fluss', caption: 'Am Fluss', credit: 'Foto: Anna' },
      },
    ];
    const plain = create();
    plain.replaceBlocks(plain.document, blocks);
    const result = markdown(blocks);
    expect(result).toBe(plain.blocksToMarkdownLossy(plain.document));
    expect(result).toContain('Am Fluss');
  });

  it('keeps the footer form of the HTML export', () => {
    const editor = create();
    keepQuoteSourcesInMarkdown(editor);
    editor.replaceBlocks(editor.document, [
      { type: 'quote', content: 'Ja', props: { cite: 'Anna' } },
    ]);
    editor.blocksToMarkdownLossy();
    expect(editor.blocksToHTMLLossy()).toContain('<footer>Anna</footer></blockquote>');
  });
});

describe('info box in Markdown', () => {
  const editor = () => {
    const created = create();
    keepQuoteSourcesInMarkdown(created);
    return created;
  };
  const roundTrip = (blocks: Block[]) => {
    const e = editor();
    e.replaceBlocks(e.document, blocks);
    const md = e.blocksToMarkdownLossy(e.document);
    return { md, back: e.tryParseMarkdownToBlocks(md) };
  };

  it('is written as `> [!info]`, as the server writes it', () => {
    expect(roundTrip([{ type: 'infoBox', content: 'Baubeginn im Mai' }]).md).toBe(
      '> [!info]\n> Baubeginn im Mai\n'
    );
  });

  it('is read back with styles, links and line breaks', () => {
    const { back } = roundTrip([
      {
        type: 'infoBox',
        content: [
          { type: 'text', text: 'Fett', styles: { bold: true } },
          ' und ',
          { type: 'link', href: 'https://a.de/x', content: 'Link' },
          ' dazu\n[!info]',
        ],
      },
      { type: 'paragraph', content: 'Ende' },
    ]);
    expect(back).toMatchObject([
      {
        type: 'infoBox',
        content: [
          { text: 'Fett', styles: { bold: true } },
          { text: ' und ' },
          { type: 'link', href: 'https://a.de/x' },
          { text: ' dazu\n[!info]' },
        ],
      },
      { type: 'paragraph' },
    ]);
  });

  it('leaves a quote that only says [!info] a quote', () => {
    const { back } = roundTrip([{ type: 'quote', content: '[!info]\nweiter' }]);
    expect(back).toMatchObject([{ type: 'quote', content: [{ text: '[!info]\nweiter' }] }]);
  });

  // Markdown keeps no blanks at the start of a line, so those come back without.
  it.each([
    ['', ''],
    ['# x', '# x'],
    [' - x', '- x'],
    ['- x', '- x'],
    ['1. x', '1. x'],
    ['> x', '> x'],
    ['|a|b|', '|a|b|'],
    ['\n', '\n'],
    ['\nx', '\nx'],
    ['x\n', 'x\n'],
    ['    x', 'x'],
    ['a\n- b\n# c', 'a\n- b\n# c'],
    ['---', '---'],
    ['GRUENERATORINFOBOX', 'GRUENERATORINFOBOX'],
  ])('survives the round trip with %j, alone and in a list item', (content, text) => {
    const box: Block = { type: 'infoBox', content };
    const nested: Block = { type: 'bulletListItem', content: 'Punkt', children: [box] };
    for (const block of [box, nested]) {
      const { md, back } = roundTrip([block]);
      expect(md).not.toContain('\uE000');
      expect(md).toContain('> [!info]');
      if (content !== 'GRUENERATORINFOBOX') expect(md).not.toContain('GRUENERATOR');
      // BlockNote's Markdown writes a quote below a list item after the list.
      const found = back.at(-1);
      expect(found?.type).toBe('infoBox');
      expect((found?.content as { text: string }[]).map((part) => part.text).join('')).toBe(text);
    }
  });

  it('keeps the dashes of a list written into a box, as the server does', () => {
    expect(editor().tryParseMarkdownToBlocks('> [!info]\n> - a\n> - **b**\n')).toMatchObject([
      {
        type: 'infoBox',
        content: [{ text: '– a\n– ' }, { text: 'b', styles: { bold: true } }],
      },
    ]);
  });

  it('keeps the marker as text inside a code block', () => {
    const md = '```\n> [!info]\n```';
    expect(editor().tryParseMarkdownToBlocks(md)).toMatchObject([
      { type: 'codeBlock', content: [{ text: '> [!info]' }] },
    ]);
  });
});
