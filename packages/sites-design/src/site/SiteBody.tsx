/** @jsxRuntime automatic @jsxImportSource react */
import { Fragment, type ReactNode } from 'react';

import { heroOnPhoto, type PublishedSiteSnapshot, type SiteBlock } from '@gruenerator/contracts';

import { siteCopy } from '../model/copy.js';
import { isHomePage, resolveLink, sitePageOf } from '../model/pages.js';
import { type SiteBlogData } from '../model/blog.js';
import { type SiteFormatData } from '../model/format.js';
import { pageLanguage, type SiteLinks, sitePaths } from '../model/paths.js';
import { SAMPLE_POSTS } from '../model/samples.js';
import { blockGrounds, joinedToAbove } from '../model/grounds.js';
import { blockAnchors, type SiteRenderMode, visibleBlocks } from '../model/visibility.js';

import {
  AccentBar,
  CONTAINER,
  type Placement,
  type SectionContext,
  type SiteEditSlots,
  SKIP_LINK,
} from './layout.js';
import { SiteFormatBody } from './formats/SiteFormatBody.js';
import { AboutSection } from './sections/AboutSection.js';
import { ActionsSection } from './sections/ActionsSection.js';
import { CalloutSection } from './sections/CalloutSection.js';
import { ChatSection } from './sections/ChatSection.js';
import { ContactSection } from './sections/ContactSection.js';
import { HeroImageSection } from './sections/HeroImageSection.js';
import { HeroSection } from './sections/HeroSection.js';
import { FaqSection } from './sections/FaqSection.js';
import { MilestonesSection } from './sections/MilestonesSection.js';
import { PostsSection } from './sections/PostsSection.js';
import { HighlightsSection } from './sections/HighlightsSection.js';
import { QuoteSection } from './sections/QuoteSection.js';
import { SocialFeedSection } from './sections/SocialFeedSection.js';
import { TextSection } from './sections/TextSection.js';
import { ThemesSection } from './sections/ThemesSection.js';
import { SiteFooter } from './SiteFooter.js';
import { SiteHeader } from './SiteHeader.js';

/** Above the footer of a translated page; the site's admins can switch it off. */
function TranslationNotice({
  snapshot,
  links,
}: {
  snapshot: PublishedSiteSnapshot;
  links: SiteLinks;
}) {
  const copy = siteCopy(snapshot.locale, pageLanguage(links));
  return (
    <aside data-ground="paper" data-translation-notice="">
      <p
        className={`${CONTAINER} site:flex site:flex-wrap site:items-center site:justify-center site:gap-x-3 site:py-3 site:text-small`}
      >
        {copy.machineTranslated}
        <a
          href={links.languages?.entries[0]?.href}
          hrefLang="de"
          className="site:inline-flex site:min-h-11 site:items-center site:text-link site:underline site:underline-offset-4 site:hover:decoration-2"
        >
          {copy.germanOriginal}
        </a>
      </p>
    </aside>
  );
}

export function SiteShell({
  snapshot,
  links,
  visible,
  backHome,
  pageId,
  mode = 'public',
  inBlog = false,
  children,
}: {
  snapshot: PublishedSiteSnapshot;
  links: SiteLinks;
  visible: readonly SiteBlock[];
  backHome: string | null;
  /** The page being shown, for the navigation's current entry. */
  pageId?: string;
  mode?: SiteRenderMode;
  /** A page of the blog: the navigation marks the blog. */
  inBlog?: boolean;
  children: ReactNode;
}) {
  const copy = siteCopy(snapshot.locale, pageLanguage(links));
  // The first block is the hero; a full photo there carries the header (legal pages have none).
  const top = visible[0];
  const overPhoto = backHome === null && heroOnPhoto(top);
  return (
    <div
      data-ground="paper"
      className={`site:flex site:min-h-dvh site:flex-col${overPhoto ? ' site:relative' : ''}`}
    >
      <a href="#inhalt" data-ground="paper" className={SKIP_LINK}>
        {copy.skipLink}
      </a>
      <SiteHeader
        snapshot={snapshot}
        links={links}
        visible={visible}
        backHome={backHome}
        pageId={pageId}
        mode={mode}
        overPhoto={overPhoto}
        inBlog={inBlog}
      />
      <main id="inhalt" tabIndex={-1} className="site:grow site:outline-none">
        {children}
      </main>
      {pageLanguage(links) !== null && links.languages?.notice && (
        <TranslationNotice snapshot={snapshot} links={links} />
      )}
      <SiteFooter snapshot={snapshot} links={links} />
    </div>
  );
}

export function SiteBody({
  snapshot,
  links,
  mode,
  renderInstagram,
  edit,
  pageId,
  blog,
  chatPath,
  formatData,
}: {
  snapshot: PublishedSiteSnapshot;
  links: SiteLinks;
  mode: SiteRenderMode;
  /** `<Website>/chat` while its Chatbot answers: where the block „Chat“ leads. */
  chatPath?: string;
  /** The page to render; default and fallback for an unknown id: the home page. */
  pageId?: string;
  renderInstagram?: (username: string) => ReactNode;
  edit?: SiteEditSlots;
  /** Newest published articles, for the block „Neueste Artikel“. */
  blog?: SiteBlogData;
  /** What a link page or business card shows besides the snapshot; unused on a website. */
  formatData?: SiteFormatData;
}) {
  const { format } = snapshot.sections;
  if (format) {
    return (
      <SiteFormatBody
        format={format}
        snapshot={snapshot}
        links={links}
        data={formatData ?? { canonicalUrl: links.home, vcardHref: links.home, articles: null }}
        mode={mode}
      />
    );
  }
  const page = sitePageOf(snapshot, pageId);
  const home = isHomePage(snapshot, page);
  const blocks = visibleBlocks(snapshot, mode, Boolean(edit), page.id);
  const shown = blocks.filter((block) => !block.hidden);
  const anchors = blockAnchors(blocks);
  const grounds = blockGrounds(blocks, snapshot.variant, snapshot.locale, home ? null : 'paper');
  const joined = joinedToAbove(blocks, grounds);
  const below = new Map<string, boolean>();
  shown.forEach((block, i) => {
    const next = shown[i + 1];
    below.set(block.id, next ? joined.has(next.id) : false);
  });
  const ctx: SectionContext = {
    snapshot,
    mode,
    language: pageLanguage(links),
    copy: siteCopy(snapshot.locale, pageLanguage(links)),
    blocks,
    liveAnchors: shown.map((block) => `#${anchors.get(block.id)}`),
    resolveLink: (raw) => resolveLink(raw, snapshot, links),
    edit: edit ?? null,
    chatHref: chatPath ?? null,
    blog: blog ? { posts: blog.latest, links: links.blog } : null,
  };
  const seen = new Set<string>();
  const place = (block: SiteBlock): Placement => {
    const first = !seen.has(block.type);
    seen.add(block.type);
    return {
      block,
      anchor: anchors.get(block.id) ?? block.id,
      ground: grounds.get(block.id) ?? 'paper',
      first,
      joinedAbove: joined.has(block.id),
      joinedBelow: below.get(block.id) ?? false,
    };
  };

  return (
    <SiteShell
      snapshot={snapshot}
      links={links}
      visible={shown}
      backHome={null}
      pageId={page.id}
      mode={mode}
    >
      {!home && (
        <div data-ground="paper" className="site:pt-section site:pb-8">
          <div className={CONTAINER}>
            <h1 className="site:max-w-prose site:text-h2 site:text-heading site:hyphens-manual site:break-words">
              {page.title}
            </h1>
            <AccentBar />
          </div>
        </div>
      )}
      {blocks.map((block) => (
        <Fragment key={block.id}>
          {renderBlock(ctx, place(block), renderInstagram ?? null)}
          {edit?.afterBlock?.(block.id)}
        </Fragment>
      ))}
    </SiteShell>
  );
}

/**
 * One block on its own, without header and footer, on the ground it takes as a page's first
 * block: the block picker's preview card. Static, never editable.
 */
export function SiteBlockPreview({ snapshot }: { snapshot: PublishedSiteSnapshot }) {
  const block = snapshot.sections.pages[0]?.blocks[0];
  if (!block) return null;
  const blocks = [block];
  const anchor = blockAnchors(blocks).get(block.id) ?? block.id;
  const ctx: SectionContext = {
    snapshot,
    mode: 'preview',
    language: null,
    copy: siteCopy(snapshot.locale),
    blocks,
    liveAnchors: [`#${anchor}`],
    resolveLink: (raw) => resolveLink(raw, snapshot, null),
    edit: null,
    chatHref: null,
    // An example card shows example articles; their links lead nowhere in the picker.
    blog:
      block.type === 'posts'
        ? { posts: SAMPLE_POSTS, links: sitePaths('beispiel').blogPaths }
        : null,
  };
  const ground = blockGrounds(blocks, snapshot.variant, snapshot.locale).get(block.id) ?? 'paper';
  return (
    <div data-ground="paper">
      {renderBlock(
        ctx,
        { block, anchor, ground, first: true, joinedAbove: false, joinedBelow: false },
        null
      )}
    </div>
  );
}

function renderBlock(
  ctx: SectionContext,
  place: Placement,
  renderInstagram: ((username: string) => ReactNode) | null
): ReactNode {
  // Narrowed per type; each section takes the placement of its own block type.
  switch (place.block.type) {
    case 'hero':
      return <HeroSection ctx={ctx} place={place as Placement<'hero'>} />;
    case 'about':
      return <AboutSection ctx={ctx} place={place as Placement<'about'>} />;
    case 'text':
      return <TextSection ctx={ctx} place={place as Placement<'text'>} />;
    case 'quote':
      return <QuoteSection ctx={ctx} place={place as Placement<'quote'>} />;
    case 'callout':
      return <CalloutSection ctx={ctx} place={place as Placement<'callout'>} />;
    case 'chat':
      return <ChatSection ctx={ctx} place={place as Placement<'chat'>} />;
    case 'highlights':
      return <HighlightsSection ctx={ctx} place={place as Placement<'highlights'>} />;
    case 'milestones':
      return <MilestonesSection ctx={ctx} place={place as Placement<'milestones'>} />;
    case 'faq':
      return <FaqSection ctx={ctx} place={place as Placement<'faq'>} />;
    case 'heroImage':
      return <HeroImageSection ctx={ctx} place={place as Placement<'heroImage'>} />;
    case 'themes':
      return <ThemesSection ctx={ctx} place={place as Placement<'themes'>} />;
    case 'actions':
      return <ActionsSection ctx={ctx} place={place as Placement<'actions'>} />;
    case 'socialFeed':
      return (
        <SocialFeedSection
          ctx={ctx}
          place={place as Placement<'socialFeed'>}
          renderInstagram={renderInstagram}
        />
      );
    case 'contact':
      return <ContactSection ctx={ctx} place={place as Placement<'contact'>} />;
    case 'posts':
      return <PostsSection ctx={ctx} place={place as Placement<'posts'>} />;
  }
}
