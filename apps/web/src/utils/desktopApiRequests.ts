import { isDesktopApp, resolveApiAssetUrl } from './platform';
import { platformFetch } from './platformFetch';

/**
 * Lets root-relative `/api/...` URLs work in the desktop app as on the web.
 *
 * Sharepics and stored canvases carry such URLs, and the canvas editor loads
 * them itself (`img.src`, `fetch`). In the app they point into the bundle, and
 * the made-absolute URL is not enough: stock photos and share downloads need the
 * person's session, which an `<img>` cannot send without a cookie. So the picture
 * is fetched with the token and handed to the element as a `blob:` URL.
 *
 * Call before the first render; a no-op on the web.
 */
export function installDesktopApiRequests(): void {
  // Same path back: no absolute API base (a dev server with a proxy), nothing to redirect.
  if (!isDesktopApp() || resolveApiAssetUrl('/api/') === '/api/') return;

  const nativeFetch = globalThis.fetch;
  globalThis.fetch = (input, init) =>
    typeof input === 'string' && isApiPath(input)
      ? platformFetch(input, init)
      : nativeFetch(input, init);

  const proto = HTMLImageElement.prototype;
  const src = Object.getOwnPropertyDescriptor(proto, 'src');
  if (!src?.set) return;
  const setSrc = src.set;
  const nativeSetAttribute = Element.prototype.setAttribute;
  const nativeRemoveAttribute = Element.prototype.removeAttribute;
  /** The API path each element is waiting for; a newer `src` replaces it. */
  const pending = new WeakMap<HTMLImageElement, string>();
  /** Not revoked on `load`: the PDF and SVG export reads the picture again from `img.src`. */
  const blobUrls = new FinalizationRegistry<string>((url) => URL.revokeObjectURL(url));

  const load = async (image: HTMLImageElement, path: string) => {
    // React sets the attribute and then the property.
    if (pending.get(image) === path) return;
    pending.set(image, path);
    let url: string | null = null;
    try {
      const response = await platformFetch(path);
      if (response.ok) url = URL.createObjectURL(await response.blob());
    } catch {
      // Falls through to the plain URL below, whose failure fires `error`.
    }
    if (pending.get(image) !== path) {
      if (url) URL.revokeObjectURL(url);
      return;
    }
    pending.delete(image);
    if (url) blobUrls.register(image, url);
    setSrc.call(image, url ?? resolveApiAssetUrl(path));
  };

  Object.defineProperty(proto, 'src', {
    ...src,
    set(this: HTMLImageElement, value: string) {
      const url = String(value);
      if (isApiPath(url)) {
        void load(this, url);
        return;
      }
      pending.delete(this);
      setSrc.call(this, url);
    },
  });
  proto.setAttribute = function (this: HTMLImageElement, name: string, value: string) {
    if (name.toLowerCase() === 'src') this.src = value;
    else nativeSetAttribute.call(this, name, value);
  };
  proto.removeAttribute = function (this: HTMLImageElement, name: string) {
    if (name.toLowerCase() === 'src') pending.delete(this);
    nativeRemoveAttribute.call(this, name);
  };
}

const isApiPath = (url: string): boolean => url.startsWith('/api/');
