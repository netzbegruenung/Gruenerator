/**
 * The widget's base URL, set by script because claude.ai drops the shell's.
 *
 * The shell writes `<base href>` with the web origin so that the bundle's
 * root-relative URLs (fonts, emoji, illustrations, stock backgrounds) load from
 * there. claude.ai's sandbox CSP says `base-uri 'self'`, so `document.baseURI`
 * stays on the sandbox host, which answers every such path with 404 (measured
 * 11.12.2026 in the real widget frame; a local emulation honours `<base>` and
 * hides it). The widget loads assets two ways, `fetch` (fonts, illustration
 * SVGs) and `img.src` (photos, emoji, stickers); both get the base here.
 */

/** The web origin: the entry is imported from there, so its own URL names it. */
export const APP_ORIGIN = new URL(import.meta.url).origin;

/**
 * `url` as `<base href="<appOrigin>/">` would have resolved it: a root-relative
 * path, or one the sandbox document already resolved against itself, moves to
 * the app origin. Any other origin, `data:` and `blob:` stay as they are.
 */
export function toAppUrl(url: string, documentOrigin: string, appOrigin: string): string {
  if (url.startsWith('/') && !url.startsWith('//')) return appOrigin + url;
  if (url.startsWith(`${documentOrigin}/`)) return appOrigin + url.slice(documentOrigin.length);
  return url;
}

/** Call before the widget loads anything; a no-op where the document is on the app origin. */
export function installAppBase(appOrigin: string = APP_ORIGIN): void {
  const documentOrigin = location.origin;
  if (documentOrigin === appOrigin) return;
  const resolve = (url: string) => toAppUrl(url, documentOrigin, appOrigin);

  const nativeFetch = globalThis.fetch;
  // A Request already carries a resolved URL and maybe a body; the widget only builds them for its host.
  globalThis.fetch = (input, init) =>
    nativeFetch(input instanceof Request ? input : resolve(String(input)), init);

  const src = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
  if (!src?.set) return;
  const setSrc = src.set;
  Object.defineProperty(HTMLImageElement.prototype, 'src', {
    ...src,
    set(this: HTMLImageElement, value: string) {
      setSrc.call(this, resolve(String(value)));
    },
  });
}
