import { CreateSitePage, EditPage, SiteMediaPicker, SitesOverviewPage } from '@gruenerator/sites';
import { Navigate, useLocation, useParams } from 'react-router-dom';

import { useHostAwareBack } from '../../hooks/useHostAwareBack';
import { isEmbedded } from '../../utils/platform';

import { SitesProviderWeb } from './SitesProviderWeb';

/**
 * `/sites` is the overview, `/sites/erstellen` creates a site, `/sites/<handle>` edits one.
 * `/sites/neu` was the create path until 11/2026; old links land on the create page.
 */
export function SitesEditPage() {
  const back = useHostAwareBack('/');
  // In the app's WebView the overview is the app's native screen: back closes the WebView.
  const exit = isEmbedded() ? back : undefined;
  const { handle } = useParams<{ handle: string }>();
  const state: unknown = useLocation().state;
  if (handle === 'neu') return <Navigate to="/sites/erstellen" replace state={state} />;
  return (
    <SitesProviderWeb>
      {!handle ? (
        <SitesOverviewPage />
      ) : handle === 'erstellen' ? (
        <CreateSitePage onBack={back} onExit={exit} />
      ) : (
        <EditPage handle={handle} onExit={exit} />
      )}
      <SiteMediaPicker />
    </SitesProviderWeb>
  );
}

export default SitesEditPage;
