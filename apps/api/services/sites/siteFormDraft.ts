import {
  applyFormSuggestions,
  proposalFormat,
  siteHandleCandidates,
  type SiteFormat,
  type SiteFormChoice,
  type SiteFormProposal,
} from '@gruenerator/contracts';

import { createFormatSite, type CreateFormatSiteResult } from './createFormatSite.js';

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

/** How many addresses a click tries before it reports the address as taken. */
const ADDRESS_TRIES = 5;

/**
 * Creates what the person picked; shared by the chat card and the MCP widget. Rights and limits
 * are checked by `createFormatSite` at this moment, not when the draft was stored.
 */
export async function createFromFormDraft(
  userId: string,
  draft: SiteFormDraft,
  choice: SiteFormChoice
): Promise<CreateFormatSiteResult> {
  const { kind, designs, page: stated, suggestions } = draft.proposal;
  if (!designs.includes(choice.design)) {
    return {
      ok: false,
      code: 'invalid',
      issues: [{ path: 'design', message: 'Dieses Design wurde nicht angeboten' }],
    };
  }
  const page = applyFormSuggestions(stated, suggestions, choice.suggestionIds);
  const format = {
    ...proposalFormat(kind, choice.design, page),
    ...(kind === 'links' && draft.postsFrom ? { postsFrom: draft.postsFrom } : {}),
  } as SiteFormat;

  const addresses = siteHandleCandidates(draft.subdomain, kind === 'links' ? 'links' : 'karte');
  let result: CreateFormatSiteResult;
  let attempt = 0;
  do {
    result = await createFormatSite(userId, {
      subdomain: addresses[attempt]!,
      groupId: draft.groupId,
      format,
      name: page.name,
      ...(page.tagline ? { tagline: page.tagline } : {}),
      ...(page.email ? { email: page.email } : {}),
      ...(page.phone ? { phone: page.phone } : {}),
      ...(page.socialLinks ? { socialLinks: page.socialLinks } : {}),
      ...(page.image ? { profileImage: page.image } : {}),
      ...(page.variant ? { variant: page.variant } : {}),
      content: {
        ...(page.links ? { links: page.links } : {}),
        ...(page.themes ? { themes: page.themes } : {}),
      },
    });
    attempt += 1;
  } while (!result.ok && result.code === 'taken' && attempt < ADDRESS_TRIES);
  return result;
}
