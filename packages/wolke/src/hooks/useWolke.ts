import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';

import {
  addShareLink,
  browseFolder,
  deleteShareLink,
  fetchLinkGroupShares,
  fetchShareLinks,
  fetchSharedWithMe,
  renameShareLink,
  renewShareLink,
  restoreShareLink,
  setShareLinkMcpEnabled,
  setShareLinkWriteEnabled,
  shareLinkWithGroup,
  testConnection,
  unshareLinkFromGroup,
  updateShareLinkPassword,
  type ConnectionTestTarget,
} from '../api/wolkeApiClient';
import { type LinkGroupShare, type SharedWithMeLink, type ShareLink } from '../types';

export const wolkeKeys = {
  all: ['wolke'] as const,
  shareLinks: () => ['wolke', 'share-links'] as const,
  files: (shareLinkId: string) => ['wolke', 'files', shareLinkId] as const,
  browse: (shareLinkId: string, path: string) => ['wolke', 'browse', shareLinkId, path] as const,
  status: (shareLinkId: string) => ['wolke', 'status', shareLinkId] as const,
  sharedWithMe: () => ['wolke', 'share-links', 'shared-with-me'] as const,
  linkGroupShares: (shareLinkId: string) =>
    ['wolke', 'share-links', shareLinkId, 'groups'] as const,
};

export function useShareLinks(options?: { enabled?: boolean }) {
  return useQuery({
    queryKey: wolkeKeys.shareLinks(),
    queryFn: () => fetchShareLinks(),
    staleTime: 30_000,
    enabled: options?.enabled,
  });
}

export function useWolkeBrowse(shareLinkId: string | null, path: string) {
  return useQuery({
    queryKey: wolkeKeys.browse(shareLinkId!, path),
    queryFn: () => browseFolder(shareLinkId!, path || undefined),
    staleTime: 60_000,
    enabled: !!shareLinkId,
  });
}

export function useAddShareLink() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ url, label, password }: { url: string; label?: string; password?: string }) =>
      addShareLink(url, label, password),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: wolkeKeys.shareLinks(),
      });
    },
    meta: { silent: true },
  });
}

/**
 * Live-Zustand einer gespeicherten Verbindung: erreichbar, abgelaufen,
 * passwortgeschützt, und ob der Link Ablegen erlaubt.
 */
export function useShareLinkStatus(shareLinkId: string) {
  return useQuery({
    queryKey: wolkeKeys.status(shareLinkId),
    queryFn: () => testConnection({ shareLinkId }),
    staleTime: 60_000,
    // Die Ansicht bleibt ohne Antwort benutzbar; ein globaler Hinweis wäre Lärm.
    meta: { silent: true },
  });
}

/** Prüft einen noch nicht gespeicherten Link. Passwörter gehen über `useTestConnection`, nie in den Cache. */
export function useShareLinkCheck(url: string | null) {
  return useQuery({
    queryKey: ['wolke', 'check', url] as const,
    queryFn: () => testConnection({ shareLink: url! }),
    enabled: !!url,
    staleTime: 0,
    gcTime: 0,
    retry: false,
    meta: { silent: true },
  });
}

/** Alles, was an einem anderen Link oder Passwort hängt, neu laden. */
function refreshConnection(queryClient: QueryClient, id: string) {
  void queryClient.invalidateQueries({ queryKey: wolkeKeys.shareLinks() });
  void queryClient.invalidateQueries({ queryKey: wolkeKeys.status(id) });
  void queryClient.invalidateQueries({ queryKey: ['wolke', 'browse', id] });
}

/**
 * Setzt ein Feld sofort in der Liste und nimmt genau dieses Feld zurück, wenn
 * der Server ablehnt. Die Fehler zeigt die Ansicht selbst, deshalb `silent`.
 */
function useShareLinkPatch<V extends { id: string }>(
  mutationFn: (variables: V) => Promise<unknown>,
  patchOf: (variables: V) => Partial<ShareLink>
) {
  const queryClient = useQueryClient();
  const apply = (id: string, patch: Partial<ShareLink>) =>
    queryClient.setQueryData<ShareLink[]>(wolkeKeys.shareLinks(), (links) =>
      links?.map((link) => (link.id === id ? { ...link, ...patch } : link))
    );
  return useMutation({
    mutationFn,
    onMutate: async (variables: V) => {
      await queryClient.cancelQueries({ queryKey: wolkeKeys.shareLinks(), exact: true });
      const patch = patchOf(variables);
      const before = queryClient
        .getQueryData<ShareLink[]>(wolkeKeys.shareLinks())
        ?.find((link) => link.id === variables.id);
      apply(variables.id, patch);
      return Object.fromEntries(
        Object.keys(patch).map((key) => [key, before?.[key as keyof ShareLink]])
      ) as Partial<ShareLink>;
    },
    onError: (_error, variables, previous) => {
      if (previous) apply(variables.id, previous);
      void queryClient.invalidateQueries({ queryKey: wolkeKeys.status(variables.id) });
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: wolkeKeys.shareLinks(), exact: true });
    },
    meta: { silent: true },
  });
}

export function useRenameShareLink() {
  return useShareLinkPatch(
    ({ id, label }: { id: string; label: string }) => renameShareLink(id, label),
    ({ label }) => ({ label })
  );
}

export function useSetShareLinkMcpEnabled() {
  return useShareLinkPatch(
    ({ id, enabled }: { id: string; enabled: boolean }) => setShareLinkMcpEnabled(id, enabled),
    ({ enabled }) => ({ mcp_enabled: enabled })
  );
}

export function useSetShareLinkWriteEnabled() {
  return useShareLinkPatch(
    ({ id, enabled }: { id: string; enabled: boolean }) => setShareLinkWriteEnabled(id, enabled),
    ({ enabled }) => ({ write_enabled: enabled })
  );
}

export function useDeleteShareLink() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deleteShareLink(id),
    onSuccess: (_result, id) => {
      queryClient.setQueryData<ShareLink[]>(wolkeKeys.shareLinks(), (links) =>
        links?.filter((link) => link.id !== id)
      );
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: wolkeKeys.shareLinks() });
    },
    meta: { silent: true },
  });
}

export function useRestoreShareLink() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => restoreShareLink(id),
    // Der Schlüssel schließt die Projekt-Freigaben mit ein.
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: wolkeKeys.shareLinks() });
    },
    meta: { silent: true },
  });
}

export function useRenewShareLink() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, url, password }: { id: string; url: string; password?: string }) =>
      renewShareLink(id, url, password),
    onSuccess: (_result, { id }) => refreshConnection(queryClient, id),
    meta: { silent: true },
  });
}

export function useTestConnection() {
  return useMutation({
    mutationFn: (target: ConnectionTestTarget) => testConnection(target),
    meta: { silent: true },
  });
}

export function useUpdateShareLinkPassword() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, password }: { id: string; password: string | null }) =>
      updateShareLinkPassword(id, password),
    onSuccess: (_link, { id }) => refreshConnection(queryClient, id),
    meta: { silent: true },
  });
}

// ── Group sharing ──────────────────────────────────────────────────────

export function useSharedWithMeLinks(options?: { enabled?: boolean }) {
  return useQuery<SharedWithMeLink[]>({
    queryKey: wolkeKeys.sharedWithMe(),
    queryFn: () => fetchSharedWithMe(),
    staleTime: 30_000,
    enabled: options?.enabled,
  });
}

export function useLinkGroupShares(shareLinkId: string | null, options?: { enabled?: boolean }) {
  return useQuery<LinkGroupShare[]>({
    queryKey: wolkeKeys.linkGroupShares(shareLinkId ?? ''),
    queryFn: () => fetchLinkGroupShares(shareLinkId!),
    enabled: !!shareLinkId && options?.enabled !== false,
    staleTime: 30_000,
  });
}

export function useShareLinkWithGroup(shareLinkId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (groupId: string) => shareLinkWithGroup(shareLinkId, groupId),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: wolkeKeys.linkGroupShares(shareLinkId),
      });
    },
    meta: { silent: true },
  });
}

export function useUnshareLinkFromGroup(shareLinkId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (groupId: string) => unshareLinkFromGroup(shareLinkId, groupId),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: wolkeKeys.linkGroupShares(shareLinkId),
      });
    },
    meta: { silent: true },
  });
}
