import { vi } from 'vitest';

import { type UserMemoryRow } from '../../../../database/schema/index.js';
import { type RedisIncrByClient } from '../../../../services/counters/types.js';
import { TreeBudget } from '../../../../services/trees/treeBudget.js';

/**
 * Module-shaped factories for the `vi.mock` blocks. The `vi.mock` CALLS stay
 * literal in each test file — whether a `vi.mock` registered from an imported
 * module reliably applies to the importing file's graph is not something to
 * bet a suite on, and the literal form is the repo's idiom
 * (searchImageProxy.vitest.ts, responseStreamingService.vitest.ts).
 *
 * Each factory returns the FULL module shape. `vi.mock` with a factory replaces
 * a module wholesale, so an unlisted export is `undefined` at its call site —
 * which the router's outer catch turns into a generic SSE error rather than a
 * named failure.
 */

/**
 * Backstop, never satisfied on a green path. A real connection attempt would
 * cost `connectionTimeoutMillis` (10 s) per call; this turns a forgotten mock
 * into an instant, readable failure naming the SQL.
 */
export function postgresMock(): Record<string, unknown> {
  return {
    getPostgresInstance: () => ({
      query: (sql: string) => {
        throw new Error(`unexpected Postgres query: ${String(sql).slice(0, 300)}`);
      },
    }),
  };
}

/**
 * Every requested document counts as the test user's own. The routing suites
 * send bare fixture ids (`doc-1`) that are no `documents` row; their subject is
 * what a turn does WITH a document, not whether it may read it — that is
 * `documentScope.vitest.ts`, which runs the real check.
 */
export function ownedDocumentScopeMock(): Record<string, unknown> {
  return {
    authorizeDocumentScope: (_userId: string, ids: readonly string[]) =>
      Promise.resolve({ documentIds: [...new Set(ids)], documentNotebookIds: {} }),
  };
}

/**
 * Das Bäume-Kontingent — der echte `TreeBudget`, aber mit unbegrenzter
 * Zuteilung, sodass er Redis nie anfasst. Ohne Doppelgänger hängt das Ergebnis
 * an der Maschine: ohne `REDIS_URL` wählt der Client `localhost:6379`, und
 * nur wo dort zufällig etwas lauscht, bucht `@deepresearch` durch. In der CI
 * scheitert die Buchung fail-closed, und die Karte zeichnet eine Warnung
 * `deep_research_quota_spent` auf, die bloß den fehlenden Redis wiedergibt.
 */
export function treeBudgetMock(original: Record<string, unknown>): Record<string, unknown> {
  const redis: RedisIncrByClient = {
    get: unexpectedRedis,
    incr: unexpectedRedis,
    incrBy: unexpectedRedis,
    expire: unexpectedRedis,
    del: unexpectedRedis,
  };
  const budget = new TreeBudget(redis, {
    allowanceFor: () => Promise.resolve({ unlimited: true }),
  });
  return { ...original, getTreeBudget: () => budget };
}

function unexpectedRedis(): never {
  throw new Error('unexpected Redis call from the tree budget');
}

/**
 * Die gelernte Textform („Texte anlernen") — DB-gestützt und erst erreichbar,
 * seit eine Erwähnung ein Rezept setzen kann (`@pressemitteilungen`, Phase L).
 * `null` ist der Normalfall: die Person hat für diese Textform nichts angelernt,
 * und `buildSystemMessage` nimmt dann den Standard-Rezepttext.
 *
 * Ohne diesen Doppelgänger schlägt der Postgres-Backstop oben zu, und zwar erst
 * in `respondNode` — der Turn bricht dann mit einem generischen SSE-Fehler ab,
 * lange nachdem die Entscheidung gefallen ist, um die es im Szenario geht.
 */
export function textFormMock(original: Record<string, unknown>): Record<string, unknown> {
  return {
    ...original,
    getTextFormForInjection: () => Promise.resolve(null),
  };
}

export interface ThreadAccessControl {
  allow: boolean;
}
export const threadAccess: ThreadAccessControl = { allow: true };

export function threadAccessMock(): Record<string, unknown> {
  return {
    canAccessThread: () => Promise.resolve(threadAccess.allow),
    canWriteThread: () => Promise.resolve(threadAccess.allow),
    getThreadAccessLevel: () => Promise.resolve(threadAccess.allow ? 'owner' : 'none'),
  };
}

/**
 * Mocked rather than `contextPruningService`, so that `pruneMessages` — pure,
 * and itself a test subject — stays real. Only the DB-backed compaction reads
 * are replaced.
 */
export function compactionMock(original: Record<string, unknown>): Record<string, unknown> {
  return {
    ...original,
    getCompactionState: () => Promise.resolve({ summary: null }),
    saveCompactionState: vi.fn(() => Promise.resolve()),
    getMessageCount: () => Promise.resolve(2),
    getThreadMessages: () => Promise.resolve([]),
    generateCompactionSummary: vi.fn(() => Promise.resolve(null)),
  };
}

/**
 * Was ein Thread aus früheren Zügen an Anhängen gespeichert hat, und die Bytes
 * seiner Fotos (`file_data`). Leer ist der Normalfall eines frischen Threads;
 * gesetzt prüft ein Szenario den Folgezug auf ein Foto (#5879).
 */
interface AttachmentControl {
  threadAttachments: unknown[];
  imageData: Map<string, { name: string; mimeType: string; data: string }>;
}
export const attachmentControl: AttachmentControl = { threadAttachments: [], imageData: new Map() };

export function attachmentPersistenceMock(
  original: Record<string, unknown>
): Record<string, unknown> {
  return {
    ...original,
    getThreadAttachments: () => Promise.resolve(attachmentControl.threadAttachments),
    getThreadImageData: (_threadId: string, _userId: string, attachmentId: string) =>
      Promise.resolve(attachmentControl.imageData.get(attachmentId) ?? null),
    getThreadAttachmentDocumentIds: () => Promise.resolve([]),
    getThreadTabularFiles: () => Promise.resolve([]),
    getThreadPdfFiles: () => Promise.resolve([]),
    saveThreadAttachment: vi.fn(() => Promise.resolve('attachment-1')),
    getAttachmentText: () => Promise.resolve(null),
    embedThreadAttachmentForRag: vi.fn(() => Promise.resolve()),
    readThreadAttachmentVectorHandles: vi.fn(() => Promise.resolve([])),
    deleteAttachmentVectors: vi.fn(() => Promise.resolve()),
    deleteThreadAttachments: vi.fn(() => Promise.resolve()),
    generateAttachmentSummary: vi.fn(() => Promise.resolve('')),
    generateImageSummary: vi.fn(() => Promise.resolve('')),
  };
}

/** `getSpaceRecallScope` runs unconditionally once a thread exists. */
export function pastChatRecallMock(original: Record<string, unknown>): Record<string, unknown> {
  return {
    ...original,
    resolveSpaceThreadIds: () => Promise.resolve({ kind: 'none' }),
    getSpaceRecallScope: () => Promise.resolve(null),
    recallPastChats: () => Promise.resolve([]),
    recallOfficeDocuments: () => Promise.resolve([]),
    recallReels: () => Promise.resolve([]),
    rerankRecall: () => Promise.resolve({ chats: [], officeDocs: [], reels: [] }),
    getThreadRecallContext: () => Promise.resolve(null),
    formatPastChatsBlock: () => '',
    formatOfficeDocsBlock: () => '',
    formatReelsBlock: () => '',
  };
}

export interface PersistControl {
  ok: boolean;
  calls: unknown[];
}
export const persistControl: PersistControl = { ok: true, calls: [] };

export function postResponseMock(original: Record<string, unknown>): Record<string, unknown> {
  return {
    ...original,
    persistAssistantResponse: (params: unknown) => {
      persistControl.calls.push(params);
      return Promise.resolve({ ok: persistControl.ok });
    },
    persistResumedResponse: (params: unknown) => {
      persistControl.calls.push(params);
      return Promise.resolve({ ok: persistControl.ok });
    },
  };
}

/**
 * NOT optional. `pipelineStateStore.store` calls `redisClient.setEx`, and
 * node-redis QUEUES commands while disconnected and retries reconnecting
 * forever — so the promise never settles and the module's own try/catch never
 * fires. Without this mock an interrupt test hangs to the vitest timeout
 * instead of failing. (The same trap is documented in verdigadoSlot.ts.)
 */
export const pipelineStates = new Map<string, unknown>();

export function pipelineStateStoreMock(): Record<string, unknown> {
  return {
    pipelineStateStore: {
      store: (threadId: string, data: unknown) => {
        pipelineStates.set(threadId, { ...(data as object), createdAt: 0 });
        return Promise.resolve();
      },
      get: (threadId: string) => Promise.resolve(pipelineStates.get(threadId)),
      delete: (threadId: string) => {
        pipelineStates.delete(threadId);
        return Promise.resolve();
      },
    },
  };
}

/**
 * `threadHasSharepic` fails safe to `true` on any DB error — deliberately, so a
 * blip cannot be read as "nothing here" and license a fresh creation. With the
 * throwing Postgres backstop that safety net would fire on every turn, pinning
 * the sharepic gate permanently to its "thread has one" branch. Controlling it
 * explicitly is what makes BOTH branches reachable.
 */
export interface SharepicControl {
  threadHasSharepic: boolean;
  /** Was `getLastSharepicVariant` findet — die Tür der Neufassungs-Weiche. */
  lastVariant: { canvasType: string; props: Record<string, unknown> } | null;
}
export const sharepicControl: SharepicControl = { threadHasSharepic: false, lastVariant: null };

export function sharepicEditMock(original: Record<string, unknown>): Record<string, unknown> {
  return {
    ...original,
    threadHasSharepic: () => Promise.resolve(sharepicControl.threadHasSharepic),
  };
}

export function sharepicVariantHelpersMock(
  original: Record<string, unknown>
): Record<string, unknown> {
  return {
    ...original,
    getLastSharepicVariant: () => Promise.resolve(sharepicControl.lastVariant),
  };
}

/**
 * Die gespeicherten Rollen der Person und der parteiinterne Rollen-Baustein —
 * die zwei Quellen, aus denen ein Rollen-Turn seinen Systemprompt zieht, und
 * die einzigen zwei, die in diesem Harness nicht real sein können (Postgres,
 * Dateisystem).
 *
 * Dass die Rollen HIER stehen und nicht im Testnutzer, ist die eigentliche
 * Zusicherung: liest der Code sie wieder aus der Sitzung (`req.user`), findet
 * er nichts — genau der Fehler, der den Rollen-Chat stumm auf den Basis-Agenten
 * fallen ließ.
 */
export interface RoleControl {
  roles: Array<Record<string, unknown>>;
  bausteine: Record<string, string>;
}
export const roleControl: RoleControl = { roles: [], bausteine: {} };

export function userRolesMock(): Record<string, unknown> {
  return { loadUserRoles: () => Promise.resolve(roleControl.roles) };
}

/**
 * Der REZEPT-Text, den das öffentliche Repo bewusst nicht hat: `internalPrompts`
 * liest ihn zur Laufzeit aus `INTERN_CONTENT_DIR`, und in einer Prüfung ist das
 * Verzeichnis nie da. Ohne Doppelgänger wäre „das Rezept wirkt" gar nicht
 * beobachtbar — `buildSystemMessage` lässt den Block bei `null` schlicht weg,
 * und ein Szenario sähe keinen Unterschied zwischen „geladen" und „vergessen".
 *
 * Der Inhalt ist Markierung, kein Prompt: geprüft wird, DASS ein Rezept den
 * Systemtext erreicht, nicht was darin steht.
 */
export const INTERNAL_SKILL_PROMPT_MARKER = 'REZEPTTEXT-AUS-DEM-INTERNEN-REPO';

export function internalPromptsMock(original: Record<string, unknown>): Record<string, unknown> {
  return {
    ...original,
    getInternalRolePrompt: (key: string) => roleControl.bausteine[key] ?? null,
    getInternalSkillPrompt: (mention: string) => `${INTERNAL_SKILL_PROMPT_MARKER} (${mention})`,
  };
}

export function resetMockControls(): void {
  threadAccess.allow = true;
  sharepicControl.threadHasSharepic = false;
  sharepicControl.lastVariant = null;
  persistControl.ok = true;
  persistControl.calls.length = 0;
  pipelineStates.clear();
  roleControl.roles = [];
  roleControl.bausteine = {};
  memoryControl.rows = [];
  memoryControl.search = [];
  memoryControl.listError = null;
  memoryControl.searchCalls.length = 0;
  attachmentControl.threadAttachments = [];
  attachmentControl.imageData.clear();
}

/**
 * Das Gedächtnis der Person — die zwei Speicher hinter `memoryService` und
 * `loadTurnMemories`. Ohne diesen Doppelgänger scheitert `list` am fehlenden
 * Pool, der `catch` in `streamContext` schluckt das, und JEDER Turn läuft ohne
 * Gedächtnis, ohne dass ein Test es merkt.
 *
 * `search` ist, was die Faktensuche liefert (IDs, beste zuerst) — oder der
 * Fehler, den sie wirft.
 */
export interface MemoryControl {
  rows: UserMemoryRow[];
  search: string[] | Error;
  listError: Error | null;
  searchCalls: Array<{ query: string; limit: number }>;
}
export const memoryControl: MemoryControl = {
  rows: [],
  search: [],
  listError: null,
  searchCalls: [],
};

export function memoryStoreMock(original: Record<string, unknown>): Record<string, unknown> {
  return {
    ...original,
    drizzleMemoryDb: {
      ...(original.drizzleMemoryDb as Record<string, unknown>),
      list: () =>
        memoryControl.listError
          ? Promise.reject(memoryControl.listError)
          : Promise.resolve([...memoryControl.rows]),
      // General turns read one scope (`listApplicable(userId, null)`).
      listScope: (_userId: string, scope: string | null) =>
        memoryControl.listError
          ? Promise.reject(memoryControl.listError)
          : Promise.resolve(memoryControl.rows.filter((r) => (r.group_id ?? null) === scope)),
    },
    qdrantMemoryVectors: {
      ...(original.qdrantMemoryVectors as Record<string, unknown>),
      search: (_userId: string, query: string, limit: number) => {
        memoryControl.searchCalls.push({ query, limit });
        const result = memoryControl.search;
        return result instanceof Error ? Promise.reject(result) : Promise.resolve(result);
      },
    },
  };
}
