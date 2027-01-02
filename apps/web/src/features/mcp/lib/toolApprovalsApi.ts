import { SCHEDULE_POLL_COPY } from '@gruenerator/contracts';
import { type ChatToolApproval, type ChatToolDecision } from '@gruenerator/contracts';
import { ApiError, getContractsClient } from '@gruenerator/shared/api';

export type { ChatToolApproval, ChatToolDecision };

/** Schlüssel eines Werkzeugs eines selbst verbundenen Servers (approvalPolicy). */
export function mcpToolScopeKey(serverId: string, toolName: string): string {
  return `mcp:${serverId}/${toolName}`;
}

export async function fetchToolApprovals(): Promise<ChatToolApproval[]> {
  const client = getContractsClient();
  const result = await client.chatToolApprovals.list();
  if (result.status !== 200)
    throw new ApiError(result.status, 'Freigaben konnten nicht geladen werden');
  return result.body.approvals;
}

export async function revokeToolApproval(scopeKey: string): Promise<boolean> {
  const client = getContractsClient();
  const result = await client.chatToolApprovals.revoke({ body: { scopeKey } });
  if (result.status !== 200) {
    const body = result.body as { error?: string };
    throw new Error(body.error || 'Freigabe konnte nicht widerrufen werden');
  }
  return result.body.revoked;
}

/** `null` = zurück auf „Nachfragen" (die Zeile wird gelöscht). */
export async function setToolDecision(input: {
  scopeKey: string;
  toolLabel: string | null;
  decision: ChatToolDecision | null;
}): Promise<void> {
  const client = getContractsClient();
  const result = await client.chatToolApprovals.setDecision({ body: input });
  if (result.status !== 200) {
    const body = result.body as { error?: string };
    throw new Error(body.error || 'Einstellung konnte nicht gespeichert werden');
  }
}

/**
 * Eigene Werkzeuge mit Freigabe-Gate: der Werkzeugname allein sagt Nutzer*innen nichts.
 * Neues internes Werkzeug → auch `INTERNAL_APPROVAL_DISPLAY` in packages/chat/src/lib/toolApproval.ts.
 */
const INTERNAL_TOOL_LABELS: Record<string, string> = {
  'internal/tabelle_auswerten': 'Tabellen auswerten (Python im Browser, in der App bei Melious)',
  'internal/nuudel_umfrage_anlegen': 'nuudel-Umfragen anlegen',
  'internal/nuudel_umfrage_bearbeiten': 'nuudel-Umfragen ändern',
  'internal/nuudel_umfrage_loeschen': 'nuudel-Umfragen löschen',
  'internal/terminumfrage_antworten': `${SCHEDULE_POLL_COPY.plural} beantworten`,
  'internal/terminumfrage_teilen': `${SCHEDULE_POLL_COPY.plural} in Projekte teilen`,
  'internal/terminumfrage_festlegen': `Termine von ${SCHEDULE_POLL_COPY.plural} festlegen`,
  'internal/terminumfrage_loeschen': `${SCHEDULE_POLL_COPY.plural} löschen`,
  'internal/meeting_aufgaben_uebernehmen': 'Aufgaben aus Meetings übernehmen',
  'internal/meeting_teilen': 'Meetings teilen',
  'internal/termin_anlegen': 'Termine anlegen',
  'internal/termin_bearbeiten': 'Termine ändern',
  'internal/termin_loeschen': 'Termine löschen',
  'internal/site_veroeffentlichen': 'Websites veröffentlichen',
  'internal/site_neu_aufbauen': 'Startseiten von Websites neu aufbauen',
  'internal/blog_artikel_veroeffentlichen': 'Blog-Artikel veröffentlichen',
  'internal/blog_artikel_loeschen': 'Blog-Artikel löschen',
  'internal/chatbot_einrichten': 'Chatbots von Websites einrichten',
  'internal/chatbot_entfernen': 'Chatbots von Websites entfernen',
};

/** `mcp:<serverId>/<tool>` → nur der Werkzeugname, für die Anzeige ohne Label. */
export function toolNameFromScopeKey(scopeKey: string): string {
  const internal = INTERNAL_TOOL_LABELS[scopeKey];
  if (internal) return internal;
  const slash = scopeKey.indexOf('/');
  return slash >= 0 ? scopeKey.slice(slash + 1) : scopeKey;
}

/**
 * Anzeigename einer gespeicherten Freigabe. Für eigene Werkzeuge speichert der
 * Server den Katalognamen als `toolLabel` (kein Dienst, kein Titel) — dort gewinnt
 * der deutsche Name; Konnektor-Labels bleiben, wie der Server sie liefert.
 */
export function approvalDisplayLabel(approval: {
  scopeKey: string;
  toolLabel: string | null;
}): string {
  return (
    INTERNAL_TOOL_LABELS[approval.scopeKey] ??
    approval.toolLabel ??
    toolNameFromScopeKey(approval.scopeKey)
  );
}
