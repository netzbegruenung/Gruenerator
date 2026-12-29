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
      { type: 'infoBox', content: 'Baubeginn im Mai' },
      {
        type: 'image',
        props: { url: '/a.jpg', name: 'Fluss', caption: 'Am Fluss', credit: 'Foto: Anna' },
      },
    ];
    const plain = create();
    plain.replaceBlocks(plain.document, blocks);
    const result = markdown(blocks);
    expect(result).toBe(plain.blocksToMarkdownLossy(plain.document));
    expect(result).toContain('Baubeginn im Mai');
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
