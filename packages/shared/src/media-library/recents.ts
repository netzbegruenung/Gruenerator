import { type RecentItem } from '@gruenerator/contracts';

import { getContractsClient } from '../api/index.js';

import { deleteTextDocument } from './linkedArticle.js';

/**
 * Rename and delete for a row of the sidebar's „Zuletzt", shared by web and app.
 * Chats have their own actions; notebooks rename on their edit page.
 */
export type RenamableRecent = Pick<RecentItem, 'kind' | 'id' | 'subtype'>;

export const canRenameRecent = (item: RenamableRecent) =>
  item.kind !== 'chat' && item.kind !== 'notebook';

/** True when the server took the new title. */
export async function renameRecent(item: RenamableRecent, title: string): Promise<boolean> {
  const client = getContractsClient();
  const params = { id: item.id };
  const body = { title };
  switch (item.kind) {
    case 'doc':
      return (await client.docs.updateDocument({ params, body })).status === 200;
    case 'board':
      return (await client.boards.updateBoard({ params, body })).status === 200;
    case 'sharepic':
      return (await client.canvas.update({ params, body })).status === 200;
    case 'video':
      return item.subtype === 'reel'
        ? (await client.subtitler.updateProject({ params: { projectId: item.id }, body }))
            .status === 200
        : (await client.videoProjects.update({ params, body })).status === 200;
    default:
      return false;
  }
}

/**
 * Moves the item to the Papierkorb; true when that worked. A blog article's document is refused
 * with `LinkedArticleError`.
 */
export async function deleteRecent(item: RenamableRecent): Promise<boolean> {
  const client = getContractsClient();
  const params = { id: item.id };
  switch (item.kind) {
    case 'doc':
      return (await deleteTextDocument(item.id)) === 200;
    case 'board':
      return (await client.boards.deleteBoard({ params, body: {} })).status === 200;
    case 'sharepic':
      return (await client.canvas.remove({ params })).status === 200;
    case 'notebook':
      return (await client.notebookCollections.deleteCollection({ params })).status === 200;
    case 'video':
      return item.subtype === 'reel'
        ? (await client.subtitler.deleteProject({ params: { projectId: item.id } })).status === 200
        : (await client.videoProjects.delete({ params })).status === 200;
    default:
      return false;
  }
}
