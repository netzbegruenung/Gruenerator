import {
  siteBlocksOf,
  siteDraftFromSite,
  type SiteBlock,
  type SiteDraft,
} from '@gruenerator/contracts';
import { seedSiteDoc } from '@gruenerator/contracts/site-ydoc';
import * as Y from 'yjs';

export const BASE_DRAFT: SiteDraft = siteDraftFromSite({
  site_title: 'Mustermensch',
  tagline: null,
  profile_image: null,
  theme: null,
  contact_email: null,
  contact_phone: null,
  social_links: {},
  sections: null,
  legal: null,
});

export function seededDoc(draft: TestDraft = {}): Y.Doc {
  const ydoc = new Y.Doc();
  seedSiteDoc(ydoc, { ...BASE_DRAFT, ...toDraft(draft) }, new Date().toISOString());
  return ydoc;
}

/** Every block of the draft, page by page. */
export const blocksOf = (draft: SiteDraft) => siteBlocksOf(draft.pages);

/** The draft with `blocks` as the home page's blocks, for tests that only care about blocks. */
export type TestDraft = Partial<SiteDraft> & { blocks?: SiteBlock[] };

export function toDraft({ blocks, ...rest }: TestDraft): Partial<SiteDraft> {
  if (!blocks) return rest;
  return { ...rest, pages: [{ ...BASE_DRAFT.pages[0]!, blocks }, ...BASE_DRAFT.pages.slice(1)] };
}
