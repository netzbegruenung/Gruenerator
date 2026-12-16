import { AgentCreate } from '../create/AgentCreate';
import { CreateFlow } from '../create/CreateFlow';
import { useCreateSite, useSiteList } from '../hooks/useSite';
import { useSitesAssistant } from '../SitesContext';

import { useBackToOverview } from './useBackToOverview';

/**
 * `/sites/erstellen`: back leads to the overview once there is a site, else out of Sites.
 * `onExit` always leaves Sites (the app's WebView, whose overview is native).
 */
export function CreateSitePage({ onBack, onExit }: { onBack?: () => void; onExit?: () => void }) {
  const { sites } = useSiteList();
  const backToOverview = useBackToOverview();
  const hasSites = sites !== null && sites.length > 0;
  const back = onExit ?? (hasSites ? backToOverview : onBack);
  const CreatePanel = useSitesAssistant()?.CreatePanel;
  const { publicOrigin } = useCreateSite();
  // With the app's chat handed in, the model leads the conversation; else the scripted one.
  // The web leaves it through the sidebar, so only the app's WebView keeps a close button.
  if (CreatePanel) {
    return <AgentCreate Panel={CreatePanel} publicOrigin={publicOrigin} onBack={onExit} />;
  }
  return <CreateFlow onBack={back} ownHandles={sites?.map((site) => site.subdomain)} />;
}
