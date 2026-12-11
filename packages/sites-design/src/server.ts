import { checkSiteHandle, type PublishedSiteSnapshot } from '@gruenerator/contracts';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { type SiteFontFile } from './model/fonts.js';
import { reportHref } from './model/links.js';
import { type SiteDocumentKind } from './model/meta.js';
import { sitePageOf } from './model/pages.js';
import { sitePaths } from './model/paths.js';
import { visibleBlocks } from './model/visibility.js';
import { SiteDocument } from './document/SiteDocument.js';

export { siteFontFaceCss, siteFontFiles, siteFontPreloads } from './model/fonts.js';
export { sitePaths } from './model/paths.js';
export { SITE_FAVICON_PATH, SITE_FAVICON_SVG } from './model/favicon.js';

export interface RenderSitePageInput {
  snapshot: PublishedSiteSnapshot;
  handle: string;
  document: SiteDocumentKind;
  /** The page to render when `document` is `page`; an unknown id renders the home page. */
  pageId?: string;
  origin: string;
  stylesheetHref: string;
  fontUrl: (file: SiteFontFile) => string;
  consentScriptSrc: string;
  reportEmail: string;
  robots: 'index' | 'noindex';
  /** Served on an own domain: links and canonical without the handle. */
  atRoot?: boolean;
}

const ORIGIN = /^https?:\/\/[a-z0-9.-]+(:\d+)?$/;

export function renderSitePage(input: RenderSitePageInput): { html: string } {
  const { snapshot, handle, origin } = input;
  const checked = checkSiteHandle(handle);
  if (!checked.ok || checked.handle !== handle) throw new Error('invalid site handle');
  if (!ORIGIN.test(origin)) throw new Error('invalid origin');

  const paths = sitePaths(handle, input.atRoot ?? false);
  const page = input.document === 'page' ? sitePageOf(snapshot, input.pageId) : null;
  const isFurther = page !== null && page.id !== snapshot.sections.pages[0]?.id;
  const document: SiteDocumentKind =
    input.document === 'page' && !isFurther ? 'home' : input.document;
  const path =
    document === 'page' && page !== null
      ? paths.page(page.slug)
      : paths[document === 'page' ? 'home' : document];
  const canonical = `${origin}${path}`;
  const withScript =
    (document === 'home' || document === 'page') &&
    visibleBlocks(snapshot, 'public', false, page?.id).some((block) => block.type === 'socialFeed');

  const markup = renderToStaticMarkup(
    createElement(SiteDocument, {
      snapshot,
      document,
      ...(document === 'page' && page !== null ? { pageId: page.id } : {}),
      canonical,
      origin,
      links: { ...paths, report: reportHref(input.reportEmail, canonical) },
      stylesheetHref: input.stylesheetHref,
      fontUrl: input.fontUrl,
      consentScriptSrc: withScript ? input.consentScriptSrc : null,
      robots: input.robots,
    })
  );
  return { html: /^<!doctype html>/i.test(markup) ? markup : `<!DOCTYPE html>${markup}` };
}
