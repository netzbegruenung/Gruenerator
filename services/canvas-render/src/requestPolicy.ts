/**
 * What the render page may load, decided per request.
 *
 * The page draws documents people wrote, and an image URL in a document is
 * whatever they (or a pasted template) put there. The browser sits next to
 * internal services, so it may only talk to the instance it renders for and a
 * short list of public image hosts — everything else is aborted (SSRF).
 *
 * The asset token goes only to the instance's own `/api/` requests: it carries
 * a person's read rights and has no business at Unsplash.
 */

export type RequestDecision =
  { action: 'continue'; withAssetToken: boolean } | { action: 'abort'; reason: string };

export interface RequestPolicy {
  /** Origin of the web app the page is loaded from, e.g. `https://gruenerator.eu`. */
  appOrigin: string;
  /** Public hosts images may come from directly (exact host names). */
  imageHosts: readonly string[];
}

export function decideRequest(rawUrl: string, policy: RequestPolicy): RequestDecision {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return { action: 'abort', reason: 'unparsable url' };
  }
  // Inline sources never leave the browser.
  if (url.protocol === 'data:' || url.protocol === 'blob:') {
    return { action: 'continue', withAssetToken: false };
  }
  if (url.origin === policy.appOrigin) {
    return { action: 'continue', withAssetToken: url.pathname.startsWith('/api/') };
  }
  if (url.protocol === 'https:' && policy.imageHosts.includes(url.hostname)) {
    return { action: 'continue', withAssetToken: false };
  }
  return { action: 'abort', reason: `host not allowed: ${url.host}` };
}
