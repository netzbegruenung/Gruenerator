import { getContractsClient } from '../api/index.js';

export type CreateInProjectKind = 'doc' | 'sheet' | 'pres' | 'board' | 'whiteboard';

export const CREATE_IN_PROJECT_FALLBACK = 'Konnte nicht angelegt werden.';

function fail(res: { status: number; body: unknown }): never {
  const body = res.body as { error?: unknown } | null;
  throw new Error(
    typeof body?.error === 'string' && res.status === 403 ? body.error : CREATE_IN_PROJECT_FALLBACK
  );
}

/**
 * Legt ein leeres Doc, Sheet, Board oder Whiteboard an und liefert die ID; mit `groupId`
 * direkt im Projekt (Inhalt und Freigabe entstehen auf dem Server in einer
 * Transaktion). Die Route dorthin kennt jede Plattform selbst. `pres` ist die
 * Präsentation ohne Parteidesign; die des Grünerators legt das Web als Canvas an.
 */
export async function createOfficeItem(
  kind: CreateInProjectKind,
  groupId: string | null = null
): Promise<string> {
  const client = getContractsClient();
  const scope = groupId ? { groupId } : {};
  if (kind === 'board' || kind === 'whiteboard') {
    const res = await client.boards.createBoard({
      body:
        kind === 'whiteboard'
          ? { title: 'Neues Whiteboard', boardType: 'whiteboard', ...scope }
          : { title: 'Neues Board', boardType: 'kanban', ...scope },
    });
    if (res.status !== 201) fail(res);
    return res.body.id;
  }
  const res = await client.docs.createDocument({
    body:
      kind === 'sheet'
        ? { title: 'Neue Tabelle', document_subtype: 'sheets', ...scope }
        : kind === 'pres'
          ? { title: 'Neue Präsentation', document_subtype: 'presentations', ...scope }
          : { title: 'Neues Dokument', document_subtype: 'blank', ...scope },
  });
  if (res.status !== 201) fail(res);
  return res.body.id;
}

/** Legt Doc, Sheet, Board oder Whiteboard direkt im Projekt an, siehe `createOfficeItem`. */
export const createInProject = (kind: CreateInProjectKind, groupId: string): Promise<string> =>
  createOfficeItem(kind, groupId);
