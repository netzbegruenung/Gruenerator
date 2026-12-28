import { describe, expect, it } from 'vitest';

import { cleanTextForEmbedding, collapseBlankLines, removeMarkdownImages } from './cleaning.js';

describe('cleanTextForEmbedding — wide gaps separate words, they never join them (#6797)', () => {
  // Joining `lowercase  lowercase` was meant for OCR splits ("No  vember"). In the
  // indexed corpus it only ever hit real word gaps, so it is gone.
  it.each([
    ['rsinfrastruktur konsequent  auszubauen', 'rsinfrastruktur konsequent auszubauen'],
    [
      'Zur Prävention vor  eintretenden Katastrophen',
      'Zur Prävention vor eintretenden Katastrophen',
    ],
    [
      'Gebäude   kühler   gehalten. Wir   müssen   Hitze   in   Innenräumen   auch   ohne',
      'Gebäude kühler gehalten. Wir müssen Hitze in Innenräumen auch ohne',
    ],
    ['denn  Klimaschutz\tmuss \t endlich', 'denn Klimaschutz\tmuss endlich'],
  ])('%s', (line, expected) => {
    expect(cleanTextForEmbedding(line, true)).toBe(expected);
    expect(cleanTextForEmbedding(line, false).replace(/\t/g, ' ')).toBe(
      expected.replace(/\t/g, ' ')
    );
  });

  it('keeps paragraph breaks between lowercase words (#3573)', () => {
    const text = 'wir fordern\n\ndie stadt\n\näpfel\n\nbirnen';
    expect(cleanTextForEmbedding(text, true)).toBe(text);
    expect(cleanTextForEmbedding('fordern\n\ndie', false)).toBe('fordern die');
    expect(cleanTextForEmbedding('fordern\ndie', true)).toBe('fordern\ndie');
  });
});

describe('cleanTextForEmbedding — existing behaviour unchanged', () => {
  it('removes null bytes', () => {
    expect(cleanTextForEmbedding('a\0b')).toBe('ab');
  });

  it('removes leading whitespace after newlines', () => {
    expect(cleanTextForEmbedding('a\n   b', true)).toBe('a\nb');
  });

  it('dehyphenates words split across a line break', () => {
    expect(cleanTextForEmbedding('Klima-\nschutz')).toBe('Klimaschutz');
  });

  it('collapses a run of spaces to one when preserveStructure is false', () => {
    expect(cleanTextForEmbedding('A   B', false)).toBe('A B');
  });

  it('leaves blank lines untouched when preserveStructure is true (collapseBlankLines only runs otherwise)', () => {
    expect(cleanTextForEmbedding('a\n\n\n\nb', true)).toBe('a\n\n\n\nb');
  });

  it('flattens newlines to spaces when preserveStructure is false', () => {
    expect(cleanTextForEmbedding('a\n\n\n\nb', false)).toBe('a b');
  });

  it('preserves a page marker line exactly when preserveStructure is true', () => {
    expect(cleanTextForEmbedding('## Seite 3\ntext', true)).toBe('## Seite 3\ntext');
  });

  it('removes markdown images', () => {
    expect(cleanTextForEmbedding('a ![alt](x.png) b')).toBe('a  b');
  });
});

describe('collapseBlankLines', () => {
  it('collapses 3+ consecutive newlines to 2', () => {
    expect(collapseBlankLines('a\n\n\n\nb')).toBe('a\n\nb');
  });

  it('leaves a single blank line untouched', () => {
    expect(collapseBlankLines('a\n\nb')).toBe('a\n\nb');
  });
});

describe('removeMarkdownImages', () => {
  it('removes an inline markdown image', () => {
    expect(removeMarkdownImages('a ![alt](x.png) b')).toBe('a  b');
  });

  it('removes an HTML img tag', () => {
    expect(removeMarkdownImages('a <img src="x.png"> b')).toBe('a  b');
  });
});
