import { getContractsClient } from '../api/index.js';

export type CreateInProjectKind = 'doc' | 'sheet' | 'board';

export const CREATE_IN_PROJECT_FALLBACK = 'Konnte nicht angelegt werden.';

function fail(res: { status: number; body: unknown }): never {
  const body = res.body as { error?: unknown } | null;
  throw new Error(
    typeof body?.error === 'string' && res.status === 403 ? body.error : CREATE_IN_PROJECT_FALLBACK
  );
}

/**
 * Legt ein leeres Doc, Sheet oder Board an und liefert die ID; mit `groupId`
 * direkt im Projekt (Inhalt und Freigabe entstehen auf dem Server in einer
 * Transaktion). Die Route dorthin kennt jede Plattform selbst. Präsentationen
 * brauchen den Canvas-Editor und bleiben deshalb beim Web.
 */
export async function createOfficeItem(
  kind: CreateInProjectKind,
  groupId: string | null = null
): Promise<string> {
  const client = getContractsClient();
  const scope = groupId ? { groupId } : {};
  if (kind === 'board') {
    const res = await client.boards.createBoard({
      body: { title: 'Neues Board', boardType: 'kanban', ...scope },
    });
    if (res.status !== 201) fail(res);
    return res.body.id;
  }
  const res = await client.docs.createDocument({
    body:
      kind === 'sheet'
        ? { title: 'Neue Tabelle', document_subtype: 'sheets', ...scope }
        : { title: 'Neues Dokument', document_subtype: 'blank', ...scope },
  });
  if (res.status !== 201) fail(res);
  return res.body.id;
}

/** Legt Doc, Sheet oder Board direkt im Projekt an, siehe `createOfficeItem`. */
export const createInProject = (kind: CreateInProjectKind, groupId: string): Promise<string> =>
  createOfficeItem(kind, groupId);
