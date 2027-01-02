import { afterComposerShell } from '@gruenerator/chat';
import { Suspense, lazy, useCallback, useState } from 'react';

import PageContainer from '../../../components/common/PageContainer';
import { useStartLayout } from '../../../hooks/useStartLayout';
import { RecentsSkeleton } from '../components/RecentsSkeleton';

import { OnePageStart } from './OnePageStart';

import { cn } from '@/utils/cn';

// This chunk holds the first screen's greeting and composer shell, nothing else (#5891).
// „Zuletzt" pulls in Office and the image studio, so it waits until the shell is painted.
const Recents = lazy(() => afterComposerShell().then(() => import('./Recents')));
const ArbeitenBelowFold = lazy(() => import('./ArbeitenBelowFold'));
// Only the layout with tabs shows the search head.
const ArbeitenSearch = lazy(() =>
  import('../components/ArbeitenSearch').then((m) => ({ default: m.ArbeitenSearch }))
);

// "Arbeiten": a hero, then one column of sections on a shared grid — Zuletzt,
// Mehr Produktivität mit dem Grünerator, Apps & Newsletter, Gestalte grüne Inhalte, Bleib informiert, Marktplatz.
// With tabs the hero is the greeting and search; on the one-page layout it is the
// chat greeting and composer (see OnePageStart).
const ArbeitenTab = () => {
  const onePage = useStartLayout() === 'combined';
  const [composerReady, setComposerReady] = useState(false);
  const onComposerReady = useCallback(() => setComposerReady(true), []);
  const recents = (
    <Suspense fallback={<RecentsSkeleton />}>
      <Recents />
    </Suspense>
  );

  return (
    // Phones start right under the tab bar: the greeting is hidden there (see ArbeitenSearch),
    // so „Zuletzt" sits 16 px into the scroll area, ~26 px below the tab pill.
    <PageContainer maxWidth="lg" noPadTop gradient={false} className="max-md:pt-0">
      {onePage ? (
        <OnePageStart recents={recents} onComposerReady={onComposerReady} />
      ) : (
        // One boundary for both: the search head has no fixed height to reserve.
        <Suspense fallback={null}>
          <ArbeitenSearch />
          <div className="mt-lg max-md:mt-4">{recents}</div>
        </Suspense>
      )}

      <div
        className={cn(
          'mt-10 flex flex-col gap-10 pb-2xl md:mt-12 md:gap-12 lg:mt-14 lg:gap-14',
          // Room at the end for the composer docked on phones.
          onePage && 'max-md:mt-0 max-md:pt-6 max-md:pb-32'
        )}
      >
        {(composerReady || !onePage) && (
          <Suspense fallback={null}>
            <ArbeitenBelowFold />
          </Suspense>
        )}
      </div>
    </PageContainer>
  );
};

export default ArbeitenTab;
