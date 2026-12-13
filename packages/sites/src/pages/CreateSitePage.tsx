import { CreateFlow } from '../create/CreateFlow';
import { useSiteList } from '../hooks/useSite';

import { useBackToOverview } from './useBackToOverview';

/**
 * `/sites/erstellen`: back leads to the overview once there is a site, else out of Sites.
 * `onExit` always leaves Sites (the app's WebView, whose overview is native).
 */
export function CreateSitePage({ onBack, onExit }: { onBack?: () => void; onExit?: () => void }) {
  const { sites } = useSiteList();
  const backToOverview = useBackToOverview();
  const hasSites = sites !== null && sites.length > 0;
  return (
    <CreateFlow
      onBack={onExit ?? (hasSites ? backToOverview : onBack)}
      ownHandles={sites?.map((site) => site.subdomain)}
    />
  );
}
