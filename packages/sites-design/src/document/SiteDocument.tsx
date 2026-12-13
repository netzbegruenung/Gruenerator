/** @jsxRuntime automatic @jsxImportSource react */
import { isPhotoHeroLayout, type PublishedSiteSnapshot } from '@gruenerator/contracts';

import { SITE_FAVICON_PATH } from '../model/favicon.js';
import { siteFontFaceCss, siteFontPreloads, type SiteFontFile } from '../model/fonts.js';
import { siteImageAttrs, sizedSrc } from '../model/images.js';
import { type SiteDocumentKind, siteMeta } from '../model/meta.js';
import { type SiteLinks } from '../model/paths.js';
import { siteRootAttributes } from '../model/root.js';
import { visibleBlocks } from '../model/visibility.js';
import { SiteBody } from '../site/SiteBody.js';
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
}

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
}: SiteDocumentProps) {
  const meta = siteMeta(snapshot, document, pageId);
  // Preload the cut the home hero renders: a photo hero shows the portrait full-bleed.
  const top = visibleBlocks(snapshot, 'public')[0];
  const heroSlot =
    top?.type === 'hero' && isPhotoHeroLayout(top.layout) ? 'heroBackdrop' : 'portrait';
  const portrait = siteImageAttrs(snapshot.profile_image, heroSlot);
  const image =
    snapshot.profile_image === ''
      ? null
      : `${origin}${sizedSrc(snapshot.profile_image, 1200, 'webp')}`;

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
        <meta property="og:type" content="website" />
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
      </head>
      <body>
        {document === 'home' || document === 'page' ? (
          <SiteBody
            snapshot={snapshot}
            links={links}
            mode="public"
            {...(document === 'page' && pageId !== undefined ? { pageId } : {})}
          />
        ) : (
          <SiteLegalBody snapshot={snapshot} links={links} document={document} />
        )}
        {consentScriptSrc && <script type="module" src={consentScriptSrc} />}
      </body>
    </html>
  );
}
