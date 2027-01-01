/**
 * Die Einstellungen eines Grünerator Friends, für Web und App: laden, ein
 * Teilstück speichern (optimistisch, bei Fehler zurück) und als Admin des
 * verknüpften Projekts dessen Vorgaben setzen.
 *
 * Was leer bleibt, nimmt der Server erst aus dem Projekt, dann aus den Rollen;
 * `friendFallbacks` sagt, welcher Wert dann gilt und woher er kommt.
 */
import {
  type FriendCloudFolder,
  type FriendId,
  type FriendLandesverband,
  type FriendProjectDefaultsBody,
  type FriendSettingsBody,
  type FriendSettingsResponse,
  type SocialFriendSettingsResponse,
} from '@gruenerator/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { ApiError, getContractsClient } from '../api/index.js';

export const friendSettingsKey = (friendId: FriendId) => ['friends', 'settings', friendId] as const;

/** Die Friends-Liste (Seitenleiste, App-Schublade) zeigt „Meldet sich von selbst“ mit. */
export const FRIENDS_LIST_KEY = ['friends'] as const;

export type FriendFallbackSource = 'project' | 'roles';

export interface FriendFallbacks {
  landesverband: FriendLandesverband | null;
  landesverbandFrom: FriendFallbackSource;
  postsFor: string | null;
  postsForFrom: FriendFallbackSource;
  /** Nur ein Projekt gibt einen Account vor, die Rollen kennen keinen. */
  account: string | null;
}

/** Eine Kennung je Ordner, für Auswahllisten: dieselbe Verbindung kann mehrere Ordner haben. */
export const friendFolderKey = (folder: FriendCloudFolder) =>
  `${folder.connectionId}|${folder.path}`;

/** Was gilt, wenn das eigene Feld leer bleibt: erst das Projekt, dann die Rollen. */
export function friendFallbacks(settings: SocialFriendSettingsResponse): FriendFallbacks {
  const fromProject = settings.project?.defaults ?? null;
  const roles = settings.suggestions ?? null;
  return {
    landesverband: fromProject?.landesverband ?? roles?.landesverband ?? null,
    landesverbandFrom: fromProject?.landesverband ? 'project' : 'roles',
    postsFor: fromProject?.postsFor ?? roles?.postsFor[0] ?? null,
    postsForFrom: fromProject?.postsFor ? 'project' : 'roles',
    account: fromProject?.account ?? null,
  };
}

export function useFriendSettings(
  friendId: FriendId,
  { onSaved, onError }: { onSaved?: () => void; onError?: (message: string) => void } = {}
) {
  const queryClient = useQueryClient();
  const key = friendSettingsKey(friendId);
  // Alle Speichervorgänge eines Friends laufen nacheinander (`scope`): jede
  // Antwort enthält damit alles, was vor ihr geklickt wurde.
  const saving = { mutationKey: key, scope: { id: key.join(':') } };
  /** Wartet noch ein neuerer Klick? Dann steht im Cache schon mehr als in dieser Antwort. */
  const isLatest = () => queryClient.isMutating({ mutationKey: key }) === 1;
  /** Die Auswahl (`sources`) kommt nur beim Laden mit; beim Speichern bleibt die vorhandene. */
  const applySaved = (body: FriendSettingsResponse) => {
    if (!isLatest()) return;
    queryClient.setQueryData<FriendSettingsResponse>(key, (current) =>
      body.sources || !current?.sources ? body : { ...body, sources: current.sources }
    );
  };

  const settings = useQuery({
    queryKey: key,
    queryFn: async () => {
      const res = await getContractsClient().friends.getSettings({ params: { friendId } });
      if (res.status !== 200) throw new ApiError(res.status, 'Friend-Einstellungen nicht geladen');
      return res.body;
    },
  });

  const save = useMutation({
    ...saving,
    mutationFn: async (patch: FriendSettingsBody) => {
      const res = await getContractsClient().friends.settings({
        params: { friendId },
        body: patch,
      });
      if (res.status !== 200)
        throw new ApiError(res.status, 'Friend-Einstellung nicht gespeichert');
      return res.body;
    },
    onMutate: async (patch) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<FriendSettingsResponse>(key);
      // `projectId` ist kein Feld der Antwort; das Projekt kommt mit der Antwort.
      const { projectId: _projectId, ...fields } = patch;
      if (previous) queryClient.setQueryData(key, { ...previous, ...fields });
      return { previous };
    },
    onSuccess: (body) => {
      applySaved(body);
      onSaved?.();
      void queryClient.invalidateQueries({ queryKey: FRIENDS_LIST_KEY, exact: true });
    },
    onError: (_error, _patch, context) => {
      // Mit einem neueren Klick in der Schlange nähme das Zurücksetzen auch ihn
      // zurück; dessen Antwort bringt dann den gespeicherten Stand.
      if (context?.previous && isLatest()) {
        queryClient.setQueryData(key, context.previous);
        // `previous` kann einen früheren, ebenfalls gescheiterten Klick enthalten.
        void queryClient.invalidateQueries({ queryKey: key });
      }
      onError?.('Die Einstellung konnte nicht gespeichert werden.');
    },
  });

  const saveDefaults = useMutation({
    ...saving,
    mutationFn: async (body: FriendProjectDefaultsBody) => {
      const res = await getContractsClient().friends.projectDefaults({
        params: { friendId },
        body,
      });
      if (res.status !== 200) throw new ApiError(res.status, 'Projekt-Vorgaben nicht gespeichert');
      return res.body;
    },
    onSuccess: (body) => {
      applySaved(body);
      onSaved?.();
    },
    onError: () => onError?.('Die Vorgaben des Projekts konnten nicht gespeichert werden.'),
  });

  return { settings, save, saveDefaults };
}
