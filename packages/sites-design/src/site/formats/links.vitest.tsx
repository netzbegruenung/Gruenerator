// @vitest-environment jsdom
import axe from 'axe-core';
import { describe, expect, it } from 'vitest';

import { type PublishedSiteSnapshot, type SiteVariant } from '@gruenerator/contracts';

import { formatPostDay } from '../../model/blog.js';
import { formatLinks, type SiteFormatArticles } from '../../model/format.js';
import { renderSitePage } from '../../server.js';
import {
  formatArticles,
  formatCases,
  formatSnapshot,
  withBlock,
  withoutBlock,
} from '../../testing/fixtures.js';

type Design = 'klar' | 'plakat' | 'kacheln';

const VARIANTS = ['hell', 'leuchtend', 'dunkel'] as const satisfies readonly SiteVariant[];

const snap = (design: Design, patch: Partial<PublishedSiteSnapshot> = {}) =>
  formatSnapshot({ kind: 'links', design }, patch);

const render = (snapshot: PublishedSiteSnapshot, articles?: SiteFormatArticles) =>
  renderSitePage({
    snapshot,
    handle: 'anna',
    document: 'home',
    origin: 'https://grsites.de',
    stylesheetHref: '/_site/site.css',
    fontUrl: (file) => `/_site/fonts/${file}`,
    consentScriptSrc: '/_site/consent.js',
    reportEmail: 'melden@example.org',
    robots: 'noindex',
    ...(articles ? { articles } : {}),
  }).html;

const parse = (html: string) => new DOMParser().parseFromString(html, 'text/html');
const main = (html: string) => parse(html).querySelector('main')!;
const hrefs = (root: ParentNode) =>
  [...root.querySelectorAll('a')].map((a) => a.getAttribute('href') ?? '');
const texts = (root: ParentNode, selector: string) =>
  [...root.querySelectorAll(selector)].map((el) => el.textContent?.trim());

const action = (id: string, text: string, link: string) => ({ id, imageUrl: '', text, link });
const withActions = (design: Design, items: ReturnType<typeof action>[]) =>
  withBlock(snap(design), 'actions', { items });

const nothing = {
  tagline: '',
  profile_image: '',
  contact_email: '',
  contact_phone: '',
  social_links: {},
};

describe('formatLinks', () => {
  it('keeps only actions with a text and a target that leads off the page', () => {
    const snapshot = withActions('klar', [
      action('a', '  ', 'https://gruene.de/a'),
      action('b', 'Ohne Ziel', ''),
      action('c', 'Anker', '#kontakt'),
      action('d', 'Seite', 'page:themen'),
      action('e', 'Skript', 'javascript:alert(1)'),
      action('f', 'Mitmachen', 'https://gruene.de/mitmachen'),
      action('g', 'Schreib mir', 'mailto:anna@example.org'),
    ]);
    expect(formatLinks(snapshot)).toEqual([
      {
        id: 'f',
        label: 'Mitmachen',
        href: 'https://gruene.de/mitmachen',
        field: 'blocks.actions.items.f.text',
      },
      {
        id: 'g',
        label: 'Schreib mir',
        href: 'mailto:anna@example.org',
        field: 'blocks.actions.items.g.text',
      },
    ]);
  });

  it('stops at six', () => {
    const items = [1, 2, 3, 4, 5, 6, 7].map((n) => action(`a${n}`, `${n}`, 'https://gruene.de'));
    expect(formatLinks(withActions('klar', items))).toHaveLength(6);
  });
});

describe('formatPostDay', () => {
  const now = new Date('2026-12-28T08:00:00Z');

  it('says „Heute“ by the day in the Website’s time zone', () => {
    expect(formatPostDay('2026-12-27T23:30:00Z', 'de-DE', now)).toBe('Heute');
    expect(formatPostDay('2026-12-27T22:30:00Z', 'de-DE', now)).toBe('27. Dezember 2026');
    expect(formatPostDay('2026-12-27T23:30:00Z', 'de-AT', now)).toBe('Heute');
  });
});

describe.each(['klar', 'plakat'] as const)('%s with fixed links', (design) => {
  const page = () => main(render(snap(design)));

  it('draws the first link as the main one, themes after the second', () => {
    const rows = [...page().querySelectorAll('[data-links] > li')];
    expect(rows.map((row) => row.querySelector('a, summary')!.textContent!.trim())).toEqual([
      'Im Wahlkampf mithelfen',
      'Triff mich vor Ort',
      'Meine Themen',
      'Mitglied werden',
      'Spenden',
    ]);
  });

  it('opens the themes without a script, and leaves them out without a titled theme', () => {
    const details = page().querySelector('details')!;
    expect(details.hasAttribute('open')).toBe(false);
    expect(details.textContent).toContain('Text zu Thema 1');

    const untitled = withBlock(snap(design), 'themes', { items: [] });
    expect(main(render(untitled)).querySelector('details')).toBeNull();
    expect(main(render(withoutBlock(snap(design), 'themes'))).querySelector('details')).toBeNull();
  });

  it('copes with one link, none and six', () => {
    const one = withoutBlock(
      withActions(design, [action('a', 'Nur eins', 'https://gruene.de')]),
      'themes'
    );
    expect(main(render(one)).querySelectorAll('[data-links] > li')).toHaveLength(1);

    const none = withoutBlock(withoutBlock(snap(design), 'actions'), 'themes');
    expect(main(render(none)).querySelector('[data-links]')).toBeNull();

    const six = [1, 2, 3, 4, 5, 6].map((n) => action(`a${n}`, `Link ${n}`, 'https://gruene.de'));
    expect(main(render(withActions(design, six))).querySelectorAll('[data-links] a')).toHaveLength(
      6
    );
  });

  it('offers sharing, hidden until the script shows it', () => {
    const button = page().ownerDocument.querySelector('[data-site-share]')!;
    expect(button.hasAttribute('hidden')).toBe(true);
    expect(button.getAttribute('data-share-title')).toBe('Jonas Berger');
    expect(button.getAttribute('data-share-url')).toBeTruthy();
    expect(
      page().ownerDocument.querySelector('[data-site-share-status][role="status"]')
    ).not.toBeNull();
  });

  it('marks the fields a click in the editor opens', () => {
    const html = render(snap(design));
    for (const field of [
      'site_title',
      'tagline',
      'contact_email',
      'contact_phone',
      'social_links.instagram',
      'blocks.actions.items.l1.text',
      'blocks.themes.items.t1.title',
    ])
      expect(html).toContain(`data-field="${field}"`);
  });

  it('leaves no empty list behind with a name only', () => {
    const bare = withoutBlock(withoutBlock(snap(design, nothing), 'actions'), 'themes');
    const doc = parse(render(bare));
    expect(doc.querySelectorAll('main img, main ul:empty, main section')).toHaveLength(0);
    expect(doc.querySelectorAll('main li:not(footer li)')).toHaveLength(0);
  });
});

describe.each(['klar', 'plakat'] as const)('%s live', (design) => {
  const live = (patch: Partial<SiteFormatArticles> = {}) =>
    main(render(snap(design), { ...formatArticles(), ...patch }));

  it('shows the three newest articles, „Alle Artikel“ and the first fixed links', () => {
    const page = live();
    const fixed = design === 'klar' ? 2 : 1;
    const links = hrefs(page.querySelector('[data-live]')!);
    expect(links.filter((href) => href.startsWith('/anna/blog/'))).toHaveLength(3);
    expect(links).toContain('/anna/blog');
    expect(links.filter((href) => href.startsWith('https://gruene.de/'))).toHaveLength(fixed);
    expect(page.querySelector('[data-links]')).toBeNull();
    expect(page.querySelector('details')).toBeNull();
    expect(page.textContent).toContain('Neu im Blog');
    expect(page.textContent).not.toContain('Beiträge');
  });

  it('copes with a single article and no fixed link', () => {
    const snapshot = withoutBlock(snap(design), 'actions');
    const { posts } = formatArticles();
    const page = main(render(snapshot, { ...formatArticles(), posts: posts.slice(0, 1) }));
    expect(hrefs(page.querySelector('[data-live]')!).sort()).toEqual([
      ...['/anna/blog', '/anna/blog/artikel-1'],
    ]);
    expect(page.querySelectorAll('[data-live] ul:empty')).toHaveLength(0);
  });

  it('keeps the fixed links while there is no article', () => {
    expect(live({ posts: [] }).querySelector('[data-links]')).not.toBeNull();
    expect(live({ posts: [] }).querySelector('[data-live]')).toBeNull();
  });
});

describe('the colours', () => {
  const tone = (design: Design, variant: SiteVariant) =>
    parse(render(snap(design, { variant })))
      .querySelector('[data-format]')!
      .getAttribute('data-format-tone');

  it('takes the page tone from the variant', () => {
    expect(VARIANTS.map((v) => tone('klar', v))).toEqual(['sand', 'eukalyptus', 'tanne']);
    expect(VARIANTS.map((v) => tone('plakat', v))).toEqual(['sand', 'gruen', 'tanne']);
  });
});

describe('Klar', () => {
  it('has no empty frame without a portrait', () => {
    const page = main(render(snap('klar', { profile_image: '' })));
    expect(page.querySelector('[data-field="profile_image"]')).toBeNull();
    expect(page.querySelector('img')).toBeNull();
  });

  it('draws a stand-in for an article without a cover', () => {
    const { posts } = formatArticles();
    const bare = { ...formatArticles(), posts: posts.map((p) => ({ ...p, coverImage: '' })) };
    const page = main(render(snap('klar', { profile_image: '' }), bare));
    expect(page.querySelectorAll('[data-article-drawing]')).toHaveLength(3);
    expect(page.querySelector('img')).toBeNull();
  });
});

describe('Kacheln', () => {
  const tiles = (social: Record<string, string>, patch: Partial<PublishedSiteSnapshot> = {}) =>
    main(
      render(
        snap('kacheln', { contact_email: '', contact_phone: '', social_links: social, ...patch })
      )
    ).querySelectorAll<HTMLAnchorElement>('a[data-tile]');

  it('draws the first channel wide, Instagram with its name', () => {
    const [first, second] = tiles({
      mastodon: 'https://gruene.social/@jonas',
      instagram: 'https://instagram.com/jonas.berger/',
    });
    expect(first!.textContent).toBe('Instagram@jonas.berger');
    expect(first!.dataset['tile']).toBe('wide');
    expect(second!.dataset['tile']).toBe('half');
  });

  it.each([
    [0, []],
    [1, ['wide']],
    [2, ['wide', 'half']],
    [8, ['wide', 'half', 'half', 'half', 'half', 'half', 'half', 'half']],
  ])('fills the grid with %i channels', (count, kinds) => {
    const channels = [
      ['instagram', 'https://instagram.com/a'],
      ['facebook', 'https://facebook.com/a'],
      ['twitter', 'https://x.com/a'],
      ['linkedin', 'https://linkedin.com/in/a'],
      ['mastodon', 'https://gruene.social/@a'],
      ['youtube', 'https://youtube.com/@a'],
    ];
    const found = tiles(
      Object.fromEntries(channels.slice(0, Math.min(count, 6))),
      count === 8 ? { contact_email: 'a@example.org', contact_phone: '+49 30 123456' } : {}
    );
    expect([...found].map((tile) => tile.dataset['tile'])).toEqual(kinds);
    // Two columns: an odd number of half tiles stretches the last one.
    const halves = [...found].slice(1);
    expect(halves.at(-1)?.closest('li')?.className.includes('site:col-span-2') ?? false).toBe(
      halves.length % 2 === 1
    );
  });

  it('draws the placeholder without a portrait', () => {
    const page = main(render(snap('kacheln', { profile_image: '' })));
    expect(page.querySelector('img')).toBeNull();
    expect(page.querySelector('[data-field="profile_image"] svg')).not.toBeNull();
  });

  it('looks the same in every colour and with articles', () => {
    const body = (variant: SiteVariant, articles?: SiteFormatArticles) =>
      main(render(snap('kacheln', { variant }), articles)).outerHTML;
    expect(body('dunkel')).toBe(body('hell'));
    expect(body('hell', formatArticles())).toBe(body('hell'));
  });

  it('shows no themes, fixed links or sharing', () => {
    const page = parse(render(snap('kacheln')));
    expect(texts(page, 'main h1')).toEqual(['Jonas Berger']);
    expect(page.querySelector('details, [data-links], [data-site-share]')).toBeNull();
  });
});

describe('axe', () => {
  it.each(formatCases('de-DE').filter(({ name }) => name.startsWith('links-')))(
    '$name has no violations',
    async ({ snapshot, articles }) => {
      const parsed = parse(render(snapshot, articles ? formatArticles() : undefined));
      window.document.replaceChild(
        window.document.importNode(parsed.documentElement, true),
        window.document.documentElement
      );
      const result = await axe.run(window.document, {
        runOnly: {
          type: 'tag',
          values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'],
        },
        rules: { 'color-contrast': { enabled: false } },
      });
      expect(result.violations).toEqual([]);
    }
  );
});
