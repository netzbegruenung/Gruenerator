/**
 * `projekt_kontext` — was ein Chat IM Projekt bekommt, für MCP-Clients: Anweisungen,
 * Notebooks, Rezepte und Dateien des Projekts. Mitglieder-Listen gibt es bewusst
 * nicht (das System-Projekt „Grünerator" verbirgt sie, siehe systemGroup.ts).
 *
 * Hier liegt auch die `groupId`/`groupName`-Auflösung der Erstell-Werkzeuge: eine
 * Tür, die nie verrät, ob ein Projekt existiert, dem die Person nicht angehört.
 */
import { z } from 'zod';

import { getPostgresInstance } from '../../database/services/PostgresService.js';
import {
  CREATE_IN_GROUP_FORBIDDEN,
  mayShareIntoGroup,
} from '../../services/groups/createInGroup.js';
import {
  findGroups,
  getGroupForMember,
  type GroupDetailRow,
} from '../../services/groups/groupQueries.js';
import { addGroupShare, GroupShareForbiddenError } from '../../services/groups/groupShareWriter.js';
import { loadProjectRunContext } from '../../services/groups/projectRunContext.js';

import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';

const NOT_MEMBER = 'Kein Projekt gefunden, dem du angehörst.';
const INSTRUCTIONS_CAP = 6000;
const LISTED_DOCS = 30;

export const PROJECT_CONTEXT_NOTE =
  'Befolge diese Anweisungen, solange du für dieses Projekt arbeitest. Suche Projektdateien mit ' +
  '`groups` (action content/search) und gib beim Erstellen (create_document, create_board) die ' +
  'groupId mit, damit das Ergebnis im Projekt landet.';

export const projectContextInputShape = {
  groupId: z.string().optional().describe('Projekt-id (aus groups list/find).'),
  groupName: z.string().optional().describe('Projektname, wenn die id unbekannt ist.'),
};

/** Projekt per id oder Name — nur, wenn die Person aktives Mitglied ist. */
export async function resolveMemberProject(
  userId: string,
  groupId: string | null | undefined,
  groupName: string | null | undefined
): Promise<{ group: GroupDetailRow } | { error: string }> {
  const id = groupId?.trim();
  if (id) {
    const group = await getGroupForMember(id, userId).catch(() => null);
    return group ? { group } : { error: NOT_MEMBER };
  }
  const name = groupName?.trim();
  if (!name) return { error: 'Gib groupId (aus groups list/find) oder groupName an.' };
  const candidates = (await findGroups(userId, name, 5)).filter((g) => g.role);
  if (candidates.length === 0) {
    return { error: `Kein Projekt „${name}" gefunden, dem du angehörst.` };
  }
  const exact = candidates.find((g) => g.name.toLowerCase() === name.toLowerCase());
  if (!exact && candidates.length > 1) {
    return {
      error: `Mehrere Projekte passen auf „${name}": ${candidates.map((g) => `${g.name} (${g.id})`).join(', ')}. Nimm groupId.`,
    };
  }
  const group = await getGroupForMember((exact ?? candidates[0]).id, userId);
  return group ? { group } : { error: NOT_MEMBER };
}

async function listDocTitles(ids: string[]): Promise<Array<{ id: string; title: string }>> {
  if (ids.length === 0) return [];
  const db = getPostgresInstance();
  const capped = ids.slice(0, LISTED_DOCS);
  const [docs, collab] = await Promise.all([
    db.query(
      `SELECT id::text AS id, COALESCE(title, filename, '') AS title FROM documents
        WHERE id::text = ANY($1::text[]) AND deleted_at IS NULL`,
      [capped]
    ) as Promise<Array<{ id: string; title: string }>>,
    db.query(
      `SELECT id::text AS id, COALESCE(title, '') AS title FROM collaborative_documents
        WHERE id::text = ANY($1::text[]) AND deleted_at IS NULL AND is_deleted = false`,
      [capped]
    ) as Promise<Array<{ id: string; title: string }>>,
  ]);
  return [...docs, ...collab];
}

function fail(message: string): CallToolResult {
  return { content: [{ type: 'text', text: message }], isError: true };
}

export function registerProjectContextTool(server: McpServer, userId: string): void {
  server.registerTool(
    'projekt_kontext',
    {
      title: 'Projekt-Kontext laden',
      description:
        'Lädt den Kontext eines Projekts, wie ihn ein Chat im Projekt bekommt: Anweisungen, ' +
        'Notebooks, Rezepte und Dateien. Rufe es zuerst auf, bevor du in einem Projekt arbeitest. ' +
        'Nur für Projekte, denen die Person angehört.',
      inputSchema: projectContextInputShape,
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    },
    async ({ groupId, groupName }): Promise<CallToolResult> => {
      const resolved = await resolveMemberProject(userId, groupId, groupName);
      if ('error' in resolved) return fail(resolved.error);
      const ctx = await loadProjectRunContext(resolved.group.id, userId);
      if (!ctx) return fail(NOT_MEMBER);
      const files = await listDocTitles(ctx.projectFileDocumentIds);
      const instructions = ctx.projectInstructions?.text.slice(0, INSTRUCTIONS_CAP) ?? null;
      const payload = {
        groupId: resolved.group.id,
        name: resolved.group.name,
        description: resolved.group.description,
        instructions,
        notebookIds: ctx.projectNotebookIds,
        recipeIds: ctx.projectRecipeIds,
        recipesExclusive: ctx.projectRecipesExclusive,
        files,
        filesTotal: ctx.projectFileDocumentIds.length,
        note: PROJECT_CONTEXT_NOTE,
      };
      const lines = [
        `Projekt: ${payload.name} (${payload.groupId})`,
        payload.description ? `Beschreibung: ${payload.description}` : null,
        instructions ? `Anweisungen:\n${instructions}` : 'Anweisungen: keine hinterlegt.',
        `Notebooks: ${payload.notebookIds.join(', ') || 'keine'}`,
        `Rezepte${payload.recipesExclusive ? ' (nur diese verwenden)' : ''}: ${payload.recipeIds.join(', ') || 'keine'}`,
        `Dateien (${payload.filesTotal}): ${files.map((f) => `${f.title} (${f.id})`).join('; ') || 'keine'}`,
        PROJECT_CONTEXT_NOTE,
      ].filter((l): l is string => l != null);
      return { content: [{ type: 'text', text: lines.join('\n') }], structuredContent: payload };
    }
  );
}

/**
 * Für create_document/create_board mit Projekt: Teilrecht VOR der Erzeugung prüfen (ein Nein
 * kostet kein Modell und hinterlässt nichts), danach das neue Dokument mit Schreibrecht
 * teilen wie `createInGroup` („Neu im Projekt anlegen"; im System-Projekt nur lesend).
 * Die Generatoren legen ihre Zeile selbst an, darum kein `createInGroup`-Insert in einer
 * Transaktion: scheitert das Teilen trotz Vorprüfung, bleibt das Ergebnis privat.
 * `null` heißt: kein Projekt verlangt.
 */
export async function prepareProjectCreate(
  userId: string,
  groupId: string | null | undefined,
  groupName: string | null | undefined
): Promise<{ group: GroupDetailRow } | { error: string } | null> {
  if (!groupId?.trim() && !groupName?.trim()) return null;
  const resolved = await resolveMemberProject(userId, groupId, groupName);
  if ('error' in resolved) return resolved;
  if (!(await mayShareIntoGroup(resolved.group.id, userId))) {
    return { error: CREATE_IN_GROUP_FORBIDDEN };
  }
  return resolved;
}

/** `false`, wenn die Person nicht teilen darf — das Ergebnis bleibt dann privat. */
export async function shareCreatedIntoProject(
  userId: string,
  groupId: string,
  documentId: string
): Promise<boolean> {
  try {
    const row = (await getPostgresInstance().queryOne(
      'SELECT is_system, share_write_default FROM groups WHERE id = $1 AND deleted_at IS NULL',
      [groupId]
    )) as { is_system: boolean | null; share_write_default: boolean | null } | null;
    await addGroupShare({
      userId,
      groupId,
      contentType: 'collaborative_documents',
      contentId: documentId,
      permissions: {
        read: true,
        write: row?.is_system !== true && row?.share_write_default !== false,
      },
      notify: false,
    });
    return true;
  } catch (error) {
    if (error instanceof GroupShareForbiddenError) return false;
    throw error;
  }
}
