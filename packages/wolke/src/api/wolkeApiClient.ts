import { ApiError, getGlobalApiClient } from '@gruenerator/shared/api';

import {
  type ConnectionTestResult,
  type LinkGroupShare,
  type SharedWithMeLink,
  type ShareLink,
  type WolkeFileItem,
} from '../types';

export async function fetchShareLinks(): Promise<ShareLink[]> {
  const apiClient = getGlobalApiClient();
  const response = await apiClient.get('/nextcloud/share-links');
  if (response.data?.success) {
    return response.data.shareLinks || [];
  }
  throw new Error('Failed to fetch share links');
}

/**
 * Die Ablehnung trägt eine lesbare `message` (z. B. „Link auf eine einzelne
 * Datei"), die sonst hinter axios' Statuszeile verschwindet. Bewusst im catch
 * statt über `validateStatus`: ein durchgelassener 401 umginge die
 * Session-Prüfung des globalen Interceptors.
 */
function throwWithServerMessage(error: unknown): never {
  const response = (error as { response?: { status?: unknown; data?: { message?: unknown } } })
    .response;
  const message = response?.data?.message;
  // Mit Status, sonst meldet `toastApiError` eine erwartete Ablehnung (409
  // „schon gespeichert") als unklassifizierten Fehler an GlitchTip.
  if (typeof message === 'string' && message && typeof response?.status === 'number') {
    throw new ApiError(response.status, message);
  }
  throw error;
}

export async function addShareLink(
  url: string,
  label?: string,
  password?: string
): Promise<ShareLink> {
  const apiClient = getGlobalApiClient();
  const response = await apiClient
    .post('/nextcloud/share-links', {
      shareLink: url.trim(),
      label: (label || '').trim(),
      ...(password ? { password } : {}),
    })
    .catch(throwWithServerMessage);
  if (response.data?.success && response.data.shareLink) {
    return response.data.shareLink;
  }
  throw new Error(response.data?.message || 'Failed to add share link');
}

/** Trennt die Verbindung sofort; `undoable` sagt, ob `restoreShareLink` sie zurückholen kann. */
export async function deleteShareLink(id: string): Promise<{ undoable: boolean }> {
  const apiClient = getGlobalApiClient();
  const response = await apiClient
    .delete(`/nextcloud/share-links/${id}`)
    .catch(throwWithServerMessage);
  if (!response.data?.success) {
    throw new Error(response.data?.message || 'Failed to delete share link');
  }
  return { undoable: response.data.undoable === true };
}

/** Macht ein Trennen rückgängig, samt Rechten, Passwort und Projekten. */
export async function restoreShareLink(id: string): Promise<ShareLink> {
  const apiClient = getGlobalApiClient();
  const response = await apiClient
    .post(`/nextcloud/share-links/${id}/restore`)
    .catch(throwWithServerMessage);
  return response.data.shareLink;
}

/**
 * Tauscht den Freigabe-Link einer Verbindung; Name, Rechte und Projekte
 * bleiben. `writeRevoked`: Ablegen ist jetzt aus, weil der neue Link es nicht
 * erlaubt (`canWrite: false`) oder seine Rechte nicht lesbar waren (`null`).
 */
export async function renewShareLink(
  id: string,
  url: string,
  password?: string
): Promise<{ shareLink: ShareLink; writeRevoked: boolean; canWrite: boolean | null }> {
  const apiClient = getGlobalApiClient();
  const response = await apiClient
    .post(`/nextcloud/share-links/${id}/renew`, {
      shareLink: url.trim(),
      ...(password ? { password } : {}),
    })
    .catch(throwWithServerMessage);
  return {
    shareLink: response.data.shareLink,
    writeRevoked: response.data.writeRevoked === true,
    canWrite: response.data.canWrite ?? null,
  };
}

export async function renameShareLink(id: string, label: string): Promise<ShareLink> {
  const apiClient = getGlobalApiClient();
  const response = await apiClient
    .put(`/nextcloud/share-links/${id}`, { label })
    .catch(throwWithServerMessage);
  return response.data;
}

/**
 * Ein neuer Link wird mit dem Passwort aus dem Formular geprüft, eine
 * gespeicherte Verbindung per Id — ihr Passwort kennt nur der Server.
 */
export type ConnectionTestTarget =
  { shareLink: string; password?: string } | { shareLinkId: string };

export async function testConnection(target: ConnectionTestTarget): Promise<ConnectionTestResult> {
  const apiClient = getGlobalApiClient();
  const body =
    'shareLinkId' in target
      ? { shareLinkId: target.shareLinkId }
      : {
          shareLink: target.shareLink.trim(),
          ...(target.password ? { password: target.password } : {}),
        };
  const response = await apiClient.post('/nextcloud/test-connection', body);
  return response.data;
}

/** Setzt (String) oder entfernt (`null`) das Passwort einer gespeicherten Verbindung. */
export async function updateShareLinkPassword(
  id: string,
  password: string | null
): Promise<ShareLink> {
  const apiClient = getGlobalApiClient();
  const response = await apiClient
    .put(`/nextcloud/share-links/${id}`, { password })
    .catch(throwWithServerMessage);
  return response.data;
}

/** Gibt die Verbindung für MCP-Clients frei oder nimmt die Freigabe zurück. */
export async function setShareLinkMcpEnabled(id: string, enabled: boolean): Promise<ShareLink> {
  const apiClient = getGlobalApiClient();
  const response = await apiClient
    .put(`/nextcloud/share-links/${id}`, { mcp_enabled: enabled })
    .catch(throwWithServerMessage);
  return response.data;
}

/**
 * Erlaubt dem Grünerator, hier abzulegen und umzusortieren, oder nimmt es
 * zurück. Der Server prüft beim Einschalten, ob der Link Bearbeiten erlaubt;
 * sonst lehnt er mit 400 und dem Satz für die Person ab.
 */
export async function setShareLinkWriteEnabled(id: string, enabled: boolean): Promise<ShareLink> {
  const apiClient = getGlobalApiClient();
  const response = await apiClient
    .put(`/nextcloud/share-links/${id}`, { write_enabled: enabled })
    .catch(throwWithServerMessage);
  return response.data;
}

export async function browseFolder(shareLinkId: string, path?: string): Promise<WolkeFileItem[]> {
  const apiClient = getGlobalApiClient();
  const url = path
    ? `/documents/wolke/browse/${shareLinkId}?path=${encodeURIComponent(path)}`
    : `/documents/wolke/browse/${shareLinkId}`;
  const response = await apiClient.get(url);
  if (response.data?.success) {
    return response.data.files || [];
  }
  throw new Error('Failed to browse folder');
}

// ── Group sharing ──────────────────────────────────────────────────────

const CONTENT_TYPE_WOLKE = 'nextcloud_share_link' as const;

interface SharedWithMeResponse {
  success: boolean;
  message?: string;
  sharedWithMe?: SharedWithMeLink[];
}

interface LinkGroupSharesResponse {
  success: boolean;
  message?: string;
  groups?: LinkGroupShare[];
}

interface GroupShareMutationResponse {
  success: boolean;
  message?: string;
}

export async function fetchSharedWithMe(): Promise<SharedWithMeLink[]> {
  const apiClient = getGlobalApiClient();
  const response = await apiClient.get<SharedWithMeResponse>(
    '/nextcloud/share-links/shared-with-me'
  );
  if (response.data?.success) {
    return response.data.sharedWithMe ?? [];
  }
  throw new Error(response.data?.message ?? 'Failed to fetch shared Wolke links');
}

export async function fetchLinkGroupShares(shareLinkId: string): Promise<LinkGroupShare[]> {
  const apiClient = getGlobalApiClient();
  const response = await apiClient.get<LinkGroupSharesResponse>(
    `/nextcloud/share-links/${shareLinkId}/groups`
  );
  if (response.data?.success) {
    return response.data.groups ?? [];
  }
  throw new Error(response.data?.message ?? 'Failed to fetch groups for share link');
}

export async function shareLinkWithGroup(shareLinkId: string, groupId: string): Promise<void> {
  const apiClient = getGlobalApiClient();
  const response = await apiClient.post<GroupShareMutationResponse>(
    `/auth/groups/${groupId}/share`,
    {
      contentType: CONTENT_TYPE_WOLKE,
      contentId: shareLinkId,
      permissions: { read: true },
    }
  );
  if (!response.data?.success) {
    throw new Error(response.data?.message ?? 'Failed to share Wolke link');
  }
}

export async function unshareLinkFromGroup(shareLinkId: string, groupId: string): Promise<void> {
  const apiClient = getGlobalApiClient();
  const response = await apiClient.delete<GroupShareMutationResponse>(
    `/auth/groups/${groupId}/share`,
    {
      data: {
        contentType: CONTENT_TYPE_WOLKE,
        contentId: shareLinkId,
      },
    }
  );
  if (!response.data?.success) {
    throw new Error(response.data?.message ?? 'Failed to unshare Wolke link');
  }
}
