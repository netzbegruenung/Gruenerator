import { type PublishedSiteSnapshot } from '@gruenerator/contracts';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { sitePaths } from '../model/paths.js';
import { renderSitePage, type RenderSitePageInput } from '../server.js';
import { fullSnapshot, pagesSnapshot } from '../testing/fixtures.js';

import { SiteBody } from './SiteBody.js';

const links = { ...sitePaths('anna'), blog: null, report: null };
const body = (s: PublishedSiteSnapshot, pageId?: string, mode: 'public' | 'preview' = 'public') =>
  renderToStaticMarkup(
    <SiteBody snapshot={s} links={links} mode={mode} {...(pageId ? { pageId } : {})} />
  );
const headerOf = (markup: string) =>
  markup.slice(markup.indexOf('<header'), markup.indexOf('</header>'));
const footerOf = (markup: string) => markup.slice(markup.indexOf('<footer'));

const input = (o: Partial<RenderSitePageInput> = {}): RenderSitePageInput => ({
  snapshot: pagesSnapshot(),
  handle: 'anna',
  document: 'page',
  pageId: 'themen',
  origin: 'https://grsites.de',
  stylesheetHref: '/_site/site.css',
  fontUrl: (f) => `/api/fonts/${f}`,
  consentScriptSrc: '/_site/consent.js',
  reportEmail: 'melden@example.org',
  robots: 'noindex',
  ...o,
});

describe('further page', () => {
  const out = body(pagesSnapshot(), 'themen');

  it('opens with its title as the single h1, without a hero', () => {
    expect(out.match(/<h1/g)).toHaveLength(1);
    expect(out).toMatch(/<h1[^>]*>Meine Themen<\/h1>/);
    expect(out).not.toContain('data-block-type="hero"');
  });

  it('renders its blocks with h2 headings', () => {
    expect(out).toContain('data-block-id="tx2"');
    expect(out).toMatch(/<h2[^>]*>Verkehr<\/h2>/);
    expect(out).not.toContain('data-block-id="about"');
  });

  it('shows an empty page without breaking', () => {
    const s = pagesSnapshot();
    const emptied = {
      ...s,
      sections: {
        ...s.sections,
        pages: s.sections.pages.map((p) => (p.id === 'themen' ? { ...p, blocks: [] } : p)),
      },
    };
    const empty = body(emptied, 'themen');
    expect(empty).toMatch(/<h1[^>]*>Meine Themen<\/h1>/);
    expect(empty).not.toContain('<section');
  });

  it('renders the home page for an unknown page id', () => {
    expect(body(pagesSnapshot(), 'nope')).toBe(body(pagesSnapshot()));
    expect(body(pagesSnapshot(), 'nope')).toContain('data-block-type="hero"');
  });
});

describe('navigation', () => {
  it('stays the anchor navigation without further pages', () => {
    const header = headerOf(body(fullSnapshot()));
    expect(header).toContain('href="#ueber-mich"');
    expect(header).not.toContain('data-site-page');
    expect(header).not.toContain('<details');
    expect(footerOf(body(fullSnapshot()))).not.toContain('data-site-page');
  });

  it('lists the home page and every visible page', () => {
    const header = headerOf(body(pagesSnapshot()));
    expect(header).toContain('href="/anna" data-site-page="start"');
    expect(header).toContain('href="/anna/themen" data-site-page="themen"');
    expect(header).toContain('href="/anna/mitmachen" data-site-page="mitmachen"');
    expect(header).not.toContain('#ueber-mich');
  });

  it('keeps hidden pages out of header and footer', () => {
    const markup = body(pagesSnapshot(), undefined, 'preview');
    expect(markup).not.toContain('data-site-page="entwurf"');
    expect(markup).not.toContain('Entwurf');
  });

  it('marks the current page with aria-current', () => {
    const header = headerOf(body(pagesSnapshot(), 'themen'));
    const current = header.match(/<a [^>]*aria-current="page"[^>]*>/g) ?? [];
    expect(current.length).toBeGreaterThan(0);
    expect(current.every((a) => a.includes('data-site-page="themen"'))).toBe(true);
    const home = headerOf(body(pagesSnapshot()));
    expect(
      (home.match(/<a [^>]*aria-current="page"[^>]*>/g) ?? []).every((a) =>
        a.includes('data-site-page="start"')
      )
    ).toBe(true);
  });

  it('adds a script-free menu for small screens', () => {
    const header = headerOf(body(pagesSnapshot()));
    expect(header).toMatch(/<details[^>]*>\s*<summary[^>]*>Menü<\/summary>\s*<nav/);
    expect(header.match(/<nav /g)).toHaveLength(2);
    expect(header).not.toContain('<script');
  });

  it('points the contact pill at the current page, else at the home page', () => {
    expect(headerOf(body(pagesSnapshot()))).toContain('href="#kontakt"');
    const sub = headerOf(body(pagesSnapshot(), 'themen'));
    expect(sub).toContain('href="/anna#kontakt"');
  });

  it('has no contact pill when no page has a contact block', () => {
    const s = pagesSnapshot();
    const noContact = {
      ...s,
      sections: {
        ...s.sections,
        pages: s.sections.pages.map((p, i) =>
          i === 0 ? { ...p, blocks: p.blocks.filter((b) => b.type !== 'contact') } : p
        ),
      },
    };
    expect(headerOf(body(noContact, 'themen'))).not.toContain('#kontakt');
  });

  it('lists the pages in the footer', () => {
    const footer = footerOf(body(pagesSnapshot()));
    expect(footer).toContain('href="/anna/themen" data-site-page="themen"');
    expect(footer).toContain('Impressum');
  });

  it('uses the Austrian look in both countries', () => {
    const at = body(pagesSnapshot({ locale: 'de-AT' }), 'themen');
    expect(at).toContain('data-site-page="themen"');
    expect(at.match(/<h1/g)).toHaveLength(1);
  });
});

describe('page links', () => {
  it('resolves page: in an actions card and a callout', () => {
    const home = body(pagesSnapshot());
    expect(home).toMatch(
      /<a href="\/anna\/themen" data-site-page="themen"[^>]*data-field="blocks\.actions\.items\.a1\.link"/
    );
    const sub = body(pagesSnapshot(), 'themen');
    expect(sub).toMatch(
      /<a href="\/anna\/mitmachen" data-site-page="mitmachen"[^>]*>Zur Mitmach-Seite<\/a>/
    );
  });

  it('links the home page by its path', () => {
    const s = pagesSnapshot();
    const toHome = {
      ...s,
      sections: {
        ...s.sections,
        pages: s.sections.pages.map((p) =>
          p.id === 'themen'
            ? {
                ...p,
                blocks: p.blocks.map((b) =>
                  b.type === 'callout' ? { ...b, buttonUrl: 'page:start' } : b
                ),
              }
            : p
        ),
      },
    };
    expect(body(toHome, 'themen')).toContain('<a href="/anna" data-site-page="start"');
  });

  it('renders no link for a page that is not in the snapshot', () => {
    const s = pagesSnapshot();
    const broken = {
      ...s,
      sections: {
        ...s.sections,
        pages: s.sections.pages.map((p) =>
          p.id === 'themen'
            ? {
                ...p,
                blocks: p.blocks.map((b) =>
                  b.type === 'callout' ? { ...b, buttonUrl: 'page:gone' } : b
                ),
              }
            : p
        ),
      },
    };
    const out = body(broken, 'themen');
    expect(out).not.toContain('Zur Mitmach-Seite');
    expect(out).not.toContain('page:gone');
    // the callout has a title, so it stays; only the button goes
    expect(out).toContain('Mach mit');
  });
});

describe('renderSitePage for a page', () => {
  const html = (o?: Partial<RenderSitePageInput>) => renderSitePage(input(o)).html;

  it('titles and canonicalises the page', () => {
    const out = html();
    expect(out).toContain('<title>Meine Themen – Max Muster</title>');
    expect(out).toContain('<link rel="canonical" href="https://grsites.de/anna/themen"/>');
    expect(out).toContain('property="og:url" content="https://grsites.de/anna/themen"');
  });

  it('keeps the home meta for the home page', () => {
    const out = html({ document: 'home' });
    expect(out).toContain('<link rel="canonical" href="https://grsites.de/anna"/>');
  });

  it('falls back to the home page for an unknown page id', () => {
    const out = html({ pageId: 'nope' });
    expect(out).toContain('data-block-type="hero"');
    expect(out).toContain('<link rel="canonical" href="https://grsites.de/anna"/>');
  });

  it('adds the consent script only for a page with a visible feed', () => {
    expect(html({ pageId: 'mitmachen' })).toContain(
      '<script type="module" src="/_site/consent.js">'
    );
    expect(html({ pageId: 'themen' })).not.toContain('<script');
  });

  it('does not preload the portrait on a further page', () => {
    expect(html()).not.toContain('as="image"');
  });

  it('encodes the slug like the other paths', () => {
    expect(sitePaths('anna').page('a b')).toBe('/anna/a%20b');
  });
});
