import { toast } from '@gruenerator/ui';
import { fetchShareLinks, useSharedWithMeLinks, wolkeKeys } from '@gruenerator/wolke';
import { type QueryClient } from '@tanstack/react-query';

import { SettingsList } from '../components/SettingsListRow';
import SettingsSection from '../components/SettingsSection';
import { antragsgruenSitesQuery, useAntragsgruenSites } from '../hooks/useAntragsgruenSites';
import { nuudelPollsQuery, useNuudelPolls } from '../hooks/useNuudelPolls';

import AntragsgruenTab from './AntragsgruenTab';
import NuudelTab from './NuudelTab';

import { IS_GRUENERATOR } from '@/config/product';
import SharedWolkeConnectionCard from '@/features/wolke/components/SharedWolkeConnectionCard';
import WolkeFolders from '@/features/wolke/components/WolkeFolders';

const onSuccess = (message: string) => toast.success(message);
const onError = (message: string) => toast.error(message);

// The Friends tab reads the same connections (Wolki stays locked without one),
// so warming this here pays off for both.
export const prefetch = (queryClient: QueryClient) => {
  void queryClient.prefetchQuery({
    queryKey: wolkeKeys.shareLinks(),
    queryFn: () => fetchShareLinks(),
    staleTime: 30_000,
  });
  if (!IS_GRUENERATOR) return;
  void queryClient.prefetchQuery(antragsgruenSitesQuery);
  void queryClient.prefetchQuery(nuudelPollsQuery);
};

/** Antragsgrün und nuudel sind Werkzeuge der Partei, kein Teil der Dateiablage. */
const GreenTools = () => {
  // Antragsgrün und Umfragen erscheinen nur, wo der Dienst eingerichtet ist
  // oder die Person dort schon etwas hat (Antragsgrün: experimentell, nur de-DE).
  const { data: antragsgruen } = useAntragsgruenSites();
  const { data: nuudel } = useNuudelPolls();
  const showAntragsgruen =
    !!antragsgruen && (antragsgruen.enabled || antragsgruen.sites.length > 0);
  const showNuudel = !!nuudel && (nuudel.enabled || nuudel.polls.length > 0);

  return (
    <>
      {showAntragsgruen && <AntragsgruenTab />}
      {showNuudel && <NuudelTab />}
    </>
  );
};

const WolkeTab = () => {
  const { data: sharedWithMe = [] } = useSharedWithMeLinks();
  const hasSharedWithMe = sharedWithMe.length > 0;

  return (
    <div className="mx-auto flex w-full max-w-[700px] flex-col gap-11">
      <WolkeFolders />

      {hasSharedWithMe && (
        <SettingsSection
          title="Mit mir geteilt"
          large
          aside={
            <span className="text-sm tabular-nums text-grey-600 dark:text-grey-400">
              {sharedWithMe.length}
            </span>
          }
        >
          <SettingsList>
            {sharedWithMe.map((entry) => (
              <SharedWolkeConnectionCard
                key={`${entry.groupId}:${entry.link.id}`}
                entry={entry}
                onSuccess={onSuccess}
                onError={onError}
              />
            ))}
          </SettingsList>
        </SettingsSection>
      )}

      {IS_GRUENERATOR && <GreenTools />}
    </div>
  );
};

export default WolkeTab;
