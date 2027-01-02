import { OpenInBrowser } from '../../../components/webview/OpenInBrowser';

/** `/marktplatz` has no screen in the app: links to it open the web page. */
export default function MarketplaceRoute() {
  return <OpenInBrowser />;
}
