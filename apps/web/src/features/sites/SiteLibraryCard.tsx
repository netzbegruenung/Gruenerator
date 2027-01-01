import { type MediathekSiteItem } from '@gruenerator/contracts';
import { SiteTile } from '@gruenerator/sites';

import useAuth from '../../hooks/useAuth';

import { SitesProviderWeb } from './SitesProviderWeb';

/** A website in „Deine Inhalte“: the Sites tile, whose menu acts through the Sites API. */
export default function SiteLibraryCard({ entry }: { entry: MediathekSiteItem }) {
  const { user } = useAuth();
  return (
    <SitesProviderWeb>
      <SiteTile
        site={entry}
        href={`/sites/${encodeURIComponent(entry.subdomain)}`}
        publicOrigin={entry.public_origin}
        locale={user?.locale === 'de-AT' ? 'de-AT' : 'de-DE'}
        projectName={entry.group?.name ?? null}
      />
    </SitesProviderWeb>
  );
}
