// @vitest-environment jsdom
import axe from 'axe-core';
import { describe, expect, it } from 'vitest';

import { type SiteVariant } from '@gruenerator/contracts';

import { type SiteBlogView } from '../model/meta.js';
import { renderSitePage, type RenderSitePageInput } from '../server.js';
import {
  blogPosts,
  formatArticles,
  formatCases,
  fullSnapshot,
  homeBlocks,
  maxSnapshot,
  pagesSnapshot,
  textBlocksSnapshot,
  withBlocks,
} from '../testing/fixtures.js';

const cases = [
  ['home dunkel de-DE', 'home', fullSnapshot({ variant: 'dunkel', locale: 'de-DE' })],
  ['home hell de-DE', 'home', fullSnapshot({ variant: 'hell', locale: 'de-DE' })],
  ['home leuchtend de-AT', 'home', fullSnapshot({ variant: 'leuchtend', locale: 'de-AT' })],
  ['home max', 'home', maxSnapshot()],
  ['text blocks dunkel de-DE', 'home', textBlocksSnapshot({ variant: 'dunkel', locale: 'de-DE' })],
  ['text blocks hell de-AT', 'home', textBlocksSnapshot({ variant: 'hell', locale: 'de-AT' })],
  ['home with pages and menu', 'home', pagesSnapshot()],
  ['subpage de-DE', 'page', pagesSnapshot({ locale: 'de-DE', variant: 'hell' })],
  ['subpage de-AT', 'page', pagesSnapshot({ locale: 'de-AT', variant: 'leuchtend' })],
  ['impressum de-DE', 'impressum', fullSnapshot({ locale: 'de-DE' })],
  ['datenschutz de-AT', 'datenschutz', fullSnapshot({ locale: 'de-AT' })],
] as const;

const posts = blogPosts();
const blogCases = [
  [
    'blog overview hell',
    'hell',
    { kind: 'index', index: { posts: posts.slice(0, 10), page: 1, pageCount: 2, term: null } },
  ],
  [
    'blog archive dunkel',
    'dunkel',
    {
      kind: 'index',
      index: {
        posts: posts.slice(0, 3),
        page: 1,
        pageCount: 1,
        term: { kind: 'tag', slug: 'radweg', name: 'Radweg' },
      },
    },
  ],
  [
    'article leuchtend',
    'leuchtend',
    { kind: 'article', article: { post: posts[1]!, older: posts[2]!, newer: posts[0]! } },
  ],
] as const satisfies readonly (readonly [string, SiteVariant, SiteBlogView])[];

const render = (
  input: Omit<
    RenderSitePageInput,
    | 'handle'
    | 'origin'
    | 'stylesheetHref'
    | 'fontUrl'
    | 'consentScriptSrc'
    | 'reportEmail'
    | 'robots'
  >
) =>
  renderSitePage({
    handle: 'anna',
    origin: 'https://grsites.de',
    stylesheetHref: '/_site/site.css',
    fontUrl: (f) => `/api/fonts/${f}`,
    consentScriptSrc: '/_site/consent.js',
    reportEmail: 'melden@example.org',
    robots: 'noindex',
    ...input,
  }).html;

async function expectNoViolations(html: string) {
  const parsed = new DOMParser().parseFromString(html, 'text/html');
  window.document.replaceChild(
    window.document.importNode(parsed.documentElement, true),
    window.document.documentElement
  );
  const result = await axe.run(window.document, {
    // jsdom loads no frame; the chat inside is the Grün-O-Mat app, checked on its own.
    iframes: false,
    runOnly: {
      type: 'tag',
      values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'],
    },
    rules: { 'color-contrast': { enabled: false } },
  });
  expect(result.violations).toEqual([]);
  expect(result.passes.length).toBeGreaterThan(20);
}

describe('accessibility', () => {
  it.each(cases)('%s has no axe violations', async (_name, document, snapshot) => {
    await expectNoViolations(
      render({ snapshot, document, ...(document === 'page' ? { pageId: 'themen' } : {}) })
    );
  });

  it.each(blogCases)('%s has no axe violations', async (_name, variant, blogView) => {
    await expectNoViolations(
      render({ snapshot: fullSnapshot({ variant }), document: 'blog', blogView, hasBlog: true })
    );
  });

  // Austria differs in colours and font only: one state per design is enough there.
  it.each([
    ...formatCases('de-DE'),
    ...formatCases('de-AT').filter(({ name }) => name.endsWith('-lang')),
  ])('form $name $snapshot.locale has no axe violations', async ({ snapshot, articles }) => {
    await expectNoViolations(
      render({
        snapshot,
        document: 'home',
        shareScriptSrc: '/_site/share.js',
        ...(articles ? { articles: formatArticles() } : {}),
      })
    );
  });

  const chat = {
    name: 'Frag Anna',
    greeting: 'Hallo! Was willst du wissen?',
    suggestions: ['Was planst du für Radwege?', 'Wo finde ich dich?'],
    launcher: true,
    scriptSrc: '/_site/chat.js',
  };

  it('the chat page has no axe violations', async () => {
    await expectNoViolations(render({ snapshot: fullSnapshot(), document: 'chat', chat }));
  });

  it('home with the open chat panel has no axe violations', async () => {
    const html = render({ snapshot: fullSnapshot(), document: 'home', chat }).replace(
      /(<div id="site-chat-panel"[^>]*?) hidden=""/,
      '$1'
    );
    expect(html).toContain('id="site-chat-panel"');
    expect(html).not.toMatch(/id="site-chat-panel"[^>]*hidden/);
    await expectNoViolations(html);
  });

  it('home with a left launcher, its own label and the greeting bubble shown has no axe violations', async () => {
    const html = render({
      snapshot: fullSnapshot(),
      document: 'home',
      chat: { ...chat, launcherLabel: 'Frag mich', launcherSide: 'left', bubble: true },
    }).replace(/(<div[^>]*data-chat-bubble(?:="")?[^>]*?) hidden=""/, '$1');
    expect(html).toContain('Frag mich');
    expect(html).not.toMatch(/data-chat-bubble(?:="")?[^>]*hidden/);
    await expectNoViolations(html);
  });

  it('home with the posts block has no axe violations', async () => {
    const snapshot = withBlocks(fullSnapshot(), [
      ...homeBlocks(fullSnapshot()),
      { id: 'neu', type: 'posts', title: 'Neueste Artikel', count: 3 },
    ]);
    await expectNoViolations(
      render({ snapshot, document: 'home', hasBlog: true, latestPosts: posts })
    );
  });
});
