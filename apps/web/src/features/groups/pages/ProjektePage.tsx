import { buildGroupPath, groupContentKey } from '@gruenerator/shared/groups';
import { extractSlugSuffix } from '@gruenerator/shared/utils';
import { ConfirmDialogProvider, entryListPage, StatusBanner } from '@gruenerator/ui';
import { useQueryClient } from '@tanstack/react-query';
import { useState, useCallback, useEffect, useRef } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';

import withAuthRequired from '../../../components/common/LoginRequired/withAuthRequired';
import PageContainer from '../../../components/common/PageContainer';
import { useDocumentsStore } from '../../../stores/documentsStore';
import { useRecordItemUsage } from '../../usage/useItemUsage';
import GroupDetailSection from '../components/GroupDetailSection';
import GroupsCreateSection, { type CreateGroupExtras } from '../components/GroupsCreateSection';
import { ProjectNotice } from '../components/project/ProjectNotice';
import { ProjekteOverview } from '../components/ProjekteOverview';
import { useGroupResolver } from '../hooks/useGroupResolver';
import { useGroups, useInviteToGroup, type GroupSummary } from '../hooks/useGroups';
import { serverMessage } from '../serverMessage';

import '../../../components/dashboard/dashboardTokens.css';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ProjektePage = () => {
  const navigate = useNavigate();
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

  const groups = useGroups({ isActive: true });
  const { createGroup, isCreatingGroup, isCreateGroupError, createGroupError } = groups;
  const inviteToGroup = useInviteToGroup();
  // Öffnen der Projektseite zählt als Nutzung (Chats im Projekt zählt der Server).
  useRecordItemUsage('project', idOrSlug ? resolvedGroupId : null);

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
      // Im hellen Modus derselbe Hauch Eukalyptus wie auf /friends; als `--color-background`, damit
      // Kopf und Eingabeleiste auf dem Handy ihn mittragen.
      <div className="dashboard-surface dashboard-neutral page-surface min-h-dvh bg-background not-dark:[--color-background:var(--dash-page)]">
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

  return (
    <PageContainer bgClassName="bg-background" className={entryListPage}>
      {banners}
      <ProjekteOverview
        groups={groups}
        onCreate={openCreate}
        onSuccessMessage={showSuccess}
        onErrorMessage={showError}
      />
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
