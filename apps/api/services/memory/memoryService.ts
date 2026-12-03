/**
 * Explicit user memory — what the person asked the assistant to remember.
 *
 * There is no extraction here and no gatekeeper: a memory exists because the
 * person said "merk dir …" (the `memory` loop tool) or typed it into the
 * settings tab. That is the whole point of the 2026-09-01 rebuild; the passive
 * mem0 pipeline this replaces is described in the migration that created the
 * table.
 *
 * Rules the service owns, so neither the tool nor the REST layer re-invents
 * them: an exact-text duplicate returns the existing row instead of a second
 * one; a person holds at most `MAX_MEMORIES_PER_USER` rows and
 * `MAX_TOTAL_CHARS` characters (that bound is what keeps the prompt block
 * small — every instruction is in every prompt); and Qdrant is kept in step
 * best-effort, because Postgres is the truth and a missing vector only costs
 * retrieval.
 *
 * Projekt-Gedächtnis (#5944): an entry with `group_id` applies only in the
 * person's chats of that project. Dedup and caps count per scope — the
 * general entries keep 60 / 8000, each project gets its own 30 / 4000. Who
 * may write into a project scope is the caller's check (REST:
 * `getGroupForMember`; chat: the membership-bound `state.project`).
 */
import {
  MEMORY_MAX_ENTRIES,
  MEMORY_MAX_TOTAL_CHARS,
  MEMORY_PROJECT_MAX_ENTRIES,
  MEMORY_PROJECT_MAX_TOTAL_CHARS,
  MEMORY_TEXT_MAX_CHARS,
  type MemorySource,
} from '@gruenerator/contracts';

import { createLogger } from '../../utils/logger.js';

import {
  drizzleMemoryDb,
  normalizeMemoryText,
  qdrantMemoryVectors,
  type MemoryDb,
  type MemoryScope,
  type MemoryVectors,
  type NewMemory,
} from './memoryStore.js';

import type { UserMemoryRow } from '../../database/schema/index.js';

const log = createLogger('MemoryService');

export const MAX_MEMORIES_PER_USER = MEMORY_MAX_ENTRIES;
export const MAX_TOTAL_CHARS = MEMORY_MAX_TOTAL_CHARS;

/** A rejected write — the message is written for the model AND the person. */
export class MemoryRejectedError extends Error {
  /** Written for the person (and the model) — safe to send to the client. */
  readonly userMessage: string;
  constructor(
    readonly reason: 'full' | 'text',
    userMessage: string
  ) {
    super(userMessage);
    this.name = 'MemoryRejectedError';
    this.userMessage = userMessage;
  }
}

export interface CreateResult {
  row: UserMemoryRow;
  /** True when an identical memory already existed and was returned instead. */
  duplicate: boolean;
}

export interface MemoryService {
  /** Every row of the person, all scopes — the settings list and the export. */
  list(userId: string): Promise<UserMemoryRow[]>;
  /** What applies in a chat: the general rows plus, when `groupId` is set,
   *  that project's. `null` = general only (the notebook, the import). */
  listApplicable(userId: string, groupId: MemoryScope): Promise<UserMemoryRow[]>;
  create(input: NewMemory): Promise<CreateResult>;
  /** `source` is who edited: REST → `manual`, the chat tool → `chat`. An
   *  `auto`/`import` row becomes theirs, so a later automatic review never
   *  overwrites text the person (or the chat on their request) wrote. */
  update(
    userId: string,
    id: string,
    text: string,
    source: MemorySource
  ): Promise<UserMemoryRow | null>;
  /** The automatic review rewording an entry it wrote itself. Only a row of
   *  the person in `groupId`'s scope whose origin is still `auto`; it stays
   *  `auto`. Null when there is no such row — an entry the person edited
   *  became theirs and is never overwritten. */
  replaceAuto(
    userId: string,
    id: string,
    text: string,
    groupId: MemoryScope
  ): Promise<UserMemoryRow | null>;
  remove(userId: string, id: string): Promise<UserMemoryRow | null>;
  /** The automatic review taking back an add: only while the row is still
   *  `auto` — an entry the person edited in the meantime stays. */
  removeAuto(userId: string, id: string): Promise<UserMemoryRow | null>;
  removeAll(userId: string): Promise<number>;
  /** The person left or was removed from the project: their entries go. */
  removeForGroup(userId: string, groupId: string): Promise<number>;
  /** The project was purged: its rows fell by cascade, the vectors go here. */
  removeGroupVectors(groupId: string): Promise<void>;
}

function cleanText(text: string): string {
  const cleaned = text.trim().replace(/\s+/g, ' ');
  if (cleaned.length === 0) {
    throw new MemoryRejectedError('text', 'Die Erinnerung ist leer.');
  }
  if (cleaned.length > MEMORY_TEXT_MAX_CHARS) {
    throw new MemoryRejectedError(
      'text',
      `Eine Erinnerung darf höchstens ${MEMORY_TEXT_MAX_CHARS} Zeichen haben — fasse sie kürzer.`
    );
  }
  return cleaned;
}

/** Caps of one scope: the general entries, or the entries of one project. */
function capsFor(scope: MemoryScope): { entries: number; chars: number } {
  return scope === null
    ? { entries: MAX_MEMORIES_PER_USER, chars: MAX_TOTAL_CHARS }
    : { entries: MEMORY_PROJECT_MAX_ENTRIES, chars: MEMORY_PROJECT_MAX_TOTAL_CHARS };
}

const full = (scope: MemoryScope): MemoryRejectedError => {
  const caps = capsFor(scope);
  const what = scope === null ? 'Das Gedächtnis' : 'Das Gedächtnis dieses Projekts';
  return new MemoryRejectedError(
    'full',
    `${what} ist voll (höchstens ${caps.entries} Einträge / ${caps.chars} Zeichen). Lösche oder aktualisiere zuerst eine bestehende Erinnerung.`
  );
};

/** The characters every prompt will carry after this write — the row being
 *  replaced (if any) counted at its NEW length, not twice. `rows` are the
 *  rows of `scope` only. */
function assertWithinBudget(
  rows: readonly UserMemoryRow[],
  incomingChars: number,
  replacingId: string | null,
  scope: MemoryScope
): void {
  const others = rows.reduce((n, r) => (r.id === replacingId ? n : n + r.text.length), 0);
  if (others + incomingChars > capsFor(scope).chars) throw full(scope);
}

export function createMemoryService(deps: { db: MemoryDb; vectors: MemoryVectors }): MemoryService {
  const { db, vectors } = deps;

  async function mirror(action: () => Promise<void>, what: string): Promise<void> {
    try {
      await action();
    } catch (err) {
      // Postgres already has the row; the vector is a retrieval convenience.
      log.warn(`[Memory] Qdrant ${what} failed (row kept): ${err}`);
    }
  }

  return {
    list: (userId) => db.list(userId),

    async listApplicable(userId, groupId) {
      if (groupId === null) return db.listScope(userId, null);
      // One read, oldest first across both scopes — the order the prompt numbers in.
      const rows = await db.list(userId);
      return rows.filter((r) => r.group_id === null || r.group_id === groupId);
    },

    async create(input) {
      const text = cleanText(input.text);
      const scope = input.groupId;
      const existing = await db.findByText(input.userId, normalizeMemoryText(text), scope);
      if (existing) return { row: existing, duplicate: true };

      const rows = await db.listScope(input.userId, scope);
      if (rows.length >= capsFor(scope).entries) throw full(scope);
      assertWithinBudget(rows, text.length, null, scope);

      const row = await db.insert({ ...input, text });
      if (row.kind === 'fakt') await mirror(() => vectors.upsert(row), 'upsert');
      return { row, duplicate: false };
    },

    async update(userId, id, rawText, source) {
      const text = cleanText(rawText);
      // Same aggregate budget as `create`: the block is in every prompt, and
      // repeated edits must not grow it past the cap a fresh save respects.
      // Counted in the scope of the row being edited.
      const all = await db.list(userId);
      const scope = all.find((r) => r.id === id)?.group_id ?? null;
      assertWithinBudget(
        all.filter((r) => r.group_id === scope),
        text.length,
        id,
        scope
      );
      const row = await db.update(userId, id, text, source);
      if (!row) return null;
      if (row.kind === 'fakt') await mirror(() => vectors.upsert(row), 'upsert');
      return row;
    },

    async replaceAuto(userId, id, rawText, groupId) {
      const text = cleanText(rawText);
      assertWithinBudget(await db.listScope(userId, groupId), text.length, id, groupId);
      const row = await db.replaceAuto(userId, id, text, groupId);
      if (!row) return null;
      if (row.kind === 'fakt') await mirror(() => vectors.upsert(row), 'upsert');
      return row;
    },

    async remove(userId, id) {
      const row = await db.remove(userId, id);
      if (!row) return null;
      if (row.kind === 'fakt') await mirror(() => vectors.remove(id), 'delete');
      return row;
    },

    async removeAuto(userId, id) {
      const row = await db.removeAuto(userId, id);
      if (!row) return null;
      if (row.kind === 'fakt') await mirror(() => vectors.remove(id), 'delete');
      return row;
    },

    async removeAll(userId) {
      const count = await db.removeAll(userId);
      await mirror(() => vectors.removeAll(userId), 'delete-all');
      return count;
    },

    async removeForGroup(userId, groupId) {
      const count = await db.removeForGroup(userId, groupId);
      await mirror(() => vectors.removeForGroup(userId, groupId), 'delete-group');
      return count;
    },

    async removeGroupVectors(groupId) {
      await mirror(() => vectors.removeGroup(groupId), 'delete-project');
    },
  };
}

export const memoryService: MemoryService = createMemoryService({
  db: drizzleMemoryDb,
  vectors: qdrantMemoryVectors,
});

/**
 * Leaving or being removed from a project ends its Projekt-Gedächtnis for that
 * person. Never throws: the membership is already gone, and a leftover row is
 * unreachable from a chat (the project scope needs the membership) — it is
 * logged so it can be cleaned up, not allowed to fail the leave.
 */
export async function forgetProjectMemories(userId: string, groupId: string): Promise<void> {
  try {
    const n = await memoryService.removeForGroup(userId, groupId);
    if (n > 0) log.info(`[Memory] removed ${n} project entries group=${groupId}`);
  } catch (err) {
    log.error(`[Memory] project entries not removed group=${groupId}: ${err}`);
  }
}
