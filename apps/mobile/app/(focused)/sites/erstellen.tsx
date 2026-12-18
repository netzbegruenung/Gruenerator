import { Redirect } from 'expo-router';

/**
 * The site creator is the web page `/sites/erstellen` in the web viewer, the same as on the web
 * and the same viewer as the editor it ends in. This route stays for links into the app.
 */
export default function SiteCreateRoute() {
  return (
    <Redirect
      href={{
        pathname: '/(fullscreen)/web-viewer',
        params: { path: '/sites/erstellen', title: 'Neue Website' },
      }}
    />
  );
}
