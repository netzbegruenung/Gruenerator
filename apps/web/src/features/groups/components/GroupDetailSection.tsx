import { type GroupContentResponse } from '@gruenerator/contracts';
import { isApiErrorWithStatus } from '@gruenerator/shared/api';
import { toGroupFeedItems } from '@gruenerator/shared/groups';
import { useState, useCallback, useMemo, memo } from 'react';
import { useNavigate } from 'react-router-dom';

import { useAuthStore } from '../../../stores/authStore';
import { getPublicAppOrigin } from '../../../utils/platform';
import { getNotebookById } from '../../notebook/config/notebooksConfig';
import { useTrashUndoToast } from '../../trash/trashUndoToast';
import { useGroupPresence } from '../hooks/useGroupPresence';
import {
  useGroups,
  useGroupAvatar,
  useGroupDetails,
  useGroupLinks,
  useGroupSharing,
} from '../hooks/useGroups';

import { ProjectNotice } from './project/ProjectNotice';
import ProjectPage, { type GroupData } from './project/ProjectPage';

interface GroupDetailSectionProps {
  groupId: string;
  onSuccessMessage: (msg: string) => void;
  onErrorMessage: (msg: string) => void;
}

const GroupDetailSection = memo(
  ({ groupId, onSuccessMessage, onErrorMessage }: GroupDetailSectionProps) => {
    const user = useAuthStore((s) => s.user);

    const [joinLinkCopied, setJoinLinkCopied] = useState(false);

    // `groupDetailsKey(groupId)` is one cache entry with ONE shape. This view
    // needs a different shape, so it derives it here instead of fetching the
    // same endpoint under the same key again: a second `useQuery` on that key
    // used to overwrite the entry with `{ groupInfo, isAdmin, … }`, and the
    // next reader of `{ group, membership }` (ChatPage's `?projekt=` greeting)
    // crashed on `projektDetails.group.name`.
    const {
      data: details,
      isLoading: isLoadingDetails,
      isError: isErrorDetails,
      error: errorDetails,
    } = useGroupDetails(groupId);

    // The system group holds every user and has no presence room (the server
    // refuses it too): who is online would be member info.
    const { onlineMembers } = useGroupPresence(
      details && !details.group.is_system ? groupId : null,
      user ? { id: user.id, name: user.display_name || user.email || 'User' } : null
    );
    const onlineUserIds = useMemo(() => new Set(onlineMembers.map((m) => m.id)), [onlineMembers]);

    const data = useMemo<GroupData | undefined>(
      () =>
        details
          ? {
              // The wire shape spells "absent" as `null`, `GroupInfo` spells it
              // as `undefined` — normalise rather than cast the mismatch away.
              groupInfo: {
                ...details.group,
                description: details.group.description ?? undefined,
                created_by: details.group.created_by ?? undefined,
                links: details.group.links?.map((link) => ({
                  ...link,
                  description: link.description ?? undefined,
                })),
                is_public: details.group.is_public ?? undefined,
                audience: details.group.audience ?? undefined,
                group_type: details.group.group_type ?? undefined,
                is_system: details.group.is_system ?? false,
              },
              isAdmin: details.membership.isAdmin,
              membership: details.membership,
              joinToken: details.group.join_token ?? undefined,
            }
          : undefined,
      [details]
    );

    const navigate = useNavigate();
    const showTrashUndo = useTrashUndoToast();

    const { deleteGroup, isDeletingGroup } = useGroups({ isActive: true });

    const { uploadAvatar, isUploadingAvatar, deleteAvatar, isDeletingAvatar } =
      useGroupAvatar(groupId);

    const { addLink, updateLink, deleteLink, isAddingLink, isUpdatingLink } =
      useGroupLinks(groupId);

    const {
      groupContent,
      isLoadingGroupContent,
      unshareContent,
      setShareWrite,
      refetchGroupContent,
    } = useGroupSharing(groupId, { isActive: true });

    // Web keeps the raw bucket envelope in the query (`useGroupSharing`); the
    // feed and „Alle" read the flattened, pin-aware list derived from it.
    const feedItems = useMemo(
      () =>
        toGroupFeedItems(groupContent as Partial<GroupContentResponse['content']>, {
          systemNotebookTitle: (id) => getNotebookById(id)?.title ?? null,
        }),
      [groupContent]
    );

    const getJoinUrl = useCallback(() => {
      if (!data?.joinToken) return '';
      return `${getPublicAppOrigin()}/join-group/${data.joinToken}`;
    }, [data?.joinToken]);

    const copyJoinLink = useCallback(() => {
      navigator.clipboard
        .writeText(getJoinUrl())
        .then(() => {
          setJoinLinkCopied(true);
          onSuccessMessage('Einladungslink kopiert.');
          setTimeout(() => setJoinLinkCopied(false), 3000);
        })
        .catch(() => onErrorMessage('Der Link konnte nicht kopiert werden.'));
    }, [getJoinUrl, onSuccessMessage, onErrorMessage]);

    const confirmDeleteGroup = useCallback(() => {
      if (!groupId || !data?.isAdmin) return;
      const title = data.groupInfo?.name ?? null;
      deleteGroup(groupId, {
        onSuccess: () => {
          void navigate('/');
          showTrashUndo({ kind: 'group', id: groupId, title });
        },
        onError: (error: Error) => onErrorMessage(`Fehler beim Löschen: ${error.message}`),
      });
    }, [
      groupId,
      data?.isAdmin,
      data?.groupInfo?.name,
      deleteGroup,
      navigate,
      onErrorMessage,
      showTrashUndo,
    ]);

    // Error branch first: a failed query has no `data`, so the `!data` bail
    // below used to swallow it and render a blank page (GlitchTip #590).
    if (isErrorDetails) {
      // 403 is the designed answer for a non-member, not a fault — say so
      // plainly instead of showing a red error box.
      if (isApiErrorWithStatus(errorDetails, 403)) {
        return (
          <ProjectNotice>
            <div className="rounded-md border border-grey-200 bg-grey-50 p-lg text-center dark:border-grey-700 dark:bg-grey-800/40">
              <p className="text-base font-medium text-grey-900 dark:text-grey-100">
                Kein Zugriff auf dieses Projekt
              </p>
              <p className="mt-xs text-sm text-grey-600 dark:text-grey-400">
                {errorDetails?.message || 'Du bist nicht Mitglied dieses Projekts.'}
              </p>
              <button
                type="button"
                onClick={() => void navigate('/projekte')}
                className="mt-md text-sm font-medium underline text-grey-700 dark:text-grey-300"
              >
                Zu meinen Projekten
              </button>
            </div>
          </ProjectNotice>
        );
      }
      return (
        <ProjectNotice>
          <div className="rounded-md border border-red-200 bg-red-50 p-md text-sm text-red-700 dark:border-red-800 dark:bg-red-900/20 dark:text-red-400">
            Fehler beim Laden der Projektdetails: {errorDetails?.message || 'Unbekannter Fehler'}
          </div>
        </ProjectNotice>
      );
    }

    if (isLoadingDetails || !data) {
      return null;
    }

    return (
      <ProjectPage
        data={data}
        groupId={groupId}
        currentUserId={user?.id}
        currentUserName={user?.display_name ?? null}
        isDeletingGroup={isDeletingGroup}
        joinLinkCopied={joinLinkCopied}
        copyJoinLink={copyJoinLink}
        confirmDeleteGroup={confirmDeleteGroup}
        onlineUserIds={onlineUserIds}
        feedItems={feedItems}
        isLoadingSharedContent={isLoadingGroupContent}
        onUnshareContent={(contentId, contentType) => {
          if (!window.confirm('Aus dem Projekt entfernen?')) return;
          unshareContent.mutate(
            { contentId, contentType },
            {
              onSuccess: () => onSuccessMessage('Aus dem Projekt entfernt.'),
              onError: (error) => onErrorMessage(error.message),
            }
          );
        }}
        onSetShareWrite={(contentId, write) =>
          setShareWrite.mutate(
            { contentId, write },
            {
              onSuccess: () =>
                onSuccessMessage(
                  write
                    ? 'Mitglieder können jetzt bearbeiten.'
                    : 'Mitglieder können jetzt nur lesen.'
                ),
              onError: (error) => onErrorMessage(error.message),
            }
          )
        }
        refetchSharedContent={refetchGroupContent}
        onUploadAvatar={(file) => uploadAvatar(file)}
        onDeleteAvatar={() => deleteAvatar()}
        isUploadingAvatar={isUploadingAvatar || isDeletingAvatar}
        onAddLink={addLink}
        onUpdateLink={updateLink}
        onDeleteLink={deleteLink}
        isAddingLink={isAddingLink}
        isUpdatingLink={isUpdatingLink}
        onSuccessMessage={onSuccessMessage}
        onErrorMessage={onErrorMessage}
      />
    );
  }
);

export default GroupDetailSection;
