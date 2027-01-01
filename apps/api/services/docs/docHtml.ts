/**
 * A document's HTML (`blockNoteToHtml`, escaped) as Markdown or plain text.
 */
import { load } from 'cheerio';
import TurndownService from 'turndown';

const turndown = new TurndownService({
  headingStyle: 'atx',
  bulletListMarker: '-',
  codeBlockStyle: 'fenced',
});
// Plain Turndown has no table rule and flattens a table into run-on text —
// written back, an edit elsewhere in the document would destroy it. Kept as
// raw HTML, it survives the markdown round trip (marked passes HTML through).
// Markdown has no underline either.
turndown.keep(['table', 'u']);
turndown.addRule('strikethrough', {
  filter: ['s', 'del'],
  replacement: (content) => `~~${content}~~`,
});
turndown.addRule('checkbox', {
  filter: (node) => node.nodeName === 'INPUT' && node.getAttribute('type') === 'checkbox',
  replacement: (_content, node) => ((node as Element).hasAttribute('checked') ? '[x] ' : '[ ] '),
});
// Directly below an item's text, Markdown only reads a numbered list as one when
// it starts at 1; any other needs the blank line, or it becomes part of the text.
turndown.addRule('nestedListWithStart', {
  filter: (node) =>
    node.nodeName === 'OL' && node.parentNode?.nodeName === 'LI' && node.hasAttribute('start'),
  replacement: (content) => `\n\n${content}\n\n`,
});
// Captions and quote sources in the article forms of `siteMarkdown.ts`:
// `![alt](src "Unterschrift")` and `> — Name`. `ensureHtml` reads them back.
turndown.addRule('captionedImage', {
  filter: (node) => node.nodeName === 'FIGURE' && node.firstChild?.nodeName === 'IMG',
  replacement: (content, node) => {
    const img = node.firstChild as Element;
    const caption = (node as Element).querySelector('figcaption')?.textContent?.trim();
    if (!caption) return `\n\n${content}\n\n`;
    // Turndown escapes only the quotes of a title; marked keeps an entity as one.
    img.setAttribute('title', caption.replace(/\\/g, '\\\\').replace(/&(?=#?\w+;)/g, '&amp;'));
    return `\n\n${turndown.turndown(img.outerHTML)}\n\n`;
  },
});
turndown.addRule('quoteSource', {
  filter: (node) => node.nodeName === 'FOOTER' && node.parentNode?.nodeName === 'BLOCKQUOTE',
  replacement: (content) => `\n\n— ${content}\n\n`,
});
// A box keeps its empty lines. Turndown writes each break as two blanks and a
// newline, and two of those in a row would end the paragraph.
const quoted = (content: string): string =>
  content
    .replace(/^\n+|\n+$/g, '')
    .replace(/(?: {2}\n){2,}/g, (run) => `  \n${'<br>'.repeat(run.length / 3 - 1)}`)
    .replace(/^/gm, '> ');
turndown.addRule('quote', {
  filter: 'blockquote',
  replacement: (content) => `\n\n${quoted(content)}\n\n`,
});
turndown.addRule('infoBox', {
  filter: (node) => node.nodeName === 'ASIDE' && node.getAttribute('data-block') === 'info-box',
  replacement: (content) => `\n\n> [!info]\n${quoted(content)}\n\n`,
});
// Turndown leaves typed markup alone, and marked would read it as HTML.
const escapeMarkdown = turndown.escape.bind(turndown);
turndown.escape = (text) =>
  escapeMarkdown(text)
    .replace(/<(?=[a-z/!?])/gi, '\\<')
    .replace(/&(?=#?\w+;)/g, '\\&');

export function docHtmlToMarkdown(html: string): string {
  return html.trim() ? turndown.turndown(html) : '';
}

/** One line of text; blocks and cells stay separate words. */
export function docHtmlToText(html: string): string {
  const $ = load(html, null, false);
  $('br').replaceWith(' ');
  $('p, h1, h2, h3, h4, h5, h6, li, td, th, pre, blockquote, figcaption').prepend(' ').append(' ');
  return $.root().text().replace(/\s+/g, ' ').trim();
}
