import { extractSlugSuffix } from '@gruenerator/shared/utils';
import { Navigate, useLocation, useParams } from 'react-router-dom';

import withAuthRequired from '../../../components/common/LoginRequired/withAuthRequired';
import { useRecordItemUsage } from '../../usage/useItemUsage';
import {
  getNotebookPath,
  getRetiredNotebookLink,
  getSystemNotebookConfig,
} from '../config/notebookPagesConfig';
import { getNotebookById, getNotebookByPath } from '../config/notebooksConfig';

import { DynamicNotebookPage, NotebookPageContent } from './NotebookPage';
import { NotebookTabs } from './NotebookTabs';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function NotebookResolverPage() {
  const { idOrSlug } = useParams<{ idOrSlug: string }>();
  const location = useLocation();

  // System-notebook lookup runs synchronously off a hardcoded config — covers
  // `/notebooks/bayern`, `/notebooks/grundsatz`, etc. with zero latency.
  const slugConfig = idOrSlug ? (getSystemNotebookConfig(idOrSlug) ?? null) : null;
  const isUuid = !!idOrSlug && UUID_RE.test(idOrSlug);
  const hasSlugSuffix = !!idOrSlug && extractSlugSuffix(idOrSlug) !== null;
  // Öffnen zählt als Nutzung („Zuletzt" auf /projekte) — unter der Registry-Id
  // (`bayern-notebook`), mit der auch der Chat ein System-Notebook verbucht.
  // Eigene Notebooks zählt `DynamicNotebookPage`, sobald die UUID feststeht.
  useRecordItemUsage(
    'notebook',
    slugConfig ? (getNotebookByPath(getNotebookPath(slugConfig))?.id ?? null) : null
  );

  if (!idOrSlug) {
    return (
      <div className="flex flex-1 items-center justify-center p-md text-foreground-muted">
        <p>Kein Notebook ausgewählt.</p>
      </div>
    );
  }

  // Abgeschaltet: der Link führt in den Chat, ein altes Gespräch bleibt lesbar.
  const retiredLink = getRetiredNotebookLink(idOrSlug);
  if (retiredLink && !new URLSearchParams(location.search).has('thread')) {
    return <Navigate to={retiredLink} replace />;
  }

  // Projekt-Feed, „Zuletzt" und Chat führen ein System-Notebook unter seiner
  // Registry-Id (`hessen-notebook`) — weiter auf die kanonische Seite, mit
  // `?thread=` und Hash.
  const registryPath = slugConfig ? null : (getNotebookById(idOrSlug)?.path ?? null);
  if (registryPath) {
    return (
      <Navigate
        to={{ pathname: registryPath, search: location.search, hash: location.hash }}
        replace
      />
    );
  }

  if (slugConfig) {
    return (
      <NotebookPageContent
        config={slugConfig}
        tabBar={<NotebookTabs config={slugConfig} active="chat" />}
      />
    );
  }

  // `getCollection` resolves a slug itself — no separate resolve round trip
  // before the page can start loading.
  if (isUuid || hasSlugSuffix) {
    return <DynamicNotebookPage id={idOrSlug} />;
  }

  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-sm p-md text-foreground-muted">
      <p>Notebook &quot;{idOrSlug}&quot; nicht gefunden.</p>
    </div>
  );
}

export const NotebookResolver = withAuthRequired(NotebookResolverPage, {
  title: 'Notebook',
});
