/**
 * The only way a route gets onto the API: who may use it, the gates and the
 * routes go onto the app in one step, in that order.
 *
 *   mount(
 *     [user('/api/user-agents'), use('/api/user-agents/draft', aiLimiter, requireAiConsent)],
 *     mountUserAgentsContractRouter
 *   );
 *
 * ts-rest registers its handlers straight on `app`, so a gate that is set after
 * the contract router never runs for it. That once left `/api/exports` open.
 * `mountRoutes` in routes.ts has no `app`, only `mount`, and the first thing a
 * mount takes is an access: without one it does not compile.
 * `routes.mountGuard.vitest.ts` checks every route of the built app against the
 * access its mount names here.
 */

import { requireAdminToken } from './middleware/adminTokenMiddleware.js';
import { optionalAuth, requireAuth } from './middleware/authMiddleware.js';

import type { Application, RequestHandler } from 'express';

type Path = string | RegExp;

/** `app.use(path, …handlers)` or `app.post(path, …handlers)`, written down. */
export interface Step {
  method: 'use' | 'post';
  path: Path | Path[];
  handlers: RequestHandler[];
}

/** A contract router's `mountX`, or anything else that puts routes on the app. */
export type Registrar = (app: Application) => void;

/**
 * - `public`: anyone. Always written out, never what is left when nobody decided.
 * - `optional`: `req.user` is set for a signed-in caller and nobody is turned
 *   away here; a route behind it may still ask for a login.
 * - `user`: signed in, otherwise 401.
 * - `adminToken`: the `x-admin-token` header, otherwise 403.
 * - `own`: each route behind it carries its own login middleware.
 */
export type AccessKind = 'public' | 'optional' | 'user' | 'adminToken' | 'own';

export interface Access extends Step {
  access: AccessKind;
  path: string | string[];
  /** Of `own`: the routes without a login middleware, relative to `path`. */
  open?: string[];
}

const access = (kind: AccessKind, path: string | string[], handlers: RequestHandler[]): Access => ({
  access: kind,
  method: 'use',
  path,
  handlers,
});

// What follows the path runs after the login, in the order given.

export const open = (path: string | string[], ...then: RequestHandler[]): Access =>
  access('public', path, then);

export const optional = (path: string | string[], ...then: RequestHandler[]): Access =>
  access('optional', path, [optionalAuth, ...then]);

export const user = (path: string | string[], ...then: RequestHandler[]): Access =>
  access('user', path, [requireAuth, ...then]);

/** The limiter counts before the login, so by address and not by person. */
export const userBehind = (limiter: RequestHandler, path: string): Access =>
  access('user', path, [limiter, requireAuth]);

/** `except` is a path below `path` with an access of its own in the same mount. */
export const userExcept = (path: string, except: string, ...then: RequestHandler[]): Access =>
  access('user', path, [
    (req, res, next) => {
      // req.path is relative to the mount point here.
      if (req.path.startsWith(except)) return next();
      void requireAuth(req, res, next);
    },
    ...then,
  ]);

export const adminToken = (path: string, ...then: RequestHandler[]): Access =>
  access('adminToken', path, [requireAdminToken, ...then]);

/**
 * `open` lists the routes that carry no login middleware, because they are public
 * or because their handler identifies the caller itself.
 */
export const own = (
  path: string,
  options: { open?: string[] } = {},
  ...then: RequestHandler[]
): Access => ({ ...access('own', path, then), ...options });

/** `app.use`: a gate on a part of the mount, or a plain Express router. */
export const use = (path: Path | Path[], ...handlers: RequestHandler[]): Step => ({
  method: 'use',
  path,
  handlers,
});

/** `app.post`: the same for one method. */
export const post = (path: Path | Path[], ...handlers: RequestHandler[]): Step => ({
  method: 'post',
  path,
  handlers,
});

export interface Mounter {
  /** Puts the access and the gates on the app, then the routes. */
  mount(
    gates: Access | [Access, ...(Access | Step | Registrar)[]],
    ...routes: (Step | Registrar)[]
  ): void;
  /**
   * For a login that has to run before something mounted in between. Puts it on
   * the app now; the mount that relies on it takes what this returns.
   */
  gate(access: Access): Access;
}

export function createMounter(app: Application): Mounter {
  const install = (step: Step | Registrar): void => {
    if (typeof step === 'function') step(app);
    else if (step.handlers.length > 0) app[step.method](step.path, ...step.handlers);
  };
  return {
    mount(gates, ...routes) {
      for (const step of [gates, routes].flat()) install(step);
    },
    gate(gated) {
      install(gated);
      return { ...gated, handlers: [] };
    },
  };
}
