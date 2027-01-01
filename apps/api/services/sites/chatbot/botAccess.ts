/**
 * Die eine Regel, ob ein Chatbot gerade antwortet. Beide Türen fragen sie bei jedem Aufruf: die
 * öffentlichen Seiten (Knopf, Baustein, `/chat`, `/bot/<slug>`, Fragen) und die Einstellungen, die
 * der Inhaber*in den Grund zeigen. Ein eigenständiger Chatbot braucht keine veröffentlichte Website.
 */
import { type SiteChatbotProblem } from '@gruenerator/contracts';
import { and, eq, isNotNull } from 'drizzle-orm';

import { env } from '../../../config/env.js';
import { chatbots, userSites, type ChatbotRow } from '../../../database/schema/sites.js';
import { getDrizzleInstance } from '../../../database/services/DrizzleService.js';
import { NotebookQdrantHelper } from '../../../database/services/NotebookQdrantHelper.js';
import { notTrashed } from '../../../database/trash.js';
import { getProfileService } from '../../user/ProfileService.js';
import { isUserSitesEntitled } from '../../user/sitesEntitlement.js';
import { owningProjectNotTrashed } from '../publishedSite.js';
import { getSiteRole, hasRole } from '../siteAccess.js';

import {
  audienceOfLocale,
  isReleasableSystemNotebook,
  splitNotebookIds,
  type ReleaseAudience,
} from './botNotebooks.js';

/**
 * Gate: Chatbots sind vorerst nur für Instanz-Admins. Wirkt an zwei Stellen, beide hier: ein
 * Chatbot einer Nicht-Admin-Person antwortet nicht (`judge`), und die Einstellungen antworten
 * Nicht-Admins mit 404 (`mayUseChatbots`), worauf der Editor die Zeile weglässt. Freigeben heißt:
 * die Konstante auf `false`.
 */
export const SITE_CHATBOT_ADMIN_ONLY = true;

type Profile = Awaited<ReturnType<ReturnType<typeof getProfileService>['getProfileById']>>;

/**
 * Darf diese Person Chatbots einrichten? Sites-Freischaltung, Instanz-Schalter und (solange das
 * Gate steht) Instanz-Admin. Eine Antwort für alle Türen: Einstellungen, Chat-Werkzeuge, MCP.
 * Die Website-Rolle (Admin) prüft jede Tür zusätzlich je Website.
 */
export async function profileMayUseChatbots(profile: Profile): Promise<boolean> {
  if (!env.SITE_CHATBOTS_ENABLED || !profile) return false;
  if (SITE_CHATBOT_ADMIN_ONLY && profile.is_admin !== true) return false;
  return isUserSitesEntitled(profile.id);
}

export async function mayUseChatbots(userId: string): Promise<boolean> {
  return profileMayUseChatbots(await getProfileService().getProfileById(userId));
}

let helper: NotebookQdrantHelper | null = null;

/**
 * Die freigegebenen Quellen, die noch gelten. Eigene Notebooks: es gibt sie noch, sie gehören der
 * Person und sind nicht gesperrt. System-Notebooks: nur solche, die die Zielgruppe der Person
 * freigeben darf (`botNotebooks.ts`); eine gespeicherte Id, die das nicht mehr erfüllt (Land
 * gewechselt, Sammlung entfernt), fällt hier heraus und trägt nie zu einer Antwort bei.
 */
async function usableNotebooks(
  ownerId: string,
  ids: readonly string[],
  audience: ReleaseAudience
): Promise<{ own: string[]; system: string[] }> {
  const { own, system } = splitNotebookIds(ids);
  const notebooks = await Promise.all(
    own.map((id) => (helper ??= new NotebookQdrantHelper()).getNotebookCollection(id))
  );
  return {
    own: notebooks
      .filter((n) => n !== null && n.user_id === ownerId && n.moderation === 'ok')
      .map((n) => n!.id),
    system: system.filter((id) => isReleasableSystemNotebook(id, audience)),
  };
}

/**
 * Das Notebook mit Website-Inhalten und festen Antworten (`botSources.ts`), wenn es etwas enthält
 * und der Inhaber*in gehört. Es zählt nicht gegen `notebooksMax`: die Person wählt es nicht.
 */
async function sourceNotebook(row: ChatbotRow): Promise<string | null> {
  if (!row.source_notebook_id || Object.keys(row.source_docs).length === 0) return null;
  const notebook = await (helper ??= new NotebookQdrantHelper()).getNotebookCollection(
    row.source_notebook_id
  );
  return notebook && notebook.user_id === row.owner_user_id && notebook.moderation === 'ok'
    ? notebook.id
    : null;
}

async function isPublished(siteId: string): Promise<boolean> {
  const rows = await getDrizzleInstance()
    .select({ id: userSites.id })
    .from(userSites)
    .where(
      and(
        eq(userSites.id, siteId),
        eq(userSites.is_published, true),
        eq(userSites.moderation, 'ok'),
        isNotNull(userSites.published_snapshot),
        notTrashed(userSites),
        owningProjectNotTrashed
      )
    )
    .limit(1);
  return rows.length > 0;
}

export interface AvailableChatbot {
  row: ChatbotRow;
  ownerId: string;
  /** Eigene Notebooks der Inhaber*in, zuletzt das mit Website-Inhalten und festen Antworten. */
  notebookIds: string[];
  /** Freigegebene System-Notebooks (`gruene-de-system`, …), nach Zielgruppe geprüft. */
  systemNotebookIds: string[];
}

export type Verdict =
  { ok: true; bot: AvailableChatbot } | { ok: false; problem: SiteChatbotProblem };

async function judge(row: ChatbotRow, opts: { trial?: boolean } = {}): Promise<Verdict> {
  if (!env.SITE_CHATBOTS_ENABLED) return { ok: false, problem: 'instance_off' };
  const ownerId = row.owner_user_id;
  if (!ownerId) return { ok: false, problem: 'not_entitled' };
  const profile = await getProfileService().getProfileById(ownerId);
  if (!(await profileMayUseChatbots(profile))) return { ok: false, problem: 'not_entitled' };
  if (profile?.ai_consent_at == null) return { ok: false, problem: 'no_ai_consent' };
  const [{ own, system: systemNotebookIds }, sources] = await Promise.all([
    usableNotebooks(ownerId, row.notebook_ids, audienceOfLocale(profile?.locale)),
    sourceNotebook(row),
  ]);
  const notebookIds = sources ? [...own, sources] : own;
  if (notebookIds.length === 0 && systemNotebookIds.length === 0) {
    return { ok: false, problem: 'no_notebook' };
  }
  if (!opts.trial && row.site_id && !(await isPublished(row.site_id)))
    return { ok: false, problem: 'not_published' };
  // Connecting a Chatbot to a Website takes its admin role; answering does too.
  if (row.site_id && !hasRole(await getSiteRole(row.site_id, ownerId), 'admin')) {
    return { ok: false, problem: 'not_entitled' };
  }
  return { ok: true, bot: { row, ownerId, notebookIds, systemNotebookIds } };
}

/** Für die Einstellungen: warum er nicht antwortet, `null` = er antwortet (sofern eingeschaltet). */
export async function chatbotProblem(row: ChatbotRow): Promise<SiteChatbotProblem | null> {
  const verdict = await judge(row);
  return verdict.ok ? null : verdict.problem;
}

/**
 * Für den Probelauf im Editor: wie für Besucher*innen, aber auch ausgeschaltet und vor dem
 * Veröffentlichen der Website. Quellen, Freischaltung und Einwilligung gelten genauso.
 */
export async function trialChatbot(row: ChatbotRow): Promise<Verdict> {
  return judge(row, { trial: true });
}

/** Der Chatbot, wenn er eingeschaltet und antwortbereit ist, sonst null. */
export async function availableChatbotRow(
  row: ChatbotRow | null
): Promise<AvailableChatbot | null> {
  if (!row?.enabled) return null;
  const verdict = await judge(row);
  return verdict.ok ? verdict.bot : null;
}

/** Für die öffentliche Website: ihr eingeschalteter, antwortbereiter Chatbot oder null. */
export async function availableChatbot(siteId: string): Promise<AvailableChatbot | null> {
  const rows = await getDrizzleInstance()
    .select()
    .from(chatbots)
    .where(and(eq(chatbots.site_id, siteId), eq(chatbots.enabled, true)))
    .limit(1);
  return availableChatbotRow(rows[0] ?? null);
}
