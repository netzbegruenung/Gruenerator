import { describe, expect, it } from 'vitest';

import { snippetParts } from './searchSnippet';

const join = (parts: ReturnType<typeof snippetParts>) => parts.map((p) => p.text).join('');

describe('snippetParts', () => {
  it('drops markdown and line breaks', () => {
    const parts = snippetParts('## Plan\n**Berlin** ist [hier](https://x.de) `toll`', 'berlin');
    expect(join(parts)).toBe('Plan Berlin ist hier toll');
  });

  it('cuts a far-off hit to near the start, on a word boundary', () => {
    const text = `${'Wort '.repeat(40)}und dann Berlin am Ende`;
    const shown = join(snippetParts(text, 'Berlin'));
    expect(shown.startsWith('…')).toBe(true);
    expect(shown.indexOf('Berlin')).toBeLessThanOrEqual(26);
    expect(shown).toMatch(/^…Wort /);
  });

  it('marks every occurrence, also inside a longer word, ignoring case', () => {
    const parts = snippetParts('BERLIN und die Berliner Mauer', 'berlin');
    expect(parts.filter((p) => p.match).map((p) => p.text)).toEqual(['BERLIN', 'Berlin']);
    expect(join(parts)).toBe('BERLIN und die Berliner Mauer');
  });

  it('keeps the start of the text when the query does not occur', () => {
    expect(snippetParts('Nur ein Titel', 'berlin')).toEqual([
      { text: 'Nur ein Titel', match: false },
    ]);
  });

  it('does not stack a second ellipsis on the server’s one', () => {
    const shown = join(snippetParts(`...${'x '.repeat(30)}Berlin`, 'Berlin'));
    expect(shown.startsWith('……')).toBe(false);
  });
});
