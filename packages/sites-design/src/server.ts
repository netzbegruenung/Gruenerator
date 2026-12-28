import {
  checkSiteHandle,
  type PublicSitePost,
  type PublishedSiteSnapshot,
  type SiteBlock,
  type SiteVersionLanguage,
  siteBlocksOf,
  type SiteChatbotTheme,
  type UnsplashCredits,
} from '@gruenerator/contracts';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { type SiteFontFile } from './model/fonts.js';
import { type SiteFormatArticles } from './model/format.js';
import { reportHref } from './model/links.js';
import { selectBlockPosts } from './model/blog.js';
import { type SiteBlogView, type SiteDocumentKind } from './model/meta.js';
import { sitePageOf } from './model/pages.js';
import { type SiteBlogLinks, siteLanguageMenu, sitePaths } from './model/paths.js';
import { visibleBlocks } from './model/visibility.js';
import { BotDocument, type BotAppAssets, type BotDocumentKind } from './document/BotDocument.js';
import { SiteDocument } from './document/SiteDocument.js';
import { type SiteChatView } from './site/SiteChat.js';
import { type SiteEasyText } from './site/SiteEasyBody.js';

export { siteFontFaceCss, siteFontFiles, siteFontPreloads } from './model/fonts.js';
export { sitePaths, TERM_PATH_SEGMENTS } from './model/paths.js';
export { type SiteArticle, type SiteBlogIndex } from './model/blog.js';
export { type SiteBlogView } from './model/meta.js';
export {
  formatUsesRaleway,
  nameLines,
  nameParts,
  type SiteFormatArticles,
} from './model/format.js';
export { SITE_FAVICON_PATH, SITE_FAVICON_SVG } from './model/favicon.js';
export { type SiteEasyText } from './site/SiteEasyBody.js';
export { type SiteChatView } from './site/SiteChat.js';
export { type BotAppAssets } from './document/BotDocument.js';
export { botEmbedScript, type BotEmbedInput } from './document/botEmbedScript.js';

export interface RenderSitePageInput {
  document: SiteDocumentKind;
  /** The page to render when `document` is `page`; an unknown id renders the home page. */
  pageId?: string;
  /** Required when `document` is `blog`: the overview, an archive or one article. */
  blogView?: SiteBlogView;
  snapshot: PublishedSiteSnapshot;
  handle: string;
  origin: string;
  stylesheetHref: string;
  fontUrl: (file: SiteFontFile) => string;
  consentScriptSrc: string;
  reportEmail: string;
  robots: 'index' | 'noindex';
  /** Served on an own domain: links and canonical without the handle. */
  atRoot?: boolean;
  /** The Website has a published article: header and footer link the blog. */
  hasBlog?: boolean;
  /** Newest published articles for the block „Neueste Artikel“ (already its category). */
  latestPosts?: readonly PublicSitePost[];
  /** Credits of the Unsplash photos on the page (`collectUnsplashUrls`), shown at each photo. */
  imageCredits?: UnsplashCredits;
  /** The site or a published article shows Unsplash photos: the privacy policy says so. */
  usesUnsplash?: boolean;
  /**
   * The Website's Chatbot, while it answers: its button on every page, its page (`document`
   * `chat`, required there) and the paragraph in the privacy policy. Absent: none of these.
   */
  chat?: SiteChatView & { scriptSrc: string };
  /** Language versions that are online, for the menu on the home page and its versions. */
  languages?: readonly SiteVersionLanguage[];
  /** The version shown; `snapshot` then carries the translated texts. Absent: German. */
  language?: SiteVersionLanguage;
  /** A translated page says that an AI translated it; absent: yes. */
  translationNotice?: boolean;
  /** Required when `document` is `easy`. */
  easyText?: SiteEasyText;
  /** The articles of a link page; absent: it shows fixed links. */
  articles?: SiteFormatArticles;
  /** The script behind the share button of a link page or business card. */
  shareScriptSrc?: string;
}

const ORIGIN = /^https?:\/\/[a-z0-9.-]+(:\d+)?$/;

/**
 * A posts block without articles to show would be an empty band, a chat block without a Chatbot
 * that answers a button to nowhere: the page leaves both out.
 */
function withoutEmptyBlocks(
  snapshot: PublishedSiteSnapshot,
  latest: readonly PublicSitePost[],
  hasChat: boolean
): PublishedSiteSnapshot {
  const keep = (block: SiteBlock) =>
    block.type === 'posts'
      ? selectBlockPosts(block, latest).length > 0
      : block.type !== 'chat' || hasChat;
  if (siteBlocksOf(snapshot.sections.pages).every(keep)) return snapshot;
  return {
    ...snapshot,
    sections: {
      ...snapshot.sections,
      pages: snapshot.sections.pages.map((page) => ({ ...page, blocks: page.blocks.filter(keep) })),
    },
  };
}

function blogPath(paths: SiteBlogLinks, view: SiteBlogView): string {
  if (view.kind === 'article') return paths.post(view.article.post.slug);
  const { term, page } = view.index;
  if (!term) return paths.indexPage(page);
  return `${paths.term(term.kind, term.slug)}${page > 1 ? `?seite=${page}` : ''}`;
}

export function renderSitePage(input: RenderSitePageInput): { html: string } {
  const { handle, origin } = input;
  const checked = checkSiteHandle(handle);
  if (!checked.ok || checked.handle !== handle) throw new Error('invalid site handle');
  if (!ORIGIN.test(origin)) throw new Error('invalid origin');

  const latest = input.latestPosts ?? [];
  const snapshot = withoutEmptyBlocks(input.snapshot, latest, input.chat !== undefined);
  const {
    blogPaths,
    sitemap: _sitemap,
    chat: chatPath,
    version: versionPath,
    vcard: vcardPath,
    ...paths
  } = sitePaths(handle, input.atRoot ?? false);
  const chat = input.chat ?? null;
  if (input.document === 'chat' && !chat) throw new Error('chat document without a Chatbot');
  if (input.document === 'easy' && !input.easyText) throw new Error('easy document without a text');
  const blogView = input.document === 'blog' ? (input.blogView ?? null) : null;
  if (input.document === 'blog' && !blogView) throw new Error('blog document without a view');
  const blogLinks = input.hasBlog || blogView ? blogPaths : null;
  const page = input.document === 'page' ? sitePageOf(snapshot, input.pageId) : null;
  const isFurther = page !== null && page.id !== snapshot.sections.pages[0]?.id;
  const document: SiteDocumentKind =
    input.document === 'page' && !isFurther ? 'home' : input.document;
  const path = blogView
    ? blogPath(blogPaths, blogView)
    : document === 'page' && page !== null
      ? paths.page(page.slug)
      : document === 'chat'
        ? chatPath
        : paths[document === 'impressum' || document === 'datenschutz' ? document : 'home'];
  const menu =
    document === 'home' || document === 'easy'
      ? siteLanguageMenu(snapshot.locale, input.languages ?? [], input.language ?? 'de', {
          home: paths.home,
          version: versionPath,
        })
      : null;
  const shownPath = menu?.current.href ?? path;
  const canonical = `${origin}${shownPath}`;
  const withScript =
    (document === 'home' || document === 'page') &&
    visibleBlocks(snapshot, 'public', false, page?.id).some((block) => block.type === 'socialFeed');

  const isForm = document === 'home' && snapshot.sections.format !== undefined;

  const markup = renderToStaticMarkup(
    createElement(SiteDocument, {
      snapshot,
      document,
      ...(document === 'page' && page !== null ? { pageId: page.id } : {}),
      canonical,
      origin,
      links: {
        ...paths,
        // „Home“ on a translated page is that page; Leichte Sprache leads back to the Website.
        ...(document === 'home' ? { home: shownPath } : {}),
        blog: blogLinks,
        report: reportHref(input.reportEmail, canonical),
        ...(menu ? { languages: { ...menu, notice: input.translationNotice ?? true } } : {}),
      },
      stylesheetHref: input.stylesheetHref,
      fontUrl: input.fontUrl,
      consentScriptSrc: withScript ? input.consentScriptSrc : null,
      robots: input.robots,
      blog: { latest },
      blogView,
      ...(input.imageCredits ? { imageCredits: input.imageCredits } : {}),
      usesUnsplash: input.usesUnsplash ?? false,
      ...(chat ? { chat, chatPath } : {}),
      ...(input.easyText ? { easyText: input.easyText } : {}),
      ...(isForm
        ? {
            formatData: {
              canonicalUrl: canonical,
              vcardHref: vcardPath,
              articles: input.articles ?? null,
            },
            shareScriptSrc: input.shareScriptSrc ?? null,
          }
        : {}),
    })
  );
  return { html: /^<!doctype html>/i.test(markup) ? markup : `<!DOCTYPE html>${markup}` };
}

export interface RenderBotPageInput {
  document: BotDocumentKind;
  /** With `token` for the chat. */
  chat: SiteChatView;
  /** `/bot/<slug>` or `<Website>/chat`: where questions are posted. */
  chatPath: string;
  /** Defaults to `<chatPath>/datenschutz`; a Website's Chatbot links the Website's. */
  datenschutzPath?: string;
  origin: string;
  stylesheetHref: string;
  fontUrl: (file: SiteFontFile) => string;
  /** Required for `chat`. */
  app: BotAppAssets | null;
  robots: 'index' | 'noindex';
  /** `?theme=` of the embedding page; absent: light. */
  theme?: SiteChatbotTheme;
}

/** A Chatbot's chat on its own and its privacy policy (`/bot/<slug>`, `<Website>/chat?embed=1`). */
export function renderBotPage(input: RenderBotPageInput): { html: string } {
  if (!ORIGIN.test(input.origin)) throw new Error('invalid origin');
  const datenschutzPath = input.datenschutzPath ?? `${input.chatPath}/datenschutz`;
  const markup = renderToStaticMarkup(
    createElement(BotDocument, {
      document: input.document,
      chat: input.chat,
      chatPath: input.chatPath,
      datenschutzPath,
      canonical: `${input.origin}${input.document === 'chat' ? input.chatPath : datenschutzPath}`,
      stylesheetHref: input.stylesheetHref,
      fontUrl: input.fontUrl,
      app: input.app,
      robots: input.robots,
      theme: input.theme ?? 'light',
    })
  );
  return { html: /^<!doctype html>/i.test(markup) ? markup : `<!DOCTYPE html>${markup}` };
}
