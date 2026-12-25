import { Redirect } from 'expo-router';

/**
 * The Sticker-Creator opens in the embedded web editor, as the Profilbild does:
 * one creator to keep up, and the app no longer ships Skia for it.
 *
 * Kept as its own route because the Studio's format strip and the sticker
 * gallery push it, and shipped binaries deep-link to it.
 */
export default function StickerCreatorRoute() {
  return (
    <Redirect
      href={{
        pathname: '/(fullscreen)/web-viewer',
        params: { path: '/studio/sticker/neu', title: 'Sticker erstellen' },
      }}
    />
  );
}
