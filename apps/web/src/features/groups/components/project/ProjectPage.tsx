import { type GroupEmailNotifications, type LandesverbandId } from '@gruenerator/contracts';
import {
  availableWidgets,
  canManageShare,
  canShareIntoGroup,
  canStartProjectChat,
  type GroupFeedItem,
  hasAustauschContent,
  projectAreaOf,
  useGroupTaskBoard,
  useSetGroupArchived,
  useUpdateGroupInfo,
  visibleProjectViews,
} from '@gruenerator/shared/groups';
import { StatusBanner } from '@gruenerator/ui';
import { memo, useCallback, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { CURRENT_PRODUCT, IS_GRUENERATOR } from '../../../../config/product';
import { NEW_IN_OFFICE, NEW_IN_STUDIO, type NewInProjectKind } from '../../createInProject';
import { type GroupAudience } from '../../hooks/useGroupRequests';
import { useCloneCanvasTemplate, useGroupMembers, type GroupLink } from '../../hooks/useGroups';
import { AddLinkDialog } from '../AddLinkDialog';
import { GroupContentArea } from '../feed/GroupContentArea';
import { GroupFeedCard } from '../feed/GroupFeedCard';
import { GroupColorPicker } from '../GroupColorPicker';
import GroupJoinRequestsSection from '../GroupJoinRequestsSection';
import GroupVisibilityDialog from '../GroupVisibilityDialog';
import { ProjectAddMenu } from '../ProjectAddMenu';
import { ProjectBoardTasksCard } from '../ProjectBoardTasksCard';
import { ProjectChatComposer } from '../ProjectChatComposer';
import { ProjectContentsPane } from '../ProjectContentsPane';
import { ProjectLandesverbandSelect } from '../ProjectLandesverbandSelect';
import { ProjectRecipesExclusiveSwitch } from '../ProjectRecipesExclusiveSwitch';
import { type ShareActions } from '../shareActions';

import { useAddExisting } from './AddExisting';
import { DeleteProjectDialog, LeaveProjectDialog } from './dialogs/ConfirmDialogs';
import { InviteDialog } from './dialogs/InviteDialog';
import { MembersDialog } from './dialogs/MembersDialog';
import { ProjectNewCard } from './overview/ProjectNewCard';
import { ProjectOverview } from './overview/ProjectOverview';
import { ProjectTimeline } from './overview/ProjectTimeline';
import { type ProjectContextValue, ProjectProvider } from './ProjectContext';
import { ProjectHeader } from './ProjectHeader';
import { ProjectNewButton } from './ProjectNewButton';
import { ProjectTabs } from './ProjectTabs';
import { ProjectSettingsDialog } from './settings/ProjectSettingsDialog';
import { useProjectReadState } from './state/useProjectReadState';
import { useProjectTab } from './state/useProjectTab';
import { ProjectContextDialog } from './widgets/ProjectContextDialog';
import { ProjectFixedWidget } from './widgets/ProjectFixedWidget';
import {
  ProjectWidget,
  type ProjectWidgetData,
  type WidgetPlacement,
} from './widgets/ProjectWidget';
import { ProjectWidgetList } from './widgets/ProjectWidgetList';
import { ProjectWidgetsPane } from './widgets/ProjectWidgetsPane';
import { useProjectWidgetLayout } from './widgets/useProjectWidgetLayout';

const GRUENERATOR_WIDGETS: ReadonlySet<string> = new Set(['aufgaben', 'wiederkehrend', 'cloud']);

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
  chats_shared_default?: boolean;
  share_policy?: 'members' | 'admins';
  share_write_default?: boolean;
  austausch_enabled?: boolean;
}

export interface GroupData {
  isAdmin?: boolean;
  membership?: {
    role?: string;
    email_notifications?: GroupEmailNotifications | null;
    last_seen_at?: string | null;
    start_view?: string | null;
    hidden_sidebar_cards?: string[];
    widget_order?: string[];
    show_chats_tab?: boolean;
    main_widgets?: string[];
  };
  groupInfo?: GroupInfo;
  joinToken?: string;
  [key: string]: unknown;
}

interface ProjectPageProps {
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

/**
 * Die Projektseite. Sie setzt nur zusammen: was ein Projekt anbietet und wer
 * man darin ist, steht hier; wie etwas aussieht und sich verhält, in den
 * Bausteinen daneben (Kopf, Reiter, Übersicht, Widgets, Dialoge, Einstellungen).
 */
const ProjectPage = memo(
  ({
    data,
    groupId,
    isEditingName,
    editedGroupName,
    setEditedGroupName,
    editedGroupDescription,
    setEditedGroupDescription,
    isUpdatingGroupName,
    isDeletingGroup,
    joinLinkCopied,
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
    // Der Reiter „Chats" ist ein Opt-in je Person; sonst führt „Zuletzt" unter
    // dem Composer zu den Chats.
    const showChatsTab = showChats && membership?.show_chats_tab === true;
    // Austausch ausgeschaltet: der Reiter bleibt, solange es Bisheriges zu lesen gibt.
    const austauschEnabled = info?.austausch_enabled !== false;
    const hasAustauschTab =
      isSystem || (austauschEnabled && hasOthers) || hasAustauschContent(feedItems);
    const taskBoard = useGroupTaskBoard(isSystem ? null : groupId);
    const hasBoard = !!taskBoard.data?.board;
    const groupLinks = info?.links ?? [];

    // Beiträge gehören in den Austausch, Rezepte haben ein eigenes Widget;
    // „Inhalte" ist der Rest, Notebooks eingeschlossen.
    const recipeItems = useMemo(() => feedItems.filter((i) => i.kind === 'recipe'), [feedItems]);
    // Kontext für Chats (Dateien, Texte, Vorlagen, Notebooks …); Gemeinsames Erstellen
    // steht in den Reitern Office und Studio.
    const fileItems = useMemo(
      () => feedItems.filter((i) => projectAreaOf(i) === 'context'),
      [feedItems]
    );
    const officeItems = useMemo(
      () => feedItems.filter((i) => projectAreaOf(i) === 'office'),
      [feedItems]
    );
    const studioItems = useMemo(
      () => feedItems.filter((i) => projectAreaOf(i) === 'studio'),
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

    // ── Reiter, Lesestand, Widgets ──────────────────────────────────────
    const visibleViews = useMemo(
      () =>
        visibleProjectViews({
          showChats: showChatsTab,
          showAustausch: hasAustauschTab,
          hasOffice: officeItems.length > 0 || (canShare && !isSystem),
          hasStudio: IS_GRUENERATOR && (studioItems.length > 0 || (canShare && !isSystem)),
          hasBoard: IS_GRUENERATOR && hasBoard,
        }),
      [
        showChatsTab,
        hasAustauschTab,
        officeItems.length,
        studioItems.length,
        canShare,
        isSystem,
        hasBoard,
      ]
    );
    const { view, canGo, selectTab, goToTab, settingsSection, openSettings } = useProjectTab(
      visibleViews,
      membership?.start_view
    );
    const read = useProjectReadState({
      groupId,
      isMember,
      lastSeenAt: membership?.last_seen_at,
      items: feedItems,
      currentUserId: currentUserId ?? null,
      projectName: info?.name ?? 'Projekt',
      view,
      onErrorMessage,
    });
    const widgets = useProjectWidgetLayout({
      groupId,
      available: availableWidgets({
        isSystem,
        isTeam,
        hasChats: showChats,
        hasLinks: !!onUpdateLink && !!onDeleteLink && groupLinks.length > 0,
        // Boards, scheduled tasks and Wolke are Grünerator features.
      }).filter((card) => IS_GRUENERATOR || !GRUENERATOR_WIDGETS.has(card)),
      savedHidden: membership?.hidden_sidebar_cards,
      savedOrder: membership?.widget_order,
      savedMain: membership?.main_widgets,
      onErrorMessage,
    });

    // ── Dialoge ─────────────────────────────────────────────────────────
    const [membersOpen, setMembersOpen] = useState(false);
    const [contextOpen, setContextOpen] = useState(false);
    const [deleteOpen, setDeleteOpen] = useState(false);
    const [leaveOpen, setLeaveOpen] = useState(false);
    const [visibilityOpen, setVisibilityOpen] = useState(false);
    const [linkOpen, setLinkOpen] = useState(false);
    // Neuer Schlüssel je Öffnen: der Einladen-Dialog startet leer.
    const [invite, setInvite] = useState({ open: false, key: 0 });
    const openInvite = () => setInvite((prev) => ({ open: true, key: prev.key + 1 }));
    const [austauschSearchSignal, setAustauschSearchSignal] = useState(0);
    const addExisting = useAddExisting({
      groupId,
      currentUserId: currentUserId ?? null,
      items: feedItems,
      writeDocuments: isTeam && info?.share_write_default !== false,
      refetch: refetchSharedContent,
    });

    const startEditing = () => {
      startEditingName();
      startEditingDescription();
    };
    // Aus den Einstellungen heraus: erst der Dialog zu, dann die Aktion.
    const fromSettings = (action: () => void) => () => {
      openSettings(null);
      action();
    };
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

    // Dieselben Einträge stehen am Kopf-Knopf und als „+" bei den Inhalten.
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

    const newAction = (kinds: readonly NewInProjectKind[]) =>
      canShare && !isSystem ? (
        <ProjectNewButton groupId={groupId} kinds={kinds} onError={(m) => onErrorMessage?.(m)} />
      ) : null;

    const widgetData: Omit<ProjectWidgetData, 'activity'> = {
      recipeItems,
      fileItems,
      landesverband: info?.landesverband,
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
      members: members ?? [],
      onShowMembers: () => setMembersOpen(true),
      onOpenContents: () => setContextOpen(true),
    };
    const onlineMembers =
      isTeam && !isLoadingMembers
        ? (members ?? []).filter(
            // Wer sonst gerade da ist — die Person selbst weiß, dass sie da ist.
            (m) => onlineUserIds?.has(m.user_id) && String(m.user_id) !== String(currentUserId)
          )
        : [];
    const composer = (chatList: 'none' | 'open') => (
      <ProjectChatComposer
        groupId={groupId}
        chatList={chatList}
        sharedDefault={info?.chats_shared_default !== false}
        canShare={canShare}
      />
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
    const activity = (placement: WidgetPlacement) => (
      <ProjectTimeline
        items={feedItems}
        newKeys={newKeys}
        onReadAll={newKeys.size > 0 ? read.markAllRead : null}
        onSummarize={showChats && newKeys.size > 0 ? read.summarizeNews : null}
        renderPost={feedCard}
        shown={placement === 'main' ? 4 : 3}
      />
    );
    const fullWidgetData: ProjectWidgetData = { ...widgetData, activity };

    return (
      <ProjectProvider value={project}>
        {isArchived && (
          <StatusBanner variant="info" className="mb-md">
            Dieses Projekt ist archiviert. Chats und Inhalte bleiben lesbar, neue Beiträge, Chats
            und Freigaben sind nicht möglich.
            {isAdmin ? ' Über das Menü kannst du es wiederherstellen.' : ''}
          </StatusBanner>
        )}
        <ProjectHeader
          name={info?.name}
          description={info?.description}
          hasAvatar={!!info?.avatar_url}
          editing={{
            active: isEditingName,
            name: editedGroupName,
            setName: setEditedGroupName,
            description: editedGroupDescription,
            setDescription: setEditedGroupDescription,
            isSaving: isUpdatingGroupName,
            onSave: () => {
              saveGroupName();
              saveGroupDescription();
            },
            onCancel: () => {
              cancelEditingName();
              cancelEditingDescription();
            },
          }}
          avatar={{
            onUpload: onUploadAvatar,
            onDelete: onDeleteAvatar,
            isUploading: !!isUploadingAvatar,
          }}
          onlineMembers={onlineMembers}
          add={
            canShare && isSystem
              ? {
                  menuProps: addMenuProps,
                  open: addExisting.menuOpen,
                  onOpen: addExisting.openMenu,
                  onClose: addExisting.close,
                  content: addExisting.content,
                }
              : null
          }
          menu={{
            onSearchAustausch: hasAustauschTab
              ? () => {
                  selectTab('austausch');
                  setAustauschSearchSignal((n) => n + 1);
                }
              : null,
            onMembers: isTeam ? () => setMembersOpen(true) : null,
            memberCount,
            onInvite: canManageTeam ? openInvite : null,
            onCopyLink: canManageTeam && data?.joinToken ? copyJoinLink : null,
            joinLinkCopied,
            onEdit: isAdmin ? startEditing : null,
            onSettings: isMember ? () => openSettings('ansicht') : null,
          }}
        />

        {isTeam && isAdmin && (
          <GroupJoinRequestsSection
            groupId={groupId}
            isAdmin={isAdmin}
            onSuccessMessage={onSuccessMessage ?? (() => {})}
            onErrorMessage={onErrorMessage ?? (() => {})}
          />
        )}

        <GroupContentArea
          groupId={groupId}
          groupName={info?.name ?? ''}
          items={feedItems}
          isLoading={isLoadingSharedContent}
          isAdmin={isAdmin}
          hasAustausch={hasAustauschTab}
          searchSignal={austauschSearchSignal}
          view={view}
          onOpenAustausch={() => selectTab('austausch')}
          tabBar={
            visibleViews.length > 1 ? (
              <ProjectTabs
                tabs={visibleViews}
                active={view}
                onSelect={selectTab}
                newCounts={read.newCounts}
              />
            ) : null
          }
          pane={({ onDiscuss }) =>
            view === 'chats' ? (
              composer('open')
            ) : view === 'office' ? (
              <ProjectContentsPane
                label="Office"
                items={officeItems}
                emptyText="Hier schreiben, rechnen und planen alle im Projekt gemeinsam: Docs, Sheets, Präsentationen und Boards."
                action={newAction(NEW_IN_OFFICE)}
              />
            ) : view === 'studio' ? (
              <ProjectContentsPane
                label="Studio"
                items={studioItems}
                emptyText="Hier gestalten alle im Projekt gemeinsam: Sharepics und Videos."
                action={newAction(NEW_IN_STUDIO)}
              />
            ) : view === 'aufgaben' ? (
              <ProjectBoardTasksCard
                groupId={groupId}
                canLink={isAdmin && !isArchived}
                onErrorMessage={onErrorMessage}
              />
            ) : (
              <ProjectOverview
                composer={showChats ? composer('none') : null}
                items={feedItems}
                main={
                  <ProjectWidgetList
                    cards={widgets.mainCards}
                    render={(card) => (
                      <ProjectWidget card={card} data={fullWidgetData} placement="main" />
                    )}
                  />
                }
                side={
                  <ProjectWidgetList
                    fixed={<ProjectFixedWidget data={fullWidgetData} onDiscuss={onDiscuss} />}
                    cards={widgets.sideCards}
                    render={(card) => (
                      <ProjectWidget card={card} data={fullWidgetData} placement="side" />
                    )}
                  />
                }
                newCard={
                  // Die Aktivität markiert Neues selbst.
                  !widgets.mainCards.includes('aktivitaet') &&
                  !widgets.sideCards.includes('aktivitaet') &&
                  read.visitSince &&
                  read.news.latest.length > 0 ? (
                    <ProjectNewCard
                      label={read.newLabel}
                      lastSeenAt={read.visitSince}
                      news={read.news}
                      read={read.allRead}
                      canGo={canGo}
                      onGo={goToTab}
                      onReadAll={read.markAllRead}
                      onSummarize={showChats ? read.summarizeNews : null}
                    />
                  ) : null
                }
              />
            )
          }
          isSystem={isSystem}
          currentUserId={currentUserId ?? null}
          currentUserName={currentUserName ?? null}
          members={members ?? []}
          onPickExisting={canShare && austauschEnabled ? addExisting.openForComposer : null}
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
        {isTeam && isAdmin && (
          <GroupVisibilityDialog
            groupId={groupId}
            isOpen={visibilityOpen}
            onClose={() => setVisibilityOpen(false)}
            currentIsPublic={info?.is_public ?? false}
            currentAudience={(info?.audience as GroupAudience) ?? 'all'}
            onSuccessMessage={onSuccessMessage ?? (() => {})}
            onErrorMessage={onErrorMessage ?? (() => {})}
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
                compact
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
        />

        {isMember && (
          <ProjectSettingsDialog
            open={settingsSection !== null}
            section={settingsSection ?? 'ansicht'}
            onSection={(section) => openSettings(section)}
            onOpenChange={(open) => !open && openSettings(null)}
            groupId={groupId}
            isAdmin={isAdmin}
            isSystem={isSystem}
            isArchived={isArchived}
            emailLevel={membership?.email_notifications}
            showEmail={isTeam && hasOthers}
            startView={membership?.start_view}
            showChatsTab={showChats ? showChatsTab : null}
            views={visibleViews}
            widgets={
              widgets.layout.main.length + widgets.layout.side.length > 0 ? (
                <ProjectWidgetsPane
                  main={widgets.layout.main}
                  side={widgets.layout.side}
                  hidden={widgets.layout.hidden}
                  onChange={widgets.save}
                  onReset={widgets.reset}
                />
              ) : null
            }
            collab={{
              chats_shared_default: info?.chats_shared_default !== false,
              share_policy: info?.share_policy ?? 'members',
              share_write_default: info?.share_write_default !== false,
              austausch_enabled: austauschEnabled,
            }}
            general={
              <>
                {CURRENT_PRODUCT.partyMembership && (
                  <div className="border-t border-grey-200 py-[11px] dark:border-grey-700">
                    <ProjectLandesverbandSelect
                      groupId={groupId}
                      audience={info?.audience}
                      current={info?.landesverband}
                      {...(onSuccessMessage && { onSuccessMessage })}
                      {...(onErrorMessage && { onErrorMessage })}
                    />
                  </div>
                )}
                {!isSystem && (
                  <div className="border-t border-grey-200 py-[11px] dark:border-grey-700">
                    <ProjectRecipesExclusiveSwitch
                      groupId={groupId}
                      checked={info?.recipes_exclusive === true}
                      {...(onSuccessMessage && { onSuccessMessage })}
                      {...(onErrorMessage && { onErrorMessage })}
                    />
                  </div>
                )}
                {!isSystem && (
                  <div className="flex flex-col gap-xs border-t border-grey-200 py-[11px] dark:border-grey-700">
                    <span className="text-[15px] font-bold">Farbe der Kachel</span>
                    <GroupColorPicker
                      value={info?.color}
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
              </>
            }
            onEdit={fromSettings(startEditing)}
            onInvite={canManageTeam ? fromSettings(openInvite) : null}
            onCopyLink={canManageTeam && data?.joinToken ? copyJoinLink : null}
            joinLinkCopied={joinLinkCopied}
            onVisibility={
              CURRENT_PRODUCT.publicContent && isTeam && isAdmin
                ? fromSettings(() => setVisibilityOpen(true))
                : null
            }
            isPublic={!!info?.is_public}
            onArchive={isAdmin && !isSystem ? toggleArchived : null}
            onDelete={isAdmin && !isSystem ? fromSettings(() => setDeleteOpen(true)) : null}
            onLeave={canLeave ? fromSettings(() => setLeaveOpen(true)) : null}
            onSuccessMessage={onSuccessMessage}
            onErrorMessage={onErrorMessage}
          />
        )}
      </ProjectProvider>
    );
  }
);

ProjectPage.displayName = 'ProjectPage';

export default ProjectPage;
