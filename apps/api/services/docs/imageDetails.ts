/**
 * An image's credit and width have no Markdown form, so a text that went
 * through Markdown gets them back from the document it replaces.
 */
import { load } from 'cheerio';

/** The Markdown trip percent-encodes an address; both sides compare encoded. */
function sameAddress(src: string): string {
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
  const details = new Map<string, Array<{ credit?: string; wide?: string }>>();
  for (const img of old('img').toArray()) {
    const figure = old(img).closest('figure');
    const key = sameAddress(img.attribs.src ?? '');
    details.set(key, [
      ...(details.get(key) ?? []),
      { credit: figure.attr('data-credit'), wide: figure.attr('data-wide') },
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
