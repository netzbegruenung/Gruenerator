/**
 * Entscheidet, ob ein Werkzeugaufruf eine Freigabe durch die Nutzer*in braucht.
 * Rein und ohne I/O — die Allowlist wird einmal pro Zug geladen und hier nur
 * gelesen.
 */

import { type ToolOrigin } from './types.js';

export type ApprovalVerdict =
  | {
      required: false;
      reason: 'internal' | 'confirm_action_gated' | 'allowlisted' | 'managed_read_only';
    }
  | { required: true; scopeKey: string };

/**
 * Interne Werkzeuge mit Seiteneffekt, die das Gate abdecken soll. Bewusst klein:
 * die Schreibpfade in `personalDataTools.ts` fragen bereits über `confirm_action`
 * bzw. ihr eigenes `confirm=true`, und die Generierungswerkzeuge (`create_*`)
 * ruft `createEnsureOwedTools` am UNgewrappten Katalog auf — ein Eintrag für sie
 * würde dort stillschweigend übergangen. Wer ein Werkzeug einträgt, prüft
 * zuerst, dass die Garantie-Schicht (`loopGuarantees.ts`) es nicht direkt ruft.
 *
 * `tabelle_auswerten` lässt erzeugten Python-Code im Browser der Person laufen;
 * die Garantie-Schicht kennt es nicht.
 *
 * `nuudel_umfrage_anlegen` legt bei einem fremden Dienst eine öffentliche
 * Umfrage an und schickt dabei Name und Adresse des Kontos mit — es fragt wie
 * ein Konnektor-Werkzeug statt über eine eigene Karte. Bearbeiten und Löschen
 * ändern dieselbe öffentliche Umfrage; beide können Antworten endgültig
 * vernichten.
 *
 * `site_veroeffentlichen` stellt eine Website öffentlich ins Netz oder nimmt
 * sie offline; Änderungen am Entwurf (`site_bearbeiten`) bleiben privat und
 * fragen nicht. `site_neu_aufbauen` ersetzt die ganze Startseite: privat und
 * zurücknehmbar, aber so viel auf einmal, dass die Person es vorher sehen soll.
 *
 * `blog_artikel_veroeffentlichen` stellt einen Artikel ins Netz oder nimmt ihn
 * offline, `blog_artikel_loeschen` nimmt ihn sofort vom Netz; das Schreiben am
 * Arbeitsstand (`blog_artikel_schreiben`) bleibt privat und fragt nicht.
 *
 * `chatbot_einrichten` gibt Notebooks für alle Besucher*innen einer Website frei
 * (oder nimmt den Chatbot vom Netz), `chatbot_entfernen` löscht ihn samt Zählern.
 *
 * `terminumfrage_antworten` sagt anderen im Namen der Person zu oder ab, auch nach
 * einem Kalenderabgleich: sie sieht vorher, was eingetragen wird.
 * `terminumfrage_teilen` benachrichtigt andere oder öffnet die Umfrage für alle mit
 * dem Link, `terminumfrage_festlegen` benachrichtigt andere Personen,
 * `_loeschen` kann Antworten vernichten; Anlegen und Bearbeiten bemerkt niemand.
 *
 * `meeting_aufgaben_uebernehmen` schreibt auf ein Board, das andere lesen können,
 * `meeting_teilen` gibt Zusammenfassung und Transkript an andere weiter.
 *
 * `termin_anlegen`, `_bearbeiten` und `_loeschen` schreiben in den Kalender, auch
 * in den eines Projekts; die Karte zeigt, was genau (`vorschau`).
 */
export const INTERNAL_APPROVAL_REQUIRED_TOOLS: ReadonlySet<string> = new Set<string>([
  'tabelle_auswerten',
  'nuudel_umfrage_anlegen',
  'nuudel_umfrage_bearbeiten',
  'nuudel_umfrage_loeschen',
  'site_veroeffentlichen',
  'site_neu_aufbauen',
  'blog_artikel_veroeffentlichen',
  'blog_artikel_loeschen',
  'chatbot_einrichten',
  'chatbot_entfernen',
  'terminumfrage_antworten',
  'terminumfrage_teilen',
  'terminumfrage_festlegen',
  'terminumfrage_loeschen',
  'meeting_aufgaben_uebernehmen',
  'meeting_teilen',
  'termin_anlegen',
  'termin_bearbeiten',
  'termin_loeschen',
]);

/**
 * Ist das Gate in diesem Zug scharf? Mit `disableMcp` (headless) gibt es keine
 * Konnektoren, also nichts zu fragen — AUSSER ein internes Pflichtwerkzeug ist
 * montiert: dann liefe es sonst ungefragt.
 */
export function approvalGateEnabled(params: {
  disableMcp: boolean;
  userId: string | null;
  toolNames: Iterable<string>;
}): boolean {
  if (params.userId == null) return false;
  if (!params.disableMcp) return true;
  for (const name of params.toolNames) {
    if (INTERNAL_APPROVAL_REQUIRED_TOOLS.has(name)) return true;
  }
  return false;
}

/** Fragen schon selbst — ein zweites Gate wäre eine doppelte Rückfrage. */
export const CONFIRM_ACTION_GATED_TOOLS: ReadonlySet<string> = new Set([
  'documents',
  'boards_tasks',
  'media',
  'notebooks',
  'groups',
  // `cloud_files` liest nur; seine einzige wirksame Aktion (`add_connection`)
  // emittiert selbst eine `confirm_action`-Karte.
  'cloud_files',
  // `create` ist eine Karte, `delete` der `confirm=true`-Zweischritt; der Rest
  // ist privat und umkehrbar.
  'recurring_tasks',
  // `create`, `duplicate` und `share_to_group` sind Karten, `delete` der
  // Zweischritt; `update` ist privat und umkehrbar.
  'user_agents',
  // `share_to_group` ist eine Karte, `delete` der `confirm=true`-Zweischritt;
  // `create`, `update` und `add_examples` sind privat und umkehrbar.
  'recipes',
  'friend_einstellungen',
]);

export function approvalScopeKey(toolName: string, origin?: ToolOrigin | null): string {
  if (!origin) return `internal/${toolName}`;
  return `${origin.kind}:${origin.serverId}/${origin.remoteToolName}`;
}

/**
 * Konnektor-Werkzeuge sind grundsätzlich freigabepflichtig: sie führen fremden
 * Code aus, und ihre Wirkung steht in keiner Tabelle, die wir pflegen. Ein
 * unbekanntes Werkzeug fällt damit in die sichere Richtung.
 *
 * EINE Ausnahme, und sie ist die einzige Stelle, an der ein Server über sein
 * eigenes Gatter mitredet: ein `readOnlyHint: true` erlässt die Frage NUR bei
 * `kind: 'managed'`. Das sind die fünf von uns betriebenen Konnektoren
 * (connectorAdapters.ts) — die Annotation kommt dort aus unserem eigenen
 * Deploy, also aus derselben Quelle wie bei einem internen Werkzeug, das
 * ohnehin ungefragt läuft.
 *
 * Für `kind: 'mcp'` wird der Hinweis NIE gelesen — die MCP-Spec führt
 * Annotationen ausdrücklich als nicht vertrauenswürdig. Sonst hätte jeder per
 * URL eingefügte Server einen Schalter, sein eigenes Gatter abzuschalten. Aus demselben Grund muss der Hinweis auch nicht in den
 * Fingerabdruck (mcpToolDrift.ts) — was nie gelesen wird, kann auch nicht
 * nachträglich umgelegt werden.
 *
 * Der fehlende Hinweis bedeutet „der Server hat nichts gesagt", nicht „nein":
 * ohne Annotation bleibt alles, wie es war, und die Frage wird gestellt.
 */
export function evaluateApproval(params: {
  toolName: string;
  origin?: ToolOrigin | null;
  allowlist: ReadonlySet<string>;
}): ApprovalVerdict {
  const { toolName, origin, allowlist } = params;

  if (!origin) {
    if (CONFIRM_ACTION_GATED_TOOLS.has(toolName)) {
      return { required: false, reason: 'confirm_action_gated' };
    }
    if (!INTERNAL_APPROVAL_REQUIRED_TOOLS.has(toolName)) {
      return { required: false, reason: 'internal' };
    }
  }

  // `origin.readOnlyHint` trägt den Hinweis JEDES Servers ungefiltert — die
  // Kataloge filtern nichts vor. Erst der `kind`-Vergleich hier entscheidet,
  // wessen Hinweis zählt.
  if (origin?.kind === 'managed' && origin.readOnlyHint === true) {
    return { required: false, reason: 'managed_read_only' };
  }

  const scopeKey = approvalScopeKey(toolName, origin);
  if (allowlist.has(scopeKey)) return { required: false, reason: 'allowlisted' };
  return { required: true, scopeKey };
}
