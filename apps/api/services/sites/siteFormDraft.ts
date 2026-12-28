import { type SiteFormProposal } from '@gruenerator/contracts';

/**
 * A link page or card waiting for the person to pick a design. It stays on the server: the click
 * only sends the design and the ticked suggestions (`SiteFormChoice`).
 */
export interface SiteFormDraft {
  proposal: SiteFormProposal;
  /** The address asked for; if it is taken at the click, the next free one is used. */
  subdomain: string;
  groupId: string | null;
  /** The website whose articles a link page shows: id, address or title. */
  postsFrom?: string;
}
