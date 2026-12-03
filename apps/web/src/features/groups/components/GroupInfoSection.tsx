import { type GroupEmailNotifications, type LandesverbandId } from '@gruenerator/contracts';
import {
  type GroupFeedItem,
  addableKey,
  canManageShare,
  hasAustauschContent,
  sharedContentKeys,
  useRegenerateJoinToken,
  useSetGroupArchived,
  useUpdateGroupInfo,
} from '@gruenerator/shared/groups';
import {
  Button,
  cn,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Popover,
  PopoverAnchor,
  PopoverContent,
  Sheet,
  SheetContent,
  SheetTitle,
  StatusBanner,
  useIsMobile,
} from '@gruenerator/ui';
import { memo, useCallback, useMemo, useRef, useState } from 'react';
import {
  HiDotsVertical,
  HiOutlineArchive,
  HiOutlineLink,
  HiOutlineLogout,
  HiOutlineMail,
  HiOutlinePhotograph,
  HiOutlineTrash,
  HiOutlineUserGroup,
  HiOutlineGlobeAlt,
  HiPencil,
  HiCheck,
  HiX,
} from 'react-icons/hi';
import { PiMagnifyingGlass, PiPlus } from 'react-icons/pi';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';

import { RobotAvatar } from '../../../components/common/RobotAvatar';
import { resolveApiAssetUrl } from '../../../utils/platform';
import { type GroupAudience } from '../hooks/useGroupRequests';
import {
  useCloneCanvasTemplate,
  useGroupMembers,
  useInviteToGroup,
  useLeaveGroup,
  getGroupInitials,
  type GroupLink,
} from '../hooks/useGroups';

import { AddExistingPicker, type PickerItem } from './AddExistingPicker';
import { AddLinkDialog } from './AddLinkDialog';
import { GroupContentArea } from './feed/GroupContentArea';
import { GroupColorPicker } from './GroupColorPicker';
import GroupJoinRequestsSection from './GroupJoinRequestsSection';
import GroupLinksSection from './GroupLinksSection';
import GroupMembersList from './GroupMembersList';
import GroupVisibilityDialog from './GroupVisibilityDialog';
import { ProjectAddMenu } from './ProjectAddMenu';
import { ProjectBoardTasksCard } from './ProjectBoardTasksCard';
import { ProjectChatComposer } from './ProjectChatComposer';
import { ProjectCloudSourcesCard } from './ProjectCloudSourcesCard';
import { ProjectEmailMenu } from './ProjectEmailMenu';
import { ProjectInstructionsCard } from './ProjectInstructionsCard';
import { ProjectKnowledgeList } from './ProjectKnowledgeList';
import { ProjectLandesverbandSelect } from './ProjectLandesverbandSelect';
import { ProjectMembersCard } from './ProjectMembersCard';
import { ProjectMemoryCard } from './ProjectMemoryCard';
import { ProjectRecipesCard } from './ProjectRecipesCard';
import { ProjectRecipesExclusiveSwitch } from './ProjectRecipesExclusiveSwitch';
import { ProjectTasksCard } from './ProjectTasksCard';
import { type ShareActions } from './shareActions';
import { ShareNoteDialog } from './ShareNoteDialog';

export interface GroupInfo {
  id?: string;
  name?: string;
  description?: string;
  created_by?: string;
  avatar_url?: string | null;
  links?: GroupLink[];
  is_public?: boolean;
  audience?: GroupAudience;
  group_type?: 'standard' | 'personal';
  is_system?: boolean;
  landesverband?: LandesverbandId | null | undefined;
  recipes_exclusive?: boolean | null | undefined;
  archived_at?: string | null;
  color?: string | null;
}

export interface GroupData {
  isAdmin?: boolean;
  membership?: {
    role?: string;
    email_notifications?: GroupEmailNotifications | null;
  };
  groupInfo?: GroupInfo;
  joinToken?: string;
  [key: string]: unknown;
}

interface GroupInfoSectionProps {
  data: GroupData | undefined;
  groupId: string;
  isEditingName: boolean;
  editedGroupName: string;
  setEditedGroupName: (name: string) => void;
  isEditingDescription: boolean;
  editedGroupDescription: string;
  setEditedGroupDescription: (description: string) => void;
  isUpdatingGroupName: boolean;
  isDeletingGroup: boolean;
  joinLinkCopied: boolean;
  getJoinUrl: () => string;
  copyJoinLink: () => void;
  startEditingName: () => void;
  cancelEditingName: () => void;
  saveGroupName: () => void;
  startEditingDescription: () => void;
  cancelEditingDescription: () => void;
  saveGroupDescription: () => void;
  confirmDeleteGroup: () => void;
  onlineUserIds?: Set<string>;
  feedItems: GroupFeedItem[];
  isLoadingSharedContent: boolean;
  onUnshareContent?: (contentId: string, contentType: string) => void;
  /** Docs, Sheets, Präsentationen, Boards: Mitglieder bearbeiten (`true`) oder lesen nur. */
  onSetShareWrite?: (contentId: string, write: boolean) => void;
  refetchSharedContent?: () => void;
  currentUserId?: string;
  currentUserName?: string | null;
  onUploadAvatar?: (file: File) => void;
  onDeleteAvatar?: () => void;
  isUploadingAvatar?: boolean;
  onAddLink?: (link: Omit<GroupLink, 'id'>) => void;
  onUpdateLink?: (data: Omit<GroupLink, 'id'> & { linkId: string }) => void;
  onDeleteLink?: (linkId: string) => void;
  isAddingLink?: boolean;
  isUpdatingLink?: boolean;
  onSuccessMessage?: (msg: string) => void;
  onErrorMessage?: (msg: string) => void;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const GroupInfoSection = memo(
  ({
    data,
    groupId,
    isEditingName,
    editedGroupName,
    setEditedGroupName,
    isEditingDescription,
    editedGroupDescription,
    setEditedGroupDescription,
    isUpdatingGroupName,
    isDeletingGroup,
    joinLinkCopied,
    getJoinUrl,
    copyJoinLink,
    startEditingName,
    cancelEditingName,
    saveGroupName,
    startEditingDescription,
    cancelEditingDescription,
    saveGroupDescription,
    confirmDeleteGroup,
    onlineUserIds,
    feedItems,
    isLoadingSharedContent,
    onUnshareContent,
    onSetShareWrite,
    refetchSharedContent,
    currentUserId,
    currentUserName,
    onUploadAvatar,
    onDeleteAvatar,
    isUploadingAvatar,
    onAddLink,
    onUpdateLink,
    onDeleteLink,
    isAddingLink,
    isUpdatingLink,
    onSuccessMessage,
    onErrorMessage,
  }: GroupInfoSectionProps) => {
    const navigate = useNavigate();
    const { members, isLoadingMembers, isErrorMembers } = useGroupMembers(groupId, {
      isActive: true,
    });
    const [membersDialogOpen, setMembersDialogOpen] = useState(false);
    const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
    const [showLeaveConfirm, setShowLeaveConfirm] = useState(false);
    const [showVisibilityDialog, setShowVisibilityDialog] = useState(false);
    const cloneTemplate = useCloneCanvasTemplate();

    // Invite-by-email dialog (team Gruppen only).
    const inviteToGroup = useInviteToGroup();
    const [showInviteDialog, setShowInviteDialog] = useState(false);
    const regenerateJoinToken = useRegenerateJoinToken(groupId);
    // Erster Klick fragt nach, zweiter erneuert: der alte Link wird ungültig.
    const [confirmRenewLink, setConfirmRenewLink] = useState(false);
    const renewJoinLink = useCallback(() => {
      regenerateJoinToken.mutate(undefined, {
        onSuccess: () => {
          setConfirmRenewLink(false);
          onSuccessMessage?.('Neuer Einladungslink erstellt');
        },
        onError: (err) =>
          onErrorMessage?.(err.message || 'Einladungslink konnte nicht erneuert werden.'),
      });
    }, [regenerateJoinToken, onSuccessMessage, onErrorMessage]);
    const [inviteEmails, setInviteEmails] = useState<string[]>([]);
    const [inviteDraft, setInviteDraft] = useState('');
    const [inviteError, setInviteError] = useState('');
    const addInviteEmail = useCallback(() => {
      const value = inviteDraft.trim().toLowerCase();
      if (!value) return;
      if (!EMAIL_RE.test(value)) {
        setInviteError('Ungültige E-Mail-Adresse.');
        return;
      }
      setInviteEmails((prev) => (prev.includes(value) ? prev : [...prev, value]));
      setInviteDraft('');
      setInviteError('');
    }, [inviteDraft]);
    const openInviteDialog = useCallback(() => {
      setInviteEmails([]);
      setInviteDraft('');
      setInviteError('');
      setShowInviteDialog(true);
    }, []);
    const submitInvites = useCallback(() => {
      const pending = inviteDraft.trim().toLowerCase();
      const emails =
        pending && EMAIL_RE.test(pending) && !inviteEmails.includes(pending)
          ? [...inviteEmails, pending]
          : inviteEmails;
      if (emails.length === 0) return;
      inviteToGroup.mutate(
        { groupId, emails },
        {
          onSuccess: (res) => {
            setShowInviteDialog(false);
            onSuccessMessage?.(
              `${res.sent} Einladung${res.sent === 1 ? '' : 'en'} versendet.` +
                (res.failed.length ? ` ${res.failed.length} fehlgeschlagen.` : '')
            );
          },
          onError: (err) =>
            onErrorMessage?.(
              (err as Error)?.message || 'Einladungen konnten nicht versendet werden.'
            ),
        }
      );
    }, [inviteDraft, inviteEmails, inviteToGroup, groupId, onSuccessMessage, onErrorMessage]);

    const handleCloneTemplate = useCallback(
      (templateId: string) => {
        if (cloneTemplate.isPending) return;
        cloneTemplate.mutate(templateId, {
          onSuccess: ({ newCanvasId }) => {
            if (newCanvasId) void navigate(`/studio/canvas/${newCanvasId}`);
          },
          onError: (err) => {
            console.error('[GroupInfoSection] Failed to clone Vorlage:', err);
          },
        });
      },
      [cloneTemplate, navigate]
    );
    // „Vorhandenes hinzufügen“: am Hinzufügen-Knopf verankert (teilt sofort), aus dem
    // „+“ bei Dateien und Notebooks als Dialog (teilt sofort), aus dem Feed-Composer ebenfalls als Dialog
    // (wählt nur aus; der Composer teilt beim Posten).
    // Auf dem Handy kommen beide als Sheet von unten.
    const [picker, setPicker] = useState<'menu' | 'dialog' | 'composer' | null>(null);
    const isMobile = useIsMobile();
    // Wohin die Auswahl aus dem Composer-Dialog zurückgeht.
    const composerPick = useRef<((items: PickerItem[]) => void) | null>(null);
    const [linkOpen, setLinkOpen] = useState(false);
    // Die gerade hinzugefügte Freigabe, zu der „Notiz schreiben“ eine Notiz setzt.
    const [noteKey, setNoteKey] = useState<string | null>(null);
    const avatarInputRef = useRef<HTMLInputElement>(null);
    const [avatarTimestamp, setAvatarTimestamp] = useState(Date.now());

    const handleAvatarFileChange = useCallback(
      (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (file && onUploadAvatar) {
          onUploadAvatar(file);
          setAvatarTimestamp(Date.now());
        }
        if (avatarInputRef.current) avatarInputRef.current.value = '';
      },
      [onUploadAvatar]
    );

    const onlineMembers = useMemo(
      () =>
        members?.filter(
          (m) => onlineUserIds?.has(m.user_id) || String(m.user_id) === String(currentUserId)
        ) ?? [],
      [members, onlineUserIds, currentUserId]
    );
    const onlineCount = onlineMembers.length;
    const memberCount = members?.length ?? 0;
    // System group: every user is a member, no member info, only instance
    // admins (`isAdmin` there) share. Hides all team chrome. Every other project
    // offers it — a project is used alone or with others, whatever its stored
    // `group_type`; members can be invited at any time.
    const isSystem = data?.groupInfo?.is_system === true;
    const isTeam = !isSystem;
    // „Für das Team" only makes sense once somebody else is in; the Austausch tab also stays
    // while posts exist (a project back to one member keeps its history).
    const hasOthers = memberCount > 1;
    // Archived projects stay readable but take no new content (the server enforces it too).
    const isArchived = !!data?.groupInfo?.archived_at;
    const canShare = (!isSystem || !!data?.isAdmin) && !isArchived;
    const setArchived = useSetGroupArchived(groupId);
    const updateInfo = useUpdateGroupInfo(groupId);
    const toggleArchived = useCallback(() => {
      const next = !isArchived;
      setArchived.mutate(next, {
        onSuccess: () =>
          onSuccessMessage?.(next ? 'Projekt archiviert.' : 'Projekt wiederhergestellt.'),
        onError: (err: Error) =>
          onErrorMessage?.(err.message || 'Projekt konnte nicht geändert werden.'),
      });
    }, [isArchived, setArchived, onSuccessMessage, onErrorMessage]);
    const groupLinks = data?.groupInfo?.links ?? [];
    // Chats gibt es in Projekten und Gruppen, nicht im System-Projekt „Grünerator".
    const showChats = canShare && !isSystem;
    const hasAustauschTab = isSystem || hasOthers || hasAustauschContent(feedItems);
    // Die Suche im Austausch öffnet sich über das Projektmenü; jeder Klick zählt hoch.
    const [austauschSearchSignal, setAustauschSearchSignal] = useState(0);
    // Beiträge gehören in den Austausch; alles andere steht als Zeile da.
    // Rezepte und Notebooks haben je eine eigene Karte, „Dateien" ist der Rest.
    const recipeItems = useMemo(() => feedItems.filter((i) => i.kind === 'recipe'), [feedItems]);
    const notebookItems = useMemo(
      () => feedItems.filter((i) => i.kind === 'notebook'),
      [feedItems]
    );
    const fileItems = useMemo(
      () =>
        feedItems.filter((i) => i.kind !== 'post' && i.kind !== 'recipe' && i.kind !== 'notebook'),
      [feedItems]
    );
    const boardItems = useMemo(
      () => feedItems.filter((i) => i.kind === 'board').map((i) => ({ id: i.id, title: i.title })),
      [feedItems]
    );
    const sharedKeys = useMemo(() => sharedContentKeys(feedItems), [feedItems]);
    // Wer verwalten darf, entscheidet dieselbe Regel wie auf dem Server
    // (`updateContentPermissions`, `removeGroupContent`): Admin oder die Person,
    // die geteilt hat.
    const isAdmin = !!data?.isAdmin;
    const shareActions = useMemo<ShareActions | null>(() => {
      if (!onUnshareContent || !onSetShareWrite) return null;
      const canManage = (item: GroupFeedItem) => canManageShare(item, isAdmin, currentUserId);
      return {
        canManage,
        canRemove: canManage,
        onSetWrite: (item, write) => onSetShareWrite(item.id, write),
        onRemove: (item) => onUnshareContent(item.id, item.contentType),
      };
    }, [isAdmin, currentUserId, onUnshareContent, onSetShareWrite]);
    const noteShareId = noteKey
      ? (feedItems.find((i) => i.key === noteKey)?.share?.shareId ?? null)
      : null;

    const handleAdded = useCallback(
      (items: PickerItem[], done: boolean) => {
        refetchSharedContent?.();
        if (!done) return;
        setPicker(null);
        const [only] = items;
        if (items.length === 1 && only) {
          // 8 s statt der 4 s von sonner: genug Zeit, die Aktion zu lesen und zu treffen.
          toast('Zum Projekt hinzugefügt', {
            duration: 8000,
            action: { label: 'Notiz schreiben', onClick: () => setNoteKey(addableKey(only)) },
          });
        } else {
          toast(
            items.length === 1 ? 'Zum Projekt hinzugefügt' : `${items.length} Inhalte hinzugefügt`
          );
        }
      },
      [refetchSharedContent]
    );

    // Dieselben Einträge stehen am Kopf-Knopf und als „+“ bei den Dateien.
    const addMenuProps = {
      groupId,
      ...(data?.isAdmin && onAddLink && { onAddLink: () => setLinkOpen(true) }),
      onFileAdded: (count: number) => {
        refetchSharedContent?.();
        onSuccessMessage?.(count === 1 ? 'Datei hinzugefügt.' : `${count} Dateien hinzugefügt.`);
      },
      onTextAdded: () => {
        refetchSharedContent?.();
        onSuccessMessage?.('Text hinzugefügt.');
      },
      onError: (message: string) => onErrorMessage?.(message),
    };

    const pickerContent = (
      <AddExistingPicker
        groupId={groupId}
        sharedKeys={sharedKeys}
        currentUserId={currentUserId ?? null}
        writeDocuments={isTeam}
        onAdded={handleAdded}
        onPick={
          picker === 'composer'
            ? (items) => {
                composerPick.current?.(items);
                setPicker(null);
              }
            : undefined
        }
      />
    );

    // Leaving is a member action, not an admin one: everybody except the
    // creator can leave (the backend rejects the creator — they must delete).
    const createdBy = data?.groupInfo?.created_by;
    const canLeave =
      isTeam && !!currentUserId && !!createdBy && String(createdBy) !== String(currentUserId);
    // System group, plain member, no Austausch yet: nothing to offer.
    const hasOptionsMenu = hasAustauschTab || isTeam || !!data?.isAdmin;
    const leaveGroup = useLeaveGroup();
    const handleLeaveGroup = useCallback(() => {
      setShowLeaveConfirm(false);
      leaveGroup.mutate(groupId, {
        onSuccess: () => {
          onSuccessMessage?.('Projekt verlassen.');
          void navigate('/');
        },
        onError: (err: Error) =>
          onErrorMessage?.(err.message || 'Projekt konnte nicht verlassen werden.'),
      });
    }, [leaveGroup, groupId, navigate, onSuccessMessage, onErrorMessage]);

    const handleSaveBoth = useCallback(() => {
      saveGroupName();
      saveGroupDescription();
    }, [saveGroupName, saveGroupDescription]);

    const handleCancelBoth = useCallback(() => {
      cancelEditingName();
      cancelEditingDescription();
    }, [cancelEditingName, cancelEditingDescription]);

    const handleStartEditingBoth = useCallback(() => {
      startEditingName();
      startEditingDescription();
    }, [startEditingName, startEditingDescription]);

    const handleGroupNameChange = useCallback(
      (e: React.ChangeEvent<HTMLInputElement>) => {
        setEditedGroupName(e.target.value);
      },
      [setEditedGroupName]
    );

    const handleGroupDescriptionChange = useCallback(
      (e: React.ChangeEvent<HTMLTextAreaElement>) => {
        setEditedGroupDescription(e.target.value);
      },
      [setEditedGroupDescription]
    );

    const handleTextareaAutoResize = useCallback((e: React.FormEvent<HTMLTextAreaElement>) => {
      const target = e.target as HTMLTextAreaElement;
      target.style.height = 'auto';
      target.style.height = target.scrollHeight + 2 + 'px';
    }, []);

    return (
      <>
        {isArchived && (
          <StatusBanner variant="info" className="mb-md">
            Dieses Projekt ist archiviert. Chats und Inhalte bleiben lesbar, neue Beiträge, Chats
            und Freigaben sind nicht möglich.
            {data?.isAdmin ? ' Über das Menü kannst du es wiederherstellen.' : ''}
          </StatusBanner>
        )}
        <div className="mb-lg flex flex-wrap items-center justify-between gap-md">
          <div className="flex min-w-0 flex-1 items-center gap-md">
            <div className="relative group/avatar shrink-0">
              {data?.groupInfo?.avatar_url ? (
                <img
                  src={resolveApiAssetUrl(
                    `/api/auth/groups/${groupId}/avatar?t=${avatarTimestamp}`
                  )}
                  alt={data?.groupInfo?.name || 'Projekt'}
                  className="size-16 max-sm:size-12 rounded-full object-cover ring-2 ring-grey-200 dark:ring-grey-700"
                />
              ) : (
                <div className="size-16 max-sm:size-12 rounded-full bg-primary-100 dark:bg-primary-900/30 ring-2 ring-grey-200 dark:ring-grey-700 flex items-center justify-center">
                  <span className="text-xl font-bold text-primary-600 dark:text-primary-400">
                    {getGroupInitials(data?.groupInfo?.name)}
                  </span>
                </div>
              )}
              {data?.isAdmin && onUploadAvatar && (
                <button
                  type="button"
                  className="absolute inset-0 flex items-center justify-center rounded-full bg-black/0 group-hover/avatar:bg-black/40 group-focus-within/avatar:bg-black/40 transition-colors cursor-pointer border-none"
                  onClick={() => avatarInputRef.current?.click()}
                  disabled={isUploadingAvatar}
                  aria-label="Bild ändern"
                >
                  <HiOutlinePhotograph className="size-5 text-white opacity-0 group-hover/avatar:opacity-100 group-focus-within/avatar:opacity-100 transition-opacity" />
                </button>
              )}
              {isUploadingAvatar && (
                <div className="absolute inset-0 flex items-center justify-center rounded-full bg-black/40">
                  <div className="size-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                </div>
              )}
            </div>
            <input
              ref={avatarInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              className="hidden"
              onChange={handleAvatarFileChange}
            />

            {isEditingName ? (
              <div className="flex flex-col gap-sm flex-1 min-w-0">
                <input
                  type="text"
                  value={editedGroupName}
                  onChange={handleGroupNameChange}
                  className="w-full rounded-md border-2 border-primary-500 bg-background px-sm py-xs text-2xl font-bold text-foreground focus:outline-none focus:ring-2 focus:ring-primary-500/20"
                  placeholder="Name"
                  maxLength={100}

                  // eslint-disable-next-line jsx-a11y/no-autofocus -- inline name edit, opened by the user
                  autoFocus
                  aria-label="Name bearbeiten"
                />
                <textarea
                  value={editedGroupDescription}
                  onChange={handleGroupDescriptionChange}
                  className="w-full rounded-md border border-grey-300 dark:border-grey-600 bg-background px-sm py-xs text-sm resize-none overflow-hidden focus:outline-none focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500"
                  placeholder="Beschreibung (optional)..."
                  maxLength={500}
                  disabled={isUpdatingGroupName}
                  style={{ minHeight: 'auto' }}
                  onInput={handleTextareaAutoResize}
                />
                {editedGroupDescription.length >= 450 && (
                  <div className="text-xs text-foreground">
                    {editedGroupDescription.length}/500 Zeichen
                  </div>
                )}
                <ProjectLandesverbandSelect
                  groupId={groupId}
                  audience={data?.groupInfo?.audience}
                  current={data?.groupInfo?.landesverband}
                  {...(onSuccessMessage && { onSuccessMessage })}
                  {...(onErrorMessage && { onErrorMessage })}
                />
                {!isSystem && (
                  <ProjectRecipesExclusiveSwitch
                    groupId={groupId}
                    checked={data?.groupInfo?.recipes_exclusive === true}
                    {...(onSuccessMessage && { onSuccessMessage })}
                    {...(onErrorMessage && { onErrorMessage })}
                  />
                )}
                {!isSystem && (
                  <div className="flex flex-col gap-xs">
                    <span className="text-xs font-medium text-grey-600 dark:text-grey-300">
                      Farbe der Kachel
                    </span>
                    <GroupColorPicker
                      value={data?.groupInfo?.color}
                      disabled={updateInfo.isPending}
                      onChange={(color) =>
                        updateInfo.mutate(
                          { color },
                          {
                            onError: (err: Error) =>
                              onErrorMessage?.(
                                err.message || 'Farbe konnte nicht gespeichert werden.'
                              ),
                          }
                        )
                      }
                    />
                  </div>
                )}
                <div className="flex gap-xs">
                  <Button
                    variant="default"
                    size="icon-xs"
                    onClick={handleSaveBoth}
                    disabled={!editedGroupName.trim() || isUpdatingGroupName}
                    title="Speichern"
                  >
                    <HiCheck />
                  </Button>
                  <Button
                    variant="outline"
                    size="icon-xs"
                    onClick={handleCancelBoth}
                    disabled={isUpdatingGroupName}
                    title="Abbrechen"
                  >
                    <HiX />
                  </Button>
                </div>
              </div>
            ) : (
              <div className="flex flex-col justify-center min-w-0">
                <div className="flex items-center gap-sm">
                  <h1 className="text-3xl max-md:text-xl font-semibold text-foreground-heading m-0 truncate">
                    {data?.groupInfo?.name}
                  </h1>
                </div>
                <p className="text-[15px] text-muted-foreground mt-xs m-0">
                  {isSystem
                    ? 'Für alle im Grünerator'
                    : // Ohne geladene Liste keine Zahl — „0 Mitglieder" wäre falsch.
                      isLoadingMembers || isErrorMembers
                      ? 'Projekt'
                      : `Projekt · ${memberCount} ${memberCount === 1 ? 'Mitglied' : 'Mitglieder'}`}
                </p>
                {isTeam && data?.groupInfo?.description && (
                  <p className="m-0 mt-xs line-clamp-2 whitespace-pre-wrap text-sm text-muted-foreground">
                    {data.groupInfo.description}
                  </p>
                )}
              </div>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-sm">
            {isTeam && !isLoadingMembers && onlineCount > 0 && (
              <span
                className="hidden sm:inline-flex items-center -space-x-1.5"
                aria-label={`${onlineCount} online`}
              >
                {onlineMembers.slice(0, 5).map((member) => (
                  <RobotAvatar
                    key={member.user_id}
                    robotId={member.avatar_robot_id}
                    sizePx={28}
                    className="size-7 ring-2 ring-background"
                    alt=""
                  />
                ))}
                {onlineCount > 5 && (
                  <span className="flex items-center justify-center size-7 rounded-full ring-2 ring-background bg-grey-200 dark:bg-grey-700 text-[0.6rem] font-semibold text-grey-600 dark:text-grey-300">
                    +{onlineCount - 5}
                  </span>
                )}
              </span>
            )}
            {canShare && (
              <Popover
                open={picker === 'menu' && !isMobile}
                onOpenChange={(open) => !open && setPicker(null)}
              >
                <PopoverAnchor asChild>
                  <div className="flex">
                    {isSystem ? (
                      <Button
                        variant="brand"
                        onClick={() => setPicker('menu')}
                        className="max-sm:size-9 max-sm:rounded-full max-sm:p-0"
                      >
                        <PiPlus aria-hidden />
                        <span className="max-sm:sr-only">Hinzufügen</span>
                      </Button>
                    ) : (
                      <ProjectAddMenu {...addMenuProps} onPickExisting={() => setPicker('menu')} />
                    )}
                  </div>
                </PopoverAnchor>
                <PopoverContent
                  align="end"
                  sideOffset={8}
                  className="w-[min(500px,calc(100vw-2rem))] overflow-hidden rounded-xl p-0"
                >
                  {pickerContent}
                </PopoverContent>
              </Popover>
            )}
            {isTeam && hasOthers && (
              <ProjectEmailMenu
                groupId={groupId}
                level={data?.membership?.email_notifications}
                onSuccessMessage={onSuccessMessage}
                onErrorMessage={onErrorMessage}
              />
            )}
            {hasOptionsMenu && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="outline"
                    size="icon"
                    className="rounded-full"
                    aria-label="Projektoptionen"
                  >
                    <HiDotsVertical />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {hasAustauschTab && (
                    <>
                      <DropdownMenuItem onClick={() => setAustauschSearchSignal((n) => n + 1)}>
                        <PiMagnifyingGlass className="size-4 mr-xs" />
                        Im Austausch suchen
                      </DropdownMenuItem>
                      {isTeam && <DropdownMenuSeparator />}
                    </>
                  )}
                  {isTeam && (
                    <>
                      <DropdownMenuItem onClick={() => setMembersDialogOpen(true)}>
                        <HiOutlineUserGroup className="size-4 mr-xs" />
                        Mitglieder verwalten ({memberCount})
                      </DropdownMenuItem>
                    </>
                  )}
                  {data?.isAdmin && (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        onClick={handleStartEditingBoth}
                        disabled={isUpdatingGroupName}
                      >
                        <HiPencil className="size-4 mr-xs" />
                        Bearbeiten
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onClick={() => avatarInputRef.current?.click()}
                        disabled={isUploadingAvatar}
                      >
                        <HiOutlinePhotograph className="size-4 mr-xs" />
                        Bild ändern
                      </DropdownMenuItem>
                      {data?.groupInfo?.avatar_url && onDeleteAvatar && (
                        <DropdownMenuItem onClick={onDeleteAvatar} disabled={isUploadingAvatar}>
                          <HiOutlineTrash className="size-4 mr-xs" />
                          Bild entfernen
                        </DropdownMenuItem>
                      )}
                      {isTeam && !isArchived && (
                        <DropdownMenuItem onClick={openInviteDialog}>
                          <HiOutlineMail className="size-4 mr-xs" />
                          Per E-Mail einladen
                        </DropdownMenuItem>
                      )}
                      {isTeam && !isArchived && data?.joinToken && (
                        <DropdownMenuItem onClick={copyJoinLink}>
                          <HiOutlineLink className="size-4 mr-xs" />
                          {joinLinkCopied ? 'Kopiert!' : 'Einladungslink kopieren'}
                        </DropdownMenuItem>
                      )}
                      {isTeam && (
                        <DropdownMenuItem onClick={() => setShowVisibilityDialog(true)}>
                          <HiOutlineGlobeAlt className="size-4 mr-xs" />
                          {data?.groupInfo?.is_public
                            ? 'Öffentlich (verwalten)'
                            : 'Öffentlich machen'}
                        </DropdownMenuItem>
                      )}
                      {!isSystem && (
                        <>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            onClick={toggleArchived}
                            disabled={setArchived.isPending}
                          >
                            <HiOutlineArchive className="size-4 mr-xs" />
                            {isArchived ? 'Wiederherstellen' : 'Archivieren'}
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onClick={() => setShowDeleteConfirm(true)}
                            disabled={isDeletingGroup || isUpdatingGroupName}
                            className="text-red-600 dark:text-red-400 focus:text-red-600 dark:focus:text-red-400"
                          >
                            <HiOutlineTrash className="size-4 mr-xs" />
                            Projekt löschen
                          </DropdownMenuItem>
                        </>
                      )}
                    </>
                  )}
                  {canLeave && (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        onClick={() => setShowLeaveConfirm(true)}
                        disabled={leaveGroup.isPending}
                        className="text-red-600 dark:text-red-400 focus:text-red-600 dark:focus:text-red-400"
                      >
                        <HiOutlineLogout className="size-4 mr-xs" />
                        Projekt verlassen
                      </DropdownMenuItem>
                    </>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
        </div>

        {isTeam && data?.isAdmin && (
          <GroupJoinRequestsSection
            groupId={groupId}
            isAdmin={!!data?.isAdmin}
            onSuccessMessage={onSuccessMessage ?? (() => {})}
            onErrorMessage={onErrorMessage ?? (() => {})}
          />
        )}

        <GroupContentArea
          groupId={groupId}
          groupName={data?.groupInfo?.name ?? ''}
          items={feedItems}
          isLoading={isLoadingSharedContent}
          isAdmin={!!data?.isAdmin}
          hasAustausch={hasAustauschTab}
          searchSignal={austauschSearchSignal}
          isSystem={isSystem}
          currentUserId={currentUserId ?? null}
          currentUserName={currentUserName ?? null}
          members={members ?? []}
          onPickExisting={
            canShare
              ? (onPicked) => {
                  composerPick.current = onPicked;
                  setPicker('composer');
                }
              : null
          }
          actions={shareActions}
          onUseTemplate={handleCloneTemplate}
          cloningId={cloneTemplate.isPending ? (cloneTemplate.variables ?? null) : null}
          overviewMain={
            showChats ? (
              <>
                <ProjectChatComposer groupId={groupId} />
              </>
            ) : null
          }
          sidebar={({ onDiscuss }) => (
            <>
              {!isSystem && (
                <ProjectInstructionsCard
                  groupId={groupId}
                  isAdmin={!!data?.isAdmin}
                  onSuccessMessage={onSuccessMessage}
                  onErrorMessage={onErrorMessage}
                />
              )}
              {/* Projekt-Gedächtnis: die eigenen Einträge für Chats hier. Nicht im
                  System-Projekt — dort gibt es keine Chats. */}
              {!isSystem && <ProjectMemoryCard groupId={groupId} />}
              {!isSystem && (
                <ProjectTasksCard groupId={groupId} archived={!!data?.groupInfo?.archived_at} />
              )}
              {/* Im System-Projekt nur, wenn es etwas zu zeigen oder anzulegen gibt. */}
              {(!isSystem || canShare || recipeItems.length > 0) && (
                <ProjectRecipesCard
                  groupId={groupId}
                  items={recipeItems}
                  landesverband={data?.groupInfo?.landesverband}
                  canAdd={canShare}
                  actions={shareActions}
                  onDiscuss={onDiscuss}
                />
              )}
              {(notebookItems.length > 0 || (canShare && !isSystem)) && (
                <ProjectKnowledgeList
                  title="Notebooks"
                  emptyText="Noch kein Notebook. Füge mit „+“ eins hinzu, dann können Chats in diesem Projekt darin suchen."
                  items={notebookItems}
                  onUseTemplate={handleCloneTemplate}
                  actions={shareActions}
                  onDiscuss={onDiscuss}
                  addMenu={
                    canShare && !isSystem ? (
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        className="rounded-full"
                        aria-label="Notebook hinzufügen"
                        title="Notebook hinzufügen"
                        onClick={() => setPicker('dialog')}
                      >
                        <PiPlus aria-hidden />
                      </Button>
                    ) : null
                  }
                />
              )}
              {!isSystem && (
                <ProjectBoardTasksCard
                  groupId={groupId}
                  boards={boardItems}
                  canLink={!!data?.isAdmin && !isArchived}
                  onErrorMessage={onErrorMessage}
                />
              )}
              <ProjectKnowledgeList
                items={fileItems}
                onUseTemplate={handleCloneTemplate}
                actions={shareActions}
                onDiscuss={onDiscuss}
                addMenu={
                  canShare && !isSystem ? (
                    <ProjectAddMenu
                      {...addMenuProps}
                      compact
                      // Kein Anker am Kopf-Knopf hier: der Picker kommt als Dialog.
                      onPickExisting={() => setPicker('dialog')}
                    />
                  ) : null
                }
              />
              {!isSystem && (
                <ProjectCloudSourcesCard
                  groupId={groupId}
                  isAdmin={!!data?.isAdmin}
                  archived={isArchived}
                />
              )}
              {onUpdateLink && onDeleteLink && groupLinks.length > 0 && (
                <div id="abschnitt-links" className="scroll-mt-lg">
                  <GroupLinksSection
                    links={groupLinks}
                    isAdmin={!!data?.isAdmin}
                    onUpdateLink={onUpdateLink}
                    onDeleteLink={onDeleteLink}
                    isUpdatingLink={!!isUpdatingLink}
                  />
                </div>
              )}
              {isTeam && (
                <ProjectMembersCard
                  members={members ?? []}
                  onShowMembers={() => setMembersDialogOpen(true)}
                />
              )}
            </>
          )}
        />

        <Dialog
          open={(picker === 'composer' || picker === 'dialog') && !isMobile}
          onOpenChange={(open) => !open && setPicker(null)}
        >
          <DialogContent
            showCloseButton={false}
            className="gap-0 overflow-hidden p-0 sm:max-w-[500px]"
          >
            <DialogTitle className="sr-only">Vorhandenes hinzufügen</DialogTitle>
            {pickerContent}
          </DialogContent>
        </Dialog>
        <Sheet open={picker !== null && isMobile} onOpenChange={(open) => !open && setPicker(null)}>
          <SheetContent
            side="bottom"
            showCloseButton={false}
            // Kein Autofokus: sonst schiebt die Tastatur die Liste weg, bevor man sie sieht.
            onOpenAutoFocus={(e) => e.preventDefault()}
            className="gap-0 overflow-hidden rounded-t-2xl p-0 pb-[env(safe-area-inset-bottom)] outline-none"
          >
            <SheetTitle className="sr-only">Vorhandenes hinzufügen</SheetTitle>
            <div className="mx-auto mt-2 h-1 w-10 rounded-full bg-grey-300 dark:bg-grey-600" />
            {pickerContent}
          </SheetContent>
        </Sheet>
        {linkOpen && onAddLink && (
          <AddLinkDialog
            onClose={() => setLinkOpen(false)}
            onAddLink={onAddLink}
            isAddingLink={isAddingLink}
          />
        )}
        {noteKey && (
          <ShareNoteDialog
            groupId={groupId}
            shareId={noteShareId}
            onClose={() => setNoteKey(null)}
          />
        )}

        {isTeam && data?.isAdmin && (
          <GroupVisibilityDialog
            groupId={groupId}
            isOpen={showVisibilityDialog}
            onClose={() => setShowVisibilityDialog(false)}
            currentIsPublic={data?.groupInfo?.is_public ?? false}
            currentAudience={(data?.groupInfo?.audience as GroupAudience) ?? 'all'}
            onSuccessMessage={onSuccessMessage ?? (() => {})}
            onErrorMessage={onErrorMessage ?? (() => {})}
          />
        )}

        {isTeam && (
          <Dialog open={showInviteDialog} onOpenChange={setShowInviteDialog}>
            <DialogContent className="sm:max-w-[28rem]">
              <DialogHeader>
                <DialogTitle>Einladen</DialogTitle>
                <DialogDescription>
                  Eingeladene erhalten eine E-Mail mit einem Beitrittslink zu diesem Projekt.
                </DialogDescription>
              </DialogHeader>
              <div className="flex flex-col gap-xs">
                <div className="flex flex-wrap items-center gap-1.5 rounded-md border border-grey-300 dark:border-grey-600 bg-background px-sm py-xs focus-within:ring-2 focus-within:ring-primary-500/20 focus-within:border-primary-500">
                  {inviteEmails.map((email) => (
                    <span
                      key={email}
                      className="inline-flex items-center gap-1 rounded-full bg-primary-100 px-2 py-0.5 text-xs text-primary-800 dark:bg-primary-900/40 dark:text-primary-200"
                    >
                      {email}
                      <button
                        type="button"
                        onClick={() => setInviteEmails((prev) => prev.filter((e) => e !== email))}
                        aria-label={`${email} entfernen`}
                        className="rounded-full p-0.5 hover:bg-primary-500/20"
                      >
                        <HiX className="size-3" />
                      </button>
                    </span>
                  ))}
                  <input
                    type="email"
                    value={inviteDraft}
                    onChange={(e) => {
                      setInviteDraft(e.target.value);
                      if (inviteError) setInviteError('');
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ',') {
                        e.preventDefault();
                        addInviteEmail();
                      }
                    }}
                    onBlur={addInviteEmail}
                    className="min-w-[8rem] flex-1 bg-transparent py-0.5 text-sm focus:outline-none"
                    placeholder={inviteEmails.length === 0 ? 'name@beispiel.de' : ''}
                  />
                </div>
                {inviteError ? (
                  <span className="text-xs text-red-600 dark:text-red-400">{inviteError}</span>
                ) : (
                  <span className="text-xs text-grey-500">Mit Enter oder Komma hinzufügen.</span>
                )}
              </div>
              {data?.joinToken && (
                <div className="flex flex-col items-start gap-xs">
                  <div className="flex flex-wrap gap-xs">
                    <Button variant="outline" onClick={copyJoinLink}>
                      <HiOutlineLink aria-hidden />
                      {joinLinkCopied ? 'Kopiert!' : 'Einladungslink kopieren'}
                    </Button>
                    {confirmRenewLink ? (
                      <>
                        <Button
                          variant="outline"
                          onClick={renewJoinLink}
                          disabled={regenerateJoinToken.isPending}
                        >
                          {regenerateJoinToken.isPending ? 'Wird erneuert...' : 'Erneuern'}
                        </Button>
                        <Button variant="ghost" onClick={() => setConfirmRenewLink(false)}>
                          Abbrechen
                        </Button>
                      </>
                    ) : (
                      <Button variant="ghost" onClick={() => setConfirmRenewLink(true)}>
                        Link erneuern
                      </Button>
                    )}
                  </div>
                  {confirmRenewLink && (
                    <span role="status" className="text-xs text-grey-500">
                      Der bisherige Link wird ungültig, auch in schon verschickten Einladungen.
                    </span>
                  )}
                </div>
              )}
              <DialogFooter className="gap-xs">
                <Button variant="outline" onClick={() => setShowInviteDialog(false)}>
                  Abbrechen
                </Button>
                <Button
                  onClick={submitInvites}
                  disabled={
                    inviteToGroup.isPending || (inviteEmails.length === 0 && !inviteDraft.trim())
                  }
                >
                  {inviteToGroup.isPending ? 'Wird gesendet...' : 'Einladen'}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        )}

        <Dialog open={showDeleteConfirm} onOpenChange={setShowDeleteConfirm}>
          <DialogContent className="sm:max-w-[24rem]">
            <DialogHeader>
              <DialogTitle>Projekt löschen</DialogTitle>
              <DialogDescription>
                {`${data?.groupInfo?.name ? `„${data.groupInfo.name}“` : 'Dieses Projekt'} wird ${
                  hasOthers ? 'für alle Mitglieder ' : ''
                }in den Papierkorb verschoben und kann 30 Tage lang wiederhergestellt werden.`}
              </DialogDescription>
            </DialogHeader>
            <DialogFooter className="gap-xs">
              <Button variant="outline" onClick={() => setShowDeleteConfirm(false)}>
                Abbrechen
              </Button>
              <Button
                variant="destructive"
                onClick={() => {
                  setShowDeleteConfirm(false);
                  confirmDeleteGroup();
                }}
                disabled={isDeletingGroup}
              >
                Löschen
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog open={showLeaveConfirm} onOpenChange={setShowLeaveConfirm}>
          <DialogContent className="sm:max-w-[24rem]">
            <DialogHeader>
              <DialogTitle>Projekt verlassen</DialogTitle>
              <DialogDescription>
                Du verlierst den Zugriff auf alle Inhalte dieses Projekts, auch auf Team-Chats, die
                du begonnen hast: sie bleiben in dem Projekt. Das Projekt selbst und deine privaten
                Inhalte bleiben bestehen. Ein erneuter Beitritt ist nur über eine neue Einladung
                möglich.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter className="gap-xs">
              <Button variant="outline" onClick={() => setShowLeaveConfirm(false)}>
                Abbrechen
              </Button>
              <Button
                variant="destructive"
                onClick={handleLeaveGroup}
                disabled={leaveGroup.isPending}
              >
                Verlassen
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog open={membersDialogOpen} onOpenChange={setMembersDialogOpen}>
          <DialogContent className="max-w-md p-md">
            <DialogHeader>
              <DialogTitle>Mitglieder ({memberCount})</DialogTitle>
            </DialogHeader>
            <div className="max-h-[60vh] overflow-y-auto">
              <GroupMembersList
                groupId={groupId}
                isActive={membersDialogOpen}
                hideHeader
                isCurrentUserAdmin={data?.isAdmin}
                currentUserId={currentUserId}
                createdBy={data?.groupInfo?.created_by}
                onlineUserIds={onlineUserIds}
              />
            </div>
          </DialogContent>
        </Dialog>
      </>
    );
  }
);

GroupInfoSection.displayName = 'GroupInfoSection';

export default GroupInfoSection;
