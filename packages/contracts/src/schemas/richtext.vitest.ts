import { describe, expect, it } from 'vitest';

import {
  boundedRichTextDoc,
  emptyRichTextDoc,
  getRichTextLength,
  isSafeLinkHref,
  richTextDocFromPlainText,
  richTextDocSchema,
  RICH_TEXT_LINK_MAX_LENGTH,
} from './richtext.js';

const withLink = (attrs: Record<string, unknown> | undefined) => ({
  type: 'doc',
  content: [
    {
      type: 'paragraph',
      content: [{ type: 'text', text: 'Wahlprogramm', marks: [{ type: 'link', attrs }] }],
    },
  ],
});

describe('link mark', () => {
  it('accepts web, mail and phone links and keeps their attrs', () => {
    for (const href of [
      'https://gruene.at/programm',
      'http://a.org',
      'mailto:a@b.at',
      'tel:+4312345',
    ]) {
      const doc = richTextDocSchema.parse(withLink({ href, target: '_blank' }));
      expect(doc.content?.[0]?.content?.[0]?.marks?.[0]).toEqual({
        type: 'link',
        attrs: { href, target: '_blank' },
      });
    }
  });

  it('refuses script, data, relative, padded and oversized targets', () => {
    const refused = [
      'javascript:alert(1)',
      ' JavaScript:alert(1)',
      'data:text/html,<script>1</script>',
      '/intern',
      '//evil.example',
      'https://',
      ' https://a.org',
      'https://a.org ',
      `https://a.org/${'x'.repeat(RICH_TEXT_LINK_MAX_LENGTH)}`,
    ];
    for (const href of refused) {
      expect(richTextDocSchema.safeParse(withLink({ href })).success, href).toBe(false);
    }
    expect(richTextDocSchema.safeParse(withLink(undefined)).success).toBe(false);
    expect(richTextDocSchema.safeParse(withLink({ href: 5 })).success).toBe(false);
  });

  it('still refuses unknown marks and bad heading levels', () => {
    expect(
      richTextDocSchema.safeParse({
        type: 'doc',
        content: [{ type: 'text', text: 'x', marks: [{ type: 'code' }] }],
      }).success
    ).toBe(false);
    expect(
      richTextDocSchema.safeParse({
        type: 'doc',
        content: [{ type: 'heading', attrs: { level: 1 } }],
      }).success
    ).toBe(false);
  });
});

describe('isSafeLinkHref', () => {
  it('allows only http(s), mailto and tel', () => {
    expect(isSafeLinkHref('https://gruene.at')).toBe(true);
    expect(isSafeLinkHref('mailto:a@b.at')).toBe(true);
    expect(isSafeLinkHref('tel:+43 1 234')).toBe(true);
    expect(isSafeLinkHref('javascript:void(0)')).toBe(false);
    expect(isSafeLinkHref('https://')).toBe(false);
    expect(isSafeLinkHref(undefined)).toBe(false);
    expect(isSafeLinkHref(null)).toBe(false);
  });
});

describe('helpers', () => {
  it('measures, bounds and builds docs', () => {
    const doc = richTextDocFromPlainText('Eins\nzwei\n\nDrei');
    expect(getRichTextLength(doc)).toBe('Einszwei Drei'.length);
    expect(boundedRichTextDoc(5).safeParse(doc).success).toBe(false);
    expect(boundedRichTextDoc(50).safeParse(doc).success).toBe(true);
    expect(emptyRichTextDoc()).toEqual({ type: 'doc', content: [{ type: 'paragraph' }] });
  });
});
