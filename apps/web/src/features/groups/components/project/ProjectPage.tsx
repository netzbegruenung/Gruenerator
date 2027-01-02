import {
  type GroupEmailNotifications,
  type LandesverbandId,
  type ProjectSidebarCard,
} from '@gruenerator/contracts';
import {
  availableWidgets,
  canManageShare,
  canShareIntoGroup,
  canStartProjectChat,
  type GroupFeedItem,
  hasAustauschContent,
  PROJECT_SIDEBAR_CARD_LABELS,
  projectAreaOf,
  type ProjectWidgetLayout,
  useGroupTaskBoard,
  useProjectToggles,
  useSetGroupArchived,
  useUpdateGroupInfo,
} from '@gruenerator/shared/groups';
import { cn, StatusBanner, useIsMobile } from '@gruenerator/ui';
import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';

import { useMayUseTool } from '../../../../config/adminToolsGate';
import { IS_GRUENERATOR } from '../../../../config/product';
import { isEmbedded } from '../../../../utils/platform';
import { projectCalendarPath } from '../../../meetings/paths';
import { useScheduledTasksEnabled } from '../../../recurring-tasks/useScheduledTasksEnabled';
import { useProjekteTour } from '../../../tours/useProjekteTour';
import { type GroupAudience } from '../../hooks/useGroupRequests';
import { useCloneCanvasTemplate, useGroupMembers, type GroupLink } from '../../hooks/useGroups';
import { AddLinkDialog } from '../AddLinkDialog';
import { GroupContentArea } from '../feed/GroupContentArea';
import { GroupFeedCard } from '../feed/GroupFeedCard';
import GroupJoinRequestsSection from '../GroupJoinRequestsSection';
import { ProjectAddMenu } from '../ProjectAddMenu';
import { ProjectChatComposer } from '../ProjectChatComposer';
import { type ShareActions } from '../shareActions';

import { useAddExisting } from './AddExisting';
import { DeleteProjectDialog, LeaveProjectDialog } from './dialogs/ConfirmDialogs';
import { EditProjectDialog } from './dialogs/EditProjectDialog';
import { InviteDialog } from './dialogs/InviteDialog';
import { MembersDialog } from './dialogs/MembersDialog';
import { ProjectMobileOverview } from './mobile/ProjectMobileOverview';
import { ProjectTimeline } from './overview/ProjectTimeline';
import { type ProjectContextValue, ProjectProvider } from './ProjectContext';
import { PROJECT_GUTTER } from './projectGutter';
import { ProjectHeader, ProjectName } from './ProjectHeader';
import { ProjectRecipeSettings } from './settings/ProjectRecipeSettings';
import { useProjectReadState } from './state/useProjectReadState';
import { linkedDialog, useProjectView } from './state/useProjectView';
import { TasksView } from './views/TasksView';
import { WorkplaceView } from './views/WorkplaceView';
import { ProjectContextDialog } from './widgets/ProjectContextDialog';
import { ProjectWidget, type ProjectWidgetData } from './widgets/ProjectWidget';
import { useProjectWidgetLayout } from './widgets/useProjectWidgetLayout';
import { WidgetBoard } from './widgets/WidgetBoard';

const GRUENERATOR_WIDGETS: ReadonlySet<string> = new Set(['wiederkehrend', 'kalender']);

export interface GroupInfo {
  id?: string;
  name?: string;
  description?: string;
  slug_suffix?: string | null | undefined;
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
  chats_shared_default?: boolean;
  share_policy?: 'members' | 'admins';
  share_write_default?: boolean;
  austausch_enabled?: boolean;
  default_widget_layout?: { main: string[]; side: string[] } | null | undefined;
}

export interface GroupData {
  isAdmin?: boolean;
  membership?: {
    role?: string;
    email_notifications?: GroupEmailNotifications | null;
    last_seen_at?: string | null;
    hidden_sidebar_cards?: string[];
    widget_order?: string[];
    main_widgets?: string[];
  };
  groupInfo?: GroupInfo;
  joinToken?: string;
  [key: string]: unknown;
}

interface ProjectPageProps {
  data: GroupData | undefined;
  groupId: string;
  isDeletingGroup: boolean;
  joinLinkCopied: boolean;
  copyJoinLink: () => void;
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

/**
 * Die Projektseite. Sie setzt nur zusammen: was ein Projekt anbietet und wer
 * man darin ist, steht hier; wie etwas aussieht und sich verhält, in den
 * Bausteinen daneben (Kopf, Widgets, Ansichten, Dialoge). Einstellungen stehen
 * dort, wo sie wirken; einen eigenen Dialog dafür gibt es nicht.
 */
const ProjectPage = memo(
  ({
    data,
    groupId,
    isDeletingGroup,
    joinLinkCopied,
    copyJoinLink,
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
  }: ProjectPageProps) => {
    const navigate = useNavigate();
    const info = data?.groupInfo;
    const membership = data?.membership;
    const isAdmin = !!data?.isAdmin;
    const { members, isLoadingMembers } = useGroupMembers(groupId, { isActive: true });

    // ── Wer man hier ist, was das Projekt anbietet ──────────────────────
    const memberCount = members?.length ?? 0;
    const isMember = !!membership;
    // System-Projekt: alle sind Mitglied, keine Mitgliederinfos, teilen dürfen nur
    // Instanz-Admins (dort `isAdmin`). Jedes andere Projekt ist ein Team-Projekt —
    // allein oder mit anderen genutzt, egal welcher `group_type` gespeichert ist.
    const isSystem = info?.is_system === true;
    const isTeam = !isSystem;
    // „Für das Team" lohnt erst, wenn noch jemand drin ist.
    const hasOthers = memberCount > 1;
    // Archivierte Projekte bleiben lesbar, nehmen aber nichts Neues an (der Server prüft das auch).
    const isArchived = !!info?.archived_at;
    // Chats brauchen nur die Mitgliedschaft; Teilen (Inhalte, Beiträge, Chat fürs Team)
    // zusätzlich die Freigabe der Projekteinstellung „Wer darf teilen“.
    const canShare = canShareIntoGroup({
      is_system: isSystem,
      isAdmin,
      archived_at: info?.archived_at ?? null,
      share_policy: info?.share_policy ?? null,
    });
    // Chats gibt es in Projekten, nicht im System-Projekt „Grünerator".
    const showChats = canStartProjectChat({
      is_system: isSystem,
      archived_at: info?.archived_at ?? null,
    });
    // Austausch ausgeschaltet: die Ansicht bleibt, solange es Bisheriges zu lesen gibt.
    const austauschEnabled = info?.austausch_enabled !== false;
    const hasAustausch =
      isSystem || (austauschEnabled && hasOthers) || hasAustauschContent(feedItems);
    const taskBoard = useGroupTaskBoard(isSystem ? null : groupId);
    const boardId = taskBoard.data?.board?.id ?? null;
    const hasRecurring = useScheduledTasksEnabled();
    // Der Kalender gehört zu „Termine“, das vorerst nur Admins sehen.
    const hasCalendar = useMayUseTool('kalender');
    const groupLinks = info?.links ?? [];

    const recipeItems = useMemo(() => feedItems.filter((i) => i.kind === 'recipe'), [feedItems]);
    // Kontext für Chats (Dateien, Texte, Vorlagen, Notebooks …); Gemeinsames Erstellen
    // steht im Workplace.
    const fileItems = useMemo(
      () => feedItems.filter((i) => projectAreaOf(i) === 'context'),
      [feedItems]
    );
    // ── Projekt-Kontext ─────────────────────────────────────────────────
    const cloneTemplate = useCloneCanvasTemplate();
    const handleCloneTemplate = useCallback(
      (templateId: string) => {
        if (cloneTemplate.isPending) return;
        cloneTemplate.mutate(templateId, {
          onSuccess: ({ newCanvasId }) => {
            if (newCanvasId) void navigate(`/studio/canvas/${newCanvasId}`);
          },
          onError: (err) => {
            console.error('[ProjectPage] Failed to clone Vorlage:', err);
          },
        });
      },
      [cloneTemplate, navigate]
    );
    // Wer verwalten darf, entscheidet dieselbe Regel wie auf dem Server
    // (`updateContentPermissions`, `removeGroupContent`): Admin oder wer geteilt hat.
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
    const project = useMemo<ProjectContextValue>(
      () => ({
        groupId,
        isAdmin,
        isMember,
        isSystem,
        isArchived,
        canShare,
        currentUserId: currentUserId ?? null,
        currentUserName: currentUserName ?? null,
        shareActions,
        onUseTemplate: handleCloneTemplate,
        onSuccessMessage,
        onErrorMessage,
      }),
      [
        groupId,
        isAdmin,
        isMember,
        isSystem,
        isArchived,
        canShare,
        currentUserId,
        currentUserName,
        shareActions,
        handleCloneTemplate,
        onSuccessMessage,
        onErrorMessage,
      ]
    );

    // ── Ansicht, Lesestand, Widgets ─────────────────────────────────────
    // Solange noch lädt, wovon eine Ansicht abhängt, gilt sie als vorhanden:
    // ein direkter Link zeigt sonst kurz die Übersicht.
    const { view, filter, openView, setFilter } = useProjectView({
      austausch: hasAustausch || isLoadingMembers || isLoadingSharedContent,
      aufgaben: !isSystem && (boardId !== null || taskBoard.isPending),
    });
    const goHome = () => openView('uebersicht');
    const read = useProjectReadState({
      groupId,
      isMember,
      lastSeenAt: membership?.last_seen_at,
      items: feedItems,
      currentUserId: currentUserId ?? null,
      projectName: info?.name ?? 'Projekt',
      onErrorMessage,
    });
    const widgets = useProjectWidgetLayout({
      groupId,
      available: availableWidgets({
        isSystem,
        hasTasks: boardId !== null || (isAdmin && !isArchived),
        hasChats: showChats,
        hasLinks: !!onUpdateLink && !!onDeleteLink && groupLinks.length > 0,
        hasAustausch,
        hasRecurring,
        hasCalendar,
        // Scheduled tasks and the calendar are Grünerator features.
      }).filter((card) => IS_GRUENERATOR || !GRUENERATOR_WIDGETS.has(card)),
      savedHidden: membership?.hidden_sidebar_cards,
      savedOrder: membership?.widget_order,
      savedMain: membership?.main_widgets,
      projectDefault: info?.default_widget_layout,
      onErrorMessage,
    });
    const isMobile = useIsMobile();

    // ── Dialoge ─────────────────────────────────────────────────────────
    const [searchParams, setSearchParams] = useSearchParams();
    // Ein alter Link auf die Einstellungen öffnet einmal, was heute dort steht.
    const [linked] = useState(() => linkedDialog(searchParams.get('einstellungen')));
    useEffect(() => {
      if (!searchParams.has('einstellungen')) return;
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.delete('einstellungen');
          return next;
        },
        { replace: true }
      );
    }, [searchParams, setSearchParams]);
    const [membersOpen, setMembersOpen] = useState(
      isTeam && (linked === 'members' || (linked === 'edit' && !isAdmin))
    );
    const [contextOpen, setContextOpen] = useState(false);
    // Platz in der Handy-Kopfzeile, in den das Board seine Werkzeuge setzt.
    const [taskTools, setTaskTools] = useState<HTMLElement | null>(null);
    const [deleteOpen, setDeleteOpen] = useState(false);
    const [leaveOpen, setLeaveOpen] = useState(false);
    const [linkOpen, setLinkOpen] = useState(false);
    // Neuer Schlüssel je Öffnen: der Einladen-Dialog startet leer.
    const [invite, setInvite] = useState({ open: false, key: 0 });
    const openInvite = () => setInvite((prev) => ({ open: true, key: prev.key + 1 }));
    const [editOpen, setEditOpen] = useState(isAdmin && linked === 'edit');
    const [austauschRequest, setAustauschRequest] = useState<{ kind: 'search' | 'write' } | null>(
      null
    );
    const openAustausch = (kind: 'search' | 'write') => () => {
      setAustauschRequest({ kind });
      openView('austausch');
    };
    const addExisting = useAddExisting({
      groupId,
      currentUserId: currentUserId ?? null,
      items: feedItems,
      writeDocuments: isTeam && info?.share_write_default !== false,
      refetch: refetchSharedContent,
    });

    const canManageTeam = isTeam && isAdmin && !isArchived;
    // Verlassen ist eine Mitglieder-Aktion: alle außer der Person, die das Projekt
    // angelegt hat (der Server lehnt das ab — sie muss löschen).
    const canLeave =
      isTeam &&
      !!currentUserId &&
      !!info?.created_by &&
      String(info.created_by) !== String(currentUserId);
    const setArchived = useSetGroupArchived(groupId);
    const toggleArchived = () => {
      const next = !isArchived;
      setArchived.mutate(next, {
        onSuccess: () =>
          onSuccessMessage?.(next ? 'Projekt archiviert.' : 'Projekt wiederhergestellt.'),
        onError: (err: Error) =>
          onErrorMessage?.(err.message || 'Projekt konnte nicht geändert werden.'),
      });
    };
    const updateInfo = useUpdateGroupInfo(groupId);
    // Nicht über einem Dialog und erst, wenn alles steht, worauf die Tour zeigt.
    const dialogOpen =
      membersOpen || editOpen || contextOpen || invite.open || linkOpen || deleteOpen || leaveOpen;
    useProjekteTour(
      IS_GRUENERATOR &&
        isTeam &&
        isMember &&
        !isArchived &&
        view === 'uebersicht' &&
        !dialogOpen &&
        !isLoadingMembers &&
        !isLoadingSharedContent &&
        !taskBoard.isPending &&
        !isEmbedded()
    );
    const projectToggles = useProjectToggles({
      groupId,
      chatsShared: info?.chats_shared_default !== false,
      shareWrite: info?.share_write_default !== false,
      austausch: austauschEnabled,
      onErrorMessage,
    });
    const toggles = isAdmin && isTeam ? projectToggles : null;
    // Ein Schalter steht am Widget; fehlt es auf der Seite oder ist sie schmal, bei den Mitgliedern.
    const hasWidget = (card: ProjectSidebarCard) =>
      !isMobile && [...widgets.layout.main, ...widgets.layout.side].includes(card);
    const memberToggles = toggles
      ? [
          ...(showChats && !hasWidget('chats') ? [toggles.chats] : []),
          ...(hasWidget('workplace') ? [] : [toggles.workplace]),
          toggles.austausch,
        ]
      : [];

    // Dieselben Einträge stehen am Workplace und beim Kontext.
    const addMenuProps = {
      groupId,
      ...(isAdmin && onAddLink && { onAddLink: () => setLinkOpen(true) }),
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

    const canPost = canShare && austauschEnabled;
    const invites = canManageTeam
      ? { onEmail: openInvite, onCopyLink: data?.joinToken ? copyJoinLink : null }
      : null;
    const widgetData: Omit<ProjectWidgetData, 'activity' | 'onDiscuss'> = {
      items: feedItems,
      recipeItems,
      fileItems,
      landesverband: info?.landesverband,
      recipeSettings: isAdmin ? (
        <ProjectRecipeSettings
          audience={info?.audience}
          landesverband={info?.landesverband}
          exclusive={info?.recipes_exclusive === true}
        />
      ) : null,
      toggles,
      addMenuProps,
      onPickExisting: addExisting.openDialog,
      links:
        onUpdateLink && onDeleteLink
          ? {
              items: groupLinks,
              onUpdate: onUpdateLink,
              onDelete: onDeleteLink,
              isUpdating: !!isUpdatingLink,
            }
          : null,
      onShowMembers: () => setMembersOpen(true),
      invite: invites,
      onOpenContents: () => setContextOpen(true),
      onOpenWorkplace: () => openView('workplace'),
      onOpenTasks: () => openView('aufgaben'),
      onOpenCalendar: () =>
        void navigate(
          projectCalendarPath({
            id: groupId,
            name: info?.name ?? '',
            slug_suffix: info?.slug_suffix ?? null,
          })
        ),
      austausch: {
        onOpen: (shareId) => openView('austausch', shareId),
        onWrite: canPost ? openAustausch('write') : null,
      },
    };
    const saveAsDefault = ({ main, side }: ProjectWidgetLayout) =>
      updateInfo.mutate(
        { defaultWidgetLayout: { main, side } },
        {
          onSuccess: () =>
            onSuccessMessage?.(
              'Als Standard gespeichert. Er gilt für alle, die nichts selbst angepasst haben.'
            ),
          onError: (err: Error) =>
            onErrorMessage?.(err.message || 'Der Standard konnte nicht gespeichert werden.'),
        }
      );
    // Neu seit dem letzten Besuch — dieselbe Regel wie „Neu seit …"; gelesen: nichts.
    const newKeys = read.allRead ? new Set<string>() : new Set(read.news.latest.map((i) => i.key));
    // Ein Element als volle Karte wie im Austausch; `onCollapse` klappt es in der
    // Zeitleiste wieder zu.
    const feedCard = (item: GroupFeedItem, onCollapse: (() => void) | null) => (
      <GroupFeedCard
        item={item}
        groupId={groupId}
        isAdmin={isAdmin}
        canComment
        commentsLocked={!austauschEnabled || isArchived}
        currentUserId={currentUserId ?? null}
        currentUserName={currentUserName ?? null}
        onUseTemplate={handleCloneTemplate}
        isCloning={cloneTemplate.isPending && cloneTemplate.variables === item.id}
        actions={shareActions}
        onCollapse={onCollapse}
      />
    );
    const activity = (
      <ProjectTimeline
        items={feedItems}
        newKeys={newKeys}
        onReadAll={newKeys.size > 0 ? read.markAllRead : null}
        onSummarize={showChats && newKeys.size > 0 ? read.summarizeNews : null}
        renderPost={feedCard}
      />
    );
    const people = isTeam
      ? { members: members ?? [], onlineUserIds, onShow: () => setMembersOpen(true) }
      : null;
    const addMenu =
      canShare && !isSystem ? (
        <ProjectAddMenu
          {...addMenuProps}
          trigger={isMobile ? 'icon' : 'text'}
          onPickExisting={addExisting.openDialog}
        />
      ) : null;
    const onEdit = isAdmin ? () => setEditOpen(true) : null;
    const composer = showChats ? (
      <ProjectChatComposer
        groupId={groupId}
        sharedDefault={info?.chats_shared_default !== false}
        canShare={canShare}
      />
    ) : null;

    return (
      <ProjectProvider value={project}>
        <ProjectHeader
          name={info?.name ?? 'Projekt'}
          viewTitle={view === 'uebersicht' ? null : PROJECT_SIDEBAR_CARD_LABELS[view]}
          onBack={goHome}
          people={people}
          onAdd={canShare && isSystem ? addExisting.openDialog : null}
          mobileAction={
            view === 'workplace' ? (
              addMenu
            ) : view === 'aufgaben' ? (
              <div ref={setTaskTools} className="flex shrink-0 items-center gap-1" />
            ) : null
          }
          onSearch={hasAustausch ? openAustausch('search') : null}
          onEdit={onEdit}
        />

        {view === 'uebersicht' && (
          <>
            <div className="mx-auto w-full max-w-[800px] px-4 empty:hidden">
              {isArchived && (
                <StatusBanner variant="info" className="my-sm">
                  Dieses Projekt ist archiviert. Chats und Inhalte bleiben lesbar, neue Beiträge,
                  Chats und Freigaben sind nicht möglich.
                  {isAdmin && isTeam && (
                    <button
                      type="button"
                      onClick={toggleArchived}
                      disabled={setArchived.isPending}
                      className="ml-2 inline-flex min-h-6 cursor-pointer items-center border-none bg-transparent p-0 font-[inherit] text-[length:inherit] text-inherit underline"
                    >
                      Wiederherstellen
                    </button>
                  )}
                </StatusBanner>
              )}
              {isTeam && isAdmin && (
                <GroupJoinRequestsSection
                  groupId={groupId}
                  isAdmin={isAdmin}
                  onSuccessMessage={onSuccessMessage ?? (() => {})}
                  onErrorMessage={onErrorMessage ?? (() => {})}
                />
              )}
            </div>
            {!isMobile && (
              <h1
                className={cn(
                  'm-0 text-center text-4xl font-extrabold tracking-tight text-balance text-foreground-heading',
                  PROJECT_GUTTER
                )}
              >
                <ProjectName name={info?.name ?? 'Projekt'} onEdit={onEdit} />
              </h1>
            )}
            {composer}
          </>
        )}

        <GroupContentArea
          groupId={groupId}
          groupName={info?.name ?? ''}
          items={feedItems}
          isLoading={isLoadingSharedContent || (view === 'austausch' && !hasAustausch)}
          isAdmin={isAdmin}
          hasAustausch={hasAustausch}
          request={austauschRequest}
          view={view}
          onOpenAustausch={(shareId) => openView('austausch', shareId)}
          pane={({ onDiscuss }) => {
            if (view === 'workplace') {
              return (
                <WorkplaceView
                  items={feedItems}
                  filter={filter}
                  onFilter={setFilter}
                  action={addMenu}
                />
              );
            }
            if (view === 'aufgaben')
              return <TasksView boardId={boardId} onLeave={goHome} mobileTools={taskTools} />;
            const renderWidget = (card: ProjectSidebarCard) => (
              <ProjectWidget card={card} data={{ ...widgetData, activity, onDiscuss }} />
            );
            const { main, side } = widgets.layout;
            return isMobile ? (
              // Platz für die feste Eingabe am unteren Rand.
              <div className={composer ? 'pb-24' : ''}>
                <ProjectMobileOverview layout={{ main, side }} render={renderWidget} />
              </div>
            ) : (
              <div className={cn('mx-auto w-full max-w-[1384px] pt-2 pb-16', PROJECT_GUTTER)}>
                <WidgetBoard
                  layout={widgets.layout}
                  render={renderWidget}
                  onChange={isMember ? widgets.save : null}
                  onReset={widgets.reset}
                  onSaveAsDefault={isAdmin ? saveAsDefault : null}
                />
              </div>
            );
          }}
          isSystem={isSystem}
          currentUserId={currentUserId ?? null}
          currentUserName={currentUserName ?? null}
          members={members ?? []}
          onPickExisting={canPost ? addExisting.openForComposer : null}
          austauschEnabled={austauschEnabled}
          isArchived={isArchived}
          writeDocuments={isTeam && info?.share_write_default !== false}
          actions={shareActions}
          onUseTemplate={handleCloneTemplate}
          cloningId={cloneTemplate.isPending ? (cloneTemplate.variables ?? null) : null}
        />

        {addExisting.overlays}
        {linkOpen && onAddLink && (
          <AddLinkDialog
            onClose={() => setLinkOpen(false)}
            onAddLink={onAddLink}
            isAddingLink={isAddingLink}
          />
        )}
        {isTeam && (
          <InviteDialog
            key={invite.key}
            open={invite.open}
            onOpenChange={(open) => setInvite((prev) => ({ ...prev, open }))}
            joinToken={data?.joinToken}
            joinLinkCopied={joinLinkCopied}
            onCopyJoinLink={copyJoinLink}
          />
        )}
        {editOpen && (
          <EditProjectDialog
            name={info?.name ?? ''}
            description={info?.description ?? ''}
            color={info?.color}
            avatar={{
              url: info?.avatar_url ?? null,
              onUpload: onUploadAvatar,
              onDelete: onDeleteAvatar,
              isPending: !!isUploadingAvatar,
            }}
            onArchive={
              isTeam
                ? () => {
                    setEditOpen(false);
                    toggleArchived();
                  }
                : null
            }
            onDelete={
              isTeam
                ? () => {
                    setEditOpen(false);
                    setDeleteOpen(true);
                  }
                : null
            }
            onClose={() => setEditOpen(false)}
          />
        )}
        <DeleteProjectDialog
          open={deleteOpen}
          onOpenChange={setDeleteOpen}
          projectName={info?.name}
          hasOthers={hasOthers}
          isDeleting={isDeletingGroup}
          onConfirm={confirmDeleteGroup}
        />
        <LeaveProjectDialog open={leaveOpen} onOpenChange={setLeaveOpen} />
        <ProjectContextDialog
          open={contextOpen}
          onOpenChange={setContextOpen}
          items={fileItems}
          actions={shareActions}
          addMenu={
            canShare && !isSystem ? (
              <ProjectAddMenu
                {...addMenuProps}
                newKinds={[]}
                onPickExisting={addExisting.openDialog}
              />
            ) : null
          }
        />
        <MembersDialog
          open={membersOpen}
          onOpenChange={setMembersOpen}
          memberCount={memberCount}
          createdBy={info?.created_by}
          onlineUserIds={onlineUserIds}
          sharePolicy={info?.share_policy ?? 'members'}
          isPublic={info?.is_public === true}
          audience={info?.audience ?? 'all'}
          toggles={memberToggles}
          invite={
            invites && {
              ...invites,
              onEmail: () => {
                setMembersOpen(false);
                openInvite();
              },
            }
          }
          showEmails={isMember && hasOthers}
          emailLevel={membership?.email_notifications}
          onLeave={
            canLeave
              ? () => {
                  setMembersOpen(false);
                  setLeaveOpen(true);
                }
              : null
          }
        />
      </ProjectProvider>
    );
  }
);

ProjectPage.displayName = 'ProjectPage';

export default ProjectPage;
