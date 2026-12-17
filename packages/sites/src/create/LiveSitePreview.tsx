import {
  buildSitePreviewSnapshot,
  siteDraftToSnapshotSource,
  type SiteContentDraft,
  type SiteDesign,
  type SupportedLocale,
  withSiteDesign,
} from '@gruenerator/contracts';
import { useEffect, useMemo, useRef, useState } from 'react';

import { liveSiteDraft } from '../generation/liveDraft';
import { SitePreviewFrame } from '../preview/SitePreviewFrame';

import { DRAFT_SECTIONS } from './revealDraft';

/** About how long the view takes to settle on a new block (the handover waits for it). */
export const SCROLL_MS = 1400;
/** Time constant of the follow: after it, 63 % of the way is done; after 3×, 95 %. */
const FOLLOW_TAU_MS = 400;

/** The block's top in the page from layout alone, so the rise-in transform does not skew it. */
function pageTop(el: HTMLElement): number {
  let top = 0;
  for (let node: HTMLElement | null = el; node; node = node.offsetParent as HTMLElement | null) {
    top += node.offsetTop;
  }
  return top;
}

/**
 * Keeps the block in front in the middle of the screen (a block taller than the screen: its top
 * just below the upper edge). Not one measured scroll but a follow on every frame toward where the
 * block is now, so pictures that load and blocks that grow are taken along without a jump. The
 * first wheel, touch or key of the person during the build ends it: from then on they decide
 * where to look. Each build starts following again.
 */
function useFollowReveal(doc: Document | null, block: string | null) {
  const following = useRef(true);
  const building = block !== null;

  useEffect(() => {
    if (!doc) return;
    following.current = true;
    const stop = () => {
      following.current = false;
    };
    const events = ['wheel', 'touchmove', 'keydown'] as const;
    for (const event of events) doc.addEventListener(event, stop, { passive: true });
    return () => {
      for (const event of events) doc.removeEventListener(event, stop);
    };
  }, [doc, building]);

  useEffect(() => {
    const view = doc?.defaultView;
    const scroller = doc?.scrollingElement;
    if (!view || !scroller || !block) return;
    // 'instant': the page's own `scroll-behavior: smooth` would turn every frame's step into a
    // smooth scroll of its own, and the steps would fight each other.
    const scrollTo = (top: number) => view.scrollTo({ top, behavior: 'instant' });
    const reduce = view.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const goal = () => {
      const target = doc.querySelector<HTMLElement>(`[data-block-id="live-${block}"]`);
      if (!target) return null;
      const screen = view.innerHeight;
      const height = target.offsetHeight;
      const top = pageTop(target);
      const y = height < screen * 0.9 ? top - (screen - height) / 2 : top - screen * 0.05;
      return Math.max(0, Math.min(y, scroller.scrollHeight - screen));
    };
    let frame = 0;
    let last = view.performance.now();
    const step = (now: number) => {
      const to = following.current ? goal() : null;
      if (to !== null) {
        const from = scroller.scrollTop;
        const share = reduce ? 1 : 1 - Math.exp(-(now - last) / FOLLOW_TAU_MS);
        if (Math.abs(to - from) > 0.5) scrollTo(from + (to - from) * share);
      }
      last = now;
      frame = view.requestAnimationFrame(step);
    };
    frame = view.requestAnimationFrame(step);
    return () => view.cancelAnimationFrame(frame);
  }, [doc, block]);
}

/**
 * While the page is built, each block rises in as it is added (the page renders a block only once
 * it is there, so the animation runs once per block). A style sheet in the frame, so the page's own
 * markup stays as visitors get it.
 */
function useBuildStyle(doc: Document | null, building: boolean, shown: readonly string[]) {
  const shownKey = shown.join(',');
  useEffect(() => {
    if (!doc) return;
    let sheet = doc.getElementById('live-build');
    if (!sheet) {
      sheet = doc.createElement('style');
      sheet.id = 'live-build';
      doc.head.appendChild(sheet);
    }
    const blocks = shownKey === '' ? [] : shownKey.split(',');
    const heroText = '[data-block-id="live-hero"] > div:last-child';
    const enter = 'animation: live-in .9s cubic-bezier(.2,.7,.2,1) both;';
    const notShown = ['live-hero', ...blocks.map((b) => `live-${b}`)]
      .map((id) => `:not([data-block-id="${id}"])`)
      .join('');
    sheet.textContent = [
      ...(building
        ? [
            '@keyframes live-in { from { opacity: 0; transform: translateY(28px); } }',
            `[data-block-id^="live-"], ${heroText} { ${enter} }`,
            `@media (prefers-reduced-motion: reduce) { [data-block-id^="live-"], ${heroText} { animation: none; } }`,
            // Room below the last block, so even it can sit in the middle of the screen.
            'body { padding-bottom: 100vh; }',
          ]
        : []),
      // The page builder fills in a hero and headings (contact, for one) for what is still
      // missing. A block not yet added is out of the page, so it takes no room either; showing it
      // starts its rise-in. The hero keeps its picture and only waits with its text, instead of
      // „Hallo, ich bin !“.
      `[data-block-id^="live-"]${notShown} { display: none; }`,
      ...(blocks.includes('hero') ? [] : [`${heroText} { visibility: hidden; animation: none; }`]),
    ].join('\n');
  }, [doc, building, shownKey]);
}

interface LiveSitePreviewProps {
  draft: SiteContentDraft;
  /** Chosen in the wizard before the text was written: the page already shows its top. */
  design: SiteDesign;
  photo: string;
  contactEmail: string;
  handle: string;
  locale: SupportedLocale;
  /** The last block added (index in `DRAFT_SECTIONS`); null while the person still types. */
  inserted: number | null;
}

/**
 * The site as the creator draws it: first from what the person types, then section by section as
 * the model writes it, at the phone's own pace. The images arrive one by one, and the editor later
 * opens on the same page.
 */
export function LiveSitePreview({
  draft,
  design,
  photo,
  contactEmail,
  handle,
  locale,
  inserted,
}: LiveSitePreviewProps) {
  const snapshot = useMemo(() => {
    const live = liveSiteDraft(draft, contactEmail);
    const site = {
      ...live,
      profile_image: photo,
      // As visitors will see it: without articles yet, the blog's block stays out of the page.
      pages: withSiteDesign(live.pages, { ...design, blog: 'none' }, () => 'live-design'),
    };
    return buildSitePreviewSnapshot(siteDraftToSnapshotSource(site, null), locale);
  }, [draft, design, photo, contactEmail, locale]);
  const [frameDoc, setFrameDoc] = useState<Document | null>(null);
  useBuildStyle(
    frameDoc,
    inserted !== null,
    DRAFT_SECTIONS.filter(([key]) => draft[key] !== undefined).map(([, block]) => block)
  );
  useFollowReveal(frameDoc, inserted === null ? null : (DRAFT_SECTIONS[inserted]?.[1] ?? 'start'));

  return (
    <div className="relative h-full w-full">
      <SitePreviewFrame
        snapshot={snapshot}
        handle={handle}
        title="Deine Website entsteht"
        // As visitors will see it: a section appears once its text does, never as an editor prompt.
        mode="public"
        className="block h-full w-full border-0"
        onFrameDocument={setFrameDoc}
      />
    </div>
  );
}
