/**
 * A description → a new site with the generated standard page, in one step (chat, MCP).
 *
 * The same generation the create flow in the editor streams (`runSiteGeneration`, lane
 * `website`), and the same page building (`transformAiResponse`), so a site made in the chat
 * looks like one made in the editor. The site is a private draft; publishing is its own step.
 */
import { transformAiResponse, type WebsiteContent } from '@gruenerator/contracts';

import { type Locale } from '../../localization/index.js';
import { createSiteFor, type CreateSiteResult } from '../siteService.js';

import { runSiteGeneration } from './runSiteGeneration.js';

export interface CreateGeneratedSiteInput {
  description: string;
  subdomain: string;
  email: string;
  locale: Locale;
  groupId: string | null;
  signal: AbortSignal;
}

export type CreateGeneratedSiteResult =
  CreateSiteResult | { ok: false; code: 'generation_failed'; message: string };

export async function createGeneratedSite(
  userId: string,
  input: CreateGeneratedSiteInput
): Promise<CreateGeneratedSiteResult> {
  let content: WebsiteContent | null = null;
  let failure = 'Die Website konnte nicht erstellt werden';
  await runSiteGeneration(
    {
      source: { kind: 'text', description: input.description },
      email: input.email,
      locale: input.locale,
      signal: input.signal,
    },
    (event) => {
      if (event.type === 'done') content = event.content;
      else if (event.type === 'error') failure = event.message;
    }
  );
  // Boundary cast: assigned inside the callback, which TS does not track.
  const done = content as WebsiteContent | null;
  if (!done) return { ok: false, code: 'generation_failed', message: failure };

  const page = transformAiResponse(done);
  return createSiteFor(userId, {
    subdomain: input.subdomain,
    site_title: page.site_title,
    tagline: page.tagline,
    ...(page.contact_email || input.email
      ? { contact_email: page.contact_email || input.email }
      : {}),
    sections: page.sections,
    ...(input.groupId ? { group_id: input.groupId } : {}),
  });
}
