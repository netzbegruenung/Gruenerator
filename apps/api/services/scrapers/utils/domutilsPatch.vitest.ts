/**
 * Guards patches/domutils@3.2.2.patch: on deeply nested outside HTML, domutils 3.2.2
 * took quadratic time or overflowed the stack (advisories listed in pnpm-workspace.yaml).
 */
import * as cheerio from 'cheerio';
import * as domutils from 'domutils';
import { describe, expect, it } from 'vitest';

describe('cheerio on the patched domutils', () => {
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

  const nested = (depth: number) =>
    cheerio.load('<b>'.repeat(depth) + '<i>x</i><u></u>', { xmlMode: true });

  it('reads and searches deeply nested documents without overflowing the stack', () => {
    const $ = nested(20_000);
    const { children } = $.root()[0];
    expect(domutils.textContent(children)).toBe('x');
    expect(domutils.getText(children)).toBe('x');
    expect(domutils.innerText(children)).toBe('x');
    expect(domutils.existsOne((el) => el.name === 'u', children)).toBe(true);
    expect(domutils.findOne((el) => el.name === 'none', children)).toBeNull();
  });

  it('searches and compares deeply nested nodes in linear time', () => {
    const $ = nested(40_000);
    const { children } = $.root()[0];
    // The unpatched version needs about 2 s for the three together.
    const start = performance.now();
    const [i] = domutils.findAll((el) => el.name === 'i', children);
    const [u] = domutils.find((el) => 'name' in el && el.name === 'u', children, true, 1);
    // DocumentPosition.PRECEDING, a const enum that isolatedModules cannot read.
    expect(domutils.compareDocumentPosition(i, u)).toBe(2);
    expect(performance.now() - start).toBeLessThan(500);
  });
});
