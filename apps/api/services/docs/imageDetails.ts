/**
 * What a text that went through Markdown gets back from the document it
 * replaces: Markdown has no form for an image's credit and width, and reads a
 * quote's last line `— Name` as its source even where it was ordinary text.
 */
import { load, type Cheerio } from 'cheerio';

import type { AnyNode, Element } from 'domhandler';

// Only the em dash: a quoted dash list is stored as lines that start with `–`.
export const SOURCE_LINE = /^\s*—\s*(\S[\s\S]*)$/;

/** The Markdown trip percent-encodes an address; both sides compare encoded. */
export function sameAddress(src: string): string {
  try {
    return encodeURI(src).replace(/%25/g, '%');
  } catch {
    return src;
  }
}

/**
 * Carries `data-credit` and `data-wide` over to the images with the same `src`,
 * in order of occurrence. What `newHtml` already says about an image stays.
 */
export function keepImageDetails(oldHtml: string, newHtml: string): string {
  const old = load(oldHtml, null, false);
  const details = new Map<string, Array<{ credit: string | null; wide: string | null }>>();
  for (const img of old('img').toArray()) {
    const figure = old(img).closest('figure');
    const key = sameAddress(img.attribs.src ?? '');
    details.set(key, [
      ...(details.get(key) ?? []),
      { credit: figure.attr('data-credit') ?? null, wide: figure.attr('data-wide') ?? null },
    ]);
  }

  const $ = load(newHtml, null, false);
  let changed = false;
  for (const img of $('img').toArray()) {
    const kept = details.get(sameAddress(img.attribs.src ?? ''))?.shift();
    if (!kept?.credit && !kept?.wide) continue;
    // The document reads both only from a figure, for its first image.
    let figure = $(img).closest('figure');
    if (figure.find('img').first()[0] !== img) {
      $(img).wrap('<figure></figure>');
      figure = $(img).parent();
    }
    if (kept.credit && !figure.attr('data-credit')) figure.attr('data-credit', kept.credit);
    if (kept.wide && !figure.attr('data-wide')) figure.attr('data-wide', kept.wide);
    changed = true;
  }
  return changed ? $.html() : newHtml;
}

const collapse = (text: string): string => text.replace(/\s+/g, ' ').trim();

/** A quote's words, line breaks and blocks counted as blanks. */
function wordsOf(quote: Cheerio<AnyNode>): string {
  const copy = quote.clone();
  copy.find('br').replaceWith(' ');
  copy.find('p, li').append(' ');
  return collapse(copy.text());
}

/** The nodes of a paragraph's last line. */
function lastLine(paragraph: Cheerio<Element>): { nodes: AnyNode[]; br: number } {
  const all = paragraph.contents().toArray();
  const br = all.map((node) => 'name' in node && node.name === 'br').lastIndexOf(true);
  return { nodes: all.slice(br + 1), br };
}

interface OldQuote {
  source: string;
  /** The words before the source. */
  before: string;
  /** The line as it stood, when it was text and not a source. */
  line: string | null;
  used: boolean;
}

function oldQuotes(html: string): OldQuote[] {
  const $ = load(html, null, false);
  return $('blockquote')
    .toArray()
    .flatMap((element): OldQuote[] => {
      const quote = $(element).clone();
      const last = quote.children().last();
      if (last.is('footer')) {
        const source = collapse(last.text());
        last.remove();
        return [{ source, before: wordsOf(quote), line: null, used: false }];
      }
      if (!last.is('p')) return [];
      const { nodes, br } = lastLine(last);
      const source = SOURCE_LINE.exec($(nodes).text())?.[1];
      if (!source) return [];
      const line = $.html(nodes);
      $(last.contents().toArray().slice(Math.max(br, 0))).remove();
      return [{ source: collapse(source), before: wordsOf(quote), line, used: false }];
    });
}

/**
 * Turns a source the Markdown trip made out of ordinary text back into that
 * line. A source the old quote already had, or a new or changed `— X` line,
 * stays a source.
 */
function keepQuoteText(oldHtml: string, newHtml: string): string {
  if (!newHtml.includes('<footer')) return newHtml;
  const old = oldQuotes(oldHtml);
  const $ = load(newHtml, null, false);
  const sourced = $('blockquote')
    .toArray()
    .flatMap((element) => {
      const quote = $(element);
      const footer = quote.children('footer').last();
      if (!footer.length) return [];
      const copy = quote.clone();
      copy.children('footer').remove();
      return [{ quote, footer, source: collapse(footer.text()), before: wordsOf(copy) }];
    });

  // The words before the line tell two quotes apart; order only when they changed.
  const matches = new Map<(typeof sourced)[number], OldQuote>();
  for (const sameWords of [true, false]) {
    for (const found of sourced) {
      if (matches.has(found)) continue;
      const match = old.find(
        (quote) =>
          !quote.used &&
          quote.source === found.source &&
          (!sameWords || quote.before === found.before)
      );
      if (!match) continue;
      match.used = true;
      matches.set(found, match);
    }
  }

  let changed = false;
  for (const [{ quote, footer }, { line }] of matches) {
    if (line === null) continue;
    footer.remove();
    const last = quote.children().last();
    if (last.is('p')) last.append(`<br>${line}`);
    else quote.append(`<p>${line}</p>`);
    changed = true;
  }
  return changed ? $.html() : newHtml;
}

/** What every writer of a Markdown-edited document applies before storing it. */
export function keepWhatMarkdownLoses(oldHtml: string, newHtml: string): string {
  return keepImageDetails(oldHtml, keepQuoteText(oldHtml, newHtml));
}
