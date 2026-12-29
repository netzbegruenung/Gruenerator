// @vitest-environment jsdom
import { BlockNoteEditor } from '@blocknote/core';
import { docMarkdownToArticle } from '@gruenerator/contracts/site-markdown';
import { docsEditorSchema, keepQuoteSourcesInMarkdown } from '@gruenerator/docs';
import { describe, expect, it } from 'vitest';

describe('publish to blog', () => {
  it('reads the quote source of the editor Markdown', () => {
    const editor = BlockNoteEditor.create({ schema: docsEditorSchema });
    keepQuoteSourcesInMarkdown(editor);
    editor.replaceBlocks(editor.document, [
      { type: 'quote', content: 'Wir fahren Rad.', props: { cite: 'Anna, Sprecherin' } },
    ]);
    const { body } = docMarkdownToArticle(editor.blocksToMarkdownLossy(editor.document), 'Titel');
    expect(body.content).toEqual([
      {
        type: 'blockquote',
        attrs: { cite: 'Anna, Sprecherin' },
        content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Wir fahren Rad.' }] }],
      },
    ]);
  });
});
