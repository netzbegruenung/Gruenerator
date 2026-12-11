import { type SiteBlockType } from '@gruenerator/contracts';

/**
 * Blocks with a visible section heading, the ones that can carry the accent bar under it
 * (`headingBar`). The editor offers the switch only for these.
 */
export const HEADED_BLOCK_TYPES: ReadonlySet<SiteBlockType> = new Set<SiteBlockType>([
  'about',
  'text',
  'highlights',
  'milestones',
  'faq',
  'heroImage',
  'themes',
  'actions',
  'socialFeed',
  'contact',
]);
