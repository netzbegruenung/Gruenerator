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

export const SCROLL_MS = 900;

const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

/**
 * Keeps the section in front in view: a slow ease to it, with the section a quarter down the
 * screen so the one before it still shows. The first scroll, wheel, touch or key of the person
 * during the build ends it: from then on they decide where to look. Scrolling the sketch while
 * typing does not count, each build starts following again.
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
    const target = block ? doc?.querySelector(`[data-block-id="live-${block}"]`) : null;
    if (!view || !scroller || !target || !following.current) return;
    const from = scroller.scrollTop;
    const to = Math.max(
      0,
      Math.min(
        target.getBoundingClientRect().top + from - view.innerHeight * 0.25,
        scroller.scrollHeight - view.innerHeight
      )
    );
    // 'instant': the page's own `scroll-behavior: smooth` would turn every frame's step into a
    // smooth scroll of its own, and the steps would fight each other.
    const scrollTo = (top: number) => view.scrollTo({ top, behavior: 'instant' });
    if (view.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      scrollTo(to);
      return;
    }
    let frame = 0;
    const start = view.performance.now();
    const step = (now: number) => {
      if (!following.current) return;
      const t = Math.min(1, (now - start) / SCROLL_MS);
      scrollTo(from + (to - from) * easeInOut(t));
      if (t < 1) frame = view.requestAnimationFrame(step);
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
function useBuildStyle(doc: Document | null, building: boolean, heroWritten: boolean) {
  useEffect(() => {
    if (!doc) return;
    let sheet = doc.getElementById('live-build');
    if (!sheet) {
      sheet = doc.createElement('style');
      sheet.id = 'live-build';
      doc.head.appendChild(sheet);
    }
    const heroText = '[data-block-id="live-hero"] > div:last-child';
    const enter = 'animation: live-in .9s cubic-bezier(.2,.7,.2,1) both;';
    sheet.textContent = [
      ...(building
        ? [
            '@keyframes live-in { from { opacity: 0; transform: translateY(28px); } }',
            `[data-block-id^="live-"], ${heroText} { ${enter} }`,
            `@media (prefers-reduced-motion: reduce) { [data-block-id^="live-"], ${heroText} { animation: none; } }`,
          ]
        : []),
      // The page builder fills in a hero and headings for what is still missing. Until the hero
      // is written the page shows only the hero's picture instead of „Hallo, ich bin !“; its
      // text then rises in like every block added after it.
      ...(heroWritten
        ? []
        : [
            '[data-block-id^="live-"]:not([data-block-id="live-hero"]) { visibility: hidden; }',
            `${heroText} { visibility: hidden; animation: none; }`,
          ]),
    ].join('\n');
  }, [doc, building, heroWritten]);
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
  useBuildStyle(frameDoc, inserted !== null, draft.hero !== undefined);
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
