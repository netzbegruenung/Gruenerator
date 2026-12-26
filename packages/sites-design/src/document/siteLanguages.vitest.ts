// @vitest-environment jsdom
import { SITE_LANGUAGES } from '@gruenerator/contracts';
import axe from 'axe-core';
import { describe, expect, it } from 'vitest';

import { siteFontFaceCss } from '../model/fonts.js';
import { renderSitePage, type RenderSitePageInput } from '../server.js';
import { fullSnapshot, textBlocksSnapshot } from '../testing/fixtures.js';

const render = (o: Partial<RenderSitePageInput> = {}) =>
  renderSitePage({
    snapshot: fullSnapshot(),
    handle: 'anna',
    document: 'home',
    origin: 'https://grsites.de',
    stylesheetHref: '/_site/site.abc.css',
    fontUrl: (f) => `/f/${f}`,
    consentScriptSrc: '/_site/consent.abc.js',
    reportEmail: 'melden@example.org',
    robots: 'noindex',
    ...o,
  }).html;
const parse = (html: string) => new DOMParser().parseFromString(html, 'text/html');
const menu = (doc: Document) => doc.querySelector('[data-language-menu]');

const languages = ['en', 'ar', 'leichte-sprache'] as const;
const easyText = {
  title: 'Max in Leichter Sprache',
  content: {
    type: 'doc' as const,
    content: [
      { type: 'paragraph' as const, content: [{ type: 'text' as const, text: 'Ein Satz.' }] },
    ],
  },
};

const notice = (doc: Document) => doc.querySelector('[data-translation-notice]');

describe('language versions', () => {
  it('a Website without versions has no menu and no alternates', () => {
    const doc = parse(render());
    expect(menu(doc)).toBeNull();
    expect(doc.querySelector('link[hreflang]')).toBeNull();
  });

  it('the German page links the translations in the header and Leichte Sprache in the footer', () => {
    const doc = parse(render({ languages }));
    const links = [...menu(doc)!.querySelectorAll('a')];
    expect(links.map((a) => [a.getAttribute('href'), a.textContent])).toEqual([
      ['/anna', '🇩🇪Deutsch'],
      ['/anna/en', '🇬🇧English'],
      ['/anna/ar', expect.stringContaining('العربية')],
    ]);
    const easy = doc.querySelector('footer a[href="/anna/leichte-sprache"]')!;
    expect(easy.textContent).toBe('Leichte Sprache');
    expect(links[0]!.getAttribute('aria-current')).toBe('page');
    expect(doc.documentElement.lang).toBe('de-DE');
  });

  it('an Austrian Website shows the Austrian flag for German', () => {
    const doc = parse(render({ languages, snapshot: fullSnapshot({ locale: 'de-AT' }) }));
    expect(menu(doc)!.querySelector('summary')!.textContent).toBe('Sprache: Deutsch🇦🇹');
  });

  it('a translation has its own language, canonical, words and way back to the original', () => {
    const doc = parse(render({ languages, language: 'en' }));
    expect(doc.documentElement.lang).toBe('en');
    expect(doc.documentElement.dataset.siteLocale).toBe('de-DE');
    expect(doc.querySelector('link[rel=canonical]')!.getAttribute('href')).toBe(
      'https://grsites.de/anna/en'
    );
    expect(
      [...doc.querySelectorAll('link[hreflang]')].map((l) => l.getAttribute('hreflang'))
    ).toEqual(['de', 'en', 'ar']);
    const hint = notice(doc)!;
    expect(hint.textContent).toContain('This page was translated with AI.');
    expect(hint.querySelector('a[hreflang=de]')!.getAttribute('href')).toBe('/anna');
    expect(hint.nextElementSibling!.tagName).toBe('FOOTER');
    expect(
      doc.querySelector('footer')!.querySelector('a[href="/anna/impressum"]')!.textContent
    ).toContain('German');
    expect(doc.body.textContent).not.toMatch(/Zum Inhalt springen|Instagram-Inhalte laden/);
  });

  it('the AI notice stands only on translations, and only while it is switched on', () => {
    expect(notice(parse(render({ languages })))).toBeNull();
    expect(
      notice(parse(render({ languages, language: 'en', translationNotice: false })))
    ).toBeNull();
  });

  it('on an own domain the versions sit at the root', () => {
    const doc = parse(
      render({ languages, language: 'en', atRoot: true, origin: 'https://www.anna.de' })
    );
    expect(doc.querySelector('link[rel=canonical]')!.getAttribute('href')).toBe(
      'https://www.anna.de/en'
    );
    expect(menu(doc)!.querySelector('a')!.getAttribute('href')).toBe('/');
  });

  it('Arabic runs from right to left and loads its letters, other languages do not', () => {
    const doc = parse(render({ languages, language: 'ar' }));
    expect(doc.documentElement.dir).toBe('rtl');
    expect(siteFontFaceCss('de-AT', (f) => f, 'ar')).toMatch(/NotoSansArabic-Bold.*unicode-range/);
    expect(siteFontFaceCss('de-DE', (f) => f, 'en')).toBe(siteFontFaceCss('de-DE', (f) => f));
    expect(parse(render({ languages, language: 'en' })).documentElement.dir).toBe('');
  });

  it('sets Cyrillic and, in Austria, Romanian in PT Sans alone', () => {
    for (const [locale, language] of [
      ['de-DE', 'uk'],
      ['de-AT', 'ru'],
      ['de-AT', 'ro'],
    ] as const)
      expect(siteFontFaceCss(locale, (f) => f, language)).not.toMatch(/Gotham|GrueneType/);
    expect(siteFontFaceCss('de-DE', (f) => f, 'ro')).toContain('GrueneTypeNeue');
  });

  it('Leichte Sprache is a German page of its own with the menu', () => {
    const doc = parse(
      render({ document: 'easy', languages, language: 'leichte-sprache', easyText })
    );
    expect(doc.documentElement.lang).toBe('de-DE');
    expect(doc.querySelector('h1')!.textContent).toBe('Max in Leichter Sprache');
    expect(doc.querySelector('main')!.textContent).toContain('Ein Satz.');
    expect(menu(doc)!.querySelector('[aria-current]')).toBeNull();
    expect(doc.querySelector('footer a[href="/anna/leichte-sprache"]')).toBeNull();
    expect(menu(doc)!.querySelector('summary')!.textContent).toBe('Sprache: Leichte Sprache🇩🇪');
    expect(doc.querySelector('link[rel=canonical]')!.getAttribute('href')).toBe(
      'https://grsites.de/anna/leichte-sprache'
    );
    expect(notice(doc)).toBeNull();
  });

  it('Leichte Sprache alone needs no menu in the header', () => {
    const doc = parse(render({ languages: ['leichte-sprache'] }));
    expect(menu(doc)).toBeNull();
    expect(doc.querySelector('footer a[href="/anna/leichte-sprache"]')).not.toBeNull();
  });

  it('impressum has no menu', () =>
    expect(menu(parse(render({ document: 'impressum', languages })))).toBeNull());

  it.each([...SITE_LANGUAGES.map((l) => l.code), 'leichte-sprache' as const])(
    'has no axe violation: %s',
    async (language) => {
      const easy = language === 'leichte-sprache';
      const html = render({
        snapshot: textBlocksSnapshot(),
        languages: [language],
        language,
        ...(easy ? { document: 'easy' as const, easyText } : {}),
      });
      const page = parse(html).documentElement;
      document.documentElement.innerHTML = page.innerHTML;
      document.documentElement.lang = page.lang;
      const { violations } = await axe.run(document, {
        rules: { 'color-contrast': { enabled: false } },
      });
      expect(violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
    }
  );
});
