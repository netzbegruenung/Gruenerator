/**
 * Guards patches/domutils@3.2.2.patch (GHSA-42h4-gpjh-8xhf): cheerio's `.find()` calls
 * domutils' `removeSubsets()`, which took quadratic time on nested outside HTML.
 */
import * as cheerio from 'cheerio';
import { describe, expect, it } from 'vitest';

describe('cheerio .find() on the patched domutils', () => {
  it('stays fast on many nodes inside deeply nested ones', () => {
    const n = 5_000;
    // xmlMode uses htmlparser2, which keeps the nesting; the unpatched version needs seconds.
    const $ = cheerio.load('<b>'.repeat(n) + '<i><span></span></i>'.repeat(n), { xmlMode: true });
    const roots = $('i');
    const start = performance.now();
    expect(roots.find('span')).toHaveLength(n);
    expect(performance.now() - start).toBeLessThan(1_000);
  });

  it('still returns each match once when the roots contain each other', () => {
    const $ = cheerio.load(
      '<div id="a"><div id="b"><p>1</p></div><p>2</p></div><div id="c"><p>3</p></div>'
    );
    const texts = $('div')
      .find('p')
      .toArray()
      .map((el) => $(el).text());
    expect(texts).toEqual(['1', '2', '3']);
  });
});
