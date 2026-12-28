import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { type SiteFormat } from '@gruenerator/contracts';

import { formatUsesRaleway, nameLines } from '../../model/format.js';
import { sitePaths } from '../../model/paths.js';
import { renderSitePage, type RenderSitePageInput } from '../../server.js';
import { formatSnapshot, fullSnapshot } from '../../testing/fixtures.js';

import { FormatPage } from './FormatPage.js';

const FORMATS = [
  { kind: 'links', design: 'klar' },
  { kind: 'links', design: 'plakat' },
  { kind: 'links', design: 'kacheln' },
  { kind: 'card', design: 'karte' },
  { kind: 'card', design: 'bild' },
  { kind: 'card', design: 'plakat' },
] as const satisfies readonly SiteFormat[];

const render = (input: Pick<RenderSitePageInput, 'snapshot'> & Partial<RenderSitePageInput>) =>
  renderSitePage({
    document: 'home',
    handle: 'anna',
    origin: 'https://grsites.de',
    stylesheetHref: '/_site/site.css',
    fontUrl: (file) => `/_site/fonts/${file}`,
    consentScriptSrc: '/_site/consent.js',
    reportEmail: 'melden@example.org',
    robots: 'noindex',
    ...input,
  }).html;

const count = (html: string, pattern: RegExp) => html.match(pattern)?.length ?? 0;

describe('nameLines', () => {
  it.each([
    ['Anna Beispiel', ['Anna', 'Beispiel']],
    ['Hallo, ich bin Anna von der Au!', ['Anna', 'von der Au']],
    ['Anna Lena Beispiel-Muster', ['Anna Lena', 'Beispiel-Muster']],
    ['Anna Beispiel, MdB', ['Anna', 'Beispiel, MdB']],
    ['Anna von der Au (sie/ihr)', ['Anna', 'von der Au (sie/ihr)']],
    ['(ohne Namen)', ['(ohne', 'Namen)']],
    ['Grüne', ['Grüne']],
    ['von der Au', ['von der Au']],
    ['  ', []],
  ])('breaks %j before the last name', (title, lines) => expect(nameLines(title)).toEqual(lines));
});

describe('formatUsesRaleway', () => {
  it('only the German designs with a Raleway heading load it', () => {
    expect(FORMATS.filter((format) => formatUsesRaleway(format, 'de-DE'))).toEqual(
      FORMATS.filter((format) => format.design !== 'plakat')
    );
    expect(FORMATS.some((format) => formatUsesRaleway(format, 'de-AT'))).toBe(false);
    expect(formatUsesRaleway(undefined, 'de-DE')).toBe(false);
  });
});

describe('FormatPage', () => {
  const links = { ...sitePaths('anna'), blog: null, report: 'mailto:melden@example.org' };
  const snapshot = formatSnapshot({ kind: 'links', design: 'klar' });

  it('has the skip link, one main and the legal links, without the website header', () => {
    const html = renderToStaticMarkup(
      <FormatPage snapshot={snapshot} links={links} design="links-klar" tone="sand">
        <h1>Anna</h1>
      </FormatPage>
    );
    expect(count(html, /<main /g)).toBe(1);
    expect(html).toMatch(/<a href="#inhalt"/);
    expect(html).toMatch(/<main id="inhalt" tabindex="-1"/i);
    expect(html).toContain('data-format-tone="sand"');
    expect(html).toContain('data-format="links-klar"');
    for (const href of ['/anna/impressum', '/anna/datenschutz', 'mailto:melden@example.org'])
      expect(count(html, new RegExp(`href="${href}"`, 'g'))).toBe(1);
    expect(html).not.toContain('<header');
  });

  it('a design that draws the legal links itself leaves the footer out', () => {
    const html = renderToStaticMarkup(
      <FormatPage snapshot={snapshot} links={links} design="card-karte" tone="sand" footer={null}>
        <h1>Anna</h1>
      </FormatPage>
    );
    expect(html).not.toContain('<footer');
  });
});

describe('a form as a published page', () => {
  it.each(FORMATS)('$kind $design is drawn instead of the blocks', (format) => {
    const html = render({ snapshot: formatSnapshot(format) });
    expect(html).toContain(`data-format="${format.kind}-${format.design}"`);
    expect(html).not.toContain('data-block-type');
    expect(html).not.toMatch(/ style="/);
    expect(count(html, /<main /g)).toBe(1);
    expect(count(html, /<h1/g)).toBe(1);
    expect(html).toContain('href="/anna/impressum"');
    expect(html.includes('Raleway-Bold.woff2')).toBe(formatUsesRaleway(format, 'de-DE'));
  });

  it('preloads Raleway where the headings use it, and no portrait cut it may not draw', () => {
    const html = render({ snapshot: formatSnapshot({ kind: 'links', design: 'klar' }) });
    expect(html).toMatch(/<link rel="preload" as="font"[^>]*Raleway-Bold\.woff2/);
    expect(html).not.toContain('as="image"');
  });

  it('loads the share script only when it is given, and never on a website', () => {
    const snapshot = formatSnapshot({ kind: 'card', design: 'karte' });
    const shareScriptSrc = '/_site/share.js';
    expect(render({ snapshot, shareScriptSrc })).toContain('src="/_site/share.js"');
    expect(render({ snapshot })).not.toContain('<script');
    expect(render({ snapshot: fullSnapshot(), shareScriptSrc })).not.toContain('/_site/share.js');
    expect(render({ snapshot, shareScriptSrc, document: 'impressum' })).not.toContain(
      '/_site/share.js'
    );
  });

  it.each(['impressum', 'datenschutz'] as const)('%s renders as on a website', (document) => {
    const snapshot = formatSnapshot({ kind: 'card', design: 'karte' });
    const { format: _format, ...sections } = snapshot.sections;
    const html = render({ snapshot, document });
    expect(html).toBe(render({ snapshot: { ...snapshot, sections }, document }));
    expect(html).not.toContain('Raleway');
  });

  it('the blog of a form renders as on a website', () => {
    const snapshot = formatSnapshot({ kind: 'links', design: 'klar' });
    const { format: _format, ...sections } = snapshot.sections;
    const blog = {
      document: 'blog',
      blogView: { kind: 'index', index: { posts: [], page: 1, pageCount: 1, term: null } },
    } as const;
    expect(render({ snapshot, ...blog })).toBe(
      render({ snapshot: { ...snapshot, sections }, ...blog })
    );
  });
});
