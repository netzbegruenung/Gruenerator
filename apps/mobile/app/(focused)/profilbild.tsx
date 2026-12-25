import { Redirect, useLocalSearchParams } from 'expo-router';

/**
 * The Profilbild opens in the embedded web editor, as the sharepic editor does:
 * web's editor does more than the native one did, and one editor is one to keep
 * up. The query travels on unchanged — web reads the same parameters (`share`
 * to reopen a saved one, a gallery item's `profilbildAssetParams`).
 *
 * Kept as its own route because the galleries, the Marktplatz, the Sticker-
 * Creator and the tools list push it, and shipped binaries deep-link to it.
 */
export default function ProfilbildRoute() {
  const params = useLocalSearchParams<Record<string, string | string[]>>();
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (typeof value === 'string') query.set(key, value);
  }

  return (
    <Redirect
      href={{
        pathname: '/(fullscreen)/web-viewer',
        params: { path: `/studio/profilbild?${query.toString()}`, title: 'Profilbild' },
      }}
    />
  );
}
