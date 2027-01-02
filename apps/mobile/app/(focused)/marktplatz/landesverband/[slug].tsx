import { OpenInBrowser } from '../../../../components/webview/OpenInBrowser';

/** `/marktplatz/landesverband/<slug>` opens the web page, like `/marktplatz`. */
export default function MarketplaceLandesverbandRoute() {
  return <OpenInBrowser pathParams={['slug']} />;
}
