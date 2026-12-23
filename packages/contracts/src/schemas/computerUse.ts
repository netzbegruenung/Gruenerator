/**
 * Vertrag für „Computer bedienen“: Die Desktop-App liest und bedient auf
 * Anweisung des Chats einen eigenen Tab im Chrome der Person (`browser_action`).
 *
 * Der Client meldet den laufenden Auftrag als `computerUse` im Stream-Request.
 * Ruft das Modell `browser_action` auf, pausiert der Server mit einem
 * `client_tool`-Interrupt; die App prüft und führt genau eine Aktion aus und
 * antwortet über `/resume` mit einem `computerUseResult`. Was erlaubt ist,
 * entscheidet allein die App (`apps/desktop/src-tauri/src/computer_use.rs`).
 *
 * Ältere Clients und Server kennen das Feld nicht und ignorieren es.
 */
import { z } from 'zod';

export const COMPUTER_USE_VERSION = 1;
export const BROWSER_ACTION_TOOL = 'browser_action';

/** Grenzen eines Auftrags; die App setzt dieselben Werte durch. */
export const COMPUTER_USE_MAX_CALLS = 12;
export const COMPUTER_USE_MAX_RUN_MS = 10 * 60_000;
export const COMPUTER_USE_MAX_ELEMENTS = 50;

export const computerUseRequestSchema = z.object({
  version: z.literal(COMPUTER_USE_VERSION),
  /** Erzeugt die App; ein fremder oder beendeter Auftrag wird dort abgewiesen. */
  runId: z.string().min(1).max(64),
});
export type ComputerUseRequest = z.infer<typeof computerUseRequestSchema>;

const refSchema = z.string().min(1).max(64);

/** Genau eine Aktion je Schritt. `ref` gilt nur zusammen mit seiner Momentaufnahme. */
export const computerUseActionSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('observe') }),
  z.object({ action: z.literal('scroll') }),
  z.object({ action: z.literal('navigate'), url: z.url().max(2_048) }),
  z.object({ action: z.literal('click'), snapshotId: refSchema, ref: refSchema }),
]);
export type ComputerUseAction = z.infer<typeof computerUseActionSchema>;

export const computerUseResultSchema = z.object({
  /** `observed` heißt nur „neu gelesen“, nicht „Auftrag erfüllt“. */
  status: z.enum(['observed', 'stale_target', 'denied', 'outcome_unknown', 'cancelled']),
  snapshotId: refSchema.optional(),
  elements: z
    .array(z.object({ ref: refSchema, role: z.string().min(1).max(64), text: z.string().max(500) }))
    .max(COMPUTER_USE_MAX_ELEMENTS)
    .optional(),
  /** Vermerk ohne Seiteninhalt, höchstens der Name der Website. */
  note: z.string().max(500).optional(),
});
export type ComputerUseResult = z.infer<typeof computerUseResultSchema>;
