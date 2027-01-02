import { getPostgresInstance } from '../../database/services/PostgresService.js';
import { createLogger } from '../../utils/logger.js';
import { getDocumentProcessingService } from '../document-services/DocumentProcessingService/index.js';
import { getPostgresDocumentService } from '../document-services/PostgresDocumentService/index.js';
import { purgeDocument } from '../document-services/PostgresDocumentService/metadataOperations.js';

import { assertCanShareToGroup, SHARE_ADMINS_ONLY_MESSAGE } from './groupMembership.js';
import { addGroupShare, GroupShareForbiddenError } from './groupShareWriter.js';
import { projectThreadScopeSql, teamChatShareExistsSql } from './projectThreadScope.js';

import type { TextProcessingResult } from '../document-services/DocumentProcessingService/types.js';

const log = createLogger('createInGroup');

/** Eine Abfrage auf der offenen Transaktion; liefert die Zeilen wie `PostgresService.query`. */
export type TxQuery = (text: string, params?: unknown[]) => Promise<Record<string, unknown>[]>;

/** Der Satz für die 403, wenn die Person im Projekt nicht teilen darf. */
export const CREATE_IN_GROUP_FORBIDDEN = 'Du kannst in diesem Projekt nichts anlegen.';

interface CreateInGroupInput<T extends { id: string }> {
  userId: string;
  groupId: string;
  /** Legt die `collaborative_documents`-Zeile an — auf `query`, nicht auf dem Pool. */
  insert: (query: TxQuery) => Promise<T>;
}

/**
 * „Neu im Projekt anlegen“: Inhalt und Freigabe entstehen in einer Transaktion. Darf
 * die Person im Projekt nicht teilen, wirft `addGroupShare` einen
 * `GroupShareForbiddenError`, und es bleibt kein loses Dokument zurück.
 *
 * Gemeinsam bearbeiten ist der Zweck: die Freigabe gibt Schreibrecht — außer im
 * System-Projekt, in dem jede Person Mitglied ist.
 */
export async function createInGroup<T extends { id: string }>({
  userId,
  groupId,
  insert,
}: CreateInGroupInput<T>): Promise<T> {
  return getPostgresInstance().transaction(async (client) => {
    const query: TxQuery = async (text, params) =>
      (await client.query<Record<string, unknown>>(text, params)).rows;
    const created = await insert(query);
    const group = await query(
      'SELECT is_system, share_write_default FROM groups WHERE id = $1 AND deleted_at IS NULL',
      [groupId]
    );
    await addGroupShare({
      userId,
      groupId,
      contentType: 'collaborative_documents',
      contentId: created.id,
      permissions: {
        read: true,
        write: group[0]?.is_system !== true && group[0]?.share_write_default !== false,
      },
      // Ein leeres, gerade angelegtes Dokument ist keine Neuigkeit; im Feed steht es trotzdem.
      notify: false,
      tx: client,
    });
    return created;
  });
}

/** Darf die Person in dieses Projekt teilen? Vor dem Anlegen gefragt, damit ein Nein nichts hinterlässt. */
export async function mayShareIntoGroup(groupId: string, userId: string): Promise<boolean> {
  try {
    await assertCanShareToGroup(groupId, userId);
    return true;
  } catch {
    return false;
  }
}

/**
 * Für Inhalte, die nicht in eine Transaktion passen (hochgeladene Dateien, Text mit
 * Vektoren): das eben angelegte Dokument ins Projekt teilen. Scheitert das trotz
 * vorheriger {@link mayShareIntoGroup}-Prüfung, räumt `undo` das Dokument wieder ab,
 * und der Fehler geht weiter — ein Dokument, das niemand im Projekt sieht und die
 * Person nicht bestellt hat, bleibt so nicht liegen.
 */
export async function shareNewDocumentIntoGroup(
  { userId, groupId, documentId }: { userId: string; groupId: string; documentId: string },
  undo: () => Promise<unknown>
): Promise<void> {
  try {
    await addGroupShare({
      userId,
      groupId,
      contentType: 'documents',
      contentId: documentId,
      permissions: { read: true, write: false },
    });
  } catch (error) {
    await undo().catch((undoError: unknown) =>
      log.error(`[shareNewDocumentIntoGroup] undo failed for ${documentId}:`, undoError)
    );
    throw error;
  }
}

/**
 * Einen eingefügten Text als Datei ins Projekt legen — der eine Weg für
 * „Hinzufügen → Text" (`POST /documents/add-text`) und die bestätigte Chat-Karte
 * (`add_project_text`). Teilrecht vorher prüfen, Text samt Vektoren anlegen,
 * teilen; scheitert das Teilen, geht das Dokument restlos (Papierkorb, dann
 * sofort endgültig — die Person hat es nie gesehen).
 *
 * @throws GroupShareForbiddenError, wenn die Person im Projekt nichts anlegen darf.
 */
export async function addTextToGroup(input: {
  userId: string;
  groupId: string;
  title: string;
  content: string;
}): Promise<TextProcessingResult> {
  const { userId, groupId, title, content } = input;
  if (!(await mayShareIntoGroup(groupId, userId))) {
    throw new GroupShareForbiddenError(CREATE_IN_GROUP_FORBIDDEN);
  }
  const result = await getDocumentProcessingService().processTextContent(
    userId,
    title,
    content,
    'manual'
  );
  await shareNewDocumentIntoGroup({ userId, groupId, documentId: result.id }, async () => {
    await getPostgresDocumentService().trashDocuments([result.id], userId);
    await purgeDocument(getPostgresInstance(), result.id, null);
  });
  return result;
}

/** Was aus dem Teilen wurde; `note` ist der Satz für die Person im Chat. */
export type TeamChatShareOutcome =
  | { status: 'no_team_chat' }
  | { status: 'shared'; groupId: string }
  | { status: 'private'; note: string };

/**
 * Was der Chat in einem Team-Chat eines Projekts erstellt (Dokument, Tabelle,
 * Präsentation, Board), gehört dem Projekt: es wird mit Schreibrecht geteilt
 * wie „Neu im Projekt anlegen" (`createInGroup`), im System-Projekt nur lesend.
 *
 * Nur im Team-Chat: ein privater Chat im Projekt bleibt privat, sein Ergebnis
 * auch — sonst öffnete das Teilen etwas, das andere Mitglieder nie sehen
 * sollten. Ein archiviertes Projekt nimmt nichts Neues an. Scheitert das Teilen
 * (keine Teilrechte, DB-Fehler), bleibt der Inhalt privat und die Erstellung
 * gelingt trotzdem: die Person hat ihn bestellt und sieht ihn im Chat — samt
 * dem Hinweis, dass ihn sonst niemand sieht (`private`, #6376). Wirft nie.
 */
export async function shareCreatedIntoTeamChatProject(input: {
  threadId: string;
  userId: string;
  documentId: string;
}): Promise<TeamChatShareOutcome> {
  const { threadId, userId, documentId } = input;
  try {
    const row = (await getPostgresInstance().queryOne(
      `SELECT g.id, g.is_system, g.share_write_default
         FROM ${projectThreadScopeSql('$1', '$2')}
        WHERE ${teamChatShareExistsSql('t', 'g.id')}
          AND g.archived_at IS NULL`,
      [threadId, userId]
    )) as {
      id: string;
      is_system: boolean | null;
      share_write_default: boolean | null;
    } | null;
    if (!row) return { status: 'no_team_chat' };
    await addGroupShare({
      userId,
      groupId: row.id,
      contentType: 'collaborative_documents',
      contentId: documentId,
      permissions: {
        read: true,
        write: row.is_system !== true && row.share_write_default !== false,
      },
      // Die Mitglieder sehen es im Team-Chat entstehen; im Feed steht es trotzdem.
      notify: false,
    });
    return { status: 'shared', groupId: row.id };
  } catch (error) {
    log.warn(
      `[shareCreatedIntoTeamChatProject] ${documentId} stays private: ${error instanceof Error ? error.message : String(error)}`
    );
    // Nur diesen Satz im Wortlaut: `addGroupShare` verpackt auch DB-Fehler.
    const reason =
      error instanceof Error && error.message === SHARE_ADMINS_ONLY_MESSAGE
        ? error.message
        : 'Das Teilen hat nicht geklappt.';
    return { status: 'private', note: `Nur für dich sichtbar, nicht im Projekt: ${reason}` };
  }
}
