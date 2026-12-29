import { load } from 'cheerio';
import { Marked } from 'marked';

import { SOURCE_LINE, sameAddress } from './imageDetails.js';

// A leading paragraph whose entire content is a single bold run — e.g.
// `<p><strong>PRESSEMITTEILUNG</strong></p>`. The `\s*<\/p>` tail (no text after
// the bold) keeps this to bold-ONLY paragraphs, so an emphasised word at the
// start of a sentence is never mistaken for a heading. Backreference \1 forbids
// mismatched <strong>…</b>. Anchored at `^` so only the document's first block
// is eligible.
const LEADING_BOLD_PARAGRAPH =
  /^\s*<p(?:\s[^>]*)?>\s*<(strong|b)(?:\s[^>]*)?>([\s\S]*?)<\/\1>\s*<\/p>/i;

/**
 * Promotes a faux-heading to a real `<h1>`. AI generators (and pasted content)
 * sometimes lead with a bold run instead of a heading element; stored as-is it
 * seeds a plain paragraph, leaving the editor outline, exports, and the recent-
 * docs preview with no heading to anchor on (the bold collapses into the body and
 * glues onto the next block). When the content has NO heading at all, rewrite a
 * leading bold-only paragraph as `<h1>` so the headline is structural everywhere.
 *
 * The Yjs block injector only recognises `h1`–`h3`, so promote to `<h1>`.
 */
export function promoteLeadingBoldToHeading(html: string): string {
  if (/<h[1-6][\s/>]/i.test(html)) return html;
  return html.replace(LEADING_BOLD_PARAGRAPH, (match, _tag, inner: string) =>
    inner.trim() ? `<h1>${inner.trim()}</h1>` : match
  );
}

// The first line of an info box's quote (`docHtml.ts`). Read from the raw
// Markdown: a typed one arrives escaped (`\[!info\]`) and stays a quote.
const INFO_BOX_MARKER = /^\[!info\][ \t]*(?:\n|$)/i;

const markdown: Marked = new Marked(
  { breaks: true, gfm: true },
  {
    renderer: {
      blockquote({ text }) {
        if (!INFO_BOX_MARKER.test(text)) return false;
        const inner = markdown.parse(text.replace(INFO_BOX_MARKER, ''), { async: false });
        return `<aside data-block="info-box">\n${inner}</aside>\n`;
      },
    },
  }
);

/** A bare address as GFM links it; the footer keeps its text and so loses nothing. */
function isAutolink(href: string, text: string): boolean {
  return ['', 'mailto:', 'http://'].some(
    (prefix) => sameAddress(href) === sameAddress(prefix + text)
  );
}

/**
 * A quote's last line `— Name` says who said it (`siteMarkdown.ts`): it becomes
 * the `<footer>` the document keeps as the source. A quote of that line alone
 * stays text.
 */
function readQuoteSources(html: string): string {
  if (!html.includes('<blockquote')) return html;
  const $ = load(html, null, false);
  let found = false;
  for (const quote of $('blockquote').toArray()) {
    const last = $(quote).children().last();
    if (!last.is('p')) continue;
    const nodes = last.contents().toArray();
    const br = nodes.map((node) => 'name' in node && node.name === 'br').lastIndexOf(true);
    const line = nodes.slice(br + 1);
    // A source is plain text: a line with markup, or a link that would lose its
    // address, stays as it is.
    const plain = line.every(
      (node) =>
        node.type === 'text' ||
        ('name' in node &&
          node.name === 'a' &&
          isAutolink($(node).attr('href') ?? '', $(node).text()))
    );
    if (!plain) continue;
    const source = SOURCE_LINE.exec($(line).text())?.[1]?.trim();
    if (!source || (br < 0 && $(quote).children().length === 1)) continue;
    if (br < 0) last.remove();
    else $(nodes.slice(br)).remove();
    $(quote).append($('<footer>').text(source));
    found = true;
  }
  return found ? $.html() : html;
}

/**
 * Text that is Markdown, whatever its first character: a document's own Markdown
 * may open with a table or `<u>`, which `ensureHtml` would take for HTML.
 */
export function markdownToDocHtml(content: string): string {
  return readQuoteSources(markdown.parse(content, { async: false }));
}

/**
 * Normalizes free-form content (HTML, markdown, or plain prose) to HTML
 * suitable for storage in `collaborative_documents.content` and for seeding
 * Yjs state via `seedYjsState`.
 *
 * Plain prose is treated as valid markdown — `marked` wraps it as `<p>prose</p>`,
 * which is exactly what the Yjs HTML-block injector needs.
 */
export function ensureHtml(content: string): string {
  if (!content?.trim()) return '';
  const html = content.trim().startsWith('<') ? content : markdownToDocHtml(content);
  return promoteLeadingBoldToHeading(html);
}
