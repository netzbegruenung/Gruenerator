import {
  SITE_HANDLE_MESSAGES,
  SITE_STATUS_LABEL,
  checkSiteHandle,
  siteCapabilities,
  siteStatus,
  sitePublishErrorSchema,
  sitesErrorSchema,
  type CheckSubdomainResponse,
  type SiteListItem,
} from '@gruenerator/contracts';

export type SiteDetailSection = 'publish' | 'address' | 'share' | 'domain' | 'delete';

/**
 * What a site's detail screen offers besides opening the editor, in the order shown. Mirrors
 * the server's role checks via `siteCapabilities`; editors and viewers only edit content.
 */
export function siteDetailSections(
  site: Pick<SiteListItem, 'role' | 'group'>
): SiteDetailSection[] {
  return siteCapabilities(site).manage ? ['publish', 'address', 'share', 'domain', 'delete'] : [];
}

/** The status line of the detail screen: „Live seit 10. Dez.“, open changes, or the status name. */
export function siteStatusLabel(
  site: Pick<SiteListItem, 'moderation' | 'is_published' | 'last_published'>,
  hasChanges = false
): string {
  const status = siteStatus(site);
  if (status === 'published' && hasChanges) return 'Live, Änderungen offen';
  if (status !== 'published' || !site.last_published) return SITE_STATUS_LABEL[status];
  const since = new Date(site.last_published);
  if (Number.isNaN(since.getTime())) return SITE_STATUS_LABEL[status];
  return `Live seit ${since.toLocaleDateString('de-DE', { day: 'numeric', month: 'short' })}`;
}

export type PublishOutcome =
  | { kind: 'ok' }
  /** `fields`: which article fields the server named (`title`, `body`, `slug`), when it did. */
  | { kind: 'not_ready'; messages: string[]; fields?: string[] }
  | { kind: 'unavailable'; message: string }
  | { kind: 'failed' };

/**
 * The answer of `POST /api/sites/:id/publish`. The server checks the saved draft
 * (`checkSitePublish`) and lists what is missing; the app shows those sentences as they come,
 * because naming the fields would need the draft.
 */
export function publishOutcome(res: { status: number; body: unknown }): PublishOutcome {
  if (res.status === 200) return { kind: 'ok' };
  if (res.status === 422) {
    const parsed = sitePublishErrorSchema.safeParse(res.body);
    if (!parsed.success) return { kind: 'failed' };
    const messages = parsed.data.issues.map((issue) => issue.message);
    return { kind: 'not_ready', messages: messages.length > 0 ? messages : [parsed.data.error] };
  }
  if (res.status === 503) {
    const parsed = sitesErrorSchema.safeParse(res.body);
    return {
      kind: 'unavailable',
      message: parsed.success ? parsed.data.error : 'Gerade nicht erreichbar',
    };
  }
  return { kind: 'failed' };
}

/**
 * Why a new address cannot be saved, or null. The format is checked here first; `check` is the
 * server's availability answer for `input` (null while it is pending).
 */
export function addressProblem(
  input: string,
  current: string,
  check: CheckSubdomainResponse | null
): string | null {
  if (input === current) return null;
  const handle = checkSiteHandle(input);
  if (!handle.ok) return SITE_HANDLE_MESSAGES[handle.reason];
  if (!check || check.available) return null;
  return check.reason ? SITE_HANDLE_MESSAGES[check.reason] : SITE_HANDLE_MESSAGES.taken;
}
