// @vitest-environment jsdom
import { type PublishedSiteSnapshot, type SiteClaim } from '@gruenerator/contracts';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { sitePaths } from '../model/paths.js';
import { type SiteRenderMode } from '../model/visibility.js';
import { fullSnapshot, homeBlocks, withBlock, withBlocks } from '../testing/fixtures.js';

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
/** The full photo with the stock photo: the one look that keeps the action. */
const stockPhoto = (patch: object) => ({
  ...withHero({ layout: 'vollbild', ...patch }),
  profile_image: '',
});

describe('hero texts', () => {
  it('keeps the default party line, greeting and button while none is written', () => {
    const portrait = hero(withHero({ layout: 'portrait' }));
    expect(portrait).toContain('Bündnis 90/Die Grünen');
    expect(h1(portrait)).toBe('Hallo, ich bin Max Muster!');
    expect(hero(stockPhoto({ claim }))).toContain('>Mitmachen</a>');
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
    expect(hero(stockPhoto({ claim, ...own }))).toContain('>Sei dabei</a>');
  });
});

describe('hero claim', () => {
  it('shows the claim with its highlighted word and one action on the photo', () => {
    const markup = hero(stockPhoto({ claim }));
    expect(h1(markup)).toBe('Für ein Berlin, das zusammenhält');
    expect(markup).toMatch(/<span[^>]*data-highlight=""[^>]*>zusammenhält<\/span>/);
    expect(markup).not.toContain('data-field="tagline"');
    expect(markup).toContain('href="#mitmachen"');
    expect(markup.match(/<a /g)).toHaveLength(1);
  });

  it('puts the claim on a light card that reaches into a white band, without the action', () => {
    const markup = hero(withHero({ layout: 'karte', claim }));
    expect(markup).toMatch(/data-ground="surface"[^>]*>[\s\S]*<h1/);
    // The band starts down the card, so it follows the card's height.
    expect(markup).toMatch(/aria-hidden="true" data-ground="paper" class="[^"]*site:top-\[65%\]/);
    expect(markup).not.toContain('<a ');
    expect(markup).not.toContain('site-hero-scrim');
    expect(h1(markup)).toBe('Für ein Berlin, das zusammenhält');
    // Austria's light ground is the Hellgrün tint: cream would be white there.
    const at = { ...withHero({ layout: 'karte', claim }), locale: 'de-AT' as const };
    expect(hero(at)).toMatch(/data-ground="tint"[^>]*>[\s\S]*<h1/);
  });

  it('sets each claim line on a bar of its own, without the action or the scrim', () => {
    const line2: SiteClaim = {
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Jetzt.' }] }],
    };
    const markup = hero(withHero({ layout: 'balken', claim, claim2: line2 }));
    expect(markup).toMatch(
      /data-field="blocks\.\w+\.claim" data-ground="deep" class="[^"]*site:box-decoration-clone/
    );
    expect(markup).toMatch(/data-field="blocks\.\w+\.claim2" data-ground="surface"/);
    expect(markup).not.toContain('<a ');
    expect(markup).not.toContain('site-hero-scrim');
    expect(h1(markup)).toBe('Für ein Berlin, das zusammenhältJetzt.');
    // Without a claim, greeting and tagline stay readable over the scrim.
    expect(hero(withHero({ layout: 'balken' }))).toContain('site-hero-scrim ');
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
    expect(markup).toMatch(/\.claim" class="site:line-clamp-2 /);
    expect(markup).not.toContain('<a ');
    expect(markup).toContain('site:pb-10');
    // A long claim gets the smaller size; a short one the banner size.
    expect(markup).toMatch(/data-field="blocks\.\w+\.claim" class="[^"]*site:text-h2"/);
    const short: SiteClaim = {
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Mehr Grün' }] }],
    };
    expect(hero(withHero({ layout: 'vollbild', claim: short }))).toMatch(
      /\.claim" class="[^"]*site:text-banner"/
    );
    // The stock photo has no face to keep free: the action stays.
    const stock = { ...withHero({ layout: 'vollbild', claim }), profile_image: '' };
    expect(hero(stock)).not.toContain('site:line-clamp-2');
    expect(hero(stock)).toContain('href="#mitmachen"');
  });

  it('links the action to the contact when the page has no join block', () => {
    const s = stockPhoto({ claim });
    const noActions = withBlocks(
      s,
      homeBlocks(s).filter((b) => b.type !== 'actions')
    );
    expect(hero(noActions)).toContain('href="#kontakt"');
  });

  it('gives the editor a tighter limit for the short claims', () => {
    const limits: (number | undefined)[] = [];
    const edit = {
      text: () => null,
      richText: (field: string, _placeholder: string, maxLength?: number) => {
        if (field.endsWith('.claim')) limits.push(maxLength);
        return null;
      },
      hiddenBlock: () => null,
      afterBlock: () => null,
    };
    for (const s of [
      withHero({ layout: 'vollbild', claim }),
      withHero({ layout: 'karte', claim }),
      withHero({ layout: 'balken', claim }),
      stockPhoto({ claim }),
    ]) {
      renderToStaticMarkup(<SiteBody snapshot={s} links={links} mode="preview" edit={edit} />);
    }
    expect(limits).toEqual([48, 48, 48, undefined]);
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
        `<h1[^>]*><span[^>]*><i data-rich-slot="blocks\\.${heroId}\\.claim" data-placeholder="Dein Spruch">`
      )
    );
    expect(markup).not.toContain('data-highlight');
    // Every photo look offers the second line, to be written in place.
    expect(markup).toContain(`data-rich-slot="blocks.${heroId}.claim2"`);
    const card = renderToStaticMarkup(
      <SiteBody
        snapshot={withHero({ layout: 'karte', claim })}
        links={links}
        mode="preview"
        edit={edit}
      />
    );
    expect(card).toContain('.claim2"');
  });

  it('sets the two lines apart on the full photo, each at its own size', () => {
    const line2: SiteClaim = {
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Jetzt.' }] }],
    };
    const stock = (patch: object) => ({ ...withHero(patch), profile_image: '' });
    const apart = hero(stock({ layout: 'vollbild', claim, claim2: line2, claim2Size: 'klein' }));
    expect(apart).toMatch(/\.claim" class="site:block site:text-display"/);
    expect(apart).toMatch(/\.claim2" class="site:block site:text-h2">Jetzt\.</);
    expect(h1(apart)).toBe('Für ein Berlin, das zusammenhält Jetzt.');
    // The card sets them apart too, one row each, the second a step smaller by default.
    const card = hero(withHero({ layout: 'karte', claim, claim2: line2 }));
    expect(card).toMatch(/\.claim" class="site:line-clamp-1 [^"]*site:text-banner"/);
    expect(card).toMatch(/\.claim2" class="site:line-clamp-1 [^"]*site:text-h2">Jetzt\.</);
    expect(h1(card)).toBe('Für ein Berlin, das zusammenhält Jetzt.');
  });

  it('shows the claim when only the second line is written', () => {
    const line2: SiteClaim = {
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Jetzt.' }] }],
    };
    const markup = hero(withHero({ layout: 'vollbild', claim2: line2 }));
    expect(h1(markup)).toBe('Jetzt.');
  });

  it('gives each line one row over a portrait once both are written', () => {
    const line2: SiteClaim = {
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Jetzt.' }] }],
    };
    const markup = hero(withHero({ layout: 'vollbild', claim, claim2: line2 }));
    expect(markup.match(/site:line-clamp-1 /g)).toHaveLength(2);
    expect(markup).not.toContain('site:line-clamp-2');
  });
});
