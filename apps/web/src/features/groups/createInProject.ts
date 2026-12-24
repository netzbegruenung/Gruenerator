import { getContractsClient } from '@gruenerator/shared/api';
import { createInProject as createSharedInProject } from '@gruenerator/shared/groups';

import { IS_GRUENERATOR } from '../../config/product';
import { createSlideDeck } from '../docs/createSlideDeck';

export type NewInProjectKind = 'doc' | 'sheet' | 'pres' | 'board' | 'sharepic' | 'video';

// Outside the Grünerator only what opens in the document editor can be created.
const offered = (kind: NewInProjectKind) => IS_GRUENERATOR || kind === 'doc' || kind === 'sheet';

export const NEW_IN_PROJECT: { kind: NewInProjectKind; label: string }[] = (
  [
    { kind: 'doc', label: 'Neues Doc' },
    { kind: 'sheet', label: 'Neues Sheet' },
    { kind: 'pres', label: 'Neue Präsentation' },
    { kind: 'board', label: 'Neues Board' },
    { kind: 'sharepic', label: 'Neues Sharepic' },
    { kind: 'video', label: 'Neues Video' },
  ] satisfies { kind: NewInProjectKind; label: string }[]
).filter((entry) => offered(entry.kind));

/** Office: was Mitglieder gemeinsam schreiben, rechnen und planen. */
export const NEW_IN_OFFICE = (['doc', 'sheet', 'pres', 'board'] as const).filter(offered);
/** Studio: was Mitglieder gemeinsam gestalten. */
export const NEW_IN_STUDIO = (['sharepic', 'video'] as const).filter(offered);

const FALLBACK = 'Konnte nicht angelegt werden.';

/**
 * Legt den Inhalt direkt im Projekt an — Dokument und Freigabe entstehen auf dem
 * Server in einer Transaktion — und liefert den Pfad zum Editor.
 */
export async function createInProject(
  kind: NewInProjectKind,
  groupId: string,
  locale: string | null
): Promise<string> {
  if (kind === 'pres') {
    const deck = await createSlideDeck(locale, groupId);
    return `/studio/canvas/${deck.id}`;
  }
  if (kind === 'sharepic') {
    const res = await getContractsClient().canvas.create({
      body: {
        title: 'Neues Sharepic',
        // „Leere Seite“; Österreich bekommt die AT-Seite für das Corporate Design.
        template_type: locale === 'de-AT' ? 'freeform-at' : 'freeform',
        page_count: 1,
        groupId,
      },
    });
    if (res.status === 403) throw new Error(res.body.error);
    if (res.status !== 201) throw new Error(FALLBACK);
    return `/studio/canvas/${res.body.id}`;
  }
  if (kind === 'video') {
    const res = await getContractsClient().videoProjects.create({ body: { group_id: groupId } });
    if (res.status === 403) throw new Error(res.body.error);
    if (res.status !== 201) throw new Error(FALLBACK);
    return `/studio/videoeditor/${res.body.project.slug}`;
  }
  const id = await createSharedInProject(kind, groupId);
  return kind === 'board' ? `/boards/${id}` : `/office/${id}`;
}
