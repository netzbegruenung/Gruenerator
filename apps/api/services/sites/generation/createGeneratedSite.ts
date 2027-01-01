/**
 * A description → a new site with the generated standard page, in one step (chat, MCP).
 *
 * The same generation the create flow in the editor streams (`runSiteGeneration`, lane
 * `website`), and the same page building (`transformAiResponse`), so a site made in the chat
 * looks like one made in the editor. The site is a private draft; publishing is its own step.
 */
import {
  DEFAULT_SITE_DESIGN,
  generatedSiteOps,
  heroOf,
  siteHandleCandidates,
  transformAiResponse,
  withSiteDesign,
  type SiteDesign,
  type WebsiteContent,
} from '@gruenerator/contracts';

import { type Locale } from '../../localization/index.js';
import { applySiteDraftOps, readSiteOutline, type ApplyOpsResult } from '../siteDraftOps.js';
import { createSiteFor, type CreateSiteResult, precheckSiteCreate } from '../siteService.js';

import { runSiteGeneration } from './runSiteGeneration.js';

export interface CreateGeneratedSiteInput {
  description: string;
  subdomain: string;
  email: string;
  phone?: string;
  locale: Locale;
  groupId: string | null;
  /** The top and the blog the person chose; the standard look without. */
  design?: SiteDesign;
  /** The portrait's URL; asked for only when the site is about to be stored. */
  profileImage?: () => Promise<string>;
  signal: AbortSignal;
}

export type CreateGeneratedSiteResult =
  CreateSiteResult | { ok: false; code: 'generation_failed'; message: string };

/** The generated content, or why there is none. */
async function generate(
  description: string,
  email: string,
  locale: Locale,
  signal: AbortSignal
): Promise<{ ok: true; content: WebsiteContent } | { ok: false; message: string }> {
  let content: WebsiteContent | null = null;
  let failure = 'Die Website konnte nicht erstellt werden';
  await runSiteGeneration(
    { source: { kind: 'text', description }, email, locale, signal },
    (event) => {
      if (event.type === 'done') content = event.content;
      else if (event.type === 'error') failure = event.message;
    }
  );
  // Boundary cast: assigned inside the callback, which TS does not track.
  const done = content as WebsiteContent | null;
  return done ? { ok: true, content: done } : { ok: false, message: failure };
}

export async function createGeneratedSite(
  userId: string,
  input: CreateGeneratedSiteInput
): Promise<CreateGeneratedSiteResult> {
  // Generation takes 10–20 s and real tokens; a refusal it cannot change comes first. A taken
  // address gives way to the next free one.
  const handles = siteHandleCandidates(input.subdomain);
  const precheck = (subdomain: string) =>
    precheckSiteCreate(userId, { subdomain, group_id: input.groupId });
  let refused = await precheck(handles[0]!);
  while (refused?.code === 'taken' && handles.length > 1) {
    handles.shift();
    refused = await precheck(handles[0]!);
  }
  if (refused) return refused;

  const generated = await generate(input.description, input.email, input.locale, input.signal);
  // Stopped by the person: the content may be complete, the site is still not wanted.
  if (input.signal.aborted) {
    return { ok: false, code: 'generation_failed', message: 'Die Erstellung wurde abgebrochen' };
  }
  if (!generated.ok) return { ok: false, code: 'generation_failed', message: generated.message };

  const page = transformAiResponse(generated.content);
  const profileImage = await input.profileImage?.();
  const body = {
    site_title: page.site_title,
    tagline: page.tagline,
    ...(page.contact_email || input.email
      ? { contact_email: page.contact_email || input.email }
      : {}),
    ...(input.phone ? { contact_phone: input.phone } : {}),
    sections: {
      ...page.sections,
      pages: withSiteDesign(page.sections.pages, input.design ?? DEFAULT_SITE_DESIGN),
    },
    ...(profileImage ? { profile_image: profileImage } : {}),
    ...(input.groupId ? { group_id: input.groupId } : {}),
  };
  // Taken while the text was written: again the next one.
  let created = await createSiteFor(userId, { ...body, subdomain: handles.shift()! });
  while (!created.ok && created.code === 'taken' && handles.length > 0) {
    created = await createSiteFor(userId, { ...body, subdomain: handles.shift()! });
  }
  return created;
}

export type RebuildSiteResult =
  ApplyOpsResult | { ok: false; code: 'generation_failed'; message: string };

/**
 * An existing site's home page built anew from a description: the same generation as a new site,
 * written as one operation list through the one write path (`generatedSiteOps`), so an open
 * editor shows it and it can be taken back like every AI step. Further pages stay. The revisions
 * are read after the generation, so a minute of generating does not race the editor.
 */
export async function rebuildSiteFromDescription(
  userId: string,
  siteId: string,
  input: { description: string; locale: Locale; signal: AbortSignal; undoKey?: string }
): Promise<RebuildSiteResult> {
  const before = await readSiteOutline(userId, siteId);
  if (!before.ok) return before;
  if (before.outline.role === 'viewer') return { ok: false, code: 'forbidden' };
  if (before.outline.page.format) {
    return {
      ok: false,
      code: 'generation_failed',
      message:
        'Das ist eine Linkseite oder eine Visitenkarte, keine Website. Ändere einzelne Inhalte mit site_bearbeiten.',
    };
  }
  const generated = await generate(
    input.description,
    before.outline.page.contact_email,
    input.locale,
    input.signal
  );
  if (!generated.ok) return { ok: false, code: 'generation_failed', message: generated.message };

  const read = await readSiteOutline(userId, siteId);
  if (!read.ok) return read;
  const home = read.outline.pages[0];
  const hero = home ? heroOf(home.blocks) : undefined;
  if (!home || !hero) return { ok: false, code: 'unavailable' };
  const ops = generatedSiteOps(generated.content, {
    page: home.id,
    pageRev: home.rev,
    fieldsRev: read.outline.page.rev,
    hero: { id: hero.id, rev: hero.rev },
  });
  return applySiteDraftOps(userId, siteId, ops, input.undoKey ? { undoKey: input.undoKey } : {});
}
