import {
  type GroupContentType,
  type GroupEmailNotifications,
  type GroupPostCreatedResponse,
  type GroupShareComment,
  type ProjectSidebarCard,
  type ProjectView,
  type SetGroupVisibilityBody,
  type UpdateGroupInfoBody,
} from '@gruenerator/contracts';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';

import { apiErrorFromResponse, getContractsClient, getGlobalApiClient } from '../api/index.js';

import { buildGroupPostFormData, type GroupPostUploadFile } from './postFormData.js';
import {
  GROUPS_QUERY_KEY,
  groupContentKey,
  groupDetailsKey,
  groupInstructionsKey,
  groupMembersKey,
  groupShareCommentsKey,
  type GroupDetail,
  type GroupLink,
  type GroupMember,
  type GroupMembership,
  type GroupSummary,
  type VerifyTokenResult,
} from './types.js';

// `errMessage` moved next to `ApiError`, where `apiErrorFromResponse` uses it.
// Re-exported so the groups barrel and its consumers resolve it unchanged.
export { errMessage } from '../api/index.js';

export const useUserGroups = (options: { enabled?: boolean } = {}) =>
  useQuery({
    queryKey: GROUPS_QUERY_KEY,
    queryFn: async (): Promise<GroupSummary[]> => {
      const res = await getContractsClient().groups.listUserGroups();
      if (res.status !== 200) throw apiErrorFromResponse(res, 'Fehler beim Laden der Projekte.');
      return res.body.groups as GroupSummary[];
    },
    staleTime: 2 * 60 * 1000,
    gcTime: 15 * 60 * 1000,
    enabled: options.enabled ?? true,
  });

export const useGroupDetails = (groupId: string | null | undefined) =>
  useQuery({
    queryKey: groupDetailsKey(groupId ?? ''),
    queryFn: async (): Promise<{ group: GroupDetail; membership: GroupMembership }> => {
      const res = await getContractsClient().groups.getDetails({
        params: { groupId: groupId ?? '' },
      });
      if (res.status !== 200)
        throw apiErrorFromResponse(res, 'Fehler beim Laden der Projektdetails.');
      return {
        group: res.body.group,
        membership: res.body.membership as GroupMembership,
      };
    },
    enabled: !!groupId,
    staleTime: 60 * 1000,
    // Opening a Projekt must not show a name/role from an earlier visit.
    refetchOnMount: 'always',
    // Callers render this failure inline (GroupDetailSection has its own 403
    // panel, ChatPage only loses a greeting name), so the global query toast
    // stays out of it.
    meta: { silent: true },
  });

export const useGroupMembers = (groupId: string | null | undefined) =>
  useQuery({
    queryKey: groupMembersKey(groupId ?? ''),
    queryFn: async (): Promise<GroupMember[]> => {
      const res = await getContractsClient().groups.listMembers({
        params: { groupId: groupId ?? '' },
      });
      if (res.status !== 200)
        throw apiErrorFromResponse(res, 'Fehler beim Laden der Projektmitglieder.');
      return res.body.members as GroupMember[];
    },
    enabled: !!groupId,
    staleTime: 2 * 60 * 1000,
    // Wer per Einladung dazukommt, tut das auf einem anderen Gerät — keine
    // Mutation hier invalidiert dafür. Wie bei den Details: beim Öffnen neu laden.
    refetchOnMount: 'always',
  });

/** Anweisungen des Projekts, für alle Mitglieder lesbar. */
export const useGroupInstructions = (groupId: string | null | undefined) =>
  useQuery({
    queryKey: groupInstructionsKey(groupId ?? ''),
    queryFn: async (): Promise<string> => {
      const res = await getContractsClient().groups.getGroupInstructions({
        params: { groupId: groupId ?? '' },
      });
      if (res.status !== 200)
        throw apiErrorFromResponse(res, 'Anweisungen konnten nicht geladen werden.');
      return res.body.instructions;
    },
    enabled: !!groupId,
    staleTime: 60 * 1000,
    meta: { silent: true },
  });

/** Nur Projekt-Admins; ein leerer Text entfernt die Anweisungen. */
export const useSetGroupInstructions = (groupId: string) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (instructions: string): Promise<string> => {
      const res = await getContractsClient().groups.setGroupInstructions({
        params: { groupId },
        body: { instructions },
      });
      if (res.status !== 200) throw apiErrorFromResponse(res);
      return res.body.instructions;
    },
    onSuccess: (instructions) => {
      qc.setQueryData(groupInstructionsKey(groupId), instructions);
    },
  });
};

export const useCreateGroup = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { name: string; description?: string }) => {
      const res = await getContractsClient().groups.createGroup({
        body: {
          name: input.name,
          description: input.description,
        },
      });
      if (res.status !== 200)
        throw apiErrorFromResponse(res, 'Fehler beim Erstellen des Projekts.');
      return res.body.group as GroupSummary;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: GROUPS_QUERY_KEY });
    },
  });
};

export const useDeleteGroup = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (groupId: string) => {
      const res = await getContractsClient().groups.deleteGroup({ params: { groupId } });
      if (res.status !== 200) throw apiErrorFromResponse(res);
      return groupId;
    },
    onSuccess: (groupId) => {
      void qc.invalidateQueries({ queryKey: GROUPS_QUERY_KEY });
      qc.removeQueries({ queryKey: groupDetailsKey(groupId) });
      qc.removeQueries({ queryKey: groupMembersKey(groupId) });
    },
  });
};

export const useUpdateGroupInfo = (groupId: string) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: UpdateGroupInfoBody) => {
      const res = await getContractsClient().groups.updateInfo({
        params: { groupId },
        body: input,
      });
      if (res.status !== 200) throw apiErrorFromResponse(res);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: GROUPS_QUERY_KEY });
      // Pending until the new state is loaded, so a switch does not jump back.
      return qc.invalidateQueries({ queryKey: groupDetailsKey(groupId) });
    },
  });
};

export const useUpdateGroupName = (groupId: string) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (name: string) => {
      const res = await getContractsClient().groups.updateName({
        params: { groupId },
        body: { name },
      });
      if (res.status !== 200) throw apiErrorFromResponse(res);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: GROUPS_QUERY_KEY });
      void qc.invalidateQueries({ queryKey: groupDetailsKey(groupId) });
    },
  });
};

export const PUBLIC_GROUPS_QUERY_KEY = ['publicGroups'] as const;

/** Admins: who finds the project (`is_public`) and in which country (`audience`). */
export const useSetGroupVisibility = (groupId: string) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: SetGroupVisibilityBody) => {
      const res = await getContractsClient().groups.setVisibility({ params: { groupId }, body });
      if (res.status !== 200)
        throw apiErrorFromResponse(res, 'Sichtbarkeit konnte nicht geändert werden.');
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: groupDetailsKey(groupId) });
      void qc.invalidateQueries({ queryKey: PUBLIC_GROUPS_QUERY_KEY });
    },
  });
};

/** Admin archives or restores a project. */
export const useSetGroupArchived = (groupId: string) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (archived: boolean) => {
      const res = await getContractsClient().groups.setGroupArchived({
        params: { groupId },
        body: { archived },
      });
      if (res.status !== 200) throw apiErrorFromResponse(res);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: GROUPS_QUERY_KEY });
      void qc.invalidateQueries({ queryKey: groupDetailsKey(groupId) });
    },
  });
};

/** Replace the invite link; the old one stops working, also in sent e-mails. */
export const useRegenerateJoinToken = (groupId: string) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (): Promise<string> => {
      const res = await getContractsClient().groups.regenerateJoinToken({ params: { groupId } });
      if (res.status !== 200) throw apiErrorFromResponse(res);
      return res.body.join_token;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: GROUPS_QUERY_KEY });
      void qc.invalidateQueries({ queryKey: groupDetailsKey(groupId) });
    },
  });
};

export const useVerifyJoinToken = (joinToken: string | null | undefined) =>
  useQuery({
    queryKey: ['groupVerifyToken', joinToken],
    queryFn: async (): Promise<VerifyTokenResult> => {
      const res = await getContractsClient().groups.verifyToken({
        params: { joinToken: joinToken ?? '' },
      });
      if (res.status !== 200) throw apiErrorFromResponse(res);
      return { group: res.body.group, alreadyMember: res.body.alreadyMember };
    },
    enabled: !!joinToken,
    retry: false,
    staleTime: 0,
    gcTime: 0,
  });

export const useJoinGroup = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (joinToken: string) => {
      const res = await getContractsClient().groups.joinByToken({ body: { joinToken } });
      if (res.status !== 200) throw apiErrorFromResponse(res);
      return { group: res.body.group, alreadyMember: res.body.alreadyMember ?? false };
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: GROUPS_QUERY_KEY });
    },
  });
};

export const useLeaveGroup = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (groupId: string) => {
      const res = await getContractsClient().groups.leaveGroup({ params: { groupId } });
      if (res.status !== 200) throw apiErrorFromResponse(res);
      return groupId;
    },
    onSuccess: (groupId) => {
      void qc.invalidateQueries({ queryKey: GROUPS_QUERY_KEY });
      qc.removeQueries({ queryKey: groupDetailsKey(groupId) });
      qc.removeQueries({ queryKey: groupMembersKey(groupId) });
    },
  });
};

export const useUpdateMemberRole = (groupId: string) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { memberId: string; role: 'admin' | 'member' }) => {
      const res = await getContractsClient().groups.updateMemberRole({
        params: { groupId, memberId: input.memberId },
        body: { role: input.role },
      });
      if (res.status !== 200) throw apiErrorFromResponse(res);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: groupMembersKey(groupId) });
    },
  });
};

/** Admin removes another member (not themselves, not the creator, not the last admin). */
export const useRemoveGroupMember = (groupId: string) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (memberId: string) => {
      const res = await getContractsClient().groups.removeMember({
        params: { groupId, memberId },
      });
      if (res.status !== 200) throw apiErrorFromResponse(res);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: groupMembersKey(groupId) });
      void qc.invalidateQueries({ queryKey: GROUPS_QUERY_KEY });
    },
  });
};

/**
 * Set which of this project's notifications reach the caller by email. In-app
 * notifications are unaffected. Operates on the caller's membership, so any
 * member (not just admins) can change it.
 */
export const useSetGroupEmailNotifications = (groupId: string) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (level: GroupEmailNotifications) => {
      const res = await getContractsClient().groups.setGroupEmailNotifications({
        params: { groupId },
        body: { level },
      });
      if (res.status !== 200) throw apiErrorFromResponse(res);
      return res.body.level;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: groupDetailsKey(groupId) });
    },
  });
};

type GroupDetailsCache = { group: GroupDetail; membership: GroupMembership };

/**
 * Mark the project as seen by the caller (sets `membership.last_seen_at`, reads
 * the project's notifications except @-mentions). Call once per project visit.
 */
export const useMarkGroupSeen = (groupId: string) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const res = await getContractsClient().groups.markGroupSeen({
        params: { groupId },
        body: {},
      });
      if (res.status !== 200) throw apiErrorFromResponse(res);
      return res.body.last_seen_at;
    },
    onSuccess: (lastSeenAt) => {
      qc.setQueryData<GroupDetailsCache>(groupDetailsKey(groupId), (old) =>
        old ? { ...old, membership: { ...old.membership, last_seen_at: lastSeenAt } } : old
      );
      void qc.invalidateQueries({ queryKey: ['notifications'] });
    },
  });
};

/**
 * Set the caller's own project view (hidden sidebar cards, start view).
 * Optimistic on the details cache, rolled back on error.
 */
interface GroupViewPrefs {
  hiddenSidebarCards?: ProjectSidebarCard[];
  widgetOrder?: ProjectSidebarCard[];
  startView?: ProjectView | null;
  showChatsTab?: boolean;
  mainWidgets?: ProjectSidebarCard[];
}

export const useSetGroupViewPrefs = (groupId: string) => {
  const qc = useQueryClient();
  const apply = (prefs: GroupViewPrefs) =>
    qc.setQueryData<GroupDetailsCache>(groupDetailsKey(groupId), (old) =>
      old
        ? {
            ...old,
            membership: {
              ...old.membership,
              ...(prefs.hiddenSidebarCards !== undefined
                ? { hidden_sidebar_cards: prefs.hiddenSidebarCards }
                : {}),
              ...(prefs.widgetOrder !== undefined ? { widget_order: prefs.widgetOrder } : {}),
              ...(prefs.startView !== undefined ? { start_view: prefs.startView } : {}),
              ...(prefs.showChatsTab !== undefined ? { show_chats_tab: prefs.showChatsTab } : {}),
              ...(prefs.mainWidgets !== undefined ? { main_widgets: prefs.mainWidgets } : {}),
            },
          }
        : old
    );
  return useMutation({
    // Nacheinander: zwei schnelle Verschiebungen dürfen sich nicht überholen.
    scope: { id: `group-view-prefs-${groupId}` },
    mutationFn: async (prefs: GroupViewPrefs) => {
      const res = await getContractsClient().groups.setGroupViewPrefs({
        params: { groupId },
        body: prefs,
      });
      if (res.status !== 200) throw apiErrorFromResponse(res);
      return res.body;
    },
    onMutate: async (prefs) => {
      await qc.cancelQueries({ queryKey: groupDetailsKey(groupId) });
      const previous = qc.getQueryData<GroupDetailsCache>(groupDetailsKey(groupId));
      apply(prefs);
      return { previous };
    },
    // Noch einmal: ein davor gescheitertes Speichern hat den Stand zurückgerollt.
    onSuccess: (_data, prefs) => apply(prefs),
    onError: (_err, _prefs, context) => {
      if (context?.previous) qc.setQueryData(groupDetailsKey(groupId), context.previous);
    },
  });
};

export const useAddGroupLink = (groupId: string) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (link: Omit<GroupLink, 'id'>) => {
      const res = await getContractsClient().groups.addLink({ params: { groupId }, body: link });
      if (res.status !== 200) throw apiErrorFromResponse(res);
      return res.body.link as GroupLink;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: groupDetailsKey(groupId) });
    },
  });
};

export const useUpdateGroupLink = (groupId: string) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { linkId: string } & Omit<GroupLink, 'id'>) => {
      const { linkId, ...link } = input;
      const res = await getContractsClient().groups.updateLink({
        params: { groupId, linkId },
        body: link,
      });
      if (res.status !== 200) throw apiErrorFromResponse(res);
      return res.body.link as GroupLink;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: groupDetailsKey(groupId) });
    },
  });
};

export const useDeleteGroupLink = (groupId: string) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (linkId: string) => {
      const res = await getContractsClient().groups.deleteLink({ params: { groupId, linkId } });
      if (res.status !== 200) throw apiErrorFromResponse(res, 'Fehler beim Löschen des Links.');
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: groupDetailsKey(groupId) });
    },
  });
};

/**
 * Upload a group avatar. Accepts either a `FormData` (already built by the
 * caller) or a web `File`. Mobile builds FormData with `{ uri, name, type }`
 * objects; web passes a `File` directly.
 *
 * Stays on the raw axios client: ts-rest models `multipart/form-data` poorly,
 * so the avatar endpoints remain on the legacy router.
 */
export const useUploadGroupAvatar = (groupId: string) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: FormData | File) => {
      const formData = input instanceof FormData ? input : new FormData();
      if (!(input instanceof FormData)) {
        formData.append('avatar', input);
      }
      const res = await getGlobalApiClient().post<{ avatarUrl?: string }>(
        `/auth/groups/${groupId}/avatar`,
        formData,
        { headers: { 'Content-Type': 'multipart/form-data' } }
      );
      return res.data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: GROUPS_QUERY_KEY });
      void qc.invalidateQueries({ queryKey: groupDetailsKey(groupId) });
    },
  });
};

export const useDeleteGroupAvatar = (groupId: string) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      await getGlobalApiClient().delete(`/auth/groups/${groupId}/avatar`);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: GROUPS_QUERY_KEY });
      void qc.invalidateQueries({ queryKey: groupDetailsKey(groupId) });
    },
  });
};

// ── Feed: eigene Beiträge ───────────────────────────────────────────────────

/**
 * Beitrag mit Text und Dateien schreiben. Multipart, daher der rohe Client
 * wie beim Avatar. Web übergibt `File`s, React Native `{ uri, name, type }`.
 */
export const useCreateGroupPost = (groupId: string) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      body: string;
      files: GroupPostUploadFile[];
      onProgress?: (fraction: number) => void;
    }): Promise<GroupPostCreatedResponse> => {
      const formData = buildGroupPostFormData(new FormData(), input.body, input.files);
      const res = await getGlobalApiClient().post<GroupPostCreatedResponse>(
        `/auth/groups/${groupId}/posts`,
        formData,
        {
          headers: { 'Content-Type': 'multipart/form-data' },
          onUploadProgress: (e: { loaded: number; total?: number }) => {
            if (e.total) input.onProgress?.(e.loaded / e.total);
          },
        }
      );
      return res.data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: groupContentKey(groupId) });
    },
  });
};

export const useUpdateGroupPost = (groupId: string) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { postId: string; body: string }) => {
      const res = await getContractsClient().groups.updateGroupPost({
        params: { groupId, postId: input.postId },
        body: { body: input.body },
      });
      if (res.status !== 200)
        throw apiErrorFromResponse(res, 'Beitrag konnte nicht geändert werden.');
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: groupContentKey(groupId) });
    },
  });
};

export const useDeleteGroupPost = (groupId: string) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (postId: string) => {
      const res = await getContractsClient().groups.deleteGroupPost({
        params: { groupId, postId },
      });
      if (res.status !== 200)
        throw apiErrorFromResponse(res, 'Beitrag konnte nicht gelöscht werden.');
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: groupContentKey(groupId) });
    },
  });
};

// ── Feed: Anheften, Notiz, Kommentare ────────────────────────────────────────

export const useUpdateGroupShare = (groupId: string) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { shareId: string; pinned?: boolean; note?: string }) => {
      const res = await getContractsClient().groups.updateGroupShare({
        params: { groupId, shareId: input.shareId },
        body: { pinned: input.pinned ?? null, note: input.note ?? null },
      });
      if (res.status !== 200)
        throw apiErrorFromResponse(res, 'Beitrag konnte nicht geändert werden.');
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: groupContentKey(groupId) });
    },
  });
};

// The groups client does not validate responses, so the schema default never runs:
// a server from before reactions sends comments without the field.
const withReactions = (c: GroupShareComment): GroupShareComment => ({
  ...c,
  reactions: (c.reactions as GroupShareComment['reactions'] | undefined) ?? [],
});

export const useGroupShareComments = (
  groupId: string,
  shareId: string,
  options: { enabled?: boolean } = {}
) =>
  useQuery({
    queryKey: groupShareCommentsKey(groupId, shareId),
    queryFn: async (): Promise<GroupShareComment[]> => {
      const res = await getContractsClient().groups.listGroupShareComments({
        params: { groupId, shareId },
      });
      if (res.status !== 200)
        throw apiErrorFromResponse(res, 'Kommentare konnten nicht geladen werden.');
      return res.body.comments.map(withReactions);
    },
    enabled: (options.enabled ?? true) && !!groupId && !!shareId,
    staleTime: 30 * 1000,
  });

export const useAddGroupShareComment = (groupId: string, shareId: string) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { body: string; parentId?: string | null }) => {
      const res = await getContractsClient().groups.createGroupShareComment({
        params: { groupId, shareId },
        body: input,
      });
      if (res.status !== 201)
        throw apiErrorFromResponse(res, 'Kommentar konnte nicht gesendet werden.');
      return withReactions(res.body.comment);
    },
    onSuccess: (comment) => {
      qc.setQueryData<GroupShareComment[]>(groupShareCommentsKey(groupId, shareId), (prev) => [
        ...(prev ?? []),
        comment,
      ]);
      void qc.invalidateQueries({ queryKey: groupContentKey(groupId) });
    },
  });
};

export const useDeleteGroupShareComment = (groupId: string, shareId: string) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (commentId: string) => {
      const res = await getContractsClient().groups.deleteGroupShareComment({
        params: { groupId, shareId, commentId },
      });
      if (res.status !== 200)
        throw apiErrorFromResponse(res, 'Kommentar konnte nicht gelöscht werden.');
      return commentId;
    },
    onSuccess: (commentId) => {
      // Wie der Server (ON DELETE SET NULL): Antworten bleiben und rücken nach oben.
      qc.setQueryData<GroupShareComment[]>(groupShareCommentsKey(groupId, shareId), (prev) =>
        (prev ?? [])
          .filter((c) => c.id !== commentId)
          .map((c) => (c.parentId === commentId ? { ...c, parentId: null } : c))
      );
      void qc.invalidateQueries({ queryKey: groupContentKey(groupId) });
    },
  });
};

/** Nimmt eine Freigabe aus dem Projekt (Server: Admin oder die Person, die geteilt hat). */
export const useRemoveGroupContent = (groupId: string | null) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      contentId,
      contentType,
    }: {
      contentId: string;
      contentType: GroupContentType | string;
    }) => {
      if (!groupId) throw new Error('Group ID missing');
      const res = await getContractsClient().groups.removeGroupContent({
        params: { groupId, contentId },
        body: { contentType: contentType as GroupContentType },
      });
      if (res.status !== 200) throw apiErrorFromResponse(res);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: groupContentKey(groupId ?? '') });
    },
  });
};

/**
 * Docs, Sheets, Präsentationen und Boards: dürfen Mitglieder bearbeiten oder nur lesen?
 * Der Server erlaubt das Admins und der Person, die geteilt hat, und schließt
 * offene Editor-Räume, damit das neue Recht sofort gilt.
 */
export const useSetGroupContentWrite = (groupId: string | null) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ contentId, write }: { contentId: string; write: boolean }) => {
      if (!groupId) throw new Error('Group ID missing');
      const res = await getContractsClient().groups.updateContentPermissions({
        params: { groupId, contentId },
        body: {
          contentType: 'collaborative_documents',
          permissions: { read: true, write, collaborative: false },
        },
      });
      if (res.status !== 200) throw apiErrorFromResponse(res);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: groupContentKey(groupId ?? '') });
    },
  });
};
