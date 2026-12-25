/**
 * Product self-knowledge for the chat assistant: what Grünerator itself can do
 * (Grüneratoren, Werkzeuge, MCP-Anbindungen, Wissenssammlungen).
 *
 * One builder, two consumers:
 * - respondNode.buildSystemMessage injects the block when the user asks a
 *   product meta question (covers the CHITCHAT_RE-routed single-pass turns
 *   like "was kannst du", where no tools exist).
 * - toolCatalog mounts it as the `product_knowledge` loop tool (covers loop
 *   turns like "welche MCP-Server kennst du", model-decided).
 */

import { getVisibleSystemAgentsForLocale, isAdminVisibleAgent } from '@gruenerator/shared/agents';

import { CURRENT_INSTANCE } from '../../config/instance.js';
import { getMcpExposedCollections } from '../../config/systemCollectionsConfig.js';
import { getHiddenAgentIdentifiersCached } from '../agents/AdminHiddenAgentsService.js';
import { localizePlaceholders } from '../localization/index.js';
import { type Locale } from '../localization/types.js';
import { getManagedConnectors, isSourceGermanOnly } from '../mcp/connectorAdapters.js';

import { formatGlossaryDefinitions } from './productGlossary.js';

// Meta questions are short; longer texts (pasted documents) are never product
// meta questions, and skipping them keeps the per-turn regex scan bounded.
const MAX_META_QUESTION_LENGTH = 400;

const MCP_RE = /\bmcp\b/i;
const MCP_CONTEXT_RE =
  /\b(server\w*|verbind\w*|verbunden\w*|anbind\w*|angebunden\w*|kennst|nutz\w*|integrier\w*|connector\w*)\b/i;

const PRODUCT_META_PATTERNS: RegExp[] = [
  // End-anchored so content questions ("was kannst du mir über X sagen") stay out.
  /\bwas kannst du( denn| alles| so| eigentlich| hier)*( für (mich|uns))?( tun| machen| anbieten)?\s*[?!.]*$/i,
  /\bwobei kannst du( mir)?( denn| alles)? helfen\b/i,
  /\bwomit kannst du( mir)? helfen\b/i,
  /\bwas (kann|bietet|ist) (der |dieser )?gr[üu]nerator\b/i,
  /\bwie funktioniert (der |dieser )?gr[üu]nerator\b/i,
  /\bhilfe (zum|beim|mit dem) gr[üu]nerator\b/i,
  // The whole message, nothing else: "Hilfe!" / "Wer bist du?" ask about the
  // product; "Hilfe bei meiner Rede" and "wer bist du eigentlich, Olaf?" do not.
  /^\s*(hilfe|wer bist du)\s*[?!.]*\s*$/i,
  /\bwelche (funktionen|features|tools|werkzeuge|f[äa]higkeiten|m[öo]glichkeiten|gr[üu]neratoren|agent(en|innen|\*innen)?|mcp[- ]?server)\b/i,
  /\bwie (erstelle|mache|nutze|verwende) (ich|man) (ein|eine|einen|die|das|den)?\s*(sharepic|reel|untertitel|board|tabelle|pr[äa]sentation|notebook|dokument|newsletter|ki-bild)/i,
];

/** Gate for injecting the detailed knowledge block into the system prompt. */
export function isProductMetaQuestion(text: string): boolean {
  const t = (text ?? '').trim();
  if (!t || t.length > MAX_META_QUESTION_LENGTH) return false;
  if (MCP_RE.test(t) && MCP_CONTEXT_RE.test(t)) return true;
  return PRODUCT_META_PATTERNS.some((re) => re.test(t));
}

/** Sub-gate for the connected-servers DB read (only MCP-flavoured questions). */
export function isMcpMetaQuestion(text: string): boolean {
  const t = (text ?? '').trim();
  if (!t || t.length > MAX_META_QUESTION_LENGTH) return false;
  return MCP_RE.test(t) && MCP_CONTEXT_RE.test(t);
}

/**
 * Für jeden Turn, der Material mitbringt (eingefügter Text, Anhang): steht an der
 * Produktidentität, nicht im Wissensblock — der kommt nur auf Produktfragen, die
 * Verleugnung („ich lege keine Dateien an") fällt aber auf ganz normale Turns.
 */
export const PASTE_AS_TEXT_RULE =
  'Fügt die Person einen längeren Text in den Chat ein, hängt der Grünerator ihn selbst als „Eingefügter Text“ an die Nachricht: Spricht sie von „der Datei“, „dem File“ oder „eingefügt“, meint sie diesen Text. Bestreite nie, dass es ihn gibt, und sag nicht, du legst keine Dateien an.';

/**
 * Always-on identity line: fixes the "MCP gehört nicht zu meinem
 * Kompetenzbereich" refusal class even when the meta regex misses.
 *
 * The feature inventory it used to carry (Agentura, Office, Sharepics, Reels,
 * Notebooks, MCP — ~600 characters) is gone. That list is what
 * {@link buildProductKnowledgeBlock} exists for, and that block fires on
 * product questions, where the inventory is actually the answer. Here it rode
 * along on every turn, including "wer war Marilyn Monroe", to prevent a
 * refusal that only needs the first clause. Keep this line SHORT: the moment it
 * grows a list again, it is a second copy of the knowledge block.
 *
 * The second sentence is the same fix for artifacts (#4367): without it a model
 * whose turn mounted no artifact tool answered „Da ich ein textbasiertes
 * KI-Modell bin, kann ich keine Grafik erstellen" and described a layout
 * instead. It names the artifact kinds and nothing else.
 */
export function buildCompactProductIdentity(locale: Locale): string {
  return localizePlaceholders(
    `

## PRODUKT-KONTEXT: GRÜNERATOR
Du bist Teil des Grünerator (gruenerator.eu), des KI-Werkzeugkastens für Aktive {{partyNameGenitive}}; Fragen zu ihm und seinen Funktionen beantwortest du kompetent, statt sie als „nicht mein Kompetenzbereich“ abzulehnen. Er erstellt Sharepics, KI-Bilder, Präsentationen, Tabellen, Dokumente, PDFs und Explainables, aus einer angehängten Tabelle auch Dateien wie Kalender (.ics) – fehlt der Anhang, bitte darum: Behaupte nie, du seist nur ein Textmodell, und beschreibe kein Layout als Ersatz.`,
    locale
  );
}

// Hand-curated summary of the user-facing tool surface; the canonical
// (icon-coupled, web-only) source is apps/web/src/config/workplaceToolsConfig.ts.
const STATIC_TOOL_LINES = [
  '- Dokumente, Boards, Tabellen & Präsentationen: kollaboratives Office mit KI-Bearbeitung',
  '- KI-Bilder: Bildgenerierung im grünen Stil',
  '- Sharepics: Social-Media-Grafiken im Studio, Vorlagen im Grünen-Design',
  '- Reels: automatische Video-Untertitel',
  '- Notebooks & Recherche: eigene Wissenssammlungen plus grüne Inhaltsdatenbank — im Chat lassen sich Notebooks inhaltlich befragen, anlegen, aus einem Wolke-Ordner befüllen, mit Dokumenten ergänzen, in der Sichtbarkeit ändern und mit einem Projekt teilen',
  '- Notebook-Quellen: im Chat lassen sich die Quellen eines Notebooks auflisten (sortiert und gefiltert), gliedern, seiten- oder abschnittsweise lesen und nach Stellen durchsuchen — Belege mit Seite und Fundstelle',
  '- Grüne Wolke: eigene Nextcloud-Freigaben verbinden — Dateien lassen sich im Chat durchsuchen und lesen',
  '- Agents: spezialisierte Grüneratoren nutzen (eigene, geteilte und hinzugefügte unter „Grüneratoren“, weitere im Marktplatz) und eigene Agents bauen — im Chat lassen sich die eigenen und die aus Projekten geteilten Agents auflisten, ansehen, aus einer Beschreibung neu anlegen (die Rolle wird entworfen und als Karte bestätigt), ändern, mit einem Projekt teilen und löschen; die System-Grüneratoren selbst sind nicht änderbar',
  '- Rezepte (Texte anlernen): Rezepte sind Schreibvorgaben je Textsorte und Plattform, eigene Rezepte ein aus Beispieltexten angelernter Stil — im Chat lassen sich alle Rezepte auflisten, ein eigenes Rezept ansehen, aus Beispielen aus der Nachricht oder einem Anhang anlernen (auch als eigener Stil für ein mitgeliefertes Rezept), um Beispiele ergänzen und löschen; angewendet wird ein Rezept beim Schreiben über @mention oder von selbst',
  '- Wiederkehrende Aufgaben: ein Agent läuft von selbst täglich, wöchentlich oder monatlich und liefert das Ergebnis als Dokument, Chat oder Benachrichtigung — im Chat lassen sie sich einrichten (mit Bestätigung), auflisten, ändern, pausieren, sofort ausführen und löschen',
  '- Projekte: Arbeitsbereiche, allein oder gemeinsam mit anderen (Mitglieder lassen sich jederzeit einladen) — im Chat lassen sich Projekte auflisten, ansehen, ihre geteilten Inhalte durchsehen, anlegen, per Einladungslink beitreten, in Name und Beschreibung ändern und öffentlich listen; Mitglieder verwalten geht nur auf der Projektseite',
  '- Scanner, Transkription, Zeichenzähler: Dokumente digitalisieren, Audio verschriftlichen, Textlängen prüfen',
  '- Übersetzer: Texte und Dokumente (DOCX, PPTX, PDF …) mit DeepL übersetzen, mit dem gepflegten Grünen-Glossar — im Chat übersetzt das Werkzeug text_uebersetzen Texte direkt',
  '- Monitor: Wahlumfragen, Themen und Stimmungsbilder beobachten',
];

// Gepuffert nach Locale UND dem Stand der ausgeblendeten Agenten: schaltet ein
// Admin einen Agenten weg, darf ihn der Systemprompt nicht weiter anpreisen.
const agentLinesByLocale = new Map<string, string>();

function formatAgentLines(locale: Locale, hiddenIdentifiers: readonly string[]): string {
  const key = `${locale}|${[...hiddenIdentifiers].sort().join(',')}`;
  const cached = agentLinesByLocale.get(key);
  if (cached) return cached;
  const lines = getVisibleSystemAgentsForLocale(locale, CURRENT_INSTANCE)
    .filter((a) => isAdminVisibleAgent(a.identifier, hiddenIdentifiers))
    .map((a) => {
      const desc = a.description.length > 100 ? `${a.description.slice(0, 97)}…` : a.description;
      return `- ${a.title}: ${desc}`;
    })
    .join('\n');
  agentLinesByLocale.set(key, lines);
  return lines;
}

function formatCollectionLine(): string {
  return getMcpExposedCollections()
    .filter((c) => !c.agentOnly)
    .map((c) => c.name)
    .join(', ');
}

/**
 * The known connectors (Bahn, Wetter, Rateo, …), with the country caveat where
 * it applies.
 *
 * This block used to list the intent-gated "system MCP sources", later the
 * managed connectors every user had as a switch. Since 11/2026 they are cards in
 * the connector directory like any other service — the heading says what the
 * user actually sees in Einstellungen → Konnektoren.
 *
 * Env still decides existence — an unconfigured connector is absent from
 * `getManagedConnectors()`, so this never advertises a source the deploy lacks.
 */
function formatManagedConnectorLines(locale: Locale): string {
  const connectors = getManagedConnectors();
  if (connectors.length === 0) return '- Aktuell sind keine bereitgestellten Dienste aktiv.';
  return connectors
    .map((c) => {
      const deOnly = locale === 'de-AT' && isSourceGermanOnly(c.key);
      return `- ${c.connector.title}: ${c.capability}${deOnly ? ' (Daten nur für Deutschland)' : ''}`;
    })
    .join('\n');
}

async function formatConnectedServerLines(userId: string): Promise<string> {
  try {
    // Lazy: McpServerRegistry transitively loads DB/auth config at import time,
    // which throws in env-less unit-test contexts (toolCatalog.vitest.ts).
    const { McpServerRegistry } = await import('../mcp/McpServerRegistry.js');
    const servers = (await McpServerRegistry.list(userId)).filter((s) => s.enabled);
    // A connected known connector is listed too (marked below); the empty-state
    // sentence is about servers the person added themselves.
    const own = servers.filter((s) => !s.managed);
    const lines = servers.map(
      (s) =>
        `- ${s.name}${s.managed ? ' (vom Grünerator bereitgestellt)' : ''}${
          s.toolNames?.length ? ` (Tools: ${s.toolNames.slice(0, 6).join(', ')})` : ''
        }`
    );
    if (own.length === 0) {
      lines.push(
        'Eigene MCP-Server sind aktuell keine verbunden — verbinden unter gruenerator.eu/apps.'
      );
    }
    return lines.join('\n');
  } catch {
    return 'Die verbundenen MCP-Server konnten gerade nicht geladen werden.';
  }
}

/**
 * Detailed knowledge block (~400–700 tokens), assembled from the live
 * registries so it never drifts from the actual feature surface.
 */
export async function buildProductKnowledgeBlock(opts: {
  locale: Locale;
  userId: string | null;
  question: string;
}): Promise<string> {
  const { locale, userId, question } = opts;

  const hiddenAgentIdentifiers = await getHiddenAgentIdentifiersCached();

  const mcpSection =
    isMcpMetaQuestion(question) && userId
      ? `\n\n### Verbundene eigene MCP-Server\n${await formatConnectedServerLines(userId)}`
      : '';

  return `

## GRÜNERATOR-WISSEN (Funktionen des Produkts)

### Grüneratoren (spezialisierte Assistenten)
${formatAgentLines(locale, hiddenAgentIdentifiers)}

### Werkzeuge
${STATIC_TOOL_LINES.join('\n')}

### Begriffe des Grünerators
${formatGlossaryDefinitions()}

### Wissenssammlungen (durchsuchbar in Chat & Notebooks)
${formatCollectionLine()}

### Bereitgestellte Dienste (ohne Einrichtung; unter Einstellungen → Konnektoren mit einem Klick verbinden, dann per @-Erwähnung ansprechbar)
${formatManagedConnectorLines(locale)}${mcpSection}

### Support
Fehler im Grünerator lassen sich über den Feedback-Button in der App oder auf gruenerator.eu/support melden (dort steht auch der Support-Kanal im Chat Begrünung): nenne nur diese Wege, erfinde keine E-Mail-Adressen, Formulare oder Kanäle, und behaupte keine Ursache oder Vorgeschichte eines Fehlers im Grünerator, die du nicht sehen kannst. Allgemeiner Technik-Support außerhalb des Grünerators bleibt nicht dein Feld; Details & Anleitungen: doku.gruenerator.eu.

### Dokumentation gezielt durchsuchen
Die Anleitungen von doku.gruenerator.eu lassen sich direkt im Chat durchsuchen — zwei Wege:
- **@doku tippen** (auch @hilfe oder @anleitung): erzwingt die Doku-Suche für diese Nachricht.
- **Ausdrücklich danach fragen**, und zwar so, dass sowohl die Doku als auch die gemeinte Funktion vorkommen — "Was steht in der Anleitung zu Sharepics?", "Gibt es eine Schritt-für-Schritt-Anleitung für Notebooks?". Ebenso greift eine Wie-Frage zu einer Grünerator-Funktion: "Wie erstelle ich ein Sharepic?", "Wo finde ich den Marktplatz?". Nennt eine Frage nur die Doku, ohne die Funktion zu benennen, wird nicht zwingend nachgeschlagen — dann hilft @doku.

Die Doku deckt nicht jede Funktion ab und ist an manchen Stellen unvollständig oder älter als das Produkt. Findest du dort nichts Passendes, sag das offen, statt eine Anleitung zu erfinden, und verweise auf die Support-Seite gruenerator.eu/support.

### Grünerator als MCP-Server für externe KI-Chats
Über mcp.gruenerator.eu lassen sich in ChatGPT, Claude und anderen MCP-fähigen Chats nutzen: die grünen Wissenssammlungen, Social-Media-Beispiele und Umfragen, die eigenen Grünerator-Inhalte der angemeldeten Person (Dokumente, Boards und Aufgaben, Notebooks, Projekte, Medien) sowie die Grüneratoren als fertige Prompts. Die Verbindung verlangt eine Anmeldung mit dem Grünerator-Konto; beim Verbinden wird zugestimmt, worauf der Chat zugreifen darf, und die Zustimmung ist jederzeit widerrufbar. Eigene MCP-Server können unter gruenerator.eu/apps verbunden und im Chat per @-Erwähnung genutzt werden. Anleitung: doku.gruenerator.eu.

Beantworte Produktfragen aus diesem Block. Erfinde keine Funktionen, die hier nicht stehen; für Schritt-für-Schritt-Anleitungen verweise auf doku.gruenerator.eu. Wenn jemand fragt, was du kannst oder wobei du hilfst, nenne zum Schluss in einem Satz, dass die Dokumentation direkt im Chat durchsuchbar ist — per @doku oder indem ausdrücklich nach der Anleitung zu einer Funktion gefragt wird.`;
}
