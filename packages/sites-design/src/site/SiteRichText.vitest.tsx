// @vitest-environment jsdom
import { type ArticleDoc, type ArticleNode, type RichTextDoc } from '@gruenerator/contracts';
import axe from 'axe-core';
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

const cell = (type: ArticleNode['type'], value: string, attrs = {}): ArticleNode => ({
  type,
  attrs: { colspan: 1, rowspan: 1, ...attrs },
  content: [{ type: 'paragraph', content: [{ type: 'text', text: value }] }],
});
const table: ArticleNode = {
  type: 'table',
  content: [
    { type: 'tableRow', content: [cell('tableHeader', 'Jahr'), cell('tableHeader', 'Betrag')] },
    { type: 'tableRow', content: [cell('tableCell', '2026', { colspan: 2 })] },
  ],
};

describe('SiteRichText tables', () => {
  const doc: ArticleDoc = { type: 'doc', content: [table, table] };
  const out = renderToStaticMarkup(<SiteRichText content={doc} />);

  it('heads the columns and scrolls in a region the keyboard reaches', () => {
    const page = new DOMParser().parseFromString(out, 'text/html');
    const regions = [...page.querySelectorAll('[role="region"]')];
    expect(regions.map((region) => region.getAttribute('aria-label'))).toEqual([
      'Tabelle',
      'Tabelle 2',
    ]);
    expect(regions[0]!.getAttribute('tabindex')).toBe('0');
    expect([...regions[0]!.querySelectorAll('th')].map((th) => th.getAttribute('scope'))).toEqual([
      'col',
      'col',
    ]);
    expect(regions[0]!.querySelector('td')!.getAttribute('colspan')).toBe('2');
    expect(regions[0]!.querySelector('td')!.hasAttribute('rowspan')).toBe(false);
  });

  it('has no axe violations', async () => {
    document.body.innerHTML = `<main><h1>Artikel</h1>${out}</main>`;
    document.title = 'Artikel';
    document.documentElement.lang = 'de';
    const result = await axe.run(document, {
      runOnly: {
        type: 'tag',
        values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'],
      },
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(result.violations).toEqual([]);
  });
});

describe('SiteRichText header column', () => {
  it('heads the rows, the first one too', () => {
    const row = (name: string): ArticleNode => ({
      type: 'tableRow',
      content: [cell('tableHeader', name), cell('tableCell', '1')],
    });
    const out = renderToStaticMarkup(
      <SiteRichText
        content={{ type: 'doc', content: [{ type: 'table', content: [row('a'), row('b')] }] }}
      />
    );
    expect(out.match(/scope="\w+"/g)).toEqual(['scope="row"', 'scope="row"']);
  });
});
