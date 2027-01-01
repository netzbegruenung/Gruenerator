/**
 * Was eine Person verbunden hat und einem Friend zeigen kann: Ordner (Wolke,
 * OneDrive, Google Drive), Kalender und Konnektoren. Nur für die Auswahl in den
 * Einstellungen; gelesen wird beim Lauf in `personalOccasions.ts`.
 *
 * Eine Wolke-Freigabe ist schon ein Ordner und steht als Ganzes zur Wahl. Bei
 * OneDrive sind es die Ordner der obersten Ebene: die ganze Ablage zu
 * durchsuchen, wäre zu viel und selten gemeint. Google Drive zeigt nur
 * freigegebene Dateien, ohne Ordner.
 *
 * Eine Quelle, die nicht antwortet, fehlt in der Auswahl; was schon gewählt
 * ist, bleibt darin stehen, sonst nähme das nächste Speichern es still weg.
 */
import {
  type FriendCloudFolder,
  type FriendId,
  type FriendSettingsResponse,
} from '@gruenerator/contracts';

import { createLogger } from '../../utils/logger.js';
import { withTimeout } from '../../utils/withTimeout.js';
import { ConnectionService } from '../connections/ConnectionService.js';
import { getCloudProvider, listAllCloudRoots, type CloudRoot } from '../files/index.js';
import { McpServerRegistry } from '../mcp/McpServerRegistry.js';

import { loadFriendProfile } from './friendProfile.js';

const log = createLogger('friends:sources');

/** Eine einzelne Ordnerliste endet vor dem Ganzen, sonst risse sie alle Ordner mit. */
const LIST_TIMEOUT_MS = 3000;
const TIMEOUT_MS = 5000;

export type FriendSources = NonNullable<FriendSettingsResponse['sources']>;
type FolderOption = FriendSources['cloudFolders'][number];

/** Die Kalender-Anbieter, die ein Lauf lesen kann. */
export const FRIEND_CALENDAR_PROVIDERS = ['google-calendar', 'microsoft-calendar'] as const;

async function safe<T>(
  what: string,
  fallback: T,
  load: () => Promise<T>,
  ms = TIMEOUT_MS
): Promise<T> {
  try {
    return await withTimeout(load(), ms, `friend ${what}`);
  } catch (error) {
    log.warn(`${what} not available: ${(error as Error).message}`);
    return fallback;
  }
}

/** Der Name einer Verbindung, wie ihn die Person kennt. Nie `secret` — das ist der Zugang selbst. */
export function cloudRootLabel(root: CloudRoot): string {
  return root.label || root.host;
}

async function folderOptions(root: CloudRoot): Promise<FolderOption[]> {
  const label = cloudRootLabel(root);
  if (root.providerId !== 'onedrive') {
    return [{ connectionId: root.connectionId, path: '', label }];
  }
  const listing = await getCloudProvider(root.providerId).list(root, '');
  return listing.entries
    .filter((entry) => entry.isDirectory)
    .map((entry) => ({
      connectionId: root.connectionId,
      path: entry.path,
      label: `${label}: ${entry.name}`,
    }));
}

const folderKey = (f: FriendCloudFolder) => `${f.connectionId}|${f.path}`;

/**
 * Ob dieser Friend Termine lesen kann: verbundener Google- oder Outlook-Kalender,
 * bei Groala auch der Grünerator-Kalender.
 */
export async function hasReadableCalendar(userId: string, friendId: FriendId): Promise<boolean> {
  if (friendId === 'assistenz' && (await loadFriendProfile(userId))?.mayUseCalendar) return true;
  return (await ConnectionService.listConnections(userId)).some(
    (c) => c.connected && FRIEND_CALENDAR_PROVIDERS.some((p) => p === c.provider)
  );
}

export async function listFriendSources(
  userId: string,
  friendId: FriendId,
  chosen: readonly FriendCloudFolder[]
): Promise<FriendSources> {
  const [cloudFolders, calendarConnected, connectors] = await Promise.all([
    safe<FolderOption[]>('folders', [], async () => {
      const roots = (await listAllCloudRoots(userId)).filter((root) => root.isActive);
      const lists = await Promise.all(
        roots.map((root) =>
          safe<FolderOption[]>('folder list', [], () => folderOptions(root), LIST_TIMEOUT_MS)
        )
      );
      return lists.flat();
    }),
    safe('calendars', false, () => hasReadableCalendar(userId, friendId)),
    safe<FriendSources['connectors']>('connectors', [], async () =>
      (await McpServerRegistry.list(userId))
        .filter((server) => server.enabled)
        .map((server) => ({ id: server.id, name: server.name }))
    ),
  ]);
  const offered = new Set(cloudFolders.map(folderKey));
  const unreachable = chosen
    .filter((folder) => !offered.has(folderKey(folder)))
    .map((folder) => ({
      ...folder,
      label: `${folder.path || 'Ordner'} (gerade nicht erreichbar)`,
    }));
  return { cloudFolders: [...cloudFolders, ...unreachable], calendarConnected, connectors };
}

export async function ownsConnector(userId: string, connectorId: string): Promise<boolean> {
  return (await McpServerRegistry.list(userId)).some((server) => server.id === connectorId);
}
