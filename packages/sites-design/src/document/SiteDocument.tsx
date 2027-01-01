/** @jsxRuntime automatic @jsxImportSource react */
import {
  heroBackdrop,
  heroOnPhoto,
  type PublishedSiteSnapshot,
  SITE_EASY_LANGUAGE,
  type UnsplashCredits,
} from '@gruenerator/contracts';

import { type SiteBlogData } from '../model/blog.js';
import { SITE_FAVICON_PATH } from '../model/favicon.js';
import { siteCopy } from '../model/copy.js';
import { siteFontFaceCss, siteFontPreloads, type SiteFontFile } from '../model/fonts.js';
import { formatUsesRaleway, type SiteFormatData } from '../model/format.js';
import { siteImageAttrs, sizedSrc } from '../model/images.js';
import { type SiteBlogView, type SiteDocumentKind, siteMeta } from '../model/meta.js';
import { pageLanguage, type SiteLinks } from '../model/paths.js';
import { siteRootAttributes } from '../model/root.js';
import { visibleBlocks } from '../model/visibility.js';
import { SiteArticleBody } from '../site/blog/SiteArticleBody.js';
import { SiteBlogBody } from '../site/blog/SiteBlogBody.js';
import { ImageCreditsProvider } from '../site/ImageCredit.js';
import { SiteChatFrame, SiteChatLauncher, type SiteChatView } from '../site/SiteChat.js';
import { SiteBody, SiteShell } from '../site/SiteBody.js';
import { CONTAINER } from '../site/layout.js';
import { type SiteEasyText, SiteEasyBody } from '../site/SiteEasyBody.js';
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
  /** The text shown when `document` is `easy`. */
  easyText?: SiteEasyText;
  /** Set on the home page of a link page or business card. */
  formatData?: SiteFormatData;
  /** The script behind the share button; null without one. */
  shareScriptSrc?: string | null;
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
  easyText,
  formatData,
  shareScriptSrc = null,
}: SiteDocumentProps) {
  const language = pageLanguage(links);
  const chatLinks = chat && chatPath ? { chat: chatPath, datenschutz: links.datenschutz } : null;
  const meta = siteMeta(snapshot, document, pageId, blogView);
  // The legal pages and the blog of a form look like those of a website.
  const format = document === 'home' ? snapshot.sections.format : undefined;
  const raleway = formatUsesRaleway(format, snapshot.locale);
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
    <html {...siteRootAttributes(snapshot, language)}>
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
        {links.languages?.entries
          .filter((entry) => entry.code !== SITE_EASY_LANGUAGE)
          .map((entry) => (
            <link
              key={entry.code}
              rel="alternate"
              hrefLang={entry.code}
              href={`${origin}${entry.href}`}
            />
          ))}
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
        {!language && <meta property="og:locale" content={meta.ogLocale} />}
        {image && <meta property="og:image" content={image} />}
        <meta name="twitter:card" content={image ? 'summary_large_image' : 'summary'} />
        {siteFontPreloads(snapshot.locale, language, raleway).map((file) => (
          <link
            key={file}
            rel="preload"
            as="font"
            type="font/woff2"
            href={fontUrl(file)}
            crossOrigin="anonymous"
          />
        ))}
        {document === 'home' && !format && portrait && (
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
        <style
          dangerouslySetInnerHTML={{
            __html: siteFontFaceCss(snapshot.locale, fontUrl, language, raleway),
          }}
        />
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
        <ImageCreditsProvider
          credits={imageCredits}
          photoLabel={siteCopy(snapshot.locale, language).photo}
        >
          {blogView?.kind === 'index' ? (
            <SiteBlogBody snapshot={snapshot} links={links} index={blogView.index} />
          ) : blogView?.kind === 'article' ? (
            <SiteArticleBody snapshot={snapshot} links={links} article={blogView.article} />
          ) : document === 'chat' && chat && chatLinks ? (
            <SiteShell snapshot={snapshot} links={links} visible={[]} backHome={links.home}>
              <div data-ground="paper" className="site:py-6">
                <div className={`${CONTAINER} site:h-[max(28rem,calc(100dvh-12rem))]`}>
                  <SiteChatFrame chat={chat} links={chatLinks} />
                </div>
              </div>
            </SiteShell>
          ) : document === 'easy' && easyText ? (
            <SiteEasyBody snapshot={snapshot} links={links} text={easyText} />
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
              {...(chat && chatPath ? { chatPath } : {})}
              {...(formatData ? { formatData } : {})}
            />
          )}
        </ImageCreditsProvider>
        {chat?.launcher && chatLinks && document !== 'chat' && (
          // The Chatbot speaks German on every page.
          <div {...(language ? { lang: 'de', dir: 'ltr' } : {})}>
            <SiteChatLauncher chat={chat} links={chatLinks} />
          </div>
        )}
        {shareScriptSrc && <script type="module" src={shareScriptSrc} />}
        {consentScriptSrc && <script type="module" src={consentScriptSrc} />}
        {chat?.launcher && document !== 'chat' && <script type="module" src={chat.scriptSrc} />}
      </body>
    </html>
  );
}
