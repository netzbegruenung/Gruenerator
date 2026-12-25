import { describe, expect, it } from 'vitest';

import { type RichTextDoc, type RichTextNode } from '../schemas/richtext.js';

import { siteMarkdownToRichText, siteRichTextToMarkdown } from './siteMarkdown.js';

const doc = (...content: RichTextNode[]): RichTextDoc => ({
  type: 'doc',
  content: [{ type: 'paragraph', content }],
});
const text = (value: string, mark?: 'bold' | 'italic'): RichTextNode => ({
  type: 'text',
  text: value,
  ...(mark ? { marks: [{ type: mark }] } : {}),
});
const roundTrip = (value: RichTextDoc) => siteMarkdownToRichText(siteRichTextToMarkdown(value));

describe('site Markdown', () => {
  it('keeps a mark whose text has a blank at its edge', () => {
    const value = doc(text('Ich will '), text('mehr Klimaschutz ', 'bold'), text('für alle.'));
    expect(siteRichTextToMarkdown(value)).toBe('Ich will **mehr Klimaschutz** für alle.');
    expect(roundTrip(value)).toEqual(
      doc(text('Ich will '), text('mehr Klimaschutz', 'bold'), text(' für alle.'))
    );
  });

  it.each([
    '3. Oktober: Fest im Park',
    '1) Punkt',
    '# Klima',
    '- kein Punkt',
    '+ mehr',
    '> größer',
    '---',
    '~~~',
    'Bürger*innen und Wähler*innen',
  ])('reads the paragraph „%s“ back as it is', (value) => {
    expect(roundTrip(doc(text(value)))).toEqual(doc(text(value)));
  });

  it('keeps such a line after a hard break and in a list item', () => {
    const broken = doc(text('Termine'), { type: 'hardBreak' }, text('1. Mai'));
    expect(roundTrip(broken)).toEqual(broken);
    const list: RichTextDoc = {
      type: 'doc',
      content: [
        {
          type: 'bulletList',
          content: [{ type: 'listItem', content: doc(text('1. Mai')).content }],
        },
      ],
    };
    expect(roundTrip(list)).toEqual(list);
  });

  it('keeps the first number of a list', () => {
    const list = siteMarkdownToRichText('3. drei\n4. vier');
    expect(list.content?.[0]?.attrs).toEqual({ start: 3 });
    expect(siteRichTextToMarkdown(list)).toBe('3. drei\n4. vier');
    expect(siteMarkdownToRichText('1. eins').content?.[0]?.attrs).toBeUndefined();
  });
});
