import {
  cleanHTMLToMarkdown,
  markdownToHTML,
  type BlockNoteEditor,
  type BlockSchema,
  type InlineContentSchema,
  type StyleSchema,
} from '@blocknote/core';

// Stands in for `[!info]` while BlockNote converts: it would escape the brackets
// on the way out, and on the way back a typed `\[!info\]` must stay a quote.
const INFO_BOX = 'GRUENERATORINFOBOX';
const WRITTEN_MARKER = new RegExp(`${INFO_BOX}\\\\?(?=\\n|$)`, 'g');
const READ_MARKER = /^([ \t]*(?:(?:[-*+]|\d+\.)[ \t]+)?>[ \t]?)\[!info\][ \t]*$/gim;

/**
 * BlockNote's Markdown only reads the `p`, list, code, table and quote children
 * of a `<blockquote>`, so the `<footer>` holding the source is dropped, and it
 * has no form for an info box. Writes the source as the quote's last line
 * `— Name` and the box as a `> [!info]` quote, as the server does, and reads the
 * box back. Patched on the editor because exports, the chat and xl-ai all call
 * these methods.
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
    template.content.querySelectorAll('aside[data-block="info-box"]').forEach((box) => {
      const quote = document.createElement('blockquote');
      quote.append(...box.childNodes);
      const first = quote.querySelector('p') ?? quote;
      first.prepend(INFO_BOX, document.createElement('br'));
      box.replaceWith(quote);
    });
    return cleanHTMLToMarkdown(template.innerHTML).replace(WRITTEN_MARKER, '[!info]');
  };

  // The prototype's: a second patch must not wrap the first.
  const parse = Object.getPrototypeOf(editor).tryParseMarkdownToBlocks as (
    markdown: string
  ) => ReturnType<typeof editor.tryParseMarkdownToBlocks>;
  editor.tryParseMarkdownToBlocks = (markdown) => {
    const marked = markdown.replace(READ_MARKER, `$1${INFO_BOX}`);
    if (marked === markdown) return parse.call(editor, markdown);
    const template = document.createElement('template');
    template.innerHTML = markdownToHTML(marked);
    template.content.querySelectorAll('blockquote').forEach((quote) => {
      const first = quote.querySelector('p');
      const start = first?.firstChild;
      if (!first || !start?.textContent?.startsWith(INFO_BOX)) return;
      start.textContent = start.textContent.slice(INFO_BOX.length).replace(/^\n/, '');
      if (!start.textContent) start.remove();
      if (first.firstChild?.nodeName === 'BR') first.firstChild.remove();
      const box = document.createElement('aside');
      box.setAttribute('data-block', 'info-box');
      box.append(...quote.childNodes);
      quote.replaceWith(box);
    });
    // A marker that was no quote's first line, e.g. inside a code block.
    return editor.tryParseHTMLToBlocks(template.innerHTML.replaceAll(INFO_BOX, '[!info]'));
  };
}
