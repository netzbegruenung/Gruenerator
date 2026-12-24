import {
  buildGroupPath,
  groupContentKey,
  sortGroups,
  splitArchivedGroups,
  type GroupSort,
} from '@gruenerator/shared/groups';
import { extractSlugSuffix } from '@gruenerator/shared/utils';
import {
  Button,
  ConfirmDialogProvider,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
  StatusBanner,
} from '@gruenerator/ui';
import { useQueryClient } from '@tanstack/react-query';
import { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import { PiPlus, PiSortAscending } from 'react-icons/pi';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';

import withAuthRequired from '../../../components/common/LoginRequired/withAuthRequired';
import PageContainer from '../../../components/common/PageContainer';
import { CURRENT_PRODUCT } from '../../../config/product';
import { useFirstName } from '../../../hooks/useFirstName';
import { useDocumentsStore } from '../../../stores/documentsStore';
import { useItemUsage, useRecordItemUsage } from '../../usage/useItemUsage';
import { WorkplaceHero } from '../../workplace/components/WorkplaceHero';
import GroupDetailSection from '../components/GroupDetailSection';
import GroupsCreateSection, { type CreateGroupExtras } from '../components/GroupsCreateSection';
import {
  OVERVIEW_ACTION,
  OverviewGrid,
  OverviewNote,
  OverviewSection,
} from '../components/OverviewCard';
import { ProjectNotice } from '../components/project/ProjectNotice';
import { ProjektCard } from '../components/ProjektCard';
import { ProjekteComposer } from '../components/ProjekteComposer';
import { ProjekteNotebooksSection } from '../components/ProjekteNotebooksSection';
import { ProjekteRecentSection } from '../components/ProjekteRecentSection';
import { ProjekteRecipesSection } from '../components/ProjekteRecipesSection';
import PublicGroupsSection from '../components/PublicGroupsSection';
import { useGroupResolver } from '../hooks/useGroupResolver';
import { useGroups, useInviteToGroup, type GroupSummary } from '../hooks/useGroups';
import { serverMessage } from '../serverMessage';

const SORT_LABELS: Record<GroupSort, string> = {
  recommended: 'Empfohlen',
  recent: 'Zuletzt genutzt',
  activity: 'Zuletzt aktiv',
  name: 'Name',
  newest: 'Neueste',
};

/** Vier Reihen; der Rest auf Wunsch. */
const PROJECTS_SHOWN = 8;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ProjektePage = () => {
  const navigate = useNavigate();
  const firstName = useFirstName();
  const { idOrSlug } = useParams<{ idOrSlug?: string }>();
  const isUuid = !!idOrSlug && UUID_RE.test(idOrSlug);
  // Only hit the backend resolver for slug-shaped inputs; UUIDs render directly
  // so legacy /gruppen/<uuid> links keep working with zero latency.
  const groupResolver = useGroupResolver(
    idOrSlug ?? '',
    !!idOrSlug && !isUuid && extractSlugSuffix(idOrSlug) !== null
  );
  const resolvedGroupId = isUuid ? idOrSlug : (groupResolver.data?.id ?? null);
  // „Neues Projekt" aus der Projektwahl unter dem Start-Composer: `?neu=1`.
  const [searchParams, setSearchParams] = useSearchParams();
  const [createDialogOpen, setCreateDialogOpen] = useState(() => searchParams.get('neu') === '1');
  const [createName, setCreateName] = useState('');
  const queryClient = useQueryClient();
  const [successMessage, setSuccessMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const successTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const errorTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const {
    userGroups,
    isLoadingGroups,
    isErrorGroups,
    refetchGroups,
    createGroup,
    isCreatingGroup,
    isCreateGroupError,
    createGroupError,
  } = useGroups({ isActive: true });
  const inviteToGroup = useInviteToGroup();
  // Öffnen der Projektseite zählt als Nutzung (Chats im Projekt zählt der Server).
  useRecordItemUsage('project', idOrSlug ? resolvedGroupId : null);
  const { data: projectUsage, isLoading: usageLoading } = useItemUsage('project');
  const [sort, setSort] = useState<GroupSort>('recommended');
  const { active: activeGroups, archived: archivedGroups } = useMemo(() => {
    const split = splitArchivedGroups(userGroups ?? []);
    return { active: sortGroups(split.active, sort, projectUsage ?? {}), archived: split.archived };
  }, [userGroups, sort, projectUsage]);

  const showSuccess = useCallback((msg: string) => {
    if (successTimer.current) clearTimeout(successTimer.current);
    setSuccessMessage(msg);
    successTimer.current = setTimeout(() => setSuccessMessage(''), 5000);
  }, []);

  const showError = useCallback((msg: string) => {
    if (errorTimer.current) clearTimeout(errorTimer.current);
    setErrorMessage(msg);
    errorTimer.current = setTimeout(() => setErrorMessage(''), 7000);
  }, []);

  const openCreate = useCallback((name = '') => {
    setCreateName(name);
    setCreateDialogOpen(true);
    setSuccessMessage('');
    setErrorMessage('');
  }, []);

  // Den Parameter nach dem Öffnen aus der Adresse nehmen, damit Zurück und
  // Neuladen den Dialog nicht erneut öffnen.
  useEffect(() => {
    if (searchParams.get('neu') !== '1') return;
    setSearchParams(
      (params) => {
        params.delete('neu');
        return params;
      },
      { replace: true }
    );
  }, [searchParams, setSearchParams]);

  // Nach dem Anlegen, im Hintergrund: dieselbe Tür wie „Datei hinzufügen" im
  // Projekt (Hochladen und im selben Zug ins Projekt teilen).
  const uploadFiles = useCallback(
    async (groupId: string, files: File[]) => {
      const upload = useDocumentsStore.getState().uploadFileOnly;
      let added = 0;
      let lastError: string | null = null;
      for (const file of files) {
        try {
          await upload(file, undefined, undefined, groupId);
          added += 1;
        } catch (err) {
          lastError = serverMessage(err, 'Datei konnte nicht hinzugefügt werden.');
        }
      }
      if (added > 0) {
        void queryClient.invalidateQueries({ queryKey: groupContentKey(groupId) });
        showSuccess(`${added} ${added === 1 ? 'Datei' : 'Dateien'} zum Projekt hinzugefügt.`);
      }
      if (lastError) showError(lastError);
    },
    [queryClient, showSuccess, showError]
  );

  const handleCreateGroup = useCallback(
    (
      groupName: string,
      inviteEmails: string[] = [],
      extras: CreateGroupExtras = { description: '', files: [] }
    ) => {
      if (isCreatingGroup) return;
      const name = groupName.trim();
      setSuccessMessage('');
      setErrorMessage('');
      createGroup(name, {
        description: extras.description,
        onSuccess: (newGroup: GroupSummary) => {
          setCreateDialogOpen(false);
          // Navigate to the new group immediately; the target is the same
          // ProjektePage (detail view), so the banner still updates once the
          // invites resolve in the background.
          showSuccess(`Projekt „${name}" erfolgreich erstellt!`);
          void navigate(buildGroupPath(newGroup));
          if (extras.files.length > 0) void uploadFiles(newGroup.id, extras.files);
          if (inviteEmails.length > 0) {
            inviteToGroup.mutate(
              { groupId: newGroup.id, emails: inviteEmails },
              {
                onSuccess: (res) =>
                  showSuccess(
                    `${res.sent} Einladung${res.sent === 1 ? '' : 'en'} versendet.` +
                      (res.failed.length ? ` ${res.failed.length} fehlgeschlagen.` : '')
                  ),
                onError: () => showError('Einladungen konnten nicht versendet werden.'),
              }
            );
          }
        },
        onError: (error: Error | null) => {
          showError(error?.message || 'Projekt konnte nicht erstellt werden.');
        },
      });
    },
    [isCreatingGroup, createGroup, inviteToGroup, navigate, showSuccess, showError, uploadFiles]
  );

  const banners = (successMessage || errorMessage) && (
    <div className="mb-md">
      {successMessage && <StatusBanner variant="success">{successMessage}</StatusBanner>}
      {errorMessage && <StatusBanner variant="error">{errorMessage}</StatusBanner>}
    </div>
  );

  const createDialog = (
    <GroupsCreateSection
      isOpen={createDialogOpen}
      onOpenChange={setCreateDialogOpen}
      onCreateGroup={handleCreateGroup}
      isCreatingGroup={isCreatingGroup}
      isCreateGroupError={isCreateGroupError}
      createGroupError={createGroupError}
      initialName={createName}
    />
  );

  // Detail view — the project page fills the window and brings its own header.
  if (idOrSlug) {
    return (
      <div className="min-h-dvh bg-background">
        {banners && (
          // Floats under the header: the page may be scrolled when a message arrives.
          <div className="fixed inset-x-4 top-20 z-40 mx-auto max-w-xl rounded-md bg-background shadow-lg *:mb-0">
            {banners}
          </div>
        )}
        {resolvedGroupId ? (
          <GroupDetailSection
            key={resolvedGroupId}
            groupId={resolvedGroupId}
            onSuccessMessage={showSuccess}
            onErrorMessage={showError}
          />
        ) : (
          <ProjectNotice>
            <p className="m-0 text-center text-muted-foreground">
              {groupResolver.isLoading
                ? 'Projekt wird geladen…'
                : `Projekt „${idOrSlug}“ nicht gefunden.`}
            </p>
          </ProjectNotice>
        )}
        {createDialog}
      </div>
    );
  }

  const projectActions = (
    <div className="-mr-2 flex items-center">
      {activeGroups.length > 1 && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              className={OVERVIEW_ACTION}
              aria-label={`Projekte sortieren: ${SORT_LABELS[sort]}`}
              title={`Sortieren: ${SORT_LABELS[sort]}`}
            >
              <PiSortAscending aria-hidden className="size-[18px]" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuRadioGroup value={sort} onValueChange={(v) => setSort(v as GroupSort)}>
              {(Object.keys(SORT_LABELS) as GroupSort[]).map((key) => (
                <DropdownMenuRadioItem key={key} value={key}>
                  {SORT_LABELS[key]}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      <Button
        variant="ghost"
        size="icon-sm"
        className={OVERVIEW_ACTION}
        aria-label="Neues Projekt"
        title="Neues Projekt"
        onClick={() => openCreate()}
      >
        <PiPlus aria-hidden className="size-[18px]" />
      </Button>
    </div>
  );

  // Übersicht: Eingabe oben, dann „Zuletzt“, Projekte, Notebooks und Rezepte
  // untereinander, jeweils als Raster mit zwei Spalten.
  return (
    <PageContainer maxWidth="lg" noPadTop bgClassName="bg-background">
      {banners}

      <WorkplaceHero title={firstName ? `Deine Projekte, ${firstName}` : 'Deine Projekte'}>
        <ProjekteComposer
          projekte={activeGroups}
          isCreating={isCreatingGroup}
          onCreate={openCreate}
        />
      </WorkplaceHero>

      <ProjekteRecentSection projekte={activeGroups} />

      <OverviewSection title="Projekte" actions={projectActions}>
        {/* „Noch keine Projekte" ist die härteste Aussage dieser Fläche und darf
                nur aus einer bestätigt leeren Liste kommen. `userGroups` ist
                `query.data ?? []`, also auch dann leer, wenn noch geladen wird oder
                der Abruf gescheitert ist — ein Fehler bliebe hier sonst als „du hast
                nichts" stehen, weil `refetchOnWindowFocus` aus ist und der Toast bei
                401 unterdrückt wird. Warum `isLoadingGroups` genau der richtige
                Ladezustand ist, steht am Hook. */}
        {/* Auch die Nutzung abwarten, sonst springt die Reihenfolge nach dem ersten Bild. */}
        {isLoadingGroups || usageLoading ? (
          <OverviewNote>Projekte werden geladen…</OverviewNote>
        ) : isErrorGroups ? (
          <div className="flex flex-col items-start gap-sm">
            <OverviewNote>Deine Projekte konnten nicht geladen werden.</OverviewNote>
            <Button variant="outline" size="sm" onClick={() => void refetchGroups()}>
              Erneut versuchen
            </Button>
          </div>
        ) : activeGroups.length === 0 && archivedGroups.length === 0 ? (
          <OverviewNote>
            Noch keine Projekte vorhanden. Erstelle dein erstes Projekt über das Feld oben.
          </OverviewNote>
        ) : (
          <OverviewGrid limit={PROJECTS_SHOWN}>
            {activeGroups.map((g) => (
              <ProjektCard key={g.id} projekt={g} />
            ))}
          </OverviewGrid>
        )}
        {archivedGroups.length > 0 && (
          <details className="mt-1">
            <summary className="flex min-h-11 cursor-pointer items-center text-sm text-muted-foreground hover:text-foreground">
              Archiviert ({archivedGroups.length})
            </summary>
            <OverviewGrid>
              {archivedGroups.map((g) => (
                <ProjektCard key={g.id} projekt={g} />
              ))}
            </OverviewGrid>
          </details>
        )}
      </OverviewSection>
      <ProjekteNotebooksSection />
      <ProjekteRecipesSection />
      {CURRENT_PRODUCT.publicContent && (
        <PublicGroupsSection onSuccessMessage={showSuccess} onErrorMessage={showError} />
      )}

      {createDialog}
    </PageContainer>
  );
};

/** Löschen eines Rezepts fragt per AlertDialog nach, nicht per `window.confirm`. */
function ProjekteRoute() {
  return (
    <ConfirmDialogProvider>
      <ProjektePage />
    </ConfirmDialogProvider>
  );
}

export default withAuthRequired(ProjekteRoute, { title: 'Projekte' });
