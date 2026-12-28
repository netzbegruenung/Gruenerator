/**
 * Creating a link page or business card from the chat or MCP (`site_form_anlegen`).
 *
 * No model runs: the site holds exactly what the caller was told, everything else stays empty.
 * The input is checked whole before anything is written. Issue paths carry the tool's field
 * names, so the model can say which one to correct.
 */
import { randomUUID } from 'node:crypto';

import {
  articleSources,
  defaultPostsFrom,
  formatBlockTypes,
  isActionLink,
  newFormatSite,
  showsArticles,
  siteFormatSchema,
  siteFormLabel,
  siteOpInputSchema,
  sitePageListSchema,
  type SiteFormat,
  type SiteFormatContent,
  type SiteListItem,
  type SiteOpIssue,
  type SiteVariant,
} from '@gruenerator/contracts';

import { isUserSitesEntitled } from '../user/sitesEntitlement.js';

import { pickSite } from './siteDraftOps.js';
import { resolveSiteImage } from './siteImages.js';
import {
  createSiteFor,
  listSitesFor,
  precheckSiteCreate,
  type CreateSiteResult,
} from './siteService.js';

export interface CreateFormatSiteInput {
  subdomain: string;
  groupId: string | null;
  /** `postsFrom` may name the source by id, address or title. */
  format: SiteFormat;
  name: string;
  tagline?: string;
  email?: string;
  phone?: string;
  socialLinks?: Record<string, string>;
  /** `mediathek:<id>`; never a stock photo, that would invent a portrait. */
  profileImage?: string;
  variant?: SiteVariant;
  content: SiteFormatContent;
}

export type CreateFormatSiteResult =
  | (Extract<CreateSiteResult, { ok: true }> & {
      /** The websites whose articles a link page could show. */
      sources: SiteListItem[];
      /** The one it shows; null means its own. */
      source: SiteListItem | null;
    })
  | Extract<CreateSiteResult, { ok: false }>
  | { ok: false; code: 'invalid'; issues: SiteOpIssue[] };

/** The names `set_page` gives these fields → the tool's. */
const FIELD_NAMES: Record<string, string> = {
  site_title: 'name',
  tagline: 'funktion',
  contact_email: 'email',
  contact_phone: 'telefon',
  social_links: 'kanaele',
};

/** The same bounds as editing the fields later: the input is read as one `set_page`. */
function fieldIssues(input: CreateFormatSiteInput): SiteOpIssue[] {
  const parsed = siteOpInputSchema.safeParse({
    op: 'set_page',
    rev: '00000000',
    site_title: input.name,
    tagline: input.tagline,
    contact_email: input.email,
    contact_phone: input.phone,
    ...(input.socialLinks && Object.keys(input.socialLinks).length > 0
      ? { social_links: input.socialLinks }
      : {}),
  });
  if (parsed.success) return [];
  return parsed.error.issues.map((issue) => {
    const [field, ...rest] = issue.path.map(String);
    return { path: [FIELD_NAMES[field!] ?? field, ...rest].join('.'), message: issue.message };
  });
}

/** What the design does not draw would be lost silently; a link only a website can follow, too. */
function contentIssues(format: SiteFormat, content: SiteFormatContent): SiteOpIssue[] {
  const drawn = formatBlockTypes(format) ?? [];
  const issues: SiteOpIssue[] = [];
  const notDrawn = (path: string) =>
    issues.push({
      path,
      message: `${siteFormLabel(format)} im Design „${format.design}“ zeigt das nicht`,
    });
  if (content.links?.length && !drawn.includes('actions')) notDrawn('links');
  if (content.themes?.length && !drawn.includes('themes')) notDrawn('themen');
  content.links?.forEach(({ link }, index) => {
    if (!isActionLink(link) || !/^(?:https?:\/\/|mailto:)/i.test(link)) {
      issues.push({
        path: `links.${index}.link`,
        message: 'Hier führt ein Link auf https:// oder mailto:',
      });
    }
  });
  return issues;
}

type CreateFailure = Extract<CreateSiteResult, { ok: false }>;

export type CheckedFormatSite =
  | {
      ok: true;
      /** Set when the address is in use; everything else passed. */
      taken: CreateFailure | null;
      theme: SiteVariant;
      sections: ReturnType<typeof newFormatSite>['sections'];
      profileImage: string | undefined;
      sources: SiteListItem[];
      source: SiteListItem | null;
    }
  | CreateFailure
  | { ok: false; code: 'invalid'; issues: SiteOpIssue[] };

/**
 * Everything `createFormatSite` refuses, without writing. The design card asks before it is
 * shown, so bad input comes back to the model and not to the click.
 */
export async function checkFormatSite(
  userId: string,
  input: CreateFormatSiteInput
): Promise<CheckedFormatSite> {
  if (!(await isUserSitesEntitled(userId))) {
    return {
      ok: false,
      code: 'not_entitled',
      message: 'Sites ist für dein Konto nicht freigeschaltet',
    };
  }
  const blocked = await precheckSiteCreate(userId, {
    subdomain: input.subdomain,
    group_id: input.groupId,
  });
  if (blocked && blocked.code !== 'taken') return blocked;

  const { format } = input;
  const issues = [...fieldIssues(input), ...contentIssues(format, input.content)];

  // The source is resolved below; its name is not the guid the schema wants.
  const { postsFrom: ref, ...own } = { postsFrom: undefined, ...format };
  const shape = siteFormatSchema.safeParse(own);
  if (!shape.success) {
    issues.push(
      ...shape.error.issues.map((issue) => ({
        path: issue.path.join('.') || 'design',
        message: issue.message,
      }))
    );
  }

  let profileImage: string | undefined;
  if (input.profileImage) {
    const resolved = input.profileImage.startsWith('stock:')
      ? { ok: false as const, message: 'Ein Porträt nur als „mediathek:<id>“, kein Stockbild' }
      : await resolveSiteImage(userId, input.profileImage);
    if (resolved.ok) profileImage = resolved.url;
    else issues.push({ path: 'foto', message: resolved.message });
  }

  let sources: SiteListItem[] = [];
  let source: SiteListItem | null = null;
  if (format.kind === 'links' && (ref || showsArticles(format))) {
    const sites = await listSitesFor(userId);
    sources = articleSources(sites, input.groupId);
    if (ref) {
      const found = pickSite(sites, ref);
      if ('error' in found) issues.push({ path: 'artikel_aus', message: found.error });
      else if (found.site.role === 'viewer') {
        issues.push({
          path: 'artikel_aus',
          message: `Für Artikel aus „${found.site.site_title}“ brauchst du dort Schreibrechte.`,
        });
      } else source = found.site;
    } else {
      const id = defaultPostsFrom(sites, input.groupId);
      source = sites.find((site) => site.id === id) ?? null;
    }
  }
  if (issues.length) return { ok: false, code: 'invalid', issues };

  const { theme, sections } = newFormatSite(
    { ...shape.data!, ...(source ? { postsFrom: source.id } : {}) } as SiteFormat,
    input.content,
    randomUUID
  );
  // Counts and lengths of the blocks are the page schema's.
  const pages = sitePageListSchema.safeParse(sections.pages);
  if (!pages.success) {
    return {
      ok: false,
      code: 'invalid',
      issues: pages.error.issues.map((issue) => {
        const block = sections.pages![0]!.blocks[Number(issue.path[2])];
        const path = block?.type === 'themes' ? 'themen' : block?.type === 'actions' ? 'links' : '';
        return { path: path || issue.path.join('.'), message: issue.message };
      }),
    };
  }

  return { ok: true, taken: blocked, theme, sections, profileImage, sources, source };
}

export async function createFormatSite(
  userId: string,
  input: CreateFormatSiteInput
): Promise<CreateFormatSiteResult> {
  const checked = await checkFormatSite(userId, input);
  if (!checked.ok) return checked;
  if (checked.taken) return checked.taken;
  const { theme, sections, profileImage, sources, source } = checked;

  const created = await createSiteFor(userId, {
    subdomain: input.subdomain,
    site_title: input.name.trim(),
    theme: input.variant ?? theme,
    sections,
    ...(input.tagline ? { tagline: input.tagline } : {}),
    ...(input.email ? { contact_email: input.email } : {}),
    ...(input.phone ? { contact_phone: input.phone } : {}),
    ...(input.socialLinks ? { social_links: input.socialLinks } : {}),
    ...(profileImage ? { profile_image: profileImage } : {}),
    ...(input.groupId ? { group_id: input.groupId } : {}),
  });
  return created.ok ? { ...created, sources, source } : created;
}
