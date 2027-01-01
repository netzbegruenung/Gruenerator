import {
  brandFontFileSchema,
  brandFontUrl,
  collectUnsplashUrls,
  showsArticles,
  type PublicSitePost,
  type PublishedSiteSnapshot,
  type SiteFormat,
} from '@gruenerator/contracts';
import { useUnsplashCredits } from '@gruenerator/shared/media-library/ui/unsplashCredits';
import {
  formatUsesRaleway,
  ImageCreditsProvider,
  SiteArticleBody,
  SiteBlockPreview,
  SiteBody,
  siteFontFaceCss,
  siteRootAttributes,
  sitePaths,
  type SiteArticle,
  type SiteEditSlots,
  type SiteFontFile,
  type SiteFormatArticles,
  type SiteRenderMode,
} from '@gruenerator/sites-design';
import ralewayUrl from '@gruenerator/sites-design/fonts/Raleway-Bold.woff2?url';
import siteCss from '@gruenerator/sites-design/site.css?inline';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { formatAddress } from '../utils/siteAddress';

import { EditorInstagram } from './EditorInstagram';
import { keepLinksInFrame } from './keepLinksInFrame';

const FRAME_DOC = '<!doctype html><html><head></head><body></body></html>';
const API_BASE = import.meta.env.VITE_API_BASE_URL ?? '/api';

function previewFontUrl(file: SiteFontFile): string {
  if (file === 'Raleway-Bold.woff2') return ralewayUrl;
  const brand = brandFontFileSchema.safeParse(file);
  return brand.success ? brandFontUrl(API_BASE, brand.data) : `/fonts/${file}`;
}

const EDITOR_FRAME_CSS = `
[data-field] { cursor: pointer; }
/* Focus rings use the ground's own focus colour (WCAG 1.4.11 needs 3:1): on a white photo under the
   60 % black overlay that is the highlight token, not a fixed green. */
[data-field]:hover { outline: 2px dashed var(--site-color-focus); outline-offset: 2px; }
[data-editor-active] { outline: 2px solid var(--site-color-focus); outline-offset: 2px; }
/* Under the pointer a block (and the header menu, which opens its settings) shows a faint line;
   the selected one the full one. */
[data-block-id]:hover:not([data-editor-selected]),
header nav:hover {
  outline: 2px solid color-mix(in srgb, var(--site-color-focus) 70%, transparent);
  outline-offset: -2px;
}
header nav { cursor: pointer; }
[data-block-id][data-editor-selected] { outline: 2px solid var(--site-color-focus); outline-offset: -2px; }
[data-item-id][data-editor-selected] { outline: 3px solid var(--site-color-focus); outline-offset: 3px; }
/* A hidden block stays on the canvas greyed out, with a mark to show it again (HiddenBlockRow);
   an empty one folds to that row. The mark keeps full contrast, only the content fades. */
[data-editor-hidden] { position: relative; }
[data-editor-hidden="hidden"] > :not([data-hidden-row]) { filter: grayscale(1); opacity: 0.45; }
/* A fine hatch says „hidden“ without colour, as builders mark hidden elements; clicks pass. */
[data-editor-hidden="hidden"]::after {
  content: ''; position: absolute; inset: 0; z-index: 4; pointer-events: none;
  background: repeating-linear-gradient(135deg, rgb(0 0 0 / 0.07) 0 2px, transparent 2px 14px);
}
/* Before the content, not over it: on a phone it would cover the heading. */
[data-editor-hidden="hidden"] > [data-hidden-row] {
  position: relative; z-index: 5; width: fit-content; max-width: calc(100% - 32px);
  margin: -16px 16px 16px; min-height: 0; padding: 4px 4px 4px 14px;
  border: 1px dashed #a3a3a0; border-radius: 999px; background: #f7f7f5;
}
[data-editor-hidden="empty"] { padding: 0 !important; background: #f7f7f5 !important; }
/* The „+“ buttons sit on both edges of the row: room above and below keeps them off its text. */
[data-editor-hidden="empty"] > [data-hidden-row] { padding-block: 28px; }
[data-hidden-row] {
  display: flex; align-items: center; gap: 12px; min-height: 56px; padding: 6px 24px;
  border-block: 1px dashed #a3a3a0; color: #4a4a48; font: 500 15px/1.4 system-ui, sans-serif;
}
[data-hidden-row] button {
  margin-left: auto; min-height: 44px; padding: 0 18px; border-radius: 999px; cursor: pointer;
  border: 1px solid #c4c4c0; background: #ffffff; color: #1f1f1f; font: 600 15px/1 system-ui, sans-serif;
}
[data-hidden-row] button:hover { background: #efefec; }
[data-hidden-row] button:focus-visible { outline: 2px solid var(--site-color-focus); outline-offset: 2px; }
/* Where a block from the picker would land: a line under the block it follows, with its name. */
[data-editor-insert-after] { position: relative; box-shadow: inset 0 -4px 0 var(--site-color-focus); }
/* The name sits above the „+“ that straddles the block's lower edge (44px, half of it inside). */
[data-editor-insert-after]::after {
  content: attr(data-editor-insert-after); position: absolute; bottom: 32px; left: 50%; z-index: 30;
  transform: translateX(-50%); padding: 4px 12px; border-radius: 999px; background: #2e6b1f;
  color: #ffffff; font: 600 14px/1.4 system-ui, sans-serif; white-space: nowrap; pointer-events: none;
}
/* The „+“ between two blocks (BlockPlus): a row without height, the button centred on the edge,
   above the next block. */
[data-editor-gap] { position: relative; height: 0; z-index: 40; }
[data-editor-plus] {
  position: absolute; top: 0; left: 50%; transform: translate(-50%, -50%);
  display: flex; align-items: center; justify-content: center; width: 44px; height: 44px;
  padding: 0; border: 2px solid #ffffff; border-radius: 999px; background: #52907a;
  color: #ffffff; box-shadow: 0 2px 8px rgba(0, 0, 0, 0.25); cursor: pointer;
}
@media (prefers-reduced-motion: no-preference) {
  [data-editor-plus] { transition: transform 0.15s ease; }
  [data-editor-plus]:hover { transform: translate(-50%, -50%) scale(1.1); }
}
@media (prefers-reduced-motion: no-preference) {
  [data-field] { transition: outline-color 0.15s ease; }
}
@media (prefers-reduced-motion: reduce) {
  [data-field] { transition: none; }
}
[data-inline-edit] { outline: none; cursor: text; }
span[data-inline-edit] { display: inline-block; min-width: 1ch; white-space: pre-wrap; }
span[data-inline-edit]:empty::before { content: attr(data-placeholder); opacity: 0.55; }
/* In the photo blocks (contact, Hero-Bild) an empty inline field shows its hint fully opaque in
   the text colour, italic, so a hint never reads as entered content — on the photo ground too. */
:is([data-block-type='contact'], [data-block-type='heroImage']) span[data-inline-edit]:empty::before {
  opacity: 1;
  font-style: italic;
}
:is([data-block-type='contact'], [data-block-type='heroImage']) [data-empty] { font-style: italic; }
/* A field with a default text (the head's party line, greeting, button) publishes that text while
   it is empty: it shows as content, not as a hint. */
[data-default-text] span[data-inline-edit]:empty::before { opacity: 1; }
[data-field]:has([data-inline-edit]:focus) { outline: 2px solid var(--site-color-focus); outline-offset: 2px; }
.ProseMirror { white-space: pre-wrap; word-wrap: break-word; min-height: 1.5em; }
/* The claim's highlight edited in place: the accent colour the page shows, not a marker pen. */
[data-inline-edit] mark { background: none; color: var(--site-color-accent); }
.ProseMirror p.is-editor-empty:first-child::before {
  content: attr(data-placeholder); float: left; height: 0; pointer-events: none; opacity: 0.55;
}
`;

const NO_POSTS: readonly PublicSitePost[] = [];

/** The newest articles of a link page that shows them; null leaves its fixed links. */
function formatArticles(
  format: SiteFormat | undefined,
  posts: readonly PublicSitePost[],
  blogPaths: ReturnType<typeof sitePaths>['blogPaths']
): SiteFormatArticles | null {
  if (!showsArticles(format) || posts.length === 0) return null;
  return {
    posts: [...posts].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt)).slice(0, 3),
    indexHref: blogPaths.index,
    postHref: blogPaths.post,
  };
}

interface SitePreviewFrameProps {
  snapshot: PublishedSiteSnapshot;
  handle: string;
  title: string;
  className?: string;
  editable?: boolean;
  /** Edits the page in place: the text fields render as editable widgets. */
  edit?: SiteEditSlots;
  onFrameDocument?: (doc: Document | null) => void;
  /** Renders only the snapshot's first block, without header and footer (block picker cards). */
  blockOnly?: boolean;
  /** The page to render (default: home). */
  pageId?: string | null;
  /** A click on a link to another page of the site, by that page's id. */
  onPageLink?: (pageId: string) => void;
  /** `public` shows the page as visitors see it: empty sections left out, no placeholders. */
  mode?: SiteRenderMode;
  /** The blog's published articles: the block „Neueste Artikel“ shows them, the menu links „Blog“. */
  latestPosts?: readonly PublicSitePost[];
  /** Draws this blog article as its public page does, instead of a page of the site. */
  article?: SiteArticle;
}

export function SitePreviewFrame({
  snapshot,
  handle,
  title,
  className,
  editable = false,
  edit,
  onFrameDocument,
  blockOnly = false,
  mode = 'preview',
  pageId = null,
  onPageLink,
  latestPosts = NO_POSTS,
  article,
}: SitePreviewFrameProps) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [frameDoc, setFrameDoc] = useState<Document | null>(null);

  useLayoutEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const onLoad = () => setFrameDoc(frame.contentDocument);
    frame.addEventListener('load', onLoad);
    return () => frame.removeEventListener('load', onLoad);
  }, []);

  useEffect(() => {
    if (!onFrameDocument) return;
    onFrameDocument(frameDoc);
    return () => onFrameDocument(null);
  }, [frameDoc, onFrameDocument]);

  useEffect(() => {
    if (!frameDoc) return;
    for (const [name, value] of Object.entries(siteRootAttributes(snapshot))) {
      frameDoc.documentElement.setAttribute(name, value);
    }
  }, [frameDoc, snapshot]);

  useEffect(() => {
    if (!frameDoc) return;
    const stopNavigation = (event: Event) =>
      keepLinksInFrame(frameDoc, event, onPageLink, editable);
    frameDoc.addEventListener('click', stopNavigation);
    return () => frameDoc.removeEventListener('click', stopNavigation);
  }, [frameDoc, onPageLink, editable]);

  // Another page starts at the top.
  useEffect(() => {
    frameDoc?.defaultView?.scrollTo?.(0, 0);
  }, [frameDoc, pageId]);

  const raleway = formatUsesRaleway(snapshot.sections.format, snapshot.locale);
  const fontCss = useMemo(
    () => siteFontFaceCss(snapshot.locale, previewFontUrl, null, raleway),
    [snapshot.locale, raleway]
  );
  const hasBlog = latestPosts.length > 0 || !!article;
  const links = useMemo(() => {
    const { blogPaths, ...paths } = sitePaths(handle || 'vorschau');
    return { ...paths, blog: hasBlog ? blogPaths : null, report: null };
  }, [handle, hasBlog]);
  const { format } = snapshot.sections;
  const formatData = useMemo(
    () => ({
      canonicalUrl: `https://${formatAddress(null, handle || 'vorschau')}`,
      vcardHref: links.vcard,
      articles: formatArticles(format, latestPosts, sitePaths(handle || 'vorschau').blogPaths),
    }),
    [handle, links, format, latestPosts]
  );
  const blog = useMemo(() => ({ latest: latestPosts }), [latestPosts]);
  const unsplashUrls = useMemo(
    () => collectUnsplashUrls([snapshot, latestPosts, article]),
    [snapshot, latestPosts, article]
  );
  const credits = useUnsplashCredits(unsplashUrls);

  return (
    <>
      <iframe title={title} srcDoc={FRAME_DOC} ref={frameRef} className={className} />
      {frameDoc &&
        createPortal(
          <>
            <style>{siteCss}</style>
            <style>{fontCss}</style>
            {editable && <style>{EDITOR_FRAME_CSS}</style>}
          </>,
          frameDoc.head
        )}
      {frameDoc &&
        createPortal(
          <ImageCreditsProvider credits={credits}>
            {article ? (
              <SiteArticleBody snapshot={snapshot} links={links} article={article} />
            ) : blockOnly ? (
              <SiteBlockPreview snapshot={snapshot} />
            ) : (
              <SiteBody
                snapshot={snapshot}
                mode={mode}
                links={links}
                renderInstagram={(username) => <EditorInstagram username={username} />}
                edit={edit}
                pageId={pageId ?? undefined}
                blog={blog}
                formatData={formatData}
              />
            )}
          </ImageCreditsProvider>,
          frameDoc.body
        )}
    </>
  );
}
