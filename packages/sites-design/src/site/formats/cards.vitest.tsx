/** @jsxRuntime automatic @jsxImportSource react */
// @vitest-environment jsdom
import axe from 'axe-core';
import { QRCodeSVG } from 'qrcode.react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { type PublishedSiteSnapshot, type SiteCardFormat } from '@gruenerator/contracts';

import { renderSitePage, type RenderSitePageInput } from '../../server.js';
import { formatCases, formatSnapshot } from '../../testing/fixtures.js';

const ADDRESS = 'Musterweg 12, 12345 Musterstadt';
const BARE = {
  tagline: '',
  profile_image: '',
  contact_email: '',
  contact_phone: '',
  social_links: {},
};

const card = (
  design: SiteCardFormat['design'],
  format: Partial<SiteCardFormat> = { address: ADDRESS },
  patch: Partial<PublishedSiteSnapshot> = {}
) => formatSnapshot({ kind: 'card', design, ...format }, patch);

const render = (snapshot: PublishedSiteSnapshot, input: Partial<RenderSitePageInput> = {}) =>
  renderSitePage({
    snapshot,
    document: 'home',
    handle: 'anna',
    origin: 'https://grsites.de',
    stylesheetHref: '/_site/site.css',
    fontUrl: (file) => `/_site/fonts/${file}`,
    consentScriptSrc: '/_site/consent.js',
    reportEmail: 'melden@example.org',
    robots: 'noindex',
    shareScriptSrc: '/_site/share.js',
    ...input,
  }).html;

const dom = (html: string) => new DOMParser().parseFromString(html, 'text/html');

const qrPath = (svg: Element) => [...svg.querySelectorAll('path')].at(-1)!.getAttribute('d');

/** The modules a QR code of `url` has, to compare what the card draws against. */
function expectedQr(url: string) {
  const html = renderToStaticMarkup(<QRCodeSVG value={url} level="M" marginSize={4} />);
  const svg = dom(html).querySelector('svg')!;
  return { d: qrPath(svg), viewBox: svg.getAttribute('viewBox') };
}

describe.each(['karte', 'bild', 'plakat'] as const)('business card „%s“', (design) => {
  it('has no style attribute, one h1 and no duplicate id', () => {
    const html = render(card(design));
    expect(html).not.toMatch(/ style="/);
    const ids = [...dom(html).querySelectorAll('[id]')].map((el) => el.id);
    expect(ids).toEqual([...new Set(ids)]);
    expect(dom(html).querySelectorAll('h1')).toHaveLength(1);
  });

  it.each([
    ['grsites.de/anna', {}, 'https://grsites.de/anna'],
    ['www.anna.de', { origin: 'https://www.anna.de', atRoot: true }, 'https://www.anna.de/'],
  ])('draws a QR code of %s with four modules of margin', (label, input, url) => {
    const svg = dom(render(card(design), input)).querySelector('svg[role="img"]')!;
    expect(svg.getAttribute('aria-label')).toBe(`QR-Code zu ${label}`);
    const expected = expectedQr(url);
    expect(svg.getAttribute('viewBox')).toBe(expected.viewBox);
    expect(qrPath(svg)).toBe(expected.d);
  });

  it('leaves out every element without a value', () => {
    const page = dom(render(card(design, {}, BARE)));
    expect(page.querySelector('a[href^="tel:"]')).toBeNull();
    expect(page.querySelector('a[href^="mailto:"]:not(footer a)')).toBeNull();
    expect(page.querySelector('a[href*="openstreetmap"]')).toBeNull();
    expect(page.querySelector('address')).toBeNull();
    expect(page.querySelector('[data-field="tagline"]')).toBeNull();
    expect(page.querySelector('[data-intro]')).toBeNull();
    expect(page.querySelectorAll('p:empty, ul:empty, nav:empty')).toHaveLength(0);
  });

  it('shows the values, with the fields the editor opens', () => {
    const snapshot = card(design, { address: ADDRESS, intro: 'Für sichere Radwege.' });
    const page = dom(render(snapshot));
    expect(page.querySelector('[data-intro]')!.textContent).toBe('Für sichere Radwege.');
    for (const field of ['site_title', 'tagline', 'contact_phone', 'contact_email'])
      expect(page.querySelector(`[data-field="${field}"]`), field).not.toBeNull();
    expect(page.querySelector('a[href^="tel:"]')).not.toBeNull();
    expect(page.querySelector('a[href*="openstreetmap"]')!.getAttribute('href')).toBe(
      `https://www.openstreetmap.org/search?query=${encodeURIComponent(ADDRESS)}`
    );
    expect(page.querySelector('a[href="/anna/kontakt.vcf"]')).not.toBeNull();
    for (const href of ['/anna/impressum', '/anna/datenschutz'])
      expect(page.querySelectorAll(`a[href="${href}"]`)).toHaveLength(1);
  });

  it('keeps the share button hidden for the script, with what it shares', () => {
    const page = dom(render(card(design)));
    const button = page.querySelector('button[data-site-share]')!;
    expect(button.hasAttribute('hidden')).toBe(true);
    expect(button.getAttribute('type')).toBe('button');
    expect(button.getAttribute('data-share-url')).toBe('https://grsites.de/anna');
    expect(button.getAttribute('data-share-title')).toBe('Jonas Berger');
    const status = button.parentElement!.querySelector('[data-site-share-status]')!;
    expect(status.getAttribute('role')).toBe('status');
  });
});

describe.each(['karte', 'bild'] as const)('turning the „%s“ card without a script', (design) => {
  it('has both sides and links between them', () => {
    const page = dom(render(card(design)));
    for (const id of ['vorn', 'qr']) {
      const side = page.getElementById(id)!;
      expect(side.getAttribute('tabindex'), id).toBe('-1');
    }
    expect(page.querySelector('a[data-site-flip][href="#qr"]')).not.toBeNull();
    expect(page.querySelector('a[data-site-flip][href="#vorn"]')).not.toBeNull();
    expect(page.getElementById('qr')!.querySelector('svg[role="img"]')).not.toBeNull();
  });
});

describe('„Bild“', () => {
  it('draws the landscape without a photo and the photo instead of it', () => {
    const without = dom(render(card('bild', {}, { profile_image: '' })));
    expect(without.getElementById('vfHimmel')).not.toBeNull();
    expect(without.querySelector('img')).toBeNull();
    const photo = dom(render(card('bild')));
    expect(photo.getElementById('vfHimmel')).toBeNull();
    expect(photo.querySelectorAll('img')).toHaveLength(1);
  });

  it('cuts the photo at the chosen focus', () => {
    const snapshot = card('bild');
    snapshot.sections.profileImageFocus = { x: 25, y: 75 };
    const photo = dom(render(snapshot)).querySelector('[data-field="profile_image"] img')!;
    expect(photo.classList.contains('site-focus-25-75')).toBe(true);
  });

  it('credits an Unsplash photo at the photo', () => {
    const url = 'https://images.unsplash.com/photo-1500000000000-abcdef123456?ixid=M3w1MDB8MHwx';
    const credit = { photographer: 'Erika Muster', profileUrl: 'https://unsplash.com/@erika' };
    // The snapshot takes library pictures only, so the address is set past the schema.
    const html = render(
      { ...card('bild'), profile_image: url },
      {
        imageCredits: { [url]: credit },
      }
    );
    expect(dom(html).querySelector('a[href="https://unsplash.com/@erika"]')).not.toBeNull();
  });
});

describe('„Plakat“', () => {
  const stripes = (snapshot: PublishedSiteSnapshot) =>
    dom(render(snapshot)).querySelectorAll('nav[aria-label="Kontakt"] a');

  it('has four stripes, three without a phone number and only saving with a name alone', () => {
    expect(stripes(card('plakat'))).toHaveLength(4);
    expect(stripes(card('plakat', { address: ADDRESS }, { contact_phone: '' }))).toHaveLength(3);
    expect(stripes(card('plakat', {}, BARE))).toHaveLength(1);
  });

  it('shows its QR code without a target and has no side to turn to', () => {
    const page = dom(render(card('plakat')));
    expect(page.querySelector('svg[role="img"]')).not.toBeNull();
    expect(page.querySelector('[data-site-flip], #qr, #vorn')).toBeNull();
  });
});

describe('accessibility', () => {
  const cases = formatCases('de-DE').filter(({ name }) =>
    /^card-.*-(ohne-kurztext|mit-kurztext|nur-name)$/.test(name)
  );

  it.each(cases)('$name has no axe violations', async ({ snapshot }) => {
    const parsed = dom(render(snapshot));
    window.document.replaceChild(
      window.document.importNode(parsed.documentElement, true),
      window.document.documentElement
    );
    const result = await axe.run(window.document, {
      iframes: false,
      runOnly: {
        type: 'tag',
        values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'],
      },
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(result.violations).toEqual([]);
    expect(result.passes.length).toBeGreaterThan(10);
  });
});
