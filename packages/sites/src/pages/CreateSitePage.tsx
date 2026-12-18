import { CreateFlow } from '../create/CreateFlow';
import { useSiteList } from '../hooks/useSite';

/**
 * `/sites/erstellen`. No close button of its own: the web leaves through the sidebar, the app
 * runs its own creator natively.
 */
export function CreateSitePage() {
  const { sites } = useSiteList();
  return <CreateFlow ownHandles={sites?.map((site) => site.subdomain)} />;
}
