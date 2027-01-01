import { DocsProvider, useDocuments } from '@gruenerator/docs';
import { useIsMobile } from '@gruenerator/ui';
import { useMemo } from 'react';

import ErrorBoundary from '../../../components/ErrorBoundary';
import { useBoardsTyped } from '../../../hooks/useBoardsTyped';
import { useFirstName } from '../../../hooks/useFirstName';
import { officeItemTarget } from '../../docs/canvasDeckActions';
import { webAppDocsAdapter } from '../../docs/docsAdapter';
import { DocsComposer, type ComposerItem } from '../../docs/DocsComposer';
import { useFeatureIndex } from '../../global-search/useFeatureIndex';

import { ArbeitenSearchFab, type SearchFabSlots } from './ArbeitenSearchFab';
import { WorkplaceHero } from './WorkplaceHero';

/**
 * The head of the Arbeiten tab: the greeting and one field that searches the
 * person's documents, boards and the Grünerator's tools. Creating lives in the
 * Workplace (`/workplace`) and in the „Neu erstellen" menu beside „Zuletzt".
 */
function ArbeitenSearchHead() {
  const firstName = useFirstName();
  const featureIndex = useFeatureIndex();
  const { data: documents = [] } = useDocuments();
  const { boards } = useBoardsTyped();

  const items: ComposerItem[] = useMemo(
    () =>
      [
        ...documents.map((d) => ({
          id: d.id,
          title: d.title,
          ...officeItemTarget(d.id, d.document_subtype),
          sortKey: new Date(d.updated_at).getTime(),
        })),
        ...boards.map((b) => ({
          id: b.id,
          title: b.title,
          kind: 'board' as const,
          openPath: `/boards/${b.id}`,
          sortKey: new Date(b.updated_at).getTime(),
        })),
      ]
        .sort((a, b) => b.sortKey - a.sortKey)
        .map(({ sortKey: _sortKey, ...rest }) => rest),
    [documents, boards]
  );

  // Phones: no inline field, a round button that unfolds into the bar instead. md,
  // not sm — it is the app's own phone breakpoint (sidebar drawer, tab bar), and a
  // 640–767 px portrait tablet is still a thumb device.
  const isPhone = useIsMobile();
  const composer = (slots?: Partial<SearchFabSlots>) => (
    <DocsComposer
      items={items}
      featureIndex={featureIndex}
      placeholder="Inhalte & Werkzeuge suchen"
      submitIcon="search"
      {...slots}
    />
  );

  return (
    <>
      <WorkplaceHero
        title={firstName ? `Willkommen im Grünerator, ${firstName}` : 'Willkommen im Grünerator'}
        textHiddenOnPhone
      >
        {isPhone ? null : composer()}
      </WorkplaceHero>

      {isPhone && (
        <ArbeitenSearchFab label="Inhalte und Werkzeuge durchsuchen">
          {(slots) => composer(slots)}
        </ArbeitenSearchFab>
      )}
    </>
  );
}

/** The search head of the Arbeiten tab (`/start`), which provides PageContainer and auth. */
export const ArbeitenSearch = () => (
  <ErrorBoundary>
    <DocsProvider adapter={webAppDocsAdapter}>
      <ArbeitenSearchHead />
    </DocsProvider>
  </ErrorBoundary>
);
