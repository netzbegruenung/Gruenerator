/**
 * Web links the app opens itself (Universal Links / App Links, see the
 * `.well-known` locations in apps/web/Dockerfile). Expo Router hands every
 * incoming URL through here first; a web path that names its screen
 * differently in the app is rewritten, everything else passes unchanged.
 */
const WEB_TO_APP: { web: RegExp; app: (match: RegExpMatchArray) => string }[] = [
  // Project invitation: web `/join-group/:token`, app `gruppen-join/[token]`.
  { web: /^\/join-group\/([^/?#]+)/, app: (m) => `/gruppen-join/${m[1]}` },
];

export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  let pathname = path;
  try {
    const url = new URL(path);
    if (url.protocol === 'http:' || url.protocol === 'https:') pathname = url.pathname + url.search;
  } catch {
    // Already a path, or the app's own scheme: leave it to the router.
  }
  for (const rule of WEB_TO_APP) {
    const match = pathname.match(rule.web);
    if (match) return rule.app(match);
  }
  return pathname;
}
