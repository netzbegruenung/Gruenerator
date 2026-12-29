import { describe, it, expect } from 'vitest';

import { ensureHtml, promoteLeadingBoldToHeading } from './contentNormalization.js';

describe('promoteLeadingBoldToHeading', () => {
  it('promotes a leading bold-only paragraph to <h1>', () => {
    expect(promoteLeadingBoldToHeading('<p><strong>PRESSEMITTEILUNG</strong></p><p>Body</p>')).toBe(
      '<h1>PRESSEMITTEILUNG</h1><p>Body</p>'
    );
  });

  it('handles <b> as well as <strong>, and <p> attributes', () => {
    expect(promoteLeadingBoldToHeading('<p class="x"><b>Schlagzeile</b></p><p>Body</p>')).toBe(
      '<h1>Schlagzeile</h1><p>Body</p>'
    );
  });

  it('leaves content untouched when a real heading already exists', () => {
    const html = '<h1>Titel</h1><p><strong>x</strong></p>';
    expect(promoteLeadingBoldToHeading(html)).toBe(html);
  });

  it('does NOT promote bold that is only part of a sentence', () => {
    const html = '<p><strong>PM</strong> Entlastung folgt hier</p>';
    expect(promoteLeadingBoldToHeading(html)).toBe(html);
  });

  it('does NOT promote on mismatched bold tags', () => {
    const html = '<p><strong>x</b></p>';
    expect(promoteLeadingBoldToHeading(html)).toBe(html);
  });

  it('does NOT promote an empty bold run', () => {
    const html = '<p><strong>  </strong></p><p>Body</p>';
    expect(promoteLeadingBoldToHeading(html)).toBe(html);
  });
});

describe('ensureHtml', () => {
  it('promotes a faux-heading in already-HTML content', () => {
    expect(ensureHtml('<p><strong>Schlagzeile</strong></p><p>Body</p>')).toBe(
      '<h1>Schlagzeile</h1><p>Body</p>'
    );
  });

  it('returns empty string for blank input', () => {
    expect(ensureHtml('   ')).toBe('');
  });
});

describe('ensureHtml quote sources', () => {
  it.each(['> Zitat\n>\n> — Jo Kern', '> Zitat\n> — Jo Kern'])(
    'reads a last `— Name` line as the source: %j',
    (markdown) => {
      const html = ensureHtml(markdown);
      expect(html).toContain('<footer>Jo Kern</footer>');
      expect(html).toContain('<p>Zitat</p>');
      expect(html).not.toContain('—');
    }
  );

  it.each([
    '> — Jo Kern',
    '> Zitat\n>\n> - Punkt',
    '> Zitat\n> – Punkt',
    '> — nicht am Ende\n>\n> Zitat',
    'Zitat\n\n— Jo Kern',
  ])('leaves other dashes as text: %j', (markdown) => {
    expect(ensureHtml(markdown)).not.toContain('<footer>');
  });
});

describe('ensureHtml links in a source line', () => {
  it.each([
    ['> Zitat\n> — www.taz.de', 'www.taz.de'],
    ['> Zitat\n> — jo_kern@gruene.de', 'jo_kern@gruene.de'],
    ['> Zitat\n> — https://taz.de/Über', 'https://taz.de/Über'],
  ])('reads an autolinked address as part of the source: %j', (markdown, source) => {
    expect(ensureHtml(markdown)).toContain(`<footer>${source}</footer>`);
  });

  it('leaves a line with any other link as text', () => {
    const html = ensureHtml('> Zitat\n> — [taz](https://taz.de/x)');
    expect(html).toContain('<a href="https://taz.de/x">taz</a>');
    expect(html).not.toContain('<footer>');
  });
});
