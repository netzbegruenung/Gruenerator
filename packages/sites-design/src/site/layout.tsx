/** @jsxRuntime automatic @jsxImportSource react */
import { type ReactNode } from 'react';

import {
  type PublicSitePost,
  type PublishedSiteSnapshot,
  type SiteLanguage,
  type SiteBlock,
  type SiteBlockOf,
  type SiteBlockType,
} from '@gruenerator/contracts';

import { type siteCopy } from '../model/copy.js';
import { type SiteGround } from '../model/grounds.js';
import { type ResolvedLink } from '../model/pages.js';
import { type SiteBlogLinks } from '../model/paths.js';
import { type SiteRenderMode } from '../model/visibility.js';

export type SiteCopy = ReturnType<typeof siteCopy>;

/**
 * Editor seam: when set, a section renders an editable widget for a text field in place of its
 * static value and keeps every wrapper element, so the page looks the same while it is edited.
 * The editor resolves `field` (a `data-field` path) to the draft value itself. Never set when the
 * public site or the read-only preview renders.
 */
export interface SiteEditSlots {
  text(field: string, placeholder: string): ReactNode;
  /** `maxLength` tightens the field's own limit where the page has less room for it. */
  richText(field: string, placeholder: string, maxLength?: number): ReactNode;
  /**
   * The editor's mark on a block the page would not show. Hidden by hand, it sits over the
   * block's greyed content and offers to show it again; `empty` (no live article for „Neueste
   * Artikel“ yet) stands in for the content, and its `titleId` names the section.
   */
  hiddenBlock?(blockId: string, titleId: string, reason: 'hidden' | 'empty'): ReactNode;
  /**
   * After every block on the editor canvas, between it and the next: the „+“ that adds a block
   * right below. A row of its own, so no block's overflow clips it and it moves with the layout.
   */
  afterBlock?(blockId: string): ReactNode;
}

export interface SectionContext {
  snapshot: PublishedSiteSnapshot;
  mode: SiteRenderMode;
  /** What the page is translated into; null on German pages. */
  language: SiteLanguage | null;
  copy: SiteCopy;
  /** The blocks on the page, in order (hidden ones only on the editor canvas). */
  blocks: readonly SiteBlock[];
  /** `#anchor` of every block the page shows, for in-page links. */
  liveAnchors: readonly string[];
  /** Resolves a link field (also `page:<id>`); null when it is not usable. */
  resolveLink: (raw: string) => ResolvedLink | null;
  edit: SiteEditSlots | null;
  /** `<Website>/chat` while its Chatbot answers, for the block „Chat“; null otherwise. */
  chatHref: string | null;
  /** Newest published articles for the posts block; `links` null while the blog is offline. */
  blog: { posts: readonly PublicSitePost[]; links: SiteBlogLinks | null } | null;
}

/** Where one block sits on the page: its anchor and ground, and whether it is its type's first. */
interface PlacementBase {
  block: SiteBlock;
  anchor: string;
  ground: SiteGround;
  /** The first block of its type keeps the page's original inner ids; later ones are prefixed. */
  first: boolean;
  /** Stands on the same ground as the shown block above: the two read as one band. */
  joinedAbove: boolean;
  /** The shown block below stands on the same ground and is joined to this one. */
  joinedBelow: boolean;
}
export type Placement<T extends SiteBlockType = SiteBlockType> = PlacementBase & {
  block: SiteBlockOf<T>;
};

/** An id inside a block that stays unique when the type appears more than once. */
export const innerId = (place: Placement, id: string): string =>
  place.first ? id : `${place.anchor}-${id}`;

/** `data-field` path of a block field, as the editor addresses it. */
export const blockField = (block: SiteBlock, leaf: string): string => `blocks.${block.id}.${leaf}`;

/** `data-field` path of a field of a card inside a block. */
export const itemField = (block: SiteBlock, itemId: string, leaf: string): string =>
  `blocks.${block.id}.items.${itemId}.${leaf}`;

/** The static value, or the editor's widget for `field` while editing. */
export function editableText(
  ctx: SectionContext,
  field: string,
  placeholder: string,
  value: ReactNode
): ReactNode {
  return ctx.edit ? ctx.edit.text(field, placeholder) : value;
}

export const CONTAINER = 'site:mx-auto site:w-full site:max-w-page site:px-gutter';
export const PROSE = 'site:max-w-prose';
export const PILL_LINK =
  'site:inline-flex site:min-h-11 site:items-center site:rounded-pill site:px-4 site:underline-offset-4 site:hover:underline';

export function AccentBar({ center = false }: { center?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`site:mt-4 site:block site:h-1.5 site:w-16 site:bg-accent ${center ? 'site:mx-auto' : ''}`}
    />
  );
}

export function SectionHeading({
  id,
  children,
  field,
  bar = false,
  center = false,
  className = '',
}: {
  id: string;
  children: ReactNode;
  field?: string;
  /** The block's `headingBar`: a short accent bar under the heading. */
  bar?: boolean | undefined;
  /** Centres the bar under a centred heading. */
  center?: boolean;
  className?: string;
}) {
  return (
    <>
      <h2
        id={id}
        data-field={field}
        className={`site:text-h2 site:text-heading site:hyphens-manual site:break-words ${className}`}
      >
        {children}
      </h2>
      {bar && <AccentBar center={center} />}
    </>
  );
}

/**
 * Two blocks on one ground share a short gap instead of two full section paddings, as text
 * modules follow each other on gruene.at: the upper one keeps half its padding, the lower none.
 */
const JOIN = 'site:data-joined-above:pt-0 site:data-joined-below:pb-joined';

export function Section({
  ctx,
  place,
  ground = place.ground,
  className = '',
  empty = false,
  children,
}: {
  ctx: SectionContext;
  place: Placement;
  /** Overrides the placed ground when the block paints its own (a hero photo). */
  ground?: SiteGround;
  className?: string;
  /** Nothing to show yet: the public page leaves the block out, the canvas folds it to a row. */
  empty?: boolean;
  children: ReactNode;
}) {
  const hidden = place.block.hidden === true;
  const folded = hidden || empty;
  const mark =
    ctx.edit?.hiddenBlock && folded
      ? ctx.edit.hiddenBlock(place.block.id, `${place.anchor}-titel`, hidden ? 'hidden' : 'empty')
      : null;
  return (
    <section
      data-block-id={place.block.id}
      data-block-type={place.block.type}
      {...(ctx.edit && folded ? { 'data-editor-hidden': hidden ? 'hidden' : 'empty' } : {})}
      id={place.anchor}
      aria-labelledby={`${place.anchor}-titel`}
      data-ground={ground}
      {...(place.joinedAbove ? { 'data-joined-above': '' } : {})}
      {...(place.joinedBelow ? { 'data-joined-below': '' } : {})}
      className={`${className} ${JOIN}`}
    >
      {/* Hidden by hand the content stays, greyed out under the mark; empty has none to show. */}
      {hidden || mark === null ? (
        <>
          {mark}
          {children}
        </>
      ) : (
        mark
      )}
    </section>
  );
}

export const SKIP_LINK =
  'site:sr-only site:focus:not-sr-only site:focus:fixed site:focus:top-3 site:focus:start-3 site:focus:z-50 site:focus:inline-flex site:focus:min-h-11 site:focus:items-center site:focus:rounded-pill site:focus:bg-ground site:focus:px-5 site:focus:font-[700] site:focus:text-link site:focus-visible:outline-offset-[-6px]';
