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
import { profileHasSites } from '../../user/sitesEntitlement.js';
import { owningProjectNotTrashed } from '../publishedSite.js';

/**
 * Gate: Chatbots sind vorerst nur für Instanz-Admins. Wirkt an zwei Stellen, beide hier: ein
 * Chatbot einer Nicht-Admin-Person antwortet nicht (`judge`), und die Einstellungen antworten
 * Nicht-Admins mit 404 (`mayUseChatbots`), worauf der Editor die Zeile weglässt. Freigeben heißt:
 * die Konstante auf `false`.
 */
export const SITE_CHATBOT_ADMIN_ONLY = true;

type Profile = Parameters<typeof profileHasSites>[0];

/**
 * Darf diese Person Chatbots einrichten? Sites-Freischaltung, Instanz-Schalter und (solange das
 * Gate steht) Instanz-Admin. Eine Antwort für alle Türen: Einstellungen, Chat-Werkzeuge, MCP.
 * Die Website-Rolle (Admin) prüft jede Tür zusätzlich je Website.
 */
export function profileMayUseChatbots(profile: Profile): boolean {
  if (!env.SITE_CHATBOTS_ENABLED || !profileHasSites(profile)) return false;
  return !SITE_CHATBOT_ADMIN_ONLY || profile?.is_admin === true;
}

export async function mayUseChatbots(userId: string): Promise<boolean> {
  return profileMayUseChatbots(await getProfileService().getProfileById(userId));
}

let helper: NotebookQdrantHelper | null = null;

/** Die freigegebenen Notebooks, die es noch gibt, der Person gehören und nicht gesperrt sind. */
async function usableNotebooks(ownerId: string, ids: readonly string[]): Promise<string[]> {
  const notebooks = await Promise.all(
    ids.map((id) => (helper ??= new NotebookQdrantHelper()).getNotebookCollection(id))
  );
  return notebooks
    .filter((n) => n !== null && n.user_id === ownerId && n.moderation === 'ok')
    .map((n) => n!.id);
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
  notebookIds: string[];
}

type Verdict = { ok: true; bot: AvailableChatbot } | { ok: false; problem: SiteChatbotProblem };

async function judge(row: ChatbotRow): Promise<Verdict> {
  if (!env.SITE_CHATBOTS_ENABLED) return { ok: false, problem: 'instance_off' };
  const ownerId = row.owner_user_id;
  if (!ownerId) return { ok: false, problem: 'not_entitled' };
  const profile = await getProfileService().getProfileById(ownerId);
  if (!profileMayUseChatbots(profile)) return { ok: false, problem: 'not_entitled' };
  if (profile?.ai_consent_at == null) return { ok: false, problem: 'no_ai_consent' };
  const notebookIds = await usableNotebooks(ownerId, row.notebook_ids);
  if (notebookIds.length === 0) return { ok: false, problem: 'no_notebook' };
  if (row.site_id && !(await isPublished(row.site_id)))
    return { ok: false, problem: 'not_published' };
  return { ok: true, bot: { row, ownerId, notebookIds } };
}

/** Für die Einstellungen: warum er nicht antwortet, `null` = er antwortet (sofern eingeschaltet). */
export async function chatbotProblem(row: ChatbotRow): Promise<SiteChatbotProblem | null> {
  const verdict = await judge(row);
  return verdict.ok ? null : verdict.problem;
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
