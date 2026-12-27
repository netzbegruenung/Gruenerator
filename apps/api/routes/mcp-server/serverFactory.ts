/**
 * Per-request MCP server assembly: a fresh McpServer per POST lets tools — and
 * the actions inside a tool — be registered only for granted OAuth scopes, so
 * the model never sees an action it cannot take.
 */
import { buildSourceRef } from '@gruenerator/shared/utils';
import { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';

import {
  getCanonicalByKey,
  isRemoteCollection,
  getMcpExposedCollections,
} from '../../config/systemCollectionsConfig.js';
import { getPostgresInstance } from '../../database/services/PostgresService.js';
import { Sentry } from '../../lib/sentry.js';
import { lookupUmfragen } from '../../services/monitor/UmfragenService.js';
import { checkNotebookAccess } from '../../services/notebook/notebookAccess.js';
import {
  loadNotebookDocs,
  notebookFacets,
  type NotebookFilterField as FilterField,
} from '../../services/notebook/notebookFacets.js';
import { runNotebookSearch } from '../../services/notebook/notebookToolSearch.js';
import { getDeepLService } from '../../services/translation/DeepLService.js';
import { getProfileService } from '../../services/user/ProfileService.js';
import { createLogger } from '../../utils/logger.js';
import { makeBriefingLesenTool } from '../chat/agents/briefingLesenTool.js';
import {
  executeDirectExamplesSearch,
  executeDirectPressemitteilungExamples,
} from '../chat/agents/directSearchExecutors.js';
import { makeGroupsTool } from '../chat/agents/groupTools.js';
import { makeNotebookSourcesTool, READ_ACTIONS } from '../chat/agents/notebookSourceTools.js';
import { WRITE_ACTIONS } from '../chat/agents/notebookSourceWriteActions.js';
import { makeNotebooksTool } from '../chat/agents/notebookTools.js';
import {
  makeBoardsTasksTool,
  makeDocumentsTool,
  makeFindContentTool,
  makeMediaTool,
} from '../chat/agents/personalDataTools.js';
import { makeRecurringTasksTool } from '../chat/agents/recurringTaskTools.js';
import { makeRecipesTool } from '../chat/agents/textFormTools.js';
import { makeTranslateTool } from '../chat/agents/translationTools.js';
import { makeUserAgentsTool } from '../chat/agents/userAgentTools.js';
import { runBoardGeneration, runDocGeneration } from '../chat/services/intentExecutionService.js';
import { getMergedFilters } from '../research/researchController.js';

import { registerAgentPrompts } from './agentPrompts.js';
import { registerAntragsgruenTools } from './antragsgruenTools.js';
import { registerArtifactTools } from './artifactTools.js';
import {
  absolutizeUrl,
  formatToolResult,
  makeMcpPersonalCtx,
  registerAiTool,
} from './chatToolBridge.js';
import { registerEditArtifactTool } from './editArtifactTool.js';
import { hasLandesverbandAccess, registerLandesverbandTools } from './landesverbandTools.js';
import {
  addCardDirect,
  addWolkeFolderMcp,
  createGroupDirect,
  createNotebookMcp,
  createRecurringTaskMcp,
  createUserAgentMcp,
  joinGroupDirect,
  addGroupTextMcp,
  searchGroupMcp,
  setGroupVisibilityMcp,
  setNotebookVisibilityMcp,
  shareBoardToGroupMcp,
  shareDocToGroupMcp,
  shareNotebookMcp,
  shareUserAgentMcp,
} from './mcpMutations.js';
import { registerMeetingTools } from './meetingTools.js';
import {
  buildCollectionCatalog,
  buildMethodDocument,
  buildNotebookPrompt,
  buildRecherchePrompt,
} from './methodPrompts.js';
import { loadOwnOverview, systemOverviewText } from './notebookOverviewMcp.js';
import { registerNuudelTools } from './nuudelTools.js';
import {
  getNotebookHelper,
  PASSAGE_LIMIT_MAX,
  PASSAGE_TARGETS_MAX,
  renderPassages,
  searchPassages,
  systemCollectionOf,
  type PassageDetail,
  type PassageSort,
} from './passageSearch.js';
import {
  prepareProjectCreate,
  projectContextInputShape,
  registerProjectContextTool,
  shareCreatedIntoProject,
} from './projectContextTools.js';
import {
  aufgabeSetzenMcp,
  aufgabenMcp,
  commentMcp,
  feedMcp,
  postMcp,
  projectFeedShape,
} from './projectFeedMcp.js';
import { registerReisekostenTools } from './reisekostenTools.js';
import { registerSchedulePollTools } from './schedulePollTools.js';
import { registerSharepicApp } from './sharepicApp.js';
import { registerSiteTools } from './siteTools.js';
import { registerWolkeMethod, registerWolkeTools } from './wolkeTools.js';

import type { UserLocale } from '../../agents/langgraph/ChatGraph/types.js';
import type { QAResponse } from '../../services/notebook/types.js';
import type { McpAuthContext } from './mcpAuth.js';
import type { CallToolResult } from '@modelcontextprotocol/server';
import type { Request } from 'express';

const log = createLogger('McpServerFactory');

/**
 * Derived from the canonical config, NOT from the chat catalog.
 *
 * `ALL_COLLECTIONS` is the chat agent's allow-list. It used to be eight
 * hand-written entries, and using it here silently hid twelve `mcpExposed`
 * collections, every Landesverband among them, from a surface whose whole job
 * is exposure. v1 had served them from `/api/v1/collections` all along, so v2
 * was the narrower of the two.
 *
 * The chat list has since been derived from this same config for exactly that
 * reason (the loop could not search a Landesverband either). The two stay
 * separate anyway: this surface is not locale-filtered and does not bundle
 * Austria behind one key, both of which that list does for the chat client.
 *
 * Deliberately NOT gated by the instance policy either, though `searchTools.ts`
 * gates the chat list. `hide` is curation, not access: it takes content out of
 * galleries, pickers and *implicit* search while a directly named target keeps
 * resolving — and an MCP client naming a collection is naming it, not
 * discovering it. Keeping a deployment's content out of MCP entirely is what
 * `mcpExposed: false` on the collection is for. Gating here would also have
 * dropped `gruene` from production's published enum, which external clients
 * have searched since v1.
 */
const SEARCH_COLLECTIONS = getMcpExposedCollections()
  .map((c) => c.key)
  .filter((key) => key !== 'examples')
  .sort() as [string, ...string[]];

/**
 * The cited answer IS this tool's payload, so it leaves as markdown text:
 * `formatToolResult` passes strings through untouched, while an unrecognised
 * object shape would reach the client as raw JSON.
 */
export function renderNotebookAnswer(result: QAResponse, notebookName: string): string {
  const citations = result.citations ?? [];
  if (citations.length === 0) return result.answer;
  const lines = citations.map((c) => {
    const title = c.document_title ?? c.title ?? 'Ohne Titel';
    const url = c.source_url ?? c.url;
    // Hashed from the STORED url, shown absolutized: `absolutizeUrl` prepends
    // APP_BASE_URL, so hashing its output would give one document two different
    // refs on test and prod.
    const ref = buildSourceRef({ url, documentId: c.document_id });
    return `[${c.index}] ${title}${url ? ` — ${absolutizeUrl(url)}` : ''}${ref ? ` [ref: ${ref}]` : ''}`;
  });
  return `${result.answer}\n\nQuellen (${notebookName}):\n${lines.join('\n')}`;
}

/** Named only for accounts that have the tools. */
const CALENDAR_INSTRUCTION =
  '- Termine und Kalender: kalender_lesen, termin_anlegen/_bearbeiten/_loeschen (zweistufig). Google-, Outlook- und abonnierte Kalender sind hier nie enthalten: schließe aus einer Lücke nicht, dass jemand frei ist. Nur, wo die Werkzeuge in der Liste stehen.';
const MEETING_INSTRUCTION =
  '- Aufgenommene Meetings: meetings_lesen. Nur, wo das Werkzeug in der Liste steht.';
const POLL_INSTRUCTION = '- Terminumfragen heißen Grudels (terminumfragen_lesen, terminumfrage_*).';

const instructions = (
  extra: readonly string[]
) => `Grünerator MCP (angemeldet): Zugriff auf die eigenen Grünerator-Inhalte der angemeldeten Person (Dokumente, Boards/Aufgaben, Notebooks, Projekte, Medien) plus die Programm- und Beschlusssuche von Bündnis 90/Die Grünen (DE) und den Grünen (AT).

Für belegte Antworten aus mehreren Quellen gilt ein festes Vorgehen: die Resource gruenerator://methode beschreibt Ablauf und Zitierprotokoll, gruenerator://sammlungen listet die durchsuchbaren Sammlungen. Die Prompts "recherche" und "notebook-antwort" bringen beides fertig mit.

Regeln:
- Suchen: gruenerator_search (Sammlungen und eigene Notebooks in einem Aufruf, Passagen mit Fundstelle). Lesen und Zitate prüfen: notebook_quellen (read, cite) mit notebookId und sourceId aus dem Treffer.
- Kein Tool schreibt dir den Text der Recherche — die Synthese aus den Treffern ist deine Aufgabe. Ausnahme nur auf Wunsch: notebooks action="search" mit answer=true.
- Lesen und Schreiben sind getrennte Werkzeuge: \`<name>\` liest, \`<name>_write\` legt an oder ändert, \`<name>_delete\` löscht.
- Ein ref benennt eine Sache über Aufrufe hinweg: zitiere darüber (nicht über rank, der nur innerhalb einer Antwort gilt), führe zwei Treffer mit gleichem ref als eine Quelle, nummeriere deine Quellenliste selbst — und gib ihn dort zurück, wo ein Tool ihn erwartet. IDs und refs stammen immer aus einem vorherigen list-/search-Aufruf, niemals raten.
- Destruktive oder nach außen sichtbare Aktionen (löschen, teilen) verlangen das zweistufige Protokoll: erster Aufruf ohne confirm liefert eine Rückfrage; erst nach Zustimmung der Person mit confirm=true erneut aufrufen.
${extra.map((line) => `${line}\n`).join('')}- create_document/create_board erzeugen echte Inhalte im Konto — Ergebnis-Link nennen.
- create_sharepic entwirft ein Sharepic; ein Karussell ist EIN Aufruf mit allen Folien im Auftrag, nie ein Aufruf je Folie. Gezeichnet, geprüft und gespeichert wird es im Widget, das der Client anzeigt. Form (form) und Vorlage (vorlage, Ids aus sharepic_vorlagen) darfst du vorschlagen; gesetzt wird nur, was die Person wählt oder bestätigt. Änderungswünsche an einem Entwurf gehen mit dessen Kennung (entwurf) an sharepic_ueberarbeiten, nicht als neuer Entwurf.
- Antworten auf Deutsch, Quellen-URLs nennen.`;

/** The SDK's own result type — it carries an index signature that a hand-rolled
 *  interface would not satisfy. */
type ToolResponse = CallToolResult;

function text(value: string, isError = false): ToolResponse {
  return {
    content: [{ type: 'text' as const, text: value }],
    ...(isError ? { isError: true } : {}),
  };
}

/**
 * A successful result in both forms: prose for the model, object for the client.
 *
 * `content` is not optional — the SDK does NOT derive it from
 * `structuredContent` (a tool that returns only the object sends `content: []`).
 * And once a tool declares an `outputSchema`, EVERY success path has to come
 * through here: `validateToolOutput` rejects a schema-carrying tool that returns
 * no `structuredContent`, which would turn a valid "Keine Treffer" into
 * `-32602`. Error paths are exempt — the SDK skips validation when `isError` is
 * set — so `guarded()` and the `text(…, true)` returns stay as they are.
 */
function structured(value: string, structuredContent: Record<string, unknown>): ToolResponse {
  return { content: [{ type: 'text' as const, text: value }], structuredContent };
}

/** Never leak raw service/driver errors to external MCP clients. */
function guarded<A>(name: string, fn: (args: A) => Promise<ToolResponse>) {
  return async (args: A): Promise<ToolResponse> => {
    try {
      return await fn(args);
    } catch (err) {
      log.error(`tool ${name} failed:`, err);
      Sentry.captureException(err, { tags: { mcp_tool: name } });
      return text('Aktion fehlgeschlagen — prüfe die übergebenen Parameter.', true);
    }
  };
}

const READONLY = { readOnlyHint: true, destructiveHint: false, openWorldHint: false };

/** Every field is set on every success path — including "Keine Treffer", which
 *  returns the same object with an empty `results`. */
const SEARCH_OUTPUT_SCHEMA = {
  collection: z.string(),
  query: z.string(),
  resultsCount: z.number(),
  results: z.array(
    z.object({
      ref: z
        .string()
        .nullable()
        .describe(
          'Stabiler Schlüssel dieser Quelle — über Aufrufe hinweg gleich. Zum Zitieren und Deduplizieren; rank gilt nur in dieser Antwort.'
        ),
      rank: z.number(),
      title: z.string(),
      url: z.string().nullable(),
      excerpt: z.string(),
      relevance: z.string(),
      collection: z.string(),
      notebookId: z
        .string()
        .describe('Für notebook_quellen: Sammlungsschlüssel oder Notebook-ID dieses Treffers.'),
      sourceId: z
        .string()
        .describe('Für notebook_quellen read/cite: die Quelle (bei Sammlungen ihre URL).'),
      page: z.number().nullable(),
      charStart: z.number().nullable(),
      charEnd: z.number().nullable(),
      date: z
        .string()
        .nullable()
        .describe('Datum der Quelle, so genau wie bekannt: JJJJ-MM-TT, JJJJ-MM oder nur JJJJ.'),
      contentType: z
        .string()
        .nullable()
        .describe('Art der Quelle („Beschluss“, „Pressemitteilung“ …), soweit bekannt.'),
      publisher: z
        .string()
        .nullable()
        .describe('Herausgeber, z. B. Landesverband oder Fraktion, soweit bekannt.'),
      score: z.number().describe('Wert dieser Passage, nicht des ganzen Dokuments.'),
      matched: z.boolean().describe('Der Suchbegriff steht wörtlich in der Passage.'),
      text: z.string().optional().describe('Nur mit detail="full": die ganze Passage.'),
    })
  ),
  collections: z.array(z.string()).describe('Alle durchsuchten Ziele, in Aufrufreihenfolge.'),
  unavailable: z
    .array(z.object({ target: z.string(), reason: z.string() }))
    .describe('Ziele, die NICHT durchsucht wurden — das heißt nicht, dass dort nichts steht.'),
};

const EXAMPLES_OUTPUT_SCHEMA = {
  type: z.string(),
  query: z.string(),
  country: z.string(),
  resultsCount: z.number(),
  examples: z.array(z.record(z.string(), z.unknown())),
};

/** `values` carries the full facet list — the 25-value cap below is a property
 *  of the prose, not of the data. A collection without filter fields returns
 *  `fields: []`; that is a success and needs the object like any other. */
const FILTERS_OUTPUT_SCHEMA = {
  collection: z.string().describe('Sammlungsschlüssel oder Notebook-ID.'),
  fields: z.array(
    z.object({
      field: z.string(),
      label: z.string(),
      type: z.enum(['keyword', 'date_range']),
      values: z.array(z.object({ value: z.string(), count: z.number() })).optional(),
      min: z.string().optional(),
      max: z.string().optional(),
    })
  ),
};

/**
 * Prompts and resources are scope-independent: they describe how to work with
 * this server, not what the connection may touch. A client that has been
 * granted nothing can still read the method — and should, because the first
 * thing it does with a new scope is search.
 */
function registerMethod(server: McpServer): void {
  registerAgentPrompts(server);
  registerWolkeMethod(server);

  server.registerPrompt(
    'recherche',
    {
      title: 'Recherche in Programmen und Beschlüssen',
      description:
        'Mehrstufige Suche in den Grünen-Sammlungen mit anschließender belegter Zusammenfassung — nach demselben Zitierprotokoll, das die Grünerator-Oberfläche verwendet.',
      argsSchema: {
        frage: z.string().describe('Die inhaltliche Frage'),
        land: z.enum(['DE', 'AT']).describe('DE = Deutschland, AT = Österreich'),
      },
    },
    ({ frage, land }) => ({
      description: 'Recherche mit Zitaten',
      messages: buildRecherchePrompt(frage, land as 'DE' | 'AT'),
    })
  );

  server.registerPrompt(
    'notebook-antwort',
    {
      title: 'Antwort aus einem eigenen Notebook',
      description:
        'Befragt den eigenen Quellenbestand und fasst die Treffer mit Quellenangaben zusammen.',
      argsSchema: {
        frage: z.string().describe('Die inhaltliche Frage'),
        notebook: z.string().optional().describe('Name des Notebooks, falls bekannt'),
      },
    },
    ({ frage, notebook }) => ({
      description: 'Notebook-Antwort mit Quellen',
      messages: buildNotebookPrompt(frage, notebook),
    })
  );

  // Deprecated alias for `notebook-antwort`, retired 27.08.2027. MCP prompt
  // names are frozen the moment a client references one, so the rename
  // Notizbuch → Notebook (27.08.2026) had to be additive: same handler, old
  // name, old argument name. Drop this block once no client asks for it.
  server.registerPrompt(
    'notizbuch-antwort',
    {
      title: 'Antwort aus einem eigenen Notebook (veraltet: notizbuch-antwort)',
      description:
        'Veraltet — nutze `notebook-antwort`. Befragt den eigenen Quellenbestand und fasst die Treffer mit Quellenangaben zusammen.',
      argsSchema: {
        frage: z.string().describe('Die inhaltliche Frage'),
        notizbuch: z.string().optional().describe('Name des Notebooks, falls bekannt'),
      },
    },
    ({ frage, notizbuch }) => ({
      description: 'Notebook-Antwort mit Quellen',
      messages: buildNotebookPrompt(frage, notizbuch),
    })
  );

  server.registerResource(
    'methode',
    'gruenerator://methode',
    {
      title: 'Methode: belegt aus mehreren Quellen antworten',
      description:
        'Ablauf und Zitierprotokoll für Antworten aus den Grünen-Sammlungen und aus eigenen Notebooks.',
      mimeType: 'text/markdown',
    },
    () => ({
      contents: [
        {
          uri: 'gruenerator://methode',
          mimeType: 'text/markdown',
          text: buildMethodDocument(),
        },
      ],
    })
  );

  server.registerResource(
    'sammlungen',
    'gruenerator://sammlungen',
    {
      title: 'Verfügbare Sammlungen',
      description:
        'Alle über gruenerator_search erreichbaren Sammlungen mit Inhalt, Land und Filterfeldern.',
      mimeType: 'text/markdown',
    },
    () => ({
      contents: [
        {
          uri: 'gruenerator://sammlungen',
          mimeType: 'text/markdown',
          text: buildCollectionCatalog(),
        },
      ],
    })
  );
}

export interface McpServerBuildOptions {
  userId: string;
  scopes: Set<string>;
  /** Nur beim Schlüssel-Weg gesetzt — trägt die Landesverbands-Freigabe. */
  apiKey?: McpAuthContext['apiKey'];
  /** Aus dem Profil — steuert, welche System-Notebooks die Tools freigeben. */
  userLocale: UserLocale;
  /**
   * Aus dem Profil (`profileHasSites`): ohne Sites-Freischaltung stehen die
   * Sites-Werkzeuge nicht in der Liste. Der Server lebt eine Anfrage lang, das
   * Profil ist also so frisch wie bei einer Prüfung je Aufruf.
   */
  sitesEntitled?: boolean;
  /** May create Terminumfragen (`profileMayUseSchedulePolls`). */
  schedulePollsEntitled?: boolean;
  /** May use the calendar and meetings (`hasEarlyAccess`), each on its own. */
  calendarEntitled?: boolean;
  meetingsEntitled?: boolean;
  /** Aus dem Profil (`profileMayUseChatbots`): sonst fehlen die `chatbot_*`-Werkzeuge. */
  chatbotsEntitled?: boolean;
  /** The live Express request — carries req.user. */
  req: Request;
}

/**
 * The Claude directory policy (§5.E) asks for the title as a tool annotation, not only as
 * the top-level field. Every tool on this server is registered through the instance, in
 * several files; this one wrapper copies the title over so none can miss it.
 */
function mirrorTitleIntoAnnotations(server: McpServer): void {
  type ToolConfig = { title?: string; annotations?: Record<string, unknown> };
  // Boundary cast: registerTool is overloaded and generic over the schemas; the wrapper
  // only touches title and annotations and passes everything else through unchanged.
  const register = server.registerTool.bind(server) as (
    name: string,
    config: ToolConfig,
    cb: unknown
  ) => unknown;
  server.registerTool = ((name: string, config: ToolConfig, cb: unknown) =>
    register(
      name,
      config.title && !config.annotations?.['title']
        ? { ...config, annotations: { ...config.annotations, title: config.title } }
        : config,
      cb
    )) as McpServer['registerTool'];
}

export function buildAuthenticatedMcpServer(opts: McpServerBuildOptions): McpServer {
  const { userId, scopes, apiKey, userLocale, sitesEntitled, chatbotsEntitled, req } = opts;
  const { schedulePollsEntitled, calendarEntitled, meetingsEntitled } = opts;
  const has = (s: string) => scopes.has(s);
  const contentRead = has('content:read');
  const contentWrite = has('content:write');

  const server = new McpServer(
    // 3.0.0 markiert die Vereinigung der beiden Server, keine dritte
    // Generation: v1 war 1.0.0, der authentifizierte Server 2.0.0.
    { name: 'gruenerator', version: '3.0.0' },
    {
      capabilities: { tools: {}, prompts: {}, resources: {} },
      instructions: instructions([
        ...(calendarEntitled === true ? [CALENDAR_INSTRUCTION] : []),
        ...(meetingsEntitled === true ? [MEETING_INSTRUCTION] : []),
        ...(schedulePollsEntitled === true ? [POLL_INSTRUCTION] : []),
      ]),
    }
  );

  mirrorTitleIntoAnnotations(server);

  const ctx = makeMcpPersonalCtx(userId, userLocale);

  registerMethod(server);

  // ── whoami (always available) ─────────────────────────────────────────────
  server.registerTool(
    'whoami',
    {
      title: 'Angemeldete Person',
      description:
        'Zeigt, als wer diese Verbindung angemeldet ist und welche Berechtigungen (Scopes) sie hat. Eignet sich als Verbindungstest.',
      inputSchema: {},
      annotations: READONLY,
    },
    guarded('whoami', async () => {
      const profile = await getProfileService().getProfileById(userId);
      if (!profile) return text('Profil nicht gefunden.', true);
      return text(
        [
          `Angemeldet als: ${profile.display_name ?? profile.email ?? userId}`,
          `Locale: ${profile.locale ?? 'de-DE'}`,
          `Scopes: ${[...scopes].sort().join(', ') || '(keine)'}`,
        ].join('\n')
      );
    })
  );

  // ── search scope: party corpus, examples, polls ───────────────────────────
  if (has('search')) {
    server.registerTool(
      'gruenerator_search',
      {
        title: 'Grüne Programme, Beschlüsse und Notebooks durchsuchen',
        description: `Die Suche des Grünerators: liefert Passagen mit Fundstelle (Seite, Zeichenbereich), keinen fertigen Text — die Antwort schreibst du aus den Treffern. Durchsucht in EINEM Aufruf bis zu ${PASSAGE_TARGETS_MAX} Ziele: Sammlungen der Grünen (DE/AT: Programme, Beschlüsse, Landesverbände, Fraktion, Parlamente)${contentRead ? ' und eigene Notebooks (notebookIds aus notebooks action="list")' : ''}. Jeder Treffer trägt notebookId und sourceId — damit liest notebook_quellen action="read" den Zusammenhang und action="cite" prüft ein Zitat. Einzelne Begriffe treffen besser als ganze Sätze; suche mit 2–4 Varianten. Wichtige Sammlungen: deutschland (Grundsatz-, Wahl- und Regierungsprogramme), bundestagsfraktion, gruene-de, abgeordnetenwatch (Abstimmungen), bundestag-dip (Reden, Drucksachen), oesterreich und gruene-at (AT), Landesverbände unter ihrem Namen (bayern, berlin, …). Alle ${SEARCH_COLLECTIONS.length}: ${SEARCH_COLLECTIONS.join(', ')} (Katalog: gruenerator://sammlungen; Vorgehen und Zitierprotokoll: gruenerator://methode).`,
        inputSchema: {
          query: z.string().min(1).describe('Suchbegriff oder Frage'),
          collection: z
            .enum(SEARCH_COLLECTIONS)
            .default('deutschland')
            .describe('Eine Sammlung. Für mehrere Ziele collections nehmen.'),
          collections: z
            .array(z.enum(SEARCH_COLLECTIONS))
            .min(1)
            .max(PASSAGE_TARGETS_MAX)
            .optional()
            .describe('Mehrere Sammlungen in einem Aufruf; ersetzt collection.'),
          notebookIds: z
            .array(z.string())
            .min(1)
            .max(PASSAGE_TARGETS_MAX)
            .optional()
            .describe(
              'Eigene Notebooks (id aus notebooks action="list"); werden zusammen mit collections durchsucht. Braucht die Berechtigung content:read.'
            ),
          limit: z.number().int().min(1).max(PASSAGE_LIMIT_MAX).default(8),
          perSource: z
            .number()
            .int()
            .min(1)
            .max(PASSAGE_LIMIT_MAX)
            .default(2)
            .describe('Höchstens so viele Passagen aus einer Quelle (Streuung über Dokumente).'),
          detail: z
            .enum(['concise', 'full'])
            .default('concise')
            .describe('concise: Auszug um die Fundstelle. full: zusätzlich die ganze Passage.'),
          filters: z
            .record(z.string(), z.union([z.string(), z.array(z.string())]))
            .optional()
            .describe(
              'Feldfilter, z.B. {"content_type":"praxishilfe"} oder {"themes":"klima","date_from":"2025-01-01"}; gelten für jedes Ziel, eigene Notebooks kennen source_type, document_type, gremium, tag, priority, date_from, date_to. Werte NIE raten — vorher gruenerator_get_filters aufrufen (mit collection oder notebookId).'
            ),
          sortBy: z
            .enum(['relevance', 'date_desc', 'date_asc'])
            .default('relevance')
            .describe(
              'Reihenfolge der gefundenen Passagen. date_desc ordnet die relevantesten nach Datum, neueste zuerst — es holt nicht die neuesten Quellen; für einen Zeitraum filters.date_from/date_to setzen.'
            ),
          searchMode: z
            .enum(['hybrid', 'vector', 'text'])
            .default('hybrid')
            .describe(
              'hybrid kombiniert Bedeutung und Wortlaut und passt fast immer. text sucht rein nach Wortlaut — für wörtliche Zitate, Eigennamen und Paragraphen. vector rein nach Bedeutung.'
            ),
        },
        outputSchema: SEARCH_OUTPUT_SCHEMA,
        annotations: READONLY,
      },
      guarded(
        'gruenerator_search',
        async (args: {
          query: string;
          collection: string;
          collections?: string[] | undefined;
          notebookIds?: string[] | undefined;
          limit: number;
          perSource: number;
          detail: PassageDetail;
          filters?: Record<string, string | string[]> | undefined;
          sortBy: PassageSort;
          searchMode: 'hybrid' | 'vector' | 'text';
        }) => {
          const targets = [...(args.collections ?? [args.collection]), ...(args.notebookIds ?? [])];
          const result = await searchPassages({
            query: args.query,
            targets,
            userId: contentRead ? userId : null,
            allowedCollections: SEARCH_COLLECTIONS,
            mode: args.searchMode,
            limit: args.limit,
            perSource: args.perSource,
            detail: args.detail,
            sortBy: args.sortBy,
            ...(args.filters ? { filters: args.filters } : {}),
          });
          if (result.resultsCount === 0 && result.unavailable.length === result.targets.length) {
            return text(renderPassages(result), true);
          }
          return structured(renderPassages(result), {
            // `collection` bleibt das erste Ziel: Clients vor 12/2026 lesen es.
            collection: result.targets[0] ?? args.collection,
            collections: result.targets,
            query: result.query,
            resultsCount: result.resultsCount,
            results: result.results,
            unavailable: result.unavailable,
          });
        }
      )
    );

    server.registerTool(
      'gruenerator_get_filters',
      {
        title: 'Filterwerte einer Sammlung oder eines Notebooks',
        description: `Nennt die tatsächlich belegten Filterwerte samt Zahl der Quellen — für filters in gruenerator_search. Vor jeder gefilterten Suche aufrufen: die Werte unterscheiden sich je Ziel und lassen sich nicht erraten. Sammlungen haben z. B. Typ, Thema (themes), Person (persons) und Zeitraum${contentRead ? '; eigene Notebooks (notebookId) Herkunft, Dokumenttyp, Gremium, Tag, Priorität und Zeitraum' : ''}.`,
        inputSchema: {
          collection: z.enum(SEARCH_COLLECTIONS).optional(),
          notebookId: z
            .string()
            .optional()
            .describe('Statt collection: ein eigenes Notebook (id aus notebooks action="list").'),
        },
        outputSchema: FILTERS_OUTPUT_SCHEMA,
        annotations: READONLY,
      },
      guarded('gruenerator_get_filters', async ({ collection, notebookId }) => {
        const target = notebookId ?? collection;
        if (!target) return text('collection oder notebookId angeben.', true);
        const config = systemCollectionOf(target);
        if (!config && !contentRead) return text(`Unbekannte Sammlung: ${target}`, true);
        if (config && !SEARCH_COLLECTIONS.includes(config.key)) {
          return text(`Diese Sammlung steht hier nicht zur Verfügung: ${target}`, true);
        }

        let fields: FilterField[];
        if (config) {
          // Same 30-minute cache the Recherche page uses; the aggregation is a
          // fan-out of Qdrant facet queries and far too costly per tool call.
          const merged = await getMergedFilters([config.id]);
          fields = Object.entries(merged.filters).map(([field, entry]) => ({
            field,
            label: entry.label,
            type: entry.type,
            ...(entry.values ? { values: entry.values } : {}),
            ...(entry.min ? { min: entry.min } : {}),
            ...(entry.max ? { max: entry.max } : {}),
          }));
        } else {
          const access = await checkNotebookAccess(target, userId);
          if (!access.exists || !access.canRead) {
            return text('Notebook nicht gefunden oder kein Zugriff.', true);
          }
          fields = notebookFacets(
            await loadNotebookDocs(target, {
              helper: getNotebookHelper(),
              db: getPostgresInstance(),
            })
          );
        }

        if (fields.length === 0) {
          return structured(`"${target}" hat keine Filterfelder.`, { collection: target, fields });
        }
        const blocks = fields.map((f) => {
          if (f.type === 'date_range') {
            return `**${f.field}** (${f.label}, Zeitraum): ${f.min ?? '?'} bis ${f.max ?? '?'}`;
          }
          const values = (f.values ?? [])
            .slice(0, 25)
            .map((v) => `${v.value} (${v.count})`)
            .join(', ');
          return `**${f.field}** (${f.label}): ${values || '— keine Werte'}`;
        });
        return structured(`Filterfelder für "${target}":\n\n${blocks.join('\n')}`, {
          collection: target,
          fields,
        });
      })
    );

    server.registerTool(
      'gruenerator_examples_search',
      {
        title: 'Beispiele durchsuchen',
        description:
          'Findet redaktionelle Vorbilder der Grünen: Social-Media-Posts (type="social") oder Pressemitteilungen (type="pressemitteilung") zu einem Thema.',
        inputSchema: {
          type: z.enum(['social', 'pressemitteilung']).default('social'),
          query: z.string().min(1),
          country: z.enum(['DE', 'AT']).default('DE'),
          platform: z
            .string()
            .optional()
            .describe('Nur bei type="social": z.B. instagram, facebook'),
          limit: z.number().int().min(1).max(12).default(6),
        },
        outputSchema: EXAMPLES_OUTPUT_SCHEMA,
        annotations: READONLY,
      },
      guarded('gruenerator_examples_search', async ({ type, query, country, platform, limit }) => {
        // Both branches carry their own item shape (a social post is not a press
        // release), so `examples` stays open in the schema. What is guaranteed is
        // the envelope — and a `ref` on every item, derived from its permalink.
        const emit = (result: { resultsCount: number; examples: unknown[] }) => {
          const { text: body, isError } = formatToolResult(result);
          if (isError) return text(body, true);
          const examples = result.examples.map((ex) => {
            const item = ex as Record<string, unknown>;
            const url =
              typeof item.url === 'string'
                ? item.url
                : typeof (item.metadata as Record<string, unknown> | undefined)?.url === 'string'
                  ? ((item.metadata as Record<string, unknown>).url as string)
                  : null;
            return { ...item, ref: buildSourceRef({ url, documentId: String(item.id ?? '') }) };
          });
          return structured(body, {
            type,
            query,
            country,
            resultsCount: examples.length,
            examples,
          });
        };

        if (type === 'social') {
          const result = await executeDirectExamplesSearch({
            query,
            country,
            limit,
            ...(platform ? { platform } : {}),
          });
          return emit(result);
        }
        return emit(await executeDirectPressemitteilungExamples({ query, country, limit }));
      })
    );

    server.registerTool(
      'umfragen',
      {
        title: 'Wahlumfragen',
        description:
          'Aktuelle Wahlumfragen: Sonntagsfrage (bundesweit, Bundesländer, Österreich) und themenbezogene Meinungsbilder.',
        inputSchema: {
          topic: z
            .string()
            .default('')
            .describe('Thema für das Meinungsbild; leer für die reine Sonntagsfrage'),
          bundesland: z.string().optional().describe('Bundesland/Region; weglassen für bundesweit'),
        },
        annotations: READONLY,
      },
      guarded('umfragen', async ({ topic, bundesland }) => {
        const result = await lookupUmfragen(topic ?? '', bundesland).catch(() => null);
        return result ? text(result) : text('Keine Umfragedaten verfügbar.', true);
      })
    );

    // Die Brücke rendert ein `results`-Feld als blosse Zeilenliste; Themen,
    // Schlagwörter und X-Trends fielen dabei weg, und ein reiner Themen-Aufruf
    // käme als „Keine Treffer.“ an. Als `meldungen` geht das ganze Ergebnis als
    // JSON hinaus. `sources` ist der Chat-Registerblock, hier immer leer.
    const briefing = makeBriefingLesenTool(ctx);
    registerAiTool(
      server,
      'briefing_lesen',
      {
        ...briefing,
        execute: async (args, options) => {
          const result = (await briefing.execute!(args, options)) as Record<string, unknown>;
          if (!Array.isArray(result.results)) return result;
          const { results, sources: _sources, ...rest } = result;
          return { ...rest, meldungen: results };
        },
      },
      {
        title: 'Briefing: Lage des Tages',
        description:
          'Die Lage des Tages aus dem Nachrichten-Monitor des Grünerators (stündlich aktualisiert), wie auf der Seite /briefing: Themen nach Zahl der Meldungen, Schlagwörter, X-Trends, „Heute wichtig“, Presse über die Grünen und neue Beiträge der Landesverbände (nur Deutschland). Mit land die Landesansicht eines Bundeslands, mit thema oder suche die passenden Meldungen der letzten bis zu 7 Tage, mit landesverband nur dessen Beiträge. Region ohne Angabe: die der Person. Für Umfragewerte gibt es umfragen.',
        readOnly: true,
      }
    );

    // Wie im Chat nur mit DeepL-Schlüssel; schreibt nichts, bucht aber das
    // Übersetzungs-Kontingent der Person (dieselbe Fassade wie die Seite).
    if (getDeepLService()) {
      registerAiTool(server, 'text_uebersetzen', makeTranslateTool({ state: ctx.state }), {
        title: 'Text übersetzen (DeepL)',
        description:
          'Übersetzt einen Text maschinell mit DeepL in eine andere Sprache. Das Grünen-Glossar (feste Begriffe wie Parteinamen) wird automatisch angewendet, wenn es das Sprachpaar abdeckt. Verbraucht das Übersetzungs-Kontingent der Person im Grünerator.',
        readOnly: true,
      });
    }
  }

  // ── content: find_content, documents, boards_tasks, notebooks ─────────────
  //
  // Lesen, Schreiben und Löschen sind je eigene MCP-Werkzeuge über demselben
  // Chat-Werkzeug: das Claude-Verzeichnis lehnt ein Werkzeug ab, das über einen
  // `action`-Parameter beides kann, und die Annotationen (readOnlyHint /
  // destructiveHint) steuern, wann der Client nachfragt. Der alte Name trägt
  // den Leseteil — genau das, was ein Token ohne content:write schon immer sah;
  // die Schreibaktionen stehen unter `<name>_write` bzw. `<name>_delete`.
  if (contentRead) {
    registerAiTool(server, 'find_content', makeFindContentTool(ctx), {
      title: 'Eigene Inhalte finden',
      description: `Durchsucht die EIGENEN Inhalte der angemeldeten Person (Dokumente, Boards, Tabellen, Präsentationen sowie Reels/untertitelte Videos, diese auch nach dem gesprochenen Untertitel) oder listet die zuletzt bearbeiteten. Jeder Treffer trägt id, Art (kind), Link und das Datum der letzten Änderung ("geaendert"). Den Inhalt eines Treffers liest read_artifact; Notebooks und frühere Chats durchsucht dieses Werkzeug nicht.`,
      readOnly: true,
    });
    registerArtifactTools(server, { userId });

    const documentsTool = makeDocumentsTool(ctx);
    registerAiTool(server, 'documents', documentsTool, {
      title: 'Eigene Dokumente auflisten',
      description: `Die EIGENEN Dokumente, Tabellen und Präsentationen auflisten (list) oder Titel, Art und Link eines Dokuments per id holen (get). Boards liegen in boards_tasks.`,
      actions: ['list', 'get'],
      readOnly: true,
    });
    if (contentWrite) {
      registerAiTool(server, 'documents_write', documentsTool, {
        title: 'Dokument umbenennen oder teilen',
        description: `Ein eigenes Dokument, eine Tabelle oder Präsentation umbenennen (rename) oder mit einem Projekt teilen (share_to_group). share_to_group arbeitet zweistufig: ohne confirm=true kommt nur eine Rückfrage zurück. Die id stammt aus documents action="list".`,
        actions: ['rename', 'share_to_group'],
        overrides: { share_to_group: (args) => shareDocToGroupMcp(userId, args) },
      });
      registerAiTool(server, 'documents_delete', documentsTool, {
        title: 'Dokument löschen',
        description: `Ein eigenes Dokument, eine Tabelle oder Präsentation in den Papierkorb legen (delete; dort 30 Tage wiederherstellbar). Zweistufig: ohne confirm=true kommt nur eine Rückfrage zurück. Die id stammt aus documents action="list".`,
        actions: ['delete'],
      });
    }

    const boardsTool = makeBoardsTasksTool(ctx);
    registerAiTool(server, 'boards_tasks', boardsTool, {
      title: 'Boards und Aufgaben lesen',
      description: `Die EIGENEN Boards (Kanban) und Whiteboards lesen: Boards auflisten (list_boards, Art „Board“ oder „Whiteboard“), Karten eines Boards lesen (get_cards; bei einem Whiteboard dessen Texte), eine Karte ganz lesen (get_card: Beschreibung, Labels, Checklisten mit Punkt-Ids, verknüpfte Dokumente), offene Aufgaben boardübergreifend (my_tasks), Kommentare einer Karte (list_comments).`,
      actions: ['list_boards', 'get_cards', 'get_card', 'my_tasks', 'list_comments'],
      readOnly: true,
    });
    if (contentWrite) {
      registerAiTool(server, 'boards_tasks_write', boardsTool, {
        title: 'Board-Karten bearbeiten',
        description: `Karten auf den EIGENEN Boards (Kanban) bearbeiten: Karte hinzufügen (add_card), bearbeiten (edit_card), verschieben (move_card), Fälligkeit setzen (set_due), zuweisen (assign). Spalten verwalten: anlegen (add_column mit columns), umbenennen/umfärben (update_column), verschieben (move_column mit position, 0 = ganz links), Erledigt-Spalte festlegen (set_done_column mit column; column "keine" = keine Erledigt-Spalte). Karten archivieren (archive_card) und wiederherstellen (restore_card). Labels setzen (set_labels), Checklisten-Punkte anlegen (add_checklist_item) und abhaken (set_checklist_item mit itemId aus get_card), Dokumente verknüpfen oder lösen (link_document/unlink_document mit documentId aus documents). Felder anlegen (add_field mit name, fieldType, bei Auswahlfeldern options) und Ansichten anlegen (add_view mit layout, optional name). Haftnotizen auf ein Whiteboard setzen (add_note mit notes, optional noteColor; ein nie geöffnetes Whiteboard muss erst einmal im Browser geöffnet werden). Das Board umbenennen (rename_board mit title) und mit einem Projekt teilen (share_board mit groupName und permission, zweistufig mit confirm=true). Kommentieren (comment_card mit text, optional mentions und parentId) nur zweistufig mit confirm=true, weil Erwähnte benachrichtigt werden. Löschen (Spalte, Karte, Board) liegt in boards_delete. boardId und cardId stammen aus boards_tasks; get_cards nennt die Spalten.`,
        actions: [
          'add_card',
          'edit_card',
          'move_card',
          'set_due',
          'assign',
          'add_column',
          'update_column',
          'move_column',
          'set_done_column',
          'archive_card',
          'restore_card',
          'set_labels',
          'add_checklist_item',
          'set_checklist_item',
          'link_document',
          'unlink_document',
          'comment_card',
          'add_field',
          'add_view',
          'add_note',
          'rename_board',
          'share_board',
        ],
        overrides: {
          add_card: (args) => addCardDirect(userId, args),
          share_board: (args) => shareBoardToGroupMcp(userId, args),
        },
      });
      registerAiTool(server, 'boards_delete', boardsTool, {
        title: 'Board, Spalte oder Karte löschen',
        description: `Löschen auf den EIGENEN Boards, immer zweistufig: ohne confirm=true kommt nur eine Rückfrage zurück, erst nach Zustimmung der Person mit confirm=true erneut aufrufen. Eine Spalte löschen (delete_column; liegen Karten darin, braucht es moveCardsTo), eine Karte endgültig löschen (delete_card; Archivieren mit archive_card in boards_tasks_write ist die umkehrbare Alternative), ein ganzes Board in den Papierkorb legen (delete_board; dort 30 Tage wiederherstellbar, nur für die erstellende Person). boardId, cardId und Spaltennamen stammen aus boards_tasks.`,
        actions: ['delete_column', 'delete_card', 'delete_board'],
      });
    }

    const notebooksTool = makeNotebooksTool(ctx);
    registerAiTool(server, 'notebooks', notebooksTool, {
      title: 'Notebooks lesen und befragen',
      description: `Die Notebooks der Person (Wissenssammlungen) auflisten (list — die id steht im ref; scope="mine" die eigenen, scope="system" die vom Grünerator gepflegten Wissenssammlungen, scope="basis" die öffentlich geteilten anderer), Details mit Dokumenten, Wolke-Ordnern und Freigaben ansehen (get) einen Überblick ohne KI holen (overview mit id: Umfang, Zeitraum, Themen, Personen, häufige Begriffe, Filterwerte und neueste Quellen — vor einer gezielten Suche) oder inhaltlich befragen (search mit id + query). search liefert Passagen mit Fundstelle wie gruenerator_search (dort auch mehrere Notebooks und Sammlungen in einem Aufruf). Nur mit answer=true schreibt der Grünerator selbst eine belegte Antwort mit [n]-Markern — das ist eine Zusammenfassung aus zweiter Hand; nimm sie nur, wenn die Person genau die will.`,
      actions: ['list', 'get', 'overview', 'search'],
      extraShape: {
        answer: z
          .boolean()
          .default(false)
          .describe(
            'Nur bei search: true = fertige Antwort des Grünerators statt Passagen (nur eigene Notebooks).'
          ),
      },
      overrides: {
        overview: async (args) => {
          const id = typeof args.id === 'string' ? args.id : '';
          if (!id) return { error: 'overview braucht id (aus list).' };
          const config = systemCollectionOf(id);
          if (config) {
            if (!SEARCH_COLLECTIONS.includes(config.key)) {
              return { error: 'Diese Sammlung steht hier nicht zur Verfügung.' };
            }
            return await systemOverviewText(config);
          }
          const access = await checkNotebookAccess(id, userId);
          if (!access.exists || !access.canRead) {
            return { error: 'Notebook nicht gefunden oder kein Zugriff.' };
          }
          const helper = getNotebookHelper();
          const notebook = await helper.getNotebookCollection(id);
          return await loadOwnOverview(id, notebook?.name ?? 'Notebook', {
            helper,
            db: getPostgresInstance(),
          });
        },
        search: async (args) => {
          const id = typeof args.id === 'string' ? args.id : '';
          const query = typeof args.query === 'string' ? args.query : '';
          if (!id || !query.trim()) return { error: 'search braucht id (aus list) und query.' };
          if (args.answer === true && !systemCollectionOf(id)) {
            const outcome = await runNotebookSearch({ collectionId: id, query, userId });
            if (!outcome.ok) return { error: outcome.error };
            return renderNotebookAnswer(outcome.result, outcome.notebookName);
          }
          const limit = typeof args.limit === 'number' ? args.limit : 8;
          const result = await searchPassages({
            query,
            targets: [id],
            userId,
            allowedCollections: SEARCH_COLLECTIONS,
            limit: Math.min(limit, PASSAGE_LIMIT_MAX),
            perSource: 3,
          });
          if (result.resultsCount === 0 && result.unavailable.length > 0) {
            return { error: result.unavailable[0]!.reason };
          }
          return renderPassages(result);
        },
      },
      readOnly: true,
    });
    if (contentWrite) {
      // Die Karten des Chats als zweistufiges confirm-Protokoll.
      registerAiTool(server, 'notebooks_write', notebooksTool, {
        title: 'Notebook anlegen oder ändern',
        description: `Notebooks der Person anlegen und ändern: anlegen (create; mit wolkeFolder {connectionId, path} wird der Ordner importiert — nur Wolke-Verbindungen, die die Person für MCP freigegeben hat, connectionId aus wolke_dateien action="list_connections"), Wolke-Ordner anhängen (add_wolke_folder), Dokumente hinzufügen (add_documents), umbenennen (rename), Beschreibung, Anweisung und Labels ändern (update), Sichtbarkeit ändern (set_visibility), mit einem Projekt teilen (share_to_group). create mit wolkeFolder, add_wolke_folder, set_visibility und share_to_group arbeiten zweistufig: ohne confirm=true kommt nur eine Rückfrage zurück. Die id stammt aus notebooks action="list".`,
        actions: [
          'create',
          'add_wolke_folder',
          'add_documents',
          'rename',
          'update',
          'set_visibility',
          'share_to_group',
        ],
        overrides: {
          create: (args) => createNotebookMcp(userId, args),
          add_wolke_folder: (args) => addWolkeFolderMcp(userId, args),
          set_visibility: (args) => setNotebookVisibilityMcp(userId, args),
          share_to_group: (args) => shareNotebookMcp(userId, args),
        },
        // create mit wolkeFolder und add_wolke_folder lesen aus der Nextcloud der Person.
        openWorld: true,
      });
      registerAiTool(server, 'notebooks_delete', notebooksTool, {
        title: 'Notebook löschen',
        description: `Ein eigenes Notebook löschen (delete). Zweistufig: ohne confirm=true kommt nur eine Rückfrage zurück. Die id stammt aus notebooks action="list".`,
        actions: ['delete'],
      });
    }

    // Die Schreibaktionen sind direkt (privat, umkehrbar) — keine Karten, also
    // auch keine Overrides fürs confirm-Protokoll.
    const sourcesTool = makeNotebookSourcesTool(ctx);
    registerAiTool(server, 'notebook_quellen', sourcesTool, {
      title: 'Quellen eines Notebooks lesen',
      description: `Die Quellen EINES Notebooks (notebookId aus notebooks action="list"; für ein System-Notebook der Sammlungsschlüssel aus scope="system", z. B. deutschland — dort ist die sourceId die URL der Quelle, und es lässt sich nur lesen): auflisten (list, sortier- und filterbar — die sourceId steht im ref), gliedern (outline), lesen (read — ab Zeichen mit abschnitt.von, eine seite, eine section aus outline oder ein chunks-Bereich) und Passagen finden (find mit query, optional nur in einer sourceId). find liefert Rohpassagen mit Seite und Zeichenbereich, keine fertige Antwort. Außerdem: wörtliche Vorkommen zählen (grep mit phrase), Umfang und Lemmata zählen (stats), Quellen ordnen (rank mit by), ein Zitat prüfen oder Belege für eine Behauptung finden (cite mit zitat oder claim). exhaustive=false heißt: nicht alle Quellen gelesen — Zahlen sind dann Untergrenzen.`,
      actions: [...READ_ACTIONS],
      overrides: {
        find: async (args) => {
          const notebookId = typeof args.notebookId === 'string' ? args.notebookId : '';
          const config = notebookId ? systemCollectionOf(notebookId) : null;
          // Eine Remote-Sammlung (bundestag-dip) kennt nur die Suche — die läuft
          // dort über denselben Kern wie gruenerator_search.
          if (config && isRemoteCollection(config) && !args.sourceId) {
            const result = await searchPassages({
              query: typeof args.query === 'string' ? args.query : '',
              targets: [notebookId],
              userId,
              allowedCollections: SEARCH_COLLECTIONS,
              ...(typeof args.limit === 'number' ? { limit: args.limit } : {}),
              perSource: 3,
            });
            if (result.resultsCount === 0 && result.unavailable.length > 0) {
              return { error: result.unavailable[0]!.reason };
            }
            return renderPassages(result);
          }
          const raw = (await sourcesTool.execute!(args, {
            toolCallId: 'mcp-notebook_quellen',
            messages: [],
            context: undefined,
          })) as Record<string, unknown>;
          // `sources` ist der Registerblock des Chats — im MCP leer und irreführend.
          const { sources: _sources, ...rest } = raw;
          return rest;
        },
      },
      readOnly: true,
    });
    if (contentWrite) {
      registerAiTool(server, 'notebook_quellen_write', sourcesTool, {
        title: 'Quellen eines Notebooks verwalten',
        description: `Die Quellen EINES eigenen Notebooks verwalten, direkt ohne Rückfrage: entfernen (remove — bleiben in der Bibliothek), verschieben oder kopieren (move/copy mit targetNotebookId), eigene Uploads umbenennen (rename) oder verschlagworten (tag mit add/remove), eine Notiz anlegen (add_note mit title + text) und EINE Webseite importieren (add_url — eine Seite, keine Website; erzeugt Einbettungen). notebookId und sourceId stammen aus notebook_quellen.`,
        actions: [...WRITE_ACTIONS],
        // add_url ruft eine fremde Webseite ab.
        openWorld: true,
      });
    }
  }

  // ── recurring_tasks (content-Scope: die Aufgabe erzeugt Inhalte im Konto) ──
  if (contentRead) {
    const recurringTool = makeRecurringTasksTool(ctx);
    registerAiTool(server, 'recurring_tasks', recurringTool, {
      title: 'Wiederkehrende Aufgaben lesen',
      description: `Die wiederkehrenden Aufgaben der Person (ein Grünerator-Agent läuft von selbst im Takt) auflisten (list — die taskId steht im ref) oder Details samt letzten Läufen ansehen (get mit taskId).`,
      actions: ['list', 'get'],
      readOnly: true,
    });
    if (contentWrite) {
      registerAiTool(server, 'recurring_tasks_write', recurringTool, {
        title: 'Wiederkehrende Aufgabe einrichten oder ändern',
        description: `Wiederkehrende Aufgaben der Person einrichten und steuern: einrichten (create mit title, instruction, recurrence {frequency, hour, minute, byweekday?, bymonthday?}; optional delivery, continueThread (jeder Lauf schreibt im selben Chat weiter), agentIdentifier, emailNotify, timezone), ändern (update), pausieren (pause), fortsetzen (resume), einmal sofort laufen lassen (run_now). create arbeitet zweistufig: ohne confirm=true kommt nur eine Rückfrage zurück. Die taskId stammt aus recurring_tasks action="list" (Feld ref).`,
        actions: ['create', 'update', 'pause', 'resume', 'run_now'],
        overrides: { create: (args) => createRecurringTaskMcp(userId, args) },
      });
      registerAiTool(server, 'recurring_tasks_delete', recurringTool, {
        title: 'Wiederkehrende Aufgabe löschen',
        description: `Eine wiederkehrende Aufgabe der Person löschen (delete). Zweistufig: ohne confirm=true kommt nur eine Rückfrage zurück. Die taskId stammt aus recurring_tasks action="list" (Feld ref).`,
        actions: ['delete'],
      });
    }
  }

  // ── user_agents (content-Scope: der Agent ist Inhalt des Kontos) ──────────
  if (contentRead) {
    const agentsTool = makeUserAgentsTool(ctx);
    registerAiTool(server, 'user_agents', agentsTool, {
      title: 'Eigene Agents lesen',
      description: `Die eigenen und die aus Projekten geteilten Grünerator-Agents der Person auflisten (list — der identifier steht im ref, geteilte Agents sind markiert) oder Details mit Rolle, Werkzeugen, Rezepten, Notebooks und Sichtbarkeit ansehen (get). System-Grüneratoren (gruenerator-…) sind hier nicht erreichbar.`,
      actions: ['list', 'get'],
      readOnly: true,
    });
    if (contentWrite) {
      registerAiTool(server, 'user_agents_write', agentsTool, {
        title: 'Eigenen Agent ändern oder teilen',
        description: `Einen eigenen Grünerator-Agent ändern (update) oder mit einem Projekt teilen (share_to_group mit groupName). Neue Agents lassen sich nicht mehr anlegen (create nennt den Grund) — dafür gibt es Rezepte (recipes_write). share_to_group arbeitet zweistufig: ohne confirm=true kommt nur eine Rückfrage zurück. Der identifier stammt aus user_agents action="list".`,
        actions: ['create', 'update', 'share_to_group'],
        overrides: {
          create: () => createUserAgentMcp(),
          share_to_group: (args) => shareUserAgentMcp(userId, args),
        },
      });
      registerAiTool(server, 'user_agents_delete', agentsTool, {
        title: 'Eigenen Agent löschen',
        description: `Einen eigenen Grünerator-Agent löschen (delete). Zweistufig: ohne confirm=true kommt nur eine Rückfrage zurück. Der identifier stammt aus user_agents action="list".`,
        actions: ['delete'],
      });
    }
  }

  // ── recipes (content-Scope: die Textform ist Inhalt des Kontos) ───────────
  // Keine Overrides nötig: create, update und add_examples laufen direkt, delete
  // fragt selbst über confirm=true. Die Rümpfe der Systemrezepte gibt das
  // Werkzeug auch hier nicht heraus (parteiinterne Grenze).
  if (contentRead) {
    const recipesTool = makeRecipesTool(ctx);
    registerAiTool(server, 'recipes', recipesTool, {
      title: 'Rezepte lesen',
      description: `Die Rezepte und eigenen Textformen der Person („Texte anlernen") auflisten (list — die mention steht im ref) oder Details ansehen (get — bei eigenen Textformen mit Beispielen, Stilblock, Beschreibung, Icon und Sichtbarkeit, bei mitgelieferten Rezepten nur Titel und Beschreibung). Ein Rezept anwenden kann nur der Grünerator-Chat, nicht dieses Werkzeug.`,
      actions: ['list', 'get'],
      readOnly: true,
    });
    if (contentWrite) {
      registerAiTool(server, 'recipes_write', recipesTool, {
        title: 'Rezept anlegen oder ändern',
        description: `Rezepte und eigene Textformen der Person anlegen und ändern: ein neues Rezept aus einer Beschreibung anlegen (create mit brief; optional title, mention, description, iconKey) oder aus Beispieltexten eine eigene Textform anlernen (create mit title, examples; optional mention, textType, description, iconKey — die Mention eines mitgelieferten Rezepts ersetzt dessen Stilvorgaben), Titel, Beschreibung, Icon oder Anweisungen ändern (update mit mention), Beispiele ergänzen (add_examples). Freigeben an Projekte und Veröffentlichen im Marktplatz laufen über die Grünerator-Einstellungen, nicht über dieses Werkzeug.`,
        actions: ['create', 'update', 'add_examples'],
      });
      registerAiTool(server, 'recipes_delete', recipesTool, {
        title: 'Rezept löschen',
        description: `Ein eigenes Rezept oder eine eigene Textform löschen (delete mit mention). Zweistufig: ohne confirm=true kommt nur eine Rückfrage zurück. Die mention stammt aus recipes action="list".`,
        actions: ['delete'],
      });
    }
  }

  // ── content:write: generation fat tools ───────────────────────────────────
  if (contentWrite) {
    // Project fields only with groups:read. Typed as the full shape: with `{}` as the
    // other branch, SDK v2 infers the optional fields as `unknown` and rejects the
    // typed handlers. Absent keys arrive as undefined, which the handlers expect.
    const projectShape: typeof projectContextInputShape = has('groups:read')
      ? projectContextInputShape
      : ({} as typeof projectContextInputShape);
    registerSharepicApp(server, { userId, userLocale });
    registerEditArtifactTool(server, { userId });

    server.registerTool(
      'create_document',
      {
        title: 'Dokument/Tabelle/Präsentation erstellen',
        description: `Erstellt ein neues Textdokument (kind="document"), eine Tabelle (kind="sheet") oder eine Präsentation (kind="presentation") im Grünerator-Konto der Person. Übergib in "prompt" einen konkreten Auftrag mit allen Inhalten/Fakten, die vorkommen sollen.${has('groups:read') ? ' Mit groupId oder groupName entsteht es direkt im Projekt und ist dort für alle Mitglieder bearbeitbar.' : ''}`,
        inputSchema: {
          kind: z.enum(['document', 'sheet', 'presentation']),
          prompt: z.string().min(1).describe('Konkreter Auftrag: Thema plus gewünschte Inhalte'),
          ...projectShape,
        },
        annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
      },
      guarded(
        'create_document',
        async ({
          kind,
          prompt,
          groupId,
          groupName,
        }: {
          kind: 'document' | 'sheet' | 'presentation';
          prompt: string;
          // The SDK hands absent optional args as undefined (exactOptionalPropertyTypes).
          groupId?: string | undefined;
          groupName?: string | undefined;
        }) => {
          const target = has('groups:read')
            ? await prepareProjectCreate(userId, groupId, groupName)
            : null;
          if (target && 'error' in target) return text(target.error, true);
          const created = await runDocGeneration({
            kind,
            userContent: prompt,
            req,
            userId,
          });
          if (!created) return text('Erstellung fehlgeschlagen.', true);
          const link = absolutizeUrl(created.url);
          if (!target) return text(`${created.title} wurde erstellt: ${link}`);
          const shared = await shareCreatedIntoProject(userId, target.group.id, created.documentId);
          return text(
            shared
              ? `${created.title} wurde im Projekt „${target.group.name}" erstellt: ${link}`
              : `${created.title} wurde erstellt, konnte aber nicht ins Projekt gelegt werden und bleibt privat: ${link}`
          );
        }
      )
    );

    server.registerTool(
      'create_board',
      {
        title: 'Kanban-Board erstellen',
        description: `Erstellt ein neues Kanban-Board (Aufgabenboard) im Grünerator-Konto der Person. Übergib in "prompt" einen konkreten Auftrag (Thema, Aufgaben, Spalten).${has('groups:read') ? ' Mit groupId oder groupName entsteht es direkt im Projekt und ist dort für alle Mitglieder bearbeitbar.' : ''}`,
        inputSchema: {
          prompt: z.string().min(1).describe('Konkreter Auftrag: Thema plus Aufgaben/Spalten'),
          ...projectShape,
        },
        annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
      },
      guarded(
        'create_board',
        async ({
          prompt,
          groupId,
          groupName,
        }: {
          prompt: string;
          // The SDK hands absent optional args as undefined (exactOptionalPropertyTypes).
          groupId?: string | undefined;
          groupName?: string | undefined;
        }) => {
          const target = has('groups:read')
            ? await prepareProjectCreate(userId, groupId, groupName)
            : null;
          if (target && 'error' in target) return text(target.error, true);
          const created = await runBoardGeneration({
            userContent: prompt,
            req,
            userId,
          });
          if (!created) return text('Board-Erstellung fehlgeschlagen.', true);
          const link = absolutizeUrl(`/boards/${created.boardId}`);
          if (!target) return text(`Board „${created.title}" wurde erstellt: ${link}`);
          const shared = await shareCreatedIntoProject(userId, target.group.id, created.boardId);
          return text(
            shared
              ? `Board „${created.title}" wurde im Projekt „${target.group.name}" erstellt: ${link}`
              : `Board „${created.title}" wurde erstellt, konnte aber nicht ins Projekt gelegt werden und bleibt privat: ${link}`
          );
        }
      )
    );
  }

  // ── groups ────────────────────────────────────────────────────────────────
  // Wie bei den Inhalten: `groups` liest, `groups_write` schreibt (siehe oben).
  if (has('groups:read')) {
    const groupsWrite = has('groups:write');
    const addText = contentWrite;
    const groupsTool = makeGroupsTool(ctx);
    registerAiTool(server, 'groups', groupsTool, {
      title: 'Projekte lesen',
      description: `Die Projekte der Person auflisten (list — die id steht im ref), per Name finden (find), Details ansehen (get) oder die geteilten Inhalte mit Links auflisten (content). In den Dateien und Docs eines Projekts gezielt suchen (search mit query und groupId oder groupName). Den Feed lesen (feed — jüngste Beiträge und Freigaben mit Kommentarzahl und shareId; mit shareId die Kommentare dazu) und die offenen Karten des Aufgaben-Boards ansehen (aufgaben). Was ein Projekt an Anweisungen, Notebooks, Rezepten und Dateien mitbringt, liefert projekt_kontext.`,
      actions: ['list', 'find', 'get', 'content', 'search', 'feed', 'aufgaben'],
      extraShape: { shareId: projectFeedShape.shareId },
      overrides: {
        search: (args) => searchGroupMcp(userId, args),
        feed: (args) => feedMcp(userId, args),
        aufgaben: (args) => aufgabenMcp(userId, args),
      },
      readOnly: true,
    });

    if (groupsWrite || addText) {
      const actions: [string, ...string[]] = groupsWrite
        ? ['create', 'join', 'update', 'set_visibility', 'post', 'comment', 'aufgabe_setzen']
        : ['add_text'];
      if (groupsWrite && addText) actions.push('add_text');
      const overrides: Record<string, (args: Record<string, unknown>) => Promise<unknown>> = {};
      if (groupsWrite) {
        overrides.create = (args) => createGroupDirect(userId, args);
        overrides.join = (args) => joinGroupDirect(userId, args);
        overrides.set_visibility = (args) => setGroupVisibilityMcp(userId, args);
        overrides.post = (args) => postMcp(userId, args);
        overrides.comment = (args) => commentMcp(userId, args);
        overrides.aufgabe_setzen = (args) => aufgabeSetzenMcp(userId, args);
      }
      if (addText) overrides.add_text = (args) => addGroupTextMcp(userId, args);
      const writeNote =
        'In den Projekten der Person schreiben: neues Projekt anlegen (create), per Einladungstoken beitreten (join), Name/Beschreibung ändern (update, nur Admins), öffentlich listen oder privat stellen (set_visibility mit isPublic, nur Admins). Austausch im Projekt: post (Textbeitrag, body), comment (Beitrag oder Freigabe kommentieren, shareId + body, optional parentId), aufgabe_setzen (neue Karte, title, optional description/dueDate; Erledigen ist hier nicht möglich). Die Rechte des Projekts gelten wie im Web (im Projekt „Grünerator" schreiben nur Instanz-Admins Beiträge). Mitglieder verwalten ist hier nicht möglich.';
      const addTextNote =
        'Einen Text als Datei ins Projekt legen (add_text mit title, text und groupId oder groupName).';
      const confirmActions = [
        ...(groupsWrite ? ['join', 'set_visibility', 'post', 'comment', 'aufgabe_setzen'] : []),
        ...(addText ? ['add_text'] : []),
      ];
      registerAiTool(server, 'groups_write', groupsTool, {
        title: groupsWrite ? 'In Projekten schreiben' : 'Text ins Projekt legen',
        description: [
          groupsWrite ? writeNote : null,
          addText ? addTextNote : null,
          `${confirmActions.join(', ')} arbeiten zweistufig: ohne confirm=true kommt nur eine Rückfrage zurück. groupId und shareId stammen aus groups.`,
        ]
          .filter(Boolean)
          .join(' '),
        actions,
        extraShape: {
          ...(groupsWrite ? projectFeedShape : {}),
          confirm: z
            .boolean()
            .default(false)
            .describe(
              `Nur bei ${confirmActions.join(', ')}: erst true setzen, nachdem die Person zugestimmt hat.`
            ),
        },
        overrides,
        // add_text legt nur an; mit groups:write kommen update und set_visibility
        // dazu, die Bestehendes ändern.
        destructive: groupsWrite,
        // set_visibility listet ein Projekt öffentlich, Beiträge sehen andere Personen.
        openWorld: groupsWrite,
      });
    }
  }

  if (contentRead || contentWrite) {
    registerNuudelTools(server, { userId, userLocale, read: contentRead, write: contentWrite });
    registerReisekostenTools(server, {
      userId,
      userLocale,
      read: contentRead,
      write: contentWrite,
    });
    if (contentRead) registerWolkeTools(server, { userId, userLocale, write: contentWrite });
    if (schedulePollsEntitled === true) {
      registerSchedulePollTools(server, {
        userId,
        userLocale,
        read: contentRead,
        write: contentWrite,
        share: has('groups:write'),
      });
    }
    if (calendarEntitled === true || meetingsEntitled === true) {
      registerMeetingTools(server, {
        userId,
        userLocale,
        calendar: calendarEntitled === true,
        meetings: meetingsEntitled === true,
        read: contentRead,
        write: contentWrite,
        share: has('groups:write'),
      });
    }
    if (sitesEntitled === true) {
      registerSiteTools(server, {
        userId,
        userLocale,
        read: contentRead,
        write: contentWrite,
        chatbots: chatbotsEntitled === true,
      });
    }
  }
  if (has('groups:read')) registerProjectContextTool(server, userId);
  registerAntragsgruenTools(server, { userId, userLocale, scopes });

  // ── Landesverbände (eigene Achse, kein OAuth-Scope) ───────────────────────
  if (apiKey && hasLandesverbandAccess(apiKey.landesverbaende)) {
    registerLandesverbandTools(server, {
      userId,
      landesverbaende: apiKey.landesverbaende,
    });
  }

  // ── media ─────────────────────────────────────────────────────────────────
  if (has('media:read')) {
    const mediaWrite = has('media:write');
    const mediaTool = makeMediaTool(ctx);
    registerAiTool(server, 'media', mediaTool, {
      title: 'Eigene Medien lesen',
      description: `Die EIGENEN Medien der Person lesen: Reels (untertitelte Videos), Sharepics und KI-Bilder auflisten (list, optional type="reel"|"sharepic"|"ki"), Reels nach Titel und gesprochenem Untertitel durchsuchen (search mit query) und das volle Transkript eines Reels holen (transcript mit ref="reel:<id>"). Erstellt und bearbeitet nichts.`,
      actions: ['list', 'search', 'transcript'],
      readOnly: true,
    });
    if (mediaWrite) {
      registerAiTool(server, 'media_delete', mediaTool, {
        title: 'Eigenes Medium löschen',
        description: `Ein eigenes Reel, Sharepic oder KI-Bild löschen (delete mit ref aus media action="list"). Zweistufig: ohne confirm=true kommt nur eine Rückfrage zurück.`,
        actions: ['delete'],
      });
    }
  }

  return server;
}
