import { Redirect } from 'expo-router';

/**
 * Sites opens in the embedded web page, the same editor web shows. Only instance
 * admins get the tile (`workplaceTiles`); whether the account may use Sites is
 * decided by the server (`requireSitesAccess`).
 */
export default function SitesScreen() {
  return (
    <Redirect
      href={{
        pathname: '/(fullscreen)/web-viewer',
        params: { path: '/sites', title: 'Sites' },
      }}
    />
  );
}
