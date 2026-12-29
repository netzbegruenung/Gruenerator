/**
 * Confirm Action Service
 *
 * Helpers for building pending actions that need user confirmation,
 * chart extraction from markdown responses, and SSE emission.
 */

import { getPostgresInstance } from '../../../database/services/PostgresService.js';
import { createLogger } from '../../../utils/logger.js';
import { productText } from '../../../utils/productText.js';
import { EndgueltigerWerkzeugFehler, werkzeugFehler } from '../agents/toolFailure.js';

import { pendingActionStore } from './pendingActionStore.js';

import type {
  ChatGraphState,
  PendingAction,
  ChartData,
  SearchIntent,
  ConfirmActionType,
} from '../../../agents/langgraph/ChatGraph/types.js';
import type { SSEWriter } from './sseHelpers.js';
import type { ConfirmActionEvent, PersistedConfirmAction } from '@gruenerator/contracts';

const log = createLogger('ChatGraphController');

const GREEN_CHART_COLORS = ['#005538', '#8AC9B0', '#52907A', '#B1E0C9', '#003D28', '#6BAA91'];

export function extractChartFromResponse(text: string): ChartData | null {
  const match = text.match(/```chart\s*\n?([\s\S]*?)```/);
  if (!match) return null;
  try {
    const data = JSON.parse(match[1].trim()) as ChartData;
    if (data.type && data.data && data.xKey && data.yKeys) {
      if (!data.colors) data.colors = GREEN_CHART_COLORS;
      return data;
    }
    return null;
  } catch {
    log.warn('[ChatGraph] Failed to parse chart JSON from response');
    return null;
  }
}

export const CONFIRM_ACTION_CONFIG: Record<
  ConfirmActionType,
  { title: string; description: string; icon: string; confirmLabel: string }
> = {
  save_as_doc: {
    title: 'Dokument erstellen',
    description: 'Die Antwort wird als neues Dokument gespeichert.',
    icon: 'file-text',
    confirmLabel: 'Dokument erstellen',
  },
  modify_doc: {
    title: 'Dokument bearbeiten',
    description: 'Das erwähnte Dokument wird mit dem neuen Inhalt aktualisiert.',
    icon: 'pencil',
    confirmLabel: 'Aktualisieren',
  },
  change_friend_settings: {
    title: 'Einstellungen ändern',
    description: 'Gespeichert wird erst, wenn du bestätigst.',
    icon: 'settings',
    confirmLabel: 'Speichern',
  },
  create_site_form: {
    title: 'Design wählen',
    description: 'Angelegt wird erst, wenn du ein Design verwendest.',
    icon: 'layout-template',
    confirmLabel: 'Verwenden',
  },
  modify_board: {
    title: 'Board bearbeiten',
    description: 'Die Aufgaben werden zum Board hinzugefügt.',
    icon: 'kanban',
    confirmLabel: 'Hinzufügen',
  },
  share_doc: {
    title: 'Dokument teilen',
    description: 'Das Dokument wird mit dem Projekt geteilt.',
    icon: 'share-2',
    confirmLabel: 'Teilen',
  },
  create_group: {
    title: 'Projekt erstellen',
    description: 'Ein neues Projekt wird angelegt, mit dir als Administrator*in.',
    icon: 'users',
    confirmLabel: 'Erstellen',
  },
  join_group: {
    title: 'Projekt beitreten',
    description: 'Du trittst dem Projekt über den Einladungslink bei.',
    icon: 'user-plus',
    confirmLabel: 'Beitreten',
  },
  add_cloud_connection: {
    title: productText('Wolke-Verbindung hinzufügen'),
    description: 'Der Freigabe-Link wird deinem Konto hinzugefügt — lesend.',
    icon: 'cloud',
    confirmLabel: 'Verbinden',
  },
  attach_wolke_folder: {
    title: productText('Wolke-Ordner ins Notebook übernehmen'),
    description:
      'Der Ordner wird ans Notebook gehängt; die ersten Dateien werden sofort ausgelesen (OCR), der Rest erscheint im Notebook unter „Neue Dateien".',
    icon: 'folder-input',
    confirmLabel: 'Übernehmen',
  },
  set_notebook_visibility: {
    title: 'Sichtbarkeit des Notebooks ändern',
    description:
      'Wer das Notebook lesen und bearbeiten darf. „Mit Anmeldung" heißt: alle angemeldeten Personen dieser Instanz.',
    icon: 'eye',
    confirmLabel: 'Ändern',
  },
  share_notebook: {
    title: 'Notebook teilen',
    description: 'Das Notebook wird mit dem Projekt geteilt — die Mitglieder können es lesen.',
    icon: 'share-2',
    confirmLabel: 'Teilen',
  },
  set_group_visibility: {
    title: 'Sichtbarkeit des Projekts ändern',
    description:
      'Öffentlich heißt: das Projekt erscheint unter „Projekte entdecken" und andere können um Aufnahme bitten. Privat heißt: Beitritt nur per Einladungslink.',
    icon: 'eye',
    confirmLabel: 'Ändern',
  },
  add_project_text: {
    title: 'Im Projekt speichern',
    description:
      'Der Text wird als Datei ins Projekt gelegt. Alle Mitglieder können ihn lesen, und Chats im Projekt finden ihn in ihrer Suche.',
    icon: 'file-text',
    confirmLabel: 'Speichern',
  },
  create_recurring_task: {
    title: 'Wiederkehrende Aufgabe einrichten',
    description:
      'Die Aufgabe läuft danach von selbst im angegebenen Takt und liefert dir jedes Mal ein Ergebnis. Bearbeiten und löschen geht jederzeit unter „Wiederkehrende Aufgaben".',
    icon: 'repeat',
    confirmLabel: 'Einrichten',
  },
  create_user_agent: {
    title: productText('Grünerator-Agent anlegen'),
    description: productText(
      'Der Agent wird mit der entworfenen Rolle angelegt und ist danach unter „Grüneratoren" nutzbar. Rolle, Werkzeuge und Notebooks lassen sich jederzeit dort oder im Chat ändern.'
    ),
    icon: 'bot',
    confirmLabel: 'Anlegen',
  },
  share_user_agent: {
    title: productText('Grünerator-Agent teilen'),
    description:
      'Der Agent wird mit dem Projekt geteilt — die Mitglieder können ihn im Chat benutzen, aber nicht bearbeiten.',
    icon: 'share-2',
    confirmLabel: 'Teilen',
  },
  share_text_form: {
    title: 'Rezept teilen',
    description:
      'Das Rezept wird mit dem Projekt geteilt — die Mitglieder können es im Chat per @mention benutzen, aber nicht bearbeiten.',
    icon: 'share-2',
    confirmLabel: 'Teilen',
  },
  create_antragsgruen_site: {
    title: 'Antragsgrün-Seite anlegen (Experimentell)',
    description: productText(
      'Der Grünerator legt die Seite auf antragsgruen.de an und trägt dich mit der E-Mail-Adresse deines Kontos als Seiten-Admin ein. Antragsgrün schickt dir dazu eine Mail mit deinen Zugangsdaten. Die Seite ist danach noch nicht öffentlich; das Grünerator-Konto bleibt dort Mit-Admin.'
    ),
    icon: 'clipboard-list',
    confirmLabel: 'Anlegen',
  },
  create_antragsgruen_motion: {
    title: 'Antrag bei Antragsgrün einreichen (Experimentell)',
    description: productText(
      'Der Grünerator reicht den Antrag auf deiner Antragsgrün-Seite ein, mit dir als Antragsteller*in. Er steht danach als „Eingereicht (ungeprüft)" in der Antragsliste; veröffentlicht wird er erst, wenn ihr ihn als Admins freischaltet.'
    ),
    icon: 'clipboard-list',
    confirmLabel: 'Einreichen',
  },
  set_antragsgruen_agenda: {
    title: 'Tagesordnung bei Antragsgrün setzen (Experimentell)',
    description:
      'Die Tagesordnung der Seite wird durch diese Liste ersetzt. Punkte, die hier fehlen, werden gelöscht; Punkte mit gleichem Code oder Titel behalten ihre Anträge.',
    icon: 'clipboard-list',
    confirmLabel: 'Übernehmen',
  },
  wolke_reorganize: {
    title: productText('Wolke-Ordner umsortieren'),
    description:
      'Die Schritte laufen der Reihe nach. Nichts wird gelöscht oder überschrieben; ein belegtes Ziel hält den Lauf an.',
    icon: 'folder-input',
    confirmLabel: 'Umsortieren',
  },
  edit_doc_text: {
    title: 'Dokument ändern',
    description: 'Die Stellen werden im Dokument ersetzt. Vorher und nachher siehst du unten.',
    icon: 'pencil',
    confirmLabel: 'Übernehmen',
  },
  apply_canvas_deck_edit: {
    title: 'Folien löschen',
    description: 'Die Änderung löscht Folien aus der Präsentation.',
    icon: 'layout-grid',
    confirmLabel: 'Änderung übernehmen',
  },
};

/**
 * Below this, `fullText` is a confirmation sentence and not a document.
 *
 * `modify_doc` REPLACES the document with the answer text, so a prompt that
 * stops asking for the full rewrite silently turns the edit into a deletion —
 * which is exactly what ARTEFACT_CONFIRM_ONLY did to this intent between
 * 27b8a205a and the commit adding this guard. The prompt (ARTEFACT_REWRITE_FULL
 * in respondNode) is the fix; this is the floor under it, because a prompt
 * regression is invisible from here and the loss is not recoverable.
 *
 * 400 chars is deliberately far below any real document and far above every
 * confirmation sentence the three lanes produced ("Ich habe das Ziel auf 100
 * Teilnehmende angepasst und den Vermerk ergänzt." is 84).
 */
export const MIN_MODIFY_DOC_CONTENT_CHARS = 400;

export function buildPendingAction(opts: {
  intent: SearchIntent;
  threadId: string;
  userId: string;
  fullText: string;
  searchQuery: string | null;
  docMentionIds: string[] | undefined;
  boardIds: string[] | undefined;
  documentSubtype: string | null;
}): PendingAction | null {
  const {
    intent,
    threadId,
    userId,
    fullText,
    searchQuery,
    docMentionIds,
    boardIds,
    documentSubtype,
  } = opts;
  const base = {
    actionId: `action_${Date.now()}`,
    threadId,
    userId,
    preview: fullText.slice(0, 200),
    createdAt: Date.now(),
  };

  switch (intent) {
    case 'save_as_doc':
      return {
        ...base,
        type: 'save_as_doc',
        title: 'Antwort als Dokument speichern',
        payload: {
          content: fullText,
          title: searchQuery || 'Neues Dokument',
          subtype: documentSubtype || 'docs',
        },
      };
    case 'modify_doc':
      if (!docMentionIds?.length) return null;
      if (fullText.trim().length < MIN_MODIFY_DOC_CONTENT_CHARS) {
        log.warn(
          `[ChatGraph] modify_doc suppressed: answer is ${fullText.trim().length} chars, ` +
            `below the ${MIN_MODIFY_DOC_CONTENT_CHARS}-char floor for a document replacement`
        );
        return null;
      }
      return {
        ...base,
        type: 'modify_doc',
        title: 'Dokument aktualisieren',
        payload: { docId: docMentionIds[0], newContent: fullText },
      };
    case 'modify_board':
      if (!boardIds?.length) return null;
      return {
        ...base,
        type: 'modify_board',
        title: 'Board aktualisieren',
        payload: { boardId: boardIds[0], rows: [], responseText: fullText },
      };
    case 'compare':
    case 'pressemitteilung_examples':
    case 'sharepic':
    case 'search':
    case 'research':
    case 'examples':
    case 'web':
    case 'image':
    case 'image_edit':
    case 'summary':
    case 'chart':
    case 'share_doc':
    case 'produktion':
    case 'direct':
    case 'greeting':
    case 'edit_current_doc':
      // edit_current_doc auto-applies via the docs editor's BlockNote AI
      // extension (triggered by the controller's `trigger_doc_edit` SSE
      // event). No HITL confirmation card — the editor's undo stack is the
      // safety net.
      return null;
    default:
      return null;
  }
}

/** The card names the document, not its UUID (#4460); the id only as a last resort. */
async function documentTitle(id: string): Promise<string> {
  try {
    const rows = await getPostgresInstance().query<{ title: string | null }>(
      `SELECT title FROM collaborative_documents
       WHERE id = $1::uuid AND is_deleted = false AND deleted_at IS NULL`,
      [id]
    );
    return rows[0]?.title?.trim() || id;
  } catch {
    return id;
  }
}

/**
 * Emit confirm_action SSE event and persist pending action.
 */
export async function emitConfirmAction(opts: {
  sse: SSEWriter;
  actualThreadId: string;
  userId: string;
  fullText: string;
  finalState: ChatGraphState;
  classifiedState: ChatGraphState;
  rawDocMentionIds?: string[];
  rawBoardIds?: string[];
}): Promise<void> {
  const {
    sse,
    actualThreadId,
    userId,
    fullText,
    finalState,
    classifiedState,
    rawDocMentionIds,
    rawBoardIds,
  } = opts;

  const pendingAction = buildPendingAction({
    intent: finalState.intent,
    threadId: actualThreadId,
    userId,
    fullText,
    searchQuery: classifiedState.searchQuery,
    // Prefer the raw @-mention ids from the request; fall back to the classifier-
    // injected target (Tier-2.7 follow-up edit on the thread's last created doc,
    // where the id comes from lastToolContext, not a re-mention).
    docMentionIds: rawDocMentionIds?.length ? rawDocMentionIds : classifiedState.docMentionIds,
    boardIds: rawBoardIds,
    documentSubtype: classifiedState.documentSubtype || null,
  });

  if (!pendingAction) return;

  const ssePayload = CONFIRM_ACTION_CONFIG[pendingAction.type];

  let metadataEntries: Array<{ key: string; value: string }>;
  switch (pendingAction.type) {
    case 'save_as_doc':
      metadataEntries = [
        { key: 'Titel', value: pendingAction.payload.title },
        { key: 'Typ', value: pendingAction.payload.subtype },
        { key: 'Länge', value: `${fullText.length} Zeichen` },
      ];
      break;
    case 'modify_doc':
      metadataEntries = [
        { key: 'Dokument', value: await documentTitle(pendingAction.payload.docId) },
      ];
      break;
    case 'share_doc':
      metadataEntries = [
        { key: 'Dokument', value: pendingAction.payload.docTitle },
        { key: 'Projekt', value: pendingAction.payload.groupName },
        {
          key: 'Berechtigung',
          value: pendingAction.payload.permissionLevel === 'editor' ? 'Bearbeiten' : 'Nur lesen',
        },
      ];
      break;
    case 'modify_board':
      metadataEntries = [
        { key: 'Board', value: await documentTitle(pendingAction.payload.boardId) },
      ];
      break;
    default:
      // Tool-initiated types (create_group/join_group) never come through the
      // single-pass buildPendingAction; keep the switch total for the union.
      metadataEntries = [];
      break;
  }

  sse.send('confirm_action', {
    actionId: pendingAction.actionId,
    type: pendingAction.type,
    title: ssePayload.title,
    description: ssePayload.description,
    icon: ssePayload.icon,
    metadata: metadataEntries,
    confirmLabel: ssePayload.confirmLabel,
    cancelLabel: 'Abbrechen',
    threadId: actualThreadId,
  });

  await pendingActionStore.store(pendingAction);
  log.info(`[ChatGraph] Confirm action stored: ${pendingAction.actionId} (${pendingAction.type})`);
}

/** Fresh pending-action id (backend runtime — Date.now/Math.random are fine here). */
export function newActionId(): string {
  return `action_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Die Karten eines Turns, wie sie in `chat_messages.tool_results.confirmActions`
 * liegen (#6838): Wire-Form plus Entscheidungsstand. Meist `open`; wurde eine
 * Werkzeug-Karte schon während des Streams entschieden, steht das in Redis. Das
 * volle `PendingAction`-Payload bleibt bewusst nur in Redis: Dokumentinhalte und
 * Board-Zeilen gehören nicht in die Nachrichten-Metadaten. Dasselbe gilt für die
 * Vorschläge der Designkarte: Sie stammen aus privaten Seiten und Chats, und die
 * Nachricht lesen auch Personen, mit denen der Chat später geteilt wird
 * (`loadConfirmCard` gibt sie nur ihrer Person zurück).
 *
 * Teil-Writer ohne Karten-Log (headless Pfade) haben keine Karten beigesteuert.
 */
export async function persistedConfirmCards(
  threadId: string,
  cards: readonly ConfirmActionEvent[] | undefined
): Promise<PersistedConfirmAction[]> {
  return Promise.all(
    (cards ?? []).map(async (card) => ({
      ...card,
      ...(card.siteForm ? { siteForm: { ...card.siteForm, suggestions: [] } } : {}),
      status: 'open' as const,
      ...(await pendingActionStore.getDecision(threadId, card.actionId)),
    }))
  );
}

/**
 * Der Stand einer gespeicherten Karte jetzt. `open` in der Zeile heißt nur, dass
 * niemand entschieden hat; ist der Redis-Eintrag weg, ist sie abgelaufen. Ein
 * Redis-Aussetzer (getStrict wirft) lässt sie offen, statt sie fälschlich
 * abzulaufen.
 */
export async function currentCardStatus(
  threadId: string,
  card: Pick<PersistedConfirmAction, 'actionId' | 'status'>
): Promise<PersistedConfirmAction['status']> {
  if (card.status !== 'open') return card.status;
  try {
    return (await pendingActionStore.getStrict(threadId, card.actionId)) ? 'open' : 'expired';
  } catch {
    return 'open';
  }
}

/** Eine gespeicherte Karte, wie `readerId` sie jetzt sieht: ihr Stand und nur eigene Vorschläge. */
export async function loadConfirmCard(
  threadId: string,
  card: PersistedConfirmAction,
  readerId: string
): Promise<PersistedConfirmAction> {
  if (card.status !== 'open') return card;
  try {
    const action = await pendingActionStore.getStrict(threadId, card.actionId);
    if (!action) return { ...card, status: 'expired' };
    return action.type === 'create_site_form' && action.userId === readerId
      ? { ...card, siteForm: action.payload.proposal }
      : card;
  } catch {
    return card;
  }
}

const CONFIRM_CARD_UNSUPPORTED = werkzeugFehler({
  art: 'nicht_verfuegbar',
  ursache: 'Diese Bestätigung kann deine App-Version noch nicht anzeigen',
  befund: 'Aktualisiere die App oder erledige es in der Web-Version',
  naechsterSchritt:
    'Nicht erneut versuchen und nichts als angefordert ankündigen; sag der Person, dass es nach einem App-Update oder in der Web-Version geht',
});

const CONFIRM_CARD_LIMIT_REACHED = werkzeugFehler({
  art: 'nicht_verfuegbar',
  ursache: 'Diese App-Version zeigt pro Antwort nur eine Bestätigung',
  befund:
    'Eine Bestätigung ist in dieser Antwort schon angefordert, diese hier wurde NICHT angelegt',
  naechsterSchritt:
    'In dieser Antwort nicht erneut versuchen. Sag der Person, was noch aussteht, und dass du es nach ihrer Bestätigung der ersten Karte in der nächsten Nachricht anlegst',
});

/**
 * Store + emit a `confirm_action` for a TOOL-initiated pending action (agentic
 * loop). Reuses the same `CONFIRM_ACTION_CONFIG` card and Redis store as the
 * single-pass path; the tool builds the `PendingAction` (an EXISTING type —
 * `modify_board` for add-card, `share_doc` for share) and supplies the preview
 * rows. Execution is unchanged: `confirmController.executeAction` runs on POST.
 */
export async function emitToolConfirmAction(
  sse: SSEWriter,
  action: PendingAction,
  metadata: Array<{ key: string; value: string }>,
  cancelLabel = 'Abbrechen',
  options: { extra?: Pick<ConfirmActionEvent, 'siteForm'>; ttlSeconds?: number } = {}
): Promise<void> {
  // Ein Client, dessen Enum den Typ nicht kennt, verwirft die Karte still —
  // dann hielte das Modell sie für angezeigt und bäte um eine Bestätigung, die
  // niemand sieht. Geworfen statt zurückgegeben: alle Werkzeuge rufen hier
  // durch, und `wrapToolsForLoop` macht daraus die Absage ans Modell.
  if (!sse.rendersConfirmAction(action.type)) {
    log.info(`[ChatGraph] Confirm card ${action.type} not supported by this client`);
    throw new EndgueltigerWerkzeugFehler(CONFIRM_CARD_UNSUPPORTED);
  }
  if (!sse.acceptsAnotherConfirmCard()) {
    log.info(`[ChatGraph] Confirm card ${action.type} refused: client shows one card per answer`);
    throw new EndgueltigerWerkzeugFehler(CONFIRM_CARD_LIMIT_REACHED);
  }
  const cfg = CONFIRM_ACTION_CONFIG[action.type];
  sse.send('confirm_action', {
    actionId: action.actionId,
    type: action.type,
    title: cfg.title,
    description: cfg.description,
    icon: cfg.icon,
    metadata,
    confirmLabel: cfg.confirmLabel,
    cancelLabel,
    threadId: action.threadId,
    ...options.extra,
  });
  await pendingActionStore.store(action, options.ttlSeconds);
  log.info(`[ChatGraph] Tool confirm action stored: ${action.actionId} (${action.type})`);
}
