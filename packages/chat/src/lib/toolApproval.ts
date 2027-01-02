import { SCHEDULE_POLL_COPY } from '@gruenerator/contracts';
import { formatPollDay } from '@gruenerator/shared/utils';
import { z } from 'zod';

/**
 * Die Wahlmöglichkeiten einer Werkzeug-Freigabe — an EINER Stelle, weil der
 * Livestream und die Wiederherstellung nach einem Reload dieselbe Karte zeigen
 * müssen. `kind` ist das Vokabular von assistant-ui.
 */
export const TOOL_APPROVAL_OPTIONS = [
  { id: 'allow-once', kind: 'allow-once', label: 'Einmal erlauben' },
  {
    id: 'allow-always',
    kind: 'allow-always',
    label: 'Immer erlauben',
    description: 'Dieses Werkzeug läuft künftig ohne Rückfrage.',
  },
  { id: 'reject-once', kind: 'reject-once', label: 'Ablehnen' },
] as const satisfies ReadonlyArray<{
  id: string;
  kind: 'allow-once' | 'allow-always' | 'reject-once' | 'reject-always';
  label: string;
  description?: string;
}>;

export type ToolApprovalOptionId = (typeof TOOL_APPROVAL_OPTIONS)[number]['id'];

/**
 * Ablehnen mit optionaler Begründung: das Modell bekommt sie als „Vom Nutzer
 * abgelehnt: …" zurück (approvalResume) und kann es anders versuchen, statt zu
 * raten, was nicht gepasst hat.
 */
export const REJECT_REASON_PLACEHOLDER = 'Was soll stattdessen passieren? (optional)';
export const REJECT_REASON_MAX_LENGTH = 500;

/**
 * Der Zustand eines Freigabe-Gates, wie ihn beide Plattformen lesen. Lag bis
 * 08/2026 in der Web-Karte und war damit für Native unerreichbar — Mobile hatte
 * deshalb gar keine Freigabe-Oberfläche und zeigte ein wartendes Werkzeug als
 * Shimmer, der nie auflöste.
 */
export interface ToolApprovalState {
  id: string;
  approved?: boolean;
  reason?: string;
  optionId?: string;
  resolution?: 'cancelled' | 'expired';
}

/** Ist das Gate entschieden (erlaubt, abgelehnt, abgebrochen, abgelaufen)? */
export function isApprovalDecided(approval: ToolApprovalState): boolean {
  return approval.approved !== undefined || approval.resolution !== undefined;
}

/** Was die eingeklappte Pille nach der Entscheidung sagt. */
export function approvalDecidedLabel(approval: ToolApprovalState): string {
  if (approval.resolution === 'expired') return 'Abgelaufen';
  if (approval.resolution === 'cancelled') return 'Abgebrochen';
  if (approval.approved === false) {
    return approval.reason ? `Abgelehnt: „${approval.reason}“` : 'Abgelehnt';
  }
  return approval.optionId === 'allow-always' ? 'Immer erlaubt' : 'Erlaubt';
}

/**
 * Eine gespeicherte Freigabe-Pause: `metadata.pendingApproval` (die letzte des
 * Zuges) oder ein Eintrag aus `metadata.decidedApprovals` (die davor, #5051).
 */
export interface PersistedApprovalPause {
  approvalTurnId: string;
  calls: Array<{
    toolCallId: string;
    toolName: string;
    args?: Record<string, unknown>;
    title?: string;
    serverName?: string;
  }>;
  resolved?: boolean | 'expired';
  /** Mit `resolved: true` gespeichert (`approvalResume`): was entschieden wurde. */
  decisions?: Array<{
    toolCallId: string;
    approved: boolean;
    optionId?: string;
    reason?: string;
  }>;
}

export interface DecidedApprovalPill {
  readonly type: 'tool-call';
  readonly toolCallId: string;
  readonly toolName: string;
  readonly args: Record<string, never>;
  readonly result: { approved: boolean };
  readonly approval: ToolApprovalState & { readonly options: typeof TOOL_APPROVAL_OPTIONS };
  readonly title?: string;
  readonly serverName?: string;
}

/**
 * Id der Ergebniskarte eines live freigegebenen Aufrufs. In der pausierten
 * Nachricht trägt die Freigabekarte die toolCallId des Aufrufs, und assistant-ui
 * hängt die Fortsetzung an diese Nachricht an — eine zweite Karte mit derselben
 * Id risse sie mit „Duplicate key toolCallId-…" ab. Nach dem Reload ist es
 * umgekehrt (Pille `__approval`, Karte mit der echten Id).
 */
export function approvedRunCardId(toolCallId: string): string {
  return `${toolCallId}__run`;
}

/**
 * Entschiedene Freigaben → die eingeklappten Pillen („Tabelle auswerten ·
 * Erlaubt"), die live über der Karte des Aufrufs standen, je toolCallId des
 * Aufrufs. Eigene Id, weil der ausgeführte Aufruf dieselbe toolCallId als Karte
 * trägt; ein Ergebnis, damit der Part nicht als offen gilt. Web und Native
 * bauen damit dieselben Pillen.
 */
export function decidedApprovalPills(
  pauses: ReadonlyArray<PersistedApprovalPause | undefined>
): Map<string, DecidedApprovalPill> {
  const pills = new Map<string, DecidedApprovalPill>();
  for (const pause of pauses) {
    if (pause?.resolved !== true) continue;
    for (const decision of pause.decisions ?? []) {
      const call = pause.calls.find((c) => c.toolCallId === decision.toolCallId);
      if (!call) continue;
      pills.set(call.toolCallId, {
        type: 'tool-call',
        toolCallId: `${call.toolCallId}__approval`,
        toolName: call.toolName,
        args: {},
        result: { approved: decision.approved },
        approval: {
          id: call.toolCallId,
          options: TOOL_APPROVAL_OPTIONS,
          approved: decision.approved,
          ...(decision.optionId != null ? { optionId: decision.optionId } : {}),
          ...(decision.reason != null ? { reason: decision.reason } : {}),
        },
        ...(call.title != null && { title: call.title }),
        ...(call.serverName != null && { serverName: call.serverName }),
      });
    }
  }
  return pills;
}

/**
 * Eigene Werkzeuge mit Freigabe-Gate: der Server schickt für sie weder Titel
 * noch Dienst, der Katalogname allein sagt Nutzer*innen nichts.
 * Neues internes Werkzeug → auch `INTERNAL_TOOL_LABELS` in apps/web/src/features/mcp/lib/toolApprovalsApi.ts.
 */
const INTERNAL_APPROVAL_DISPLAY: Record<string, { title: string; description: string }> = {
  tabelle_auswerten: {
    title: 'Tabelle auswerten',
    description:
      'Der Grünerator erzeugt dafür Python-Code und führt ihn in deinem Browser aus – in der App auf einem Server von Melious (EU), dorthin geht dann auch die Tabelle.',
  },
  nuudel_umfrage_anlegen: {
    title: 'nuudel-Umfrage anlegen',
    description:
      'Legt die Umfrage auf nuudel.digitalcourage.de an, mit deinem Namen und deiner E-Mail-Adresse als Ersteller*in. nuudel schickt dir Teilnahme- und Admin-Link.',
  },
  nuudel_umfrage_bearbeiten: {
    title: 'nuudel-Umfrage ändern',
    description:
      'Ändert deine Umfrage auf nuudel.digitalcourage.de. Wird ein Termin entfernt, auf den schon geantwortet wurde, löscht nuudel diese Antworten endgültig.',
  },
  nuudel_umfrage_loeschen: {
    title: 'nuudel-Umfrage löschen',
    description:
      'Löscht deine Umfrage auf nuudel.digitalcourage.de endgültig, samt aller Antworten. Der Teilnahme-Link funktioniert danach nicht mehr.',
  },
  terminumfrage_antworten: {
    title: `${SCHEDULE_POLL_COPY.name} beantworten`,
    description:
      'Trägt deine Antwort in deinem Namen in die Umfrage ein oder zieht sie zurück. Du kannst sie später ändern, solange die Umfrage offen ist.',
  },
  terminumfrage_teilen: {
    title: `${SCHEDULE_POLL_COPY.name} teilen`,
    description:
      'In einem Projekt werden alle Mitglieder benachrichtigt und können antworten. Mit „ohne_konto“ können alle antworten, die den Link haben, auch ohne Grünerator-Konto.',
  },
  terminumfrage_festlegen: {
    title: 'Termin festlegen',
    description: `Legt den Termin fest oder öffnet die Umfrage (${SCHEDULE_POLL_COPY.name}) wieder. Beim Festlegen werden alle mit Konto benachrichtigt, die geantwortet haben, und niemand kann mehr antworten.`,
  },
  terminumfrage_loeschen: {
    title: `${SCHEDULE_POLL_COPY.name} löschen`,
    description:
      'Löscht die ganze Umfrage (30 Tage im Papierkorb, der Link ist sofort tot) oder nur die genannten Termine. Antworten auf einzeln gelöschte Termine sind endgültig weg.',
  },
  meeting_aufgaben_uebernehmen: {
    title: 'Aufgaben übernehmen',
    description: 'Legt die Aufgaben des Meetings als Karten auf dem Board an.',
  },
  meeting_teilen: {
    title: 'Meeting teilen',
    description:
      'Die Person oder alle Mitglieder des Projekts sehen danach Zusammenfassung, Aufgaben und Transkript.',
  },
  termin_anlegen: {
    title: 'Termin anlegen',
    description: 'Legt den Termin im Kalender an.',
  },
  termin_bearbeiten: {
    title: 'Termin ändern',
    description: 'Ändert den Termin im Kalender.',
  },
  termin_loeschen: {
    title: 'Termin löschen',
    description: 'Legt den Termin in den Papierkorb; 30 Tage lang lässt er sich wiederherstellen.',
  },
  site_neu_aufbauen: {
    title: 'Startseite neu aufbauen',
    description:
      'Ersetzt Titel, Spruch und alle Blöcke der Startseite durch einen neuen Entwurf aus deiner Beschreibung. Unterseiten und Impressum bleiben. Danach kannst du es unter der Antwort zurücknehmen.',
  },
  site_veroeffentlichen: {
    title: 'Website veröffentlichen',
    description:
      'Stellt den aktuellen Entwurf deiner Website öffentlich unter grsites.de ins Netz, oder nimmt sie offline. Alle mit dem Link sehen danach diesen Stand.',
  },
  blog_artikel_veroeffentlichen: {
    title: 'Artikel veröffentlichen',
    description:
      'Stellt den Artikel mit seinem aktuellen Stand in den Blog deiner Website, oder nimmt ihn offline. Sobald die Website online ist, sehen ihn alle.',
  },
  blog_artikel_loeschen: {
    title: 'Artikel löschen',
    description:
      'Legt den Artikel in den Papierkorb; ein veröffentlichter ist sofort offline. Im Papierkorb lässt er sich 30 Tage lang wiederherstellen.',
  },
  chatbot_einrichten: {
    title: 'Chatbot einrichten',
    description:
      'Richtet den Chatbot deiner Website ein oder ändert ihn. Alles in den freigegebenen Notebooks kann Besucher*innen als Quelle gezeigt werden, sobald die Website online ist.',
  },
  chatbot_entfernen: {
    title: 'Chatbot entfernen',
    description:
      'Entfernt den Chatbot deiner Website samt Einstellungen und Zählern. Knopf und Chat-Seite sind sofort weg.',
  },
};

export function internalApprovalDisplay(
  toolName: string
): { title: string; description: string } | null {
  return INTERNAL_APPROVAL_DISPLAY[toolName] ?? null;
}

/** Werkzeuge, deren Sätze der Server auflöst (`vorschau`). */
const PREVIEWED_TOOLS: ReadonlySet<string> = new Set([
  'meeting_aufgaben_uebernehmen',
  'meeting_teilen',
  'termin_anlegen',
  'termin_bearbeiten',
  'termin_loeschen',
]);

const POLL_VOTE_LABELS = { ja: 'Ja', zur_not: 'Zur Not', nein: 'Nein' } as const;

const pollAnswerArgsSchema = z.object({
  umfrage: z.string(),
  zurueckziehen: z.boolean().optional(),
  antworten: z
    .array(
      z.object({
        tag: z.iso.date(),
        von: z.string().optional(),
        bis: z.string().optional(),
        antwort: z.enum(['ja', 'zur_not', 'nein']),
      })
    )
    .optional(),
});

/**
 * Was genau bestätigt wird, in Zeilen, für Web und App. Leer = die Karte zeigt nur
 * die rohen Übergabewerte.
 */
export function approvalDetailLines(
  toolName: string,
  args: Record<string, unknown>,
  locale: 'de-DE' | 'de-AT' = 'de-DE'
): string[] {
  if (PREVIEWED_TOOLS.has(toolName)) {
    const lines = z.array(z.string()).safeParse(args.vorschau);
    return lines.success ? lines.data : [];
  }
  if (toolName !== 'terminumfrage_antworten') return [];
  const parsed = pollAnswerArgsSchema.safeParse(args);
  if (!parsed.success) return [];
  const { umfrage, zurueckziehen, antworten } = parsed.data;
  const poll = `Umfrage: ${umfrage}`;
  if (zurueckziehen) return [poll, 'Deine Antwort wird entfernt.'];
  const when = (a: { tag: string; von?: string | undefined }) => `${a.tag} ${a.von ?? ''}`;
  const byDate = [...(antworten ?? [])].sort((a, b) => when(a).localeCompare(when(b)));
  const lines = byDate.map(({ tag, von, bis, antwort }) => {
    const time = von ? `, ${[von, bis].filter(Boolean).join('–')} Uhr` : '';
    return `${formatPollDay(tag, locale)}${time}: ${POLL_VOTE_LABELS[antwort]}`;
  });
  return [poll, ...lines];
}
