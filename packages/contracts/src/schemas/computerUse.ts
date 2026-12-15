/**
 * Vertrag für Computer-Use: die Desktop-App (Tauri) bedient auf Anweisung des
 * Chats ein freigegebenes lokales Ziel — einen Tab im eigenen Chrome-Profil
 * (`browser_action`) oder ein natives Fenster (`desktop_action`).
 *
 * Ablauf: Der Client meldet `computerUse` (versionierter Auftrag mit `runId` und
 * Zielen) im Stream-Request und die ausführbaren Werkzeuge in `clientTools`. Das
 * Modell ruft `browser_action`/`desktop_action` auf; der Server pausiert mit einem
 * `client_tool`-Interrupt, der die IDs (`runId`, `clientToolTurnId`, `toolCallId`)
 * mitführt. Die Tauri-App prüft jeden Aufruf lokal gegen die Freigabe des Laufs
 * (`runId`), führt genau eine typisierte Aktion aus und antwortet über `/resume`
 * mit einem `computerUseResult`. Serverseitig wird das Ergebnis gegen die
 * gespeicherte Pause geprüft und als tool-result des zurückgehaltenen Aufrufs
 * fortgesetzt.
 *
 * Additiv (12/2026): ältere Clients kennen keine dieser Felder und senden nichts
 * davon; ältere Server ignorieren sie (`nullish`/`passthrough`).
 */
import { z } from 'zod';

// ── Konstanten (Budgets &Caps) ───────────────────────────────────────────────

/** Protokollversion des Auftrags-Blocks im Stream-Request. */
export const COMPUTER_USE_VERSION = 1;

/** Loop-Werkzeugnamen, die der lokale Executor ausführt. */
export const BROWSER_ACTION_TOOL = 'browser_action';
export const DESKTOP_ACTION_TOOL = 'desktop_action';
export const COMPUTER_USE_CLIENT_TOOLS = [BROWSER_ACTION_TOOL, DESKTOP_ACTION_TOOL] as const;

/** Pilot-Budgets pro Auftrag (Lauf), über alle Unterbrechungen gezählt. */
export const COMPUTER_USE_MAX_CALLS = 12;
export const COMPUTER_USE_MAX_ACTIVE_MS = 5 * 60_000;
/** Absolute Ablaufzeit ab Lauf-Start, unabhängig vom aktiven Budget. */
export const COMPUTER_USE_ABSOLUTE_TIMEOUT_MS = 10 * 60_000;

/** Begrenzung einer einzelnen Beobachtung, die das Gerät verlässt. */
export const COMPUTER_USE_MAX_ELEMENTS = 50;
export const COMPUTER_USE_MAX_TEXT_BYTES = 8 * 1024;

/** Maximale Textlänge einer einzelnen `fill`-Aktion. */
export const COMPUTER_USE_MAX_FILL_TEXT = 2_000;

/** Wie viele Ziele ein einzelner Auftrag freigeben darf. */
export const COMPUTER_USE_MAX_TARGETS = 4;

// ── Aktion ───────────────────────────────────────────────────────────────────

export const computerUseActionKindSchema = z.enum([
  'observe',
  'navigate',
  'scroll',
  'click',
  'fill',
]);
export type ComputerUseActionKind = z.infer<typeof computerUseActionKindSchema>;

/**
 * Eine typisierte Einzelaktion. Je Aktion nur passende Felder: `click`/`fill`
 * verlangen eine Elementreferenz aus einer früheren Momentaufnahme, `navigate`
 * ist Chrome vorbehalten. Freie Shell-/JS-Befehle gibt es nicht — die Tauri-App
 * übersetzt nur diese fünf Formen in MCP-Aufrufe.
 */
export const computerUseActionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('observe'),
    targetId: z.string().min(1).max(64),
  }),
  z.object({
    action: z.literal('navigate'),
    targetId: z.string().min(1).max(64),
    url: z.string().url().max(2_048),
  }),
  z.object({
    action: z.literal('scroll'),
    targetId: z.string().min(1).max(64),
    snapshotId: z.string().min(1).max(64).optional(),
    ref: z.string().min(1).max(64).optional(),
  }),
  z.object({
    action: z.literal('click'),
    targetId: z.string().min(1).max(64),
    snapshotId: z.string().min(1).max(64),
    ref: z.string().min(1).max(64),
  }),
  z.object({
    action: z.literal('fill'),
    targetId: z.string().min(1).max(64),
    snapshotId: z.string().min(1).max(64),
    ref: z.string().min(1).max(64),
    text: z.string().max(COMPUTER_USE_MAX_FILL_TEXT),
  }),
]);
export type ComputerUseAction = z.infer<typeof computerUseActionSchema>;

// ── Ziel und Auftrag ─────────────────────────────────────────────────────────

export const computerUseTargetKindSchema = z.enum(['browser', 'desktop']);
export type ComputerUseTargetKind = z.infer<typeof computerUseTargetKindSchema>;

/**
 * Ein freigegebenes Ziel. `id` ist ein lokales, kurzlebiges Alias (nie ein
 * Profil-/Fenstername mit Pfad), `actions` die dafür erlaubten Operationen.
 */
export const computerUseTargetSchema = z.object({
  id: z.string().min(1).max(64),
  kind: computerUseTargetKindSchema,
  actions: z.array(computerUseActionKindSchema).min(1).max(5),
  /** Knapptext für Karte und Modell, z. B. „Kalender-Tab“. */
  label: z.string().max(120).optional(),
});
export type ComputerUseTarget = z.infer<typeof computerUseTargetSchema>;

/**
 * Auftrags-Block im Stream-Request. `runId` erzeugt die Tauri-App lokal und bindet
 * alle lokalen Freigaben an diesen Lauf; ein fremder oder beendeter Lauf wird
 * lokal abgewiesen.
 */
export const computerUseRequestSchema = z.object({
  version: z.literal(COMPUTER_USE_VERSION),
  runId: z.string().min(1).max(64),
  targets: z.array(computerUseTargetSchema).min(1).max(COMPUTER_USE_MAX_TARGETS),
});
export type ComputerUseRequest = z.infer<typeof computerUseRequestSchema>;

// ── Ergebnis ─────────────────────────────────────────────────────────────────

/**
 * Status eines ausgeführten Schritts. `observed` heißt nur „neu gelesen“ — ob der
 * Auftrag erfüllt ist, entscheidet das Modell am Inhalt, nie der Executor.
 */
export const computerUseResultStatusSchema = z.enum([
  'observed',
  'stale_target',
  'needs_user',
  'denied',
  'outcome_unknown',
  'cancelled',
]);
export type ComputerUseResultStatus = z.infer<typeof computerUseResultStatusSchema>;

/** Ein gekürztes Element einer Momentaufnahme. */
export const computerUseElementSchema = z.object({
  ref: z.string().min(1).max(64),
  role: z.string().min(1).max(64),
  text: z.string().max(500).optional(),
});
export type ComputerUseElement = z.infer<typeof computerUseElementSchema>;

/**
 * Ergebnis eines einzelnen Schritts, wie es die Tauri-App über `/resume` sendet.
 * Die vollständige Beobachtung bleibt lokal; hier landen höchstens
 * `COMPUTER_USE_MAX_ELEMENTS` gekürzte Elemente.
 */
export const computerUseResultSchema = z.object({
  status: computerUseResultStatusSchema,
  targetId: z.string().min(1).max(64),
  snapshotId: z.string().min(1).max(64).optional(),
  elements: z.array(computerUseElementSchema).max(COMPUTER_USE_MAX_ELEMENTS).optional(),
  /** Kurzer, nicht-inhaltlicher Vermerk für Karte/Modell (z. B. Fehlercode). */
  note: z.string().max(500).optional(),
});
export type ComputerUseResult = z.infer<typeof computerUseResultSchema>;

/** Prüft ein rohes Resume-`result` und gibt den getypten Wert oder null. */
export function parseComputerUseResult(value: unknown): ComputerUseResult | null {
  const parsed = computerUseResultSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}
