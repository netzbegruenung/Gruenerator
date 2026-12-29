import {
  cleanHTMLToMarkdown,
  type BlockNoteEditor,
  type BlockSchema,
  type InlineContentSchema,
  type StyleSchema,
} from '@blocknote/core';

/**
 * BlockNote's Markdown only reads the `p`, list, code, table and quote children
 * of a `<blockquote>`, so the `<footer>` holding the source is dropped. Writes it
 * as the quote's last line `— Name` instead, the form the server uses. Patched on
 * the editor because exports, the chat and xl-ai all call this method.
 */
export function keepQuoteSourcesInMarkdown<
  B extends BlockSchema,
  I extends InlineContentSchema,
  S extends StyleSchema,
>(editor: BlockNoteEditor<B, I, S>): void {
  editor.blocksToMarkdownLossy = (blocks) => {
    const template = document.createElement('template');
    template.innerHTML = editor.blocksToHTMLLossy(blocks);
    template.content.querySelectorAll('blockquote > footer').forEach((footer) => {
      const line = document.createElement('p');
      line.textContent = `— ${footer.textContent}`;
      footer.replaceWith(line);
    });
    return cleanHTMLToMarkdown(template.innerHTML);
  };
}
