// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { type PublishedSiteSnapshot, type SiteClaim } from '@gruenerator/contracts';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { sitePaths } from '../model/paths.js';
import { type SiteRenderMode } from '../model/visibility.js';
import { fullSnapshot, homeBlocks, withBlock, withBlocks } from '../testing/fixtures.js';

import { type RichTextSlotOptions } from './layout.js';
import { SiteBody } from './SiteBody.js';

const claim: SiteClaim = {
  type: 'doc',
  content: [
    {
      type: 'paragraph',
      content: [
        { type: 'text', text: 'Für ein Berlin, das ' },
        { type: 'text', text: 'zusammenhält', marks: [{ type: 'highlight' }] },
      ],
    },
  ],
};

const links = { ...sitePaths('anna'), blog: null, report: 'mailto:melden@example.org' };
const hero = (s: PublishedSiteSnapshot, mode: SiteRenderMode = 'public') => {
  const markup = renderToStaticMarkup(<SiteBody snapshot={s} links={links} mode={mode} />);
  const start = markup.indexOf('data-block-type="hero"');
  return markup.slice(start, markup.indexOf('</section>', start));
};
const h1 = (markup: string) =>
  new DOMParser().parseFromString(markup, 'text/html').querySelector('h1')?.textContent ?? '';
const withHero = (patch: object) => withBlock(fullSnapshot(), 'hero', patch);

describe('hero texts', () => {
  it('keeps the default party line, greeting and button while none is written', () => {
    const portrait = hero(withHero({ layout: 'portrait' }));
    expect(portrait).toContain('Bündnis 90/Die Grünen');
    expect(h1(portrait)).toBe('Hallo, ich bin Max Muster!');
    expect(hero(withHero({ layout: 'karte', claim }))).toContain('>Mitmachen</a>');
  });

  it('shows the own party line, greeting and button text', () => {
    const own = {
      kicker: 'Direktkandidatin Pankow',
      greeting: 'Moin, ich bin',
      buttonLabel: 'Sei dabei',
    };
    const portrait = hero(withHero({ layout: 'portrait', ...own }));
    expect(portrait).toContain('Direktkandidatin Pankow');
    expect(portrait).not.toContain('Bündnis 90/Die Grünen');
    expect(h1(portrait)).toBe('Moin, ich bin Max Muster!');
    expect(hero(withHero({ layout: 'karte', claim, ...own }))).toContain('>Sei dabei</a>');
  });
});

describe('hero claim', () => {
  it('shows the claim with its highlighted word and one action on the photo', () => {
    const markup = hero(withHero({ layout: 'karte', claim }));
    expect(h1(markup)).toBe('Für ein Berlin, das zusammenhält');
    expect(markup).toMatch(/<span[^>]*data-highlight=""[^>]*>zusammenhält<\/span>/);
    expect(markup).not.toContain('data-field="tagline"');
    expect(markup).toContain('href="#mitmachen"');
    expect(markup.match(/<a /g)).toHaveLength(1);
  });

  it('puts the claim on a deep green card in the card layout', () => {
    const markup = hero(withHero({ layout: 'karte', claim }));
    expect(markup).toMatch(/data-ground="deep"[^>]*>[\s\S]*<h1/);
    expect(h1(markup)).toBe('Für ein Berlin, das zusammenhält');
  });

  it('falls back to the greeting without a claim or a photo layout', () => {
    const greeting = h1(hero(withHero({ layout: 'vollbild' })));
    expect(greeting).toContain('Max Muster');
    expect(h1(hero(withHero({ layout: 'karte' })))).toBe(greeting);
    // The stock photo counts as a photo: a claim shows without an own portrait too.
    const noPhoto = { ...withHero({ layout: 'karte', claim }), profile_image: '' };
    expect(h1(hero(noPhoto))).toContain('zusammenhält');
    expect(h1(hero(withHero({ layout: 'portrait', claim })))).not.toContain('zusammenhält');
  });

  it('keeps the text clear of the header that lies over the photo', () => {
    const section = (s: PublishedSiteSnapshot) => {
      const markup = renderToStaticMarkup(<SiteBody snapshot={s} links={links} mode="public" />);
      const tag = /<section[^>]*data-block-type="hero"[^>]*>/.exec(markup)?.[0] ?? '';
      return /class="([^"]*)"/.exec(tag)?.[1] ?? '';
    };
    const underHeader = /site:pt-\[calc\(var\(--site-spacing-hero\)\+[\d.]+rem\)\]/;
    for (const patch of [
      { layout: 'karte', claim },
      { layout: 'vollbild', claim },
      { layout: 'vollbild' },
    ]) {
      expect(section(withHero(patch))).toMatch(underHeader);
    }
    const noPhoto = { ...withHero({ layout: 'vollbild' }), profile_image: '' };
    expect(section(noPhoto)).toMatch(underHeader);
  });

  it('darkens the photo from the side of the text, not in an ellipse', () => {
    const markup = hero(withHero({ layout: 'vollbild', claim }));
    expect(markup).not.toContain('radial-gradient');
    expect(markup).toContain('site-hero-scrim ');
    // The claim is large text: the lighter 3:1 scrim.
    expect(markup).toContain('[--site-hero-scrim-alpha:var(--site-hero-scrim-large)]');
  });

  it('darkens the full photo without a claim with the same token scrim (#6528)', () => {
    const markup = hero(withHero({ layout: 'vollbild' }));
    expect(markup).not.toMatch(/rgb\(0_0_0\/0\.\d+\)/);
    expect(markup).toContain('site-hero-scrim ');
    // Greeting and tagline include body text: the 4.5:1 scrim.
    expect(markup).toContain('[--site-hero-scrim-alpha:var(--site-hero-scrim-text)]');
  });

  it('keeps the claim short and low over an own portrait, without the action', () => {
    const markup = hero(withHero({ layout: 'vollbild', claim }));
    expect(markup).toMatch(/<h1[^>]*site:line-clamp-2/);
    expect(markup).not.toContain('<a ');
    expect(markup).toContain('site:pb-10');
    // A long claim gets the smaller size; a short one the banner size.
    expect(markup).toMatch(/<h1[^>]*site:text-h2/);
    const short: SiteClaim = {
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Mehr Grün' }] }],
    };
    expect(hero(withHero({ layout: 'vollbild', claim: short }))).toMatch(
      /<h1[^>]*site:text-banner/
    );
    // The stock photo has no face to keep free: the action stays.
    const stock = { ...withHero({ layout: 'vollbild', claim }), profile_image: '' };
    expect(hero(stock)).not.toContain('site:line-clamp-2');
    expect(hero(stock)).toContain('href="#mitmachen"');
  });

  it('sets a two-line claim on the full photo as line 1 and line 2, each sized to its length', () => {
    const lines: SiteClaim = {
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'Musterstadt klimafreundlicher' }] },
        {
          type: 'paragraph',
          content: [{ type: 'text', text: 'machen', marks: [{ type: 'highlight' }] }],
        },
      ],
    };
    const stock = { ...withHero({ layout: 'vollbild', claim: lines }), profile_image: '' };
    const markup = hero(stock);
    expect(markup).toMatch(/<h1[^>]*site-claim-lines/);
    // The long line 1 at h2 size, the short line 2 at display size.
    expect(markup).toContain('[--site-claim-size-1:var(--site-text-h2)]');
    expect(markup).toContain('[--site-claim-size-2:var(--site-text-display)]');
    expect(markup).toMatch(/<span>Musterstadt klimafreundlicher<\/span><span><span data-highlight/);
    // The card reads the lines as one.
    expect(h1(hero(withHero({ layout: 'karte', claim: lines })))).toBe(
      'Musterstadt klimafreundlicher machen'
    );
    expect(hero(withHero({ layout: 'karte', claim: lines }))).not.toContain('site-claim-lines');
  });

  it('sizes the lines with theme sizes that exist (the `site` prefix names them --site-text-*)', () => {
    // jsdom gives `import.meta.url` an http scheme: read relative to this file's directory.
    const source = readFileSync(join(__dirname, 'sections/HeroSection.tsx'), 'utf8');
    const tokens = readFileSync(join(__dirname, '../styles/tokens.css'), 'utf8');
    const used = [...source.matchAll(/var\(--site-text-([a-z0-9]+)\)/g)].map((m) => m[1]);
    expect(used.length).toBeGreaterThan(0);
    for (const size of used) expect(tokens).toContain(`--text-${size}:`);
  });

  it('links the action to the contact when the page has no join block', () => {
    const s = withHero({ layout: 'karte', claim });
    const noActions = withBlocks(
      s,
      homeBlocks(s).filter((b) => b.type !== 'actions')
    );
    expect(hero(noActions)).toContain('href="#kontakt"');
  });

  it('gives the editor a tighter limit for the claim over a portrait', () => {
    const limits: (number | undefined)[] = [];
    const edit = {
      text: () => null,
      richText: (field: string, _placeholder: string, options?: RichTextSlotOptions) => {
        if (field.endsWith('.claim')) limits.push(options?.maxLength);
        return null;
      },
      hiddenBlock: () => null,
      afterBlock: () => null,
    };
    for (const s of [
      withHero({ layout: 'vollbild', claim }),
      withHero({ layout: 'karte', claim }),
    ]) {
      renderToStaticMarkup(<SiteBody snapshot={s} links={links} mode="preview" edit={edit} />);
    }
    expect(limits).toEqual([48, undefined]);
  });

  it('hands the claim to the editor slot while the page is edited', () => {
    const s = withHero({ layout: 'vollbild', claim });
    const heroId = homeBlocks(s).find((b) => b.type === 'hero')!.id;
    const edit = {
      text: () => null,
      richText: (field: string, placeholder: string) => (
        <i data-rich-slot={field} data-placeholder={placeholder} />
      ),
    };
    const markup = renderToStaticMarkup(
      <SiteBody snapshot={s} links={links} mode="preview" edit={edit} />
    );
    expect(markup).toMatch(
      new RegExp(
        `<h1[^>]*><i data-rich-slot="blocks\\.${heroId}\\.claim" data-placeholder="Dein Spruch">`
      )
    );
    expect(markup).not.toContain('data-highlight');
  });
});
