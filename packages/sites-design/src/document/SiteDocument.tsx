/** @jsxRuntime automatic @jsxImportSource react */
import {
  heroBackdrop,
  heroOnPhoto,
  type PublishedSiteSnapshot,
  type UnsplashCredits,
} from '@gruenerator/contracts';

import { type SiteBlogData } from '../model/blog.js';
import { SITE_FAVICON_PATH } from '../model/favicon.js';
import { siteFontFaceCss, siteFontPreloads, type SiteFontFile } from '../model/fonts.js';
import { siteImageAttrs, sizedSrc } from '../model/images.js';
import { type SiteBlogView, type SiteDocumentKind, siteMeta } from '../model/meta.js';
import { type SiteLinks } from '../model/paths.js';
import { siteRootAttributes } from '../model/root.js';
import { visibleBlocks } from '../model/visibility.js';
import { SiteArticleBody } from '../site/blog/SiteArticleBody.js';
import { SiteBlogBody } from '../site/blog/SiteBlogBody.js';
import { ImageCreditsProvider } from '../site/ImageCredit.js';
import { SiteChatLauncher, SiteChatPanel, type SiteChatView } from '../site/SiteChat.js';
import { SiteBody, SiteShell } from '../site/SiteBody.js';
import { CONTAINER } from '../site/layout.js';
import { SiteLegalBody } from '../site/SiteLegalBody.js';

export interface SiteDocumentProps {
  snapshot: PublishedSiteSnapshot;
  document: SiteDocumentKind;
  /** The page shown when `document` is `page`. */
  pageId?: string;
  canonical: string;
  origin: string;
  links: SiteLinks;
  stylesheetHref: string;
  fontUrl: (file: SiteFontFile) => string;
  consentScriptSrc: string | null;
  robots: 'index' | 'noindex';
  /** Newest published articles, for the block „Neueste Artikel“. */
  blog: SiteBlogData | null;
  /** The blog page shown when `document` is `blog`. */
  blogView: SiteBlogView | null;
  /** Credits of the Unsplash photos on the page, shown at each photo. */
  imageCredits?: UnsplashCredits;
  /** The site shows Unsplash photos: its privacy policy says so. */
  usesUnsplash?: boolean;
  /** The Website's Chatbot while it answers, with the script that runs it. */
  chat?: SiteChatView & { scriptSrc: string };
  /** `<Website>/chat`, set with `chat`. */
  chatPath?: string;
}

/** JSON for a `<script type="application/ld+json">`: no `<` can close the element. */
const jsonLd = (value: unknown): string => JSON.stringify(value).replace(/</g, '\\u003c');

export function SiteDocument({
  snapshot,
  document,
  pageId,
  canonical,
  origin,
  links,
  stylesheetHref,
  fontUrl,
  consentScriptSrc,
  robots,
  blog,
  blogView,
  imageCredits,
  usesUnsplash = false,
  chat,
  chatPath,
}: SiteDocumentProps) {
  const chatLinks = chat && chatPath ? { chat: chatPath, datenschutz: links.datenschutz } : null;
  const meta = siteMeta(snapshot, document, pageId, blogView);
  const article = blogView?.kind === 'article' ? blogView.article.post : null;
  // Preload the cut the home hero renders: a photo hero shows the portrait full-bleed.
  const top = visibleBlocks(snapshot, 'public')[0];
  const portrait = heroOnPhoto(top)
    ? siteImageAttrs(heroBackdrop(snapshot.profile_image), 'heroBackdrop')
    : siteImageAttrs(snapshot.profile_image, 'portrait');
  const shareImage = article?.coverImage || snapshot.profile_image;
  const shareSrc = shareImage === '' ? null : sizedSrc(shareImage, 1200, 'webp');
  // An own image is a path; an Unsplash photo is already absolute.
  const image = shareSrc?.startsWith('/') ? `${origin}${shareSrc}` : shareSrc;

  return (
    <html {...siteRootAttributes(snapshot)}>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>{meta.title}</title>
        <meta name="description" content={meta.description} />
        <meta
          name="robots"
          content={robots === 'noindex' ? 'noindex, nofollow' : 'index, follow'}
        />
        <link rel="canonical" href={canonical} />
        {snapshot.locale === 'de-DE' && (
          <link rel="icon" type="image/svg+xml" href={SITE_FAVICON_PATH} />
        )}
        <meta property="og:type" content={article ? 'article' : 'website'} />
        {article && <meta property="article:published_time" content={article.publishedAt} />}
        {links.blog && (
          <link
            rel="alternate"
            type="application/rss+xml"
            title={meta.title}
            href={`${origin}${links.blog.feed}`}
          />
        )}
        <meta property="og:title" content={meta.title} />
        <meta property="og:description" content={meta.description} />
        <meta property="og:url" content={canonical} />
        <meta property="og:locale" content={meta.ogLocale} />
        {image && <meta property="og:image" content={image} />}
        <meta name="twitter:card" content={image ? 'summary_large_image' : 'summary'} />
        {siteFontPreloads(snapshot.locale).map((file) => (
          <link
            key={file}
            rel="preload"
            as="font"
            type="font/woff2"
            href={fontUrl(file)}
            crossOrigin="anonymous"
          />
        ))}
        {document === 'home' && portrait && (
          <link
            rel="preload"
            as="image"
            href={portrait.src}
            {...(portrait.srcSet
              ? { imageSrcSet: portrait.srcSet, imageSizes: portrait.sizes }
              : {})}
            fetchPriority="high"
          />
        )}
        <link rel="stylesheet" href={stylesheetHref} />
        <style dangerouslySetInnerHTML={{ __html: siteFontFaceCss(snapshot.locale, fontUrl) }} />
        {article && (
          <script
            type="application/ld+json"
            dangerouslySetInnerHTML={{
              __html: jsonLd({
                '@context': 'https://schema.org',
                '@type': 'BlogPosting',
                headline: article.title,
                description: meta.description,
                datePublished: article.publishedAt,
                dateModified: article.updatedAt,
                url: canonical,
                ...(image ? { image } : {}),
                author: {
                  '@type': 'Person',
                  name: article.authorName.trim() || snapshot.site_title,
                },
                inLanguage: snapshot.locale,
              }),
            }}
          />
        )}
      </head>
      <body>
        <ImageCreditsProvider credits={imageCredits}>
          {blogView?.kind === 'index' ? (
            <SiteBlogBody snapshot={snapshot} links={links} index={blogView.index} />
          ) : blogView?.kind === 'article' ? (
            <SiteArticleBody snapshot={snapshot} links={links} article={blogView.article} />
          ) : document === 'chat' && chat && chatLinks ? (
            <SiteShell snapshot={snapshot} links={links} visible={[]} backHome={links.home}>
              <div data-ground="paper" className="site:py-section">
                <div className={`${CONTAINER} site:max-w-prose`}>
                  <h1 className="site:mb-8 site:text-h2 site:text-heading">{chat.name}</h1>
                  <SiteChatPanel chat={chat} links={chatLinks} idPrefix="site-chat-page" />
                </div>
              </div>
            </SiteShell>
          ) : document === 'impressum' || document === 'datenschutz' ? (
            <SiteLegalBody
              snapshot={snapshot}
              links={links}
              document={document}
              usesUnsplash={usesUnsplash}
              usesChatbot={chat !== undefined}
            />
          ) : (
            <SiteBody
              snapshot={snapshot}
              links={links}
              mode="public"
              {...(document === 'page' && pageId !== undefined ? { pageId } : {})}
              {...(blog ? { blog } : {})}
            />
          )}
        </ImageCreditsProvider>
        {chat?.launcher && chatLinks && document !== 'chat' && (
          <SiteChatLauncher chat={chat} links={chatLinks} />
        )}
        {consentScriptSrc && <script type="module" src={consentScriptSrc} />}
        {chat && (document === 'chat' || chat.launcher) && (
          <script type="module" src={chat.scriptSrc} />
        )}
      </body>
    </html>
  );
}
