import { matchRoutes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';

import { isPublicPage } from '../utils/authRedirect';

import { routes } from './routes';

/**
 * The auth model lives in exactly one place: a route is login-only unless it
 * carries `public: true`, and `RouteComponent` puts everything else behind `RequireAuth`.
 * That default-deny only holds as long as the opt-out list stays deliberate —
 * a single `public: true` slipped into a PR silently un-gates a page and
 * nothing else in the build notices.
 *
 * So the list is pinned here. A new entry is not a test failure to be silenced:
 * update this array only together with a reviewer who agrees the page may be
 * served to anonymous visitors.
 */
const EXPECTED_PUBLIC_PATHS = [
  // Marketing start page (authenticated users get redirected to /workplace).
  '/',
  '/startseite',
  '/testsommer',
  // Shared-by-token resources — the token is the credential.
  '/subtitler/share/:shareToken',
  '/share/:shareToken',
  '/boards/public/:id',
  // Explainable share link. The token answers 404 while private and 401 for a
  // login-gated link, so anonymous visitors only read deliberately public ones.
  '/e/:token',
  // Terminumfrage. The token is the credential: the API answers 401 unless the owner
  // opened the poll to people without an account, and shows those no names.
  '/termine/:token',
  // A Vorlage whose owner set share_mode='public'. The id is the credential:
  // the endpoint behind it answers 401 for a login-gated link and 404 for a
  // private one, so an anonymous visitor only ever sees a Vorlage that was
  // deliberately opened. The page shows title, blurb and preview — making a
  // copy still needs an account.
  '/vorlagen/v/:id',
  // Collaborative document (text, sheet, deck). The id is the credential, the
  // backend decides: /api/docs/resolve answers 404 for a private document and a
  // title-only stub for a login-gated one, on which the editor shows a login
  // prompt; Hocuspocus admits guests only to is_public or share_mode='public'.
  // Gating the route itself sent every visitor of a public link to /login.
  '/office/:id',
  // Legacy URL of the same page — links shared before the /office rename.
  '/docs/:id',
  // Download target of the app QR codes: renders nothing, sends a phone to its
  // store and everyone else to /apps (which is login-gated). A phone scanning the
  // code must not meet a login first.
  '/app',
  // Legally required to be reachable without an account.
  '/datenschutz',
  '/impressum',
  '/support',
  '/nutzungsbedingungen',
  '/ki-transparenz',
  // Auth UI itself.
  '/login',
  '/register',
  '/sites/login',
  // Server-side sharepic renderer (services/canvas-render). Renders only the
  // job it is handed; every image it loads needs the per-job asset token.
  '/render-host',
  // 404 — anonymous visitors get "not found" instead of a login bounce.
  '*',
];

describe('route auth gating', () => {
  it('exposes exactly the reviewed set of public routes', () => {
    const publicPaths = routes.filter((r) => r.public).map((r) => r.path);

    expect([...publicPaths].sort()).toEqual([...EXPECTED_PUBLIC_PATHS].sort());
  });

  it('defaults every other route to the auth gate', () => {
    const gated = routes.filter((r) => !r.public);

    expect(gated.length).toBeGreaterThan(50);
    expect(gated.some((r) => EXPECTED_PUBLIC_PATHS.includes(r.path))).toBe(false);
  });

  // The 401 handler in apiClient decides "redirect to /login or stay" via
  // `isPublicPage`, a hand-kept list separate from the `public` flag above.
  // When the two drift, a guest on a public page who triggers any login-only
  // request gets bounced to /login and reported as a session teardown,
  // although there never was a session (GlitchTip 673, /ki-transparenz).
  it('keeps a guest on every public route when a request answers 401', () => {
    const concrete = routes
      .filter((r) => r.public && r.path !== '*')
      .map((r) => r.path.replace(/:[^/]+/g, 'x').replace(/\*$/, 'x'));

    expect(concrete.filter((path) => !isPublicPage(path))).toEqual([]);
  });
});

describe('studio reel paths', () => {
  const resolve = (pathname: string) =>
    matchRoutes(
      routes.map((r) => ({ path: r.path, id: r.path })),
      pathname
    )?.at(-1)?.route.path;

  it('routes the full video editor to its own page, not the retired-category redirect', () => {
    expect(resolve('/studio/videoeditor')).toBe('/studio/videoeditor');
  });

  it('keeps Untertitel on its existing paths', () => {
    expect(resolve('/studio/video')).toBe('/studio/video');
    expect(resolve('/reel')).toBe('/reel');
  });
});

describe('sites legacy paths', () => {
  const componentOf = (path: string) => routes.find((r) => r.path === path)?.component;

  it('sites legacy paths redirect to /sites', () => {
    const overview = componentOf('/sites');
    const legacy = ['/sites/edit', '/sites/demo', '/sites/login'].map(componentOf);

    expect(overview).toBeDefined();
    expect(legacy.every((c) => c !== undefined && c !== overview)).toBe(true);
    expect(new Set(legacy).size).toBe(1);
  });
});
