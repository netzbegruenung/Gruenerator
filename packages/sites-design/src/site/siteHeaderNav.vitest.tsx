import { type PublishedSiteSnapshot, type SiteNav } from '@gruenerator/contracts';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { sitePaths } from '../model/paths.js';
import { fullSnapshot, pagesSnapshot } from '../testing/fixtures.js';

import { SiteBody } from './SiteBody.js';

const links = { ...sitePaths('anna'), blog: null, report: null };
const header = (s: PublishedSiteSnapshot) => {
  const markup = renderToStaticMarkup(<SiteBody snapshot={s} links={links} mode="public" />);
  return markup.slice(markup.indexOf('<header'), markup.indexOf('</header>'));
};
const withNav = (s: PublishedSiteSnapshot, nav: SiteNav): PublishedSiteSnapshot => ({
  ...s,
  sections: { ...s.sections, nav },
});

describe('header menu settings', () => {
  it('keeps today’s menu without settings: default labels, contact as the button', () => {
    const out = header(fullSnapshot());
    expect(out).toContain('>Über mich<');
    expect(out).toContain('>Kontakt<');
    expect(out).toContain('site:bg-action');
    expect(header(withNav(fullSnapshot(), {}))).toBe(out);
  });

  it('renders a custom label and leaves a hidden entry out', () => {
    const out = header(
      withNav(fullSnapshot(), { labels: { about: 'Wer ich bin' }, hidden: ['themes'] })
    );
    expect(out).toContain('>Wer ich bin<');
    expect(out).not.toContain('>Über mich<');
    expect(out).not.toContain('>Themen<');
    expect(out).toContain('>Mitmachen<');
  });

  it('renders contact as a plain link with the highlight off, and can hide it', () => {
    const plain = header(withNav(fullSnapshot(), { contactHighlight: false }));
    expect(plain).toContain('>Kontakt<');
    expect(plain).not.toContain('site:bg-action');
    expect(header(withNav(fullSnapshot(), { hidden: ['contact'] }))).not.toContain('>Kontakt<');
  });

  it('applies to the page menu by page id', () => {
    const s = pagesSnapshot();
    const second = s.sections.pages[1]!;
    const out = header(
      withNav(s, { labels: { [second.id]: 'Neu benannt' }, hidden: [s.sections.pages[0]!.id] })
    );
    expect(out).toContain('>Neu benannt<');
    expect(out).not.toContain('>Startseite<');
    expect(header(withNav(s, { contactHighlight: false }))).not.toContain('site:bg-action');
  });
});
