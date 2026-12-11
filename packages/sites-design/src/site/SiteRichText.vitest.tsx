import { type RichTextDoc } from '@gruenerator/contracts';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { SiteRichText } from './SiteRichText.js';

const withLink = (href: unknown): RichTextDoc => ({
  type: 'doc',
  content: [
    {
      type: 'paragraph',
      content: [{ type: 'text', text: 'Programm', marks: [{ type: 'link', attrs: { href } }] }],
    },
  ],
});
const html = (doc: RichTextDoc) => renderToStaticMarkup(<SiteRichText content={doc} />);

describe('SiteRichText links', () => {
  it('renders a safe link with nofollow and no target', () => {
    const out = html(withLink('https://gruene.at/programm'));
    expect(out).toContain(
      '<a href="https://gruene.at/programm" rel="nofollow noopener">Programm</a>'
    );
    expect(out).not.toContain('target=');
  });

  it('renders mail and phone links', () => {
    expect(html(withLink('mailto:a@b.at'))).toContain('href="mailto:a@b.at"');
    expect(html(withLink('tel:+4312345'))).toContain('href="tel:+4312345"');
  });

  it('renders an unsafe or missing target as plain text', () => {
    for (const href of [
      'javascript:alert(1)',
      'data:text/html,x',
      '/intern',
      ' https://a.org',
      undefined,
    ]) {
      const out = html(withLink(href));
      expect(out, String(href)).not.toContain('<a');
      expect(out, String(href)).not.toContain('href=');
      expect(out, String(href)).toContain('Programm');
    }
  });
});
