// Shared confirm/reject flow for chat-proposed actions (save doc, modify
// board, …). Platform cards (web ConfirmActionCard, mobile ConfirmActionCard)
// render their own UI around this single POST so the protocol can't drift.

import { siteFormProposalSchema, type SiteFormChoice } from '@gruenerator/contracts';

import { useChatConfigStore } from '../stores/chatConfigStore';

import type { ConfirmActionData } from '../types/messageMetadata';

export type ConfirmActionOutcome =
  | { status: 'confirmed'; url: string | null; appliedPassages?: string[] }
  | { status: 'rejected' }
  | { status: 'expired' }
  | { status: 'error'; message: string };

/**
 * Reload-Hälfte einer persistierten Bestätigungskarte (#6838): validiert die
 * aus der Datenbank gelesene Form und füllt die Wire-Optionals mit Defaults,
 * wie es die Live-Karte vom Emitter schon fertig bekommt. `resultUrl` wird auf
 * relative Pfade und http(s) beschränkt — ein kaputter oder fremder DB-Wert
 * dürfte nie als Link gerendert werden. Ungültige Karten werden verworfen
 * (null), statt eine halb gerenderte Karte zu zeigen.
 */
export function normalizePersistedConfirmAction(raw: unknown): ConfirmActionData | null {
  if (!raw || typeof raw !== 'object') return null;
  const card = raw as Record<string, unknown>;
  if (typeof card.actionId !== 'string' || typeof card.type !== 'string') return null;
  if (typeof card.title !== 'string') return null;
  const status = card.status;
  if (
    status !== undefined &&
    !['open', 'confirmed', 'rejected', 'expired'].includes(String(status))
  ) {
    return null;
  }
  const rawUrl = card.resultUrl;
  const resultUrl = typeof rawUrl === 'string' && /^(https?:\/\/|\/)/.test(rawUrl) ? rawUrl : null;
  const metadata = Array.isArray(card.metadata)
    ? card.metadata.filter(
        (m): m is { key: string; value: string } =>
          !!m &&
          typeof m === 'object' &&
          typeof (m as Record<string, unknown>).key === 'string' &&
          typeof (m as Record<string, unknown>).value === 'string'
      )
    : [];
  // The design card draws from `siteForm`; without a readable one there is nothing to show.
  const siteForm =
    card.type === 'create_site_form' ? siteFormProposalSchema.safeParse(card.siteForm) : null;
  if (siteForm && !siteForm.success) return null;
  return {
    actionId: card.actionId,
    type: card.type as ConfirmActionData['type'],
    title: card.title,
    description: typeof card.description === 'string' ? card.description : '',
    icon: typeof card.icon === 'string' ? card.icon : 'file-text',
    metadata,
    confirmLabel: typeof card.confirmLabel === 'string' ? card.confirmLabel : 'Bestätigen',
    cancelLabel: typeof card.cancelLabel === 'string' ? card.cancelLabel : 'Abbrechen',
    threadId: typeof card.threadId === 'string' ? card.threadId : '',
    ...(status !== undefined ? { status: status as ConfirmActionData['status'] } : {}),
    ...(resultUrl !== null ? { resultUrl } : {}),
    ...(siteForm ? { siteForm: siteForm.data } : {}),
  };
}

export async function confirmChatAction(
  action: ConfirmActionData,
  confirmed: boolean,
  choice?: SiteFormChoice
): Promise<ConfirmActionOutcome> {
  try {
    const { fetch: configFetch, endpoints } = useChatConfigStore.getState();
    const response = await configFetch(endpoints.chatConfirm, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        threadId: action.threadId,
        actionId: action.actionId,
        confirmed,
        ...(choice ? { choice } : {}),
      }),
    });

    if (response.status === 404) return { status: 'expired' };

    if (!response.ok) {
      const data = (await response.json().catch(() => null)) as { error?: string } | null;
      return { status: 'error', message: data?.error || 'Fehler bei der Ausführung.' };
    }

    if (!confirmed) return { status: 'rejected' };

    const data = (await response.json()) as { url?: unknown; appliedPassages?: unknown };
    return {
      status: 'confirmed',
      url: typeof data.url === 'string' ? data.url : null,
      // Only `edit_doc_text` sends them: the new texts, for marking in the editor.
      appliedPassages: Array.isArray(data.appliedPassages)
        ? data.appliedPassages.filter((p): p is string => typeof p === 'string')
        : [],
    };
  } catch {
    return { status: 'error', message: 'Verbindungsfehler. Bitte versuche es erneut.' };
  }
}
