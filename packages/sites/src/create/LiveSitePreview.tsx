import {
  buildSitePreviewSnapshot,
  siteDraftToSnapshotSource,
  type SiteContentDraft,
  type SupportedLocale,
} from '@gruenerator/contracts';
import { useEffect, useMemo, useRef, useState } from 'react';

import { liveSiteDraft } from '../generation/liveDraft';
import { SitePreviewFrame } from '../preview/SitePreviewFrame';

import { type SiteDesign, withSiteDesign } from './siteDesign';

/** Draft keys in page order, with the block type each one fills. */
const SECTIONS = [
  ['hero', 'hero'],
  ['about', 'about'],
  ['hero_image', 'heroImage'],
  ['themes', 'themes'],
  ['actions', 'actions'],
  ['contact', 'contact'],
] as const;

/** The block the model is writing now: the last section the draft has reached. */
function writingBlock(draft: SiteContentDraft): string | null {
  let block: string | null = null;
  for (const [key, type] of SECTIONS) if (draft[key] !== undefined) block = type;
  return block;
}

/**
 * Keeps the section being written in view, one jump per new section rather than per word. The
 * first scroll, wheel, touch or key of the person ends it: from then on they decide where to look.
 */
function useFollowWriting(doc: Document | null, block: string | null) {
  const following = useRef(true);

  useEffect(() => {
    if (!doc) return;
    const stop = () => {
      following.current = false;
    };
    const events = ['wheel', 'touchmove', 'keydown'] as const;
    for (const event of events) doc.addEventListener(event, stop, { passive: true });
    return () => {
      for (const event of events) doc.removeEventListener(event, stop);
    };
  }, [doc]);

  useEffect(() => {
    if (!doc || !block || !following.current) return;
    const reduce = doc.defaultView?.matchMedia('(prefers-reduced-motion: reduce)').matches;
    doc
      .querySelector(`[data-block-id="live-${block}"]`)
      ?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  }, [doc, block]);
}

interface LiveSitePreviewProps {
  draft: SiteContentDraft;
  /** Chosen in the wizard before the text was written: the page already shows its top. */
  design: SiteDesign;
  photo: string;
  contactEmail: string;
  handle: string;
  locale: SupportedLocale;
}

/**
 * The site while the model writes it, beside the creator's conversation: the text fills in, the
 * images arrive one by one, and the editor later opens on the same page.
 */
export function LiveSitePreview({
  draft,
  design,
  photo,
  contactEmail,
  handle,
  locale,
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
  useFollowWriting(frameDoc, writingBlock(draft));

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
