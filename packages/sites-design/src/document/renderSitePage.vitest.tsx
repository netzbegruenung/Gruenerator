import { publishedSiteSnapshotSchema } from '@gruenerator/contracts';
import { describe, expect, it } from 'vitest';

import {
  blogPost,
  blogPosts,
  formatArticles,
  formatCases,
  fullSnapshot,
  homeBlocks,
  withBlock,
  withBlocks,
  withoutBlock,
} from '../testing/fixtures.js';
import { type SiteBlogIndex } from '../model/blog.js';
import { type SiteBlogView } from '../model/meta.js';

import { renderSitePage, type RenderSitePageInput } from '../server.js';

const base = (overrides: Partial<RenderSitePageInput> = {}): RenderSitePageInput => ({
  snapshot: fullSnapshot(),
  handle: 'anna',
  document: 'home',
  origin: 'https://grsites.de',
  stylesheetHref: '/_site/site.abc.css',
  fontUrl: (f) => `/api/fonts/${f}`,
  consentScriptSrc: '/_site/consent.abc.js',
  reportEmail: 'melden@example.org',
  robots: 'noindex',
  ...overrides,
});
const page = (o?: Partial<RenderSitePageInput>) => renderSitePage(base(o)).html;

describe('renderSitePage', () => {
  it('starts with one doctype', () => expect(page().match(/<!doctype html>/gi)).toHaveLength(1));

  it('writes the head', () => {
    const out = page();
    expect(out).toContain(`<title>${fullSnapshot().site_title} – Bündnis 90/Die Grünen</title>`);
    expect(out).toContain('<link rel="canonical" href="https://grsites.de/anna"/>');
    expect(out).toContain('<meta name="robots" content="noindex, nofollow"/>');
    expect(out).toContain('property="og:url" content="https://grsites.de/anna"');
    expect(out).toContain('<link rel="stylesheet" href="/_site/site.abc.css"/>');
    expect(out).toContain('url("/api/fonts/GrueneTypeNeue-Regular.woff2") format("woff2")');
  });

  it('preloads the hero portrait with the sizes the hero renders', () => {
    const out = page();
    expect(out).toMatch(/<link[^>]+rel="preload"[^>]+as="image"[^>]+imagesrcset="[^"]*w=400/i);
    expect(out).toMatch(/<link[^>]+as="image"[^>]+imagesizes="\(min-width: 64rem\) 30rem/i);
    expect(out).toMatch(/<link[^>]+as="image"[^>]+fetchpriority="high"/i);
    const head = out.slice(0, out.indexOf('</head>'));
    expect(head).toMatch(/as="image"/);
    expect(out.slice(out.indexOf('</head>'))).not.toMatch(/rel="preload"/);
  });

  it('a photo hero preloads the full-bleed cut it renders, not the portrait', () => {
    const out = page({ snapshot: withBlock(fullSnapshot(), 'hero', { layout: 'vollbild' }) });
    expect(out).toMatch(/<link[^>]+as="image"[^>]+imagesrcset="[^"]*w=2160/i);
    expect(out).toMatch(/<link[^>]+as="image"[^>]+imagesizes="100vw"/i);
    expect(out).not.toMatch(/<link[^>]+as="image"[^>]+imagesizes="\(min-width: 64rem\) 30rem/i);
  });

  it('sets lang for Austria', () =>
    expect(page({ snapshot: fullSnapshot({ locale: 'de-AT' }) })).toContain('<html lang="de-AT"'));

  it('escapes user text', () => {
    const out = page({
      snapshot: fullSnapshot({
        site_title: '<script>alert(1)</script>',
        tagline: '"><img src=x onerror=alert(1)>',
      }),
    });
    expect(out).not.toContain('<script>alert(1)');
    expect(out).not.toContain('<img src=x');
    expect(out).toContain('&lt;script&gt;');
  });

  it('has no javascript: href anywhere', () => {
    const s = fullSnapshot();
    const evil = {
      ...s,
      social_links: { instagram: 'javascript:alert(1)' },
      sections: {
        ...s.sections,
        actions: [{ imageUrl: '', text: 'x', link: 'javascript:alert(1)' }],
      },
    };
    expect(page({ snapshot: evil })).not.toMatch(/href="\s*javascript:/i);
  });

  it('references only the consent script, and only with a feed', () => {
    expect(page().match(/<script/g)).toEqual(['<script']);
    expect(page()).toContain('<script type="module" src="/_site/consent.abc.js"></script>');
    expect(page({ snapshot: withoutBlock(fullSnapshot(), 'socialFeed') })).not.toContain('<script');
  });

  it('a hidden feed leaves no script and no Instagram URL', () => {
    for (const snap of [
      withoutBlock(fullSnapshot(), 'socialFeed'),
      withBlock(fullSnapshot(), 'socialFeed', { instagramUsername: '' }),
    ]) {
      const out = page({ snapshot: snap });
      expect(out).not.toContain('<script');
      expect(out).not.toContain('www.instagram.com');
    }
  });

  it('leaves out a block the snapshot does not carry', () =>
    expect(page({ snapshot: withoutBlock(fullSnapshot(), 'about') })).not.toContain(
      'data-block-type="about"'
    ));

  it('renders the legal documents with their canonical URL and no script', () => {
    const out = page({ document: 'impressum' });
    expect(out).toContain('href="https://grsites.de/anna/impressum"');
    expect(out).toContain('Angaben gemäß § 5 DDG');
    expect(out).not.toContain('<script');
  });

  it('an Austrian page references only Austrian fonts', () => {
    const out = page({ snapshot: fullSnapshot({ locale: 'de-AT' }) });
    expect(out).toContain('GothamNarrow-Book.woff2');
    expect(out).not.toMatch(/PTSans|GrueneType/);
  });

  it('renders a snapshot stored without a variant', () => {
    const { variant: _v, ...old } = fullSnapshot();
    const out = page({ snapshot: publishedSiteSnapshotSchema.parse(old) });
    expect(out).toContain('data-site-variant="dunkel"');
    expect(out).toContain('data-block-type="themes"');
  });

  it('links the report address with the page URL', () =>
    expect(page()).toContain(
      'href="mailto:melden@example.org?subject=Meldung%20einer%20Website&amp;body=https%3A%2F%2Fgrsites.de%2Fanna"'
    ));

  it.each(['../x', 'API', ''])('refuses the handle %j', (handle) =>
    expect(() => page({ handle })).toThrow('invalid site handle')
  );

  it.each(['grsites.de', 'https://grsites.de/', 'javascript:x'])(
    'refuses the origin %j',
    (origin) => expect(() => page({ origin })).toThrow('invalid origin')
  );

  describe('public mode hides editor placeholders', () => {
    it('renders an about block with only a title without the placeholder', () => {
      const out = page({
        snapshot: withBlock(fullSnapshot(), 'about', {
          title: 'Wer ich bin',
          content: { type: 'doc', content: [] },
        }),
      });
      expect(out).toContain('Wer ich bin');
      expect(out).not.toContain('data-empty');
      expect(out).not.toContain('Erzähl hier, wer du bist.');
    });

    it('hides a contact section whose only data is a digitless phone', () => {
      const out = page({
        snapshot: fullSnapshot({
          contact_email: '',
          contact_phone: '--',
          social_links: {},
        }),
      });
      expect(out).not.toContain('data-empty');
      expect(out).not.toContain('Noch keine Kontaktangaben');
      expect(out).not.toContain('id="kontakt"');
    });

    it('drops an action tile link to a section that is not on the page', () => {
      const withContact = page();
      expect(withContact).toContain('href="#kontakt"');
      const out = page({ snapshot: withoutBlock(fullSnapshot(), 'contact') });
      expect(out).not.toContain('id="kontakt"');
      expect(out).not.toContain('href="#kontakt"');
      expect(out).toContain('Kontakt aufnehmen');
    });
  });

  it('renders a focal point as a class and never as a style attribute', () => {
    let snapshot = withBlock(fullSnapshot(), 'heroImage', { imageFocus: { x: 100, y: 0 } });
    const themes = homeBlocks(snapshot).find((b) => b.type === 'themes');
    snapshot = withBlock(snapshot, 'themes', {
      items:
        themes?.type === 'themes'
          ? themes.items.map((item, i) =>
              i === 0 ? { ...item, imageFocus: { x: 0, y: 50 } } : item
            )
          : [],
    });
    snapshot.sections.profileImageFocus = { x: 25, y: 75 };
    const out = page({ snapshot });
    expect(out).toMatch(/<img[^>]+class="[^"]*site-focus-25-75/);
    expect(out).toMatch(/<img[^>]+class="[^"]*site-focus-100-0/);
    expect(out).toMatch(/<img[^>]+class="[^"]*site-focus-0-50/);
    expect(out).not.toMatch(/<[a-z][^>]*\sstyle=/i);
    expect(page()).not.toContain('site-focus-');
  });
});

describe('renderSitePage: blog', () => {
  const posts = blogPosts();
  const indexView = (page = 1, term: SiteBlogIndex['term'] = null): SiteBlogView => ({
    kind: 'index',
    index: { posts: posts.slice((page - 1) * 10, page * 10), page, pageCount: 2, term },
  });
  const articleView = (): SiteBlogView => ({
    kind: 'article',
    article: { post: posts[1]!, older: posts[2]!, newer: posts[0]! },
  });

  it('links the blog in the header and footer only when the Website has one', () => {
    expect(page()).not.toContain('href="/anna/blog"');
    expect(page({ hasBlog: true }).match(/href="\/anna\/blog"/g)?.length).toBeGreaterThanOrEqual(2);
  });

  it('keeps the section links of a one-pager beside the blog, leading home from the blog', () => {
    const nav = (html: string) => html.slice(html.indexOf('<header'), html.indexOf('</header>'));
    const home = nav(page({ hasBlog: true }));
    expect(home).toContain('href="#ueber-mich"');
    expect(home).toContain('href="#themen"');
    expect(home).toContain('href="/anna/blog"');
    expect(home).not.toContain('>Startseite<');
    const blog = nav(page({ document: 'blog', blogView: indexView(), hasBlog: true }));
    expect(blog).toContain('href="/anna#ueber-mich"');
    expect(blog).toMatch(/href="\/anna\/blog"[^>]*aria-current="page"/);
  });

  it('renders the overview with its canonical, the feed link and the pagination', () => {
    const out = page({ document: 'blog', blogView: indexView(), hasBlog: true });
    expect(out).toContain('<link rel="canonical" href="https://grsites.de/anna/blog"/>');
    expect(out).toContain('type="application/rss+xml"');
    expect(out).toContain('href="/anna/blog/feed.xml"');
    expect(out).toContain('href="/anna/blog?seite=2"');
    expect(out).toContain('Artikel artikel-1');
    expect(out).not.toContain('Artikel artikel-11');
  });

  it('gives a later page and an archive their own canonical', () => {
    expect(page({ document: 'blog', blogView: indexView(2) })).toContain(
      'href="https://grsites.de/anna/blog?seite=2"'
    );
    const term = { kind: 'category' as const, slug: 'verkehr', name: 'Verkehr' };
    const out = page({ document: 'blog', blogView: indexView(1, term) });
    expect(out).toContain(
      '<link rel="canonical" href="https://grsites.de/anna/blog/kategorie/verkehr"/>'
    );
    expect(out).toContain('Verkehr');
  });

  it('renders an article with its metadata, quote, image and neighbours', () => {
    const out = page({ document: 'blog', blogView: articleView(), hasBlog: true });
    expect(out).toContain('<link rel="canonical" href="https://grsites.de/anna/blog/artikel-2"/>');
    expect(out).toContain('property="og:type" content="article"');
    expect(out).toContain('property="article:published_time"');
    expect(out).toContain('"@type":"BlogPosting"');
    expect(out).toContain('<blockquote');
    expect(out).toContain('alt="Ein Radweg"');
    expect(out).toContain('href="/anna/blog/schlagwort/radweg"');
    expect(out).toContain('href="/anna/blog/artikel-3"');
    expect(out).toContain('href="/anna/blog/artikel-1"');
  });

  it('keeps a script out of the JSON-LD', () => {
    const view: SiteBlogView = {
      kind: 'article',
      article: {
        post: blogPost('x', { title: '</script><script>alert(1)</script>' }),
        older: null,
        newer: null,
      },
    };
    const out = page({ document: 'blog', blogView: view });
    expect(out).not.toContain('<script>alert(1)');
  });

  it('shows the posts block with articles and leaves it out without', () => {
    const withPosts = withBlocks(fullSnapshot(), [
      ...homeBlocks(fullSnapshot()),
      { id: 'neu', type: 'posts', title: 'Neueste Artikel', count: 3 },
    ]);
    const filled = page({ snapshot: withPosts, hasBlog: true, latestPosts: posts });
    expect(filled).toContain('data-block-type="posts"');
    expect(filled).toContain('href="/anna/blog/artikel-1"');
    expect(page({ snapshot: withPosts })).not.toContain('data-block-type="posts"');
  });

  it('shows the block „Chat“ only with a Chatbot, linking the chat page', () => {
    const withChat = withBlocks(fullSnapshot(), [
      ...homeBlocks(fullSnapshot()),
      {
        id: 'frag',
        type: 'chat',
        title: 'Frag mich',
        text: 'Stell deine Frage.',
        buttonLabel: 'Los',
      },
    ]);
    const chat = {
      name: 'Frag Anna',
      greeting: 'Hallo!',
      suggestions: [],
      launcher: true,
      scriptSrc: '/_site/chat.js',
    };
    const shown = page({ snapshot: withChat, chat });
    expect(shown).toContain('data-block-type="chat"');
    expect(shown).toMatch(/<a[^>]*href="\/anna\/chat"[^>]*data-chat-trigger/);
    expect(page({ snapshot: withChat })).not.toContain('data-block-type="chat"');
  });

  it('shows the own headings of themes and actions and the own link to all articles', () => {
    const blocks = [
      ...homeBlocks(fullSnapshot()),
      { id: 'neu', type: 'posts' as const, title: 'Neueste Artikel', count: 3 as const },
    ];
    const plain = withBlocks(fullSnapshot(), blocks);
    const defaults = page({ snapshot: plain, hasBlog: true, latestPosts: posts });
    // Absent texts keep the defaults, and the public page marks no field.
    expect(defaults).toContain('Alle Artikel →');
    expect(defaults).not.toMatch(
      /data-field="blocks\.\w+\.(title|linkLabel)"[^>]*>(Meine Themen|Mach mit)/
    );
    const own = withBlocks(
      fullSnapshot(),
      blocks.map((b) =>
        b.type === 'themes'
          ? { ...b, title: 'Wofür ich stehe' }
          : b.type === 'actions'
            ? { ...b, title: 'Pack mit an' }
            : b.type === 'posts'
              ? { ...b, linkLabel: 'Zum Blog' }
              : b
      )
    );
    const out = page({ snapshot: own, hasBlog: true, latestPosts: posts });
    expect(out).toMatch(/<h2[^>]*>Wofür ich stehe<\/h2>/);
    expect(out).toMatch(/<h2[^>]*>Pack mit an<\/h2>/);
    expect(out).toContain('>Zum Blog →</a>');
    expect(out).not.toContain('Alle Artikel →');
  });

  it('refuses a blog document without a view', () => {
    expect(() => page({ document: 'blog' })).toThrow();
  });

  it('builds the blog links without the handle on an own domain', () => {
    const out = page({ document: 'blog', blogView: articleView(), atRoot: true });
    expect(out).toContain('<link rel="canonical" href="https://grsites.de/blog/artikel-2"/>');
  });

  it.each(formatCases('de-AT'))(
    'the Austrian form $name loads neither of the German faces',
    ({ snapshot, articles }) => {
      const out = page({ snapshot, ...(articles ? { articles: formatArticles() } : {}) });
      expect(out).toContain('GothamNarrow');
      expect(out).not.toMatch(/Raleway|GrueneType/);
    }
  );
});
