/**
 * Why the Hocuspocus service refused a room: the `reason` of its permission-denied message,
 * which the client gets as `authError`. F0: deployed clients read these values, never rename.
 *
 * - `deleted`: the document is in the trash.
 * - `denied`: the room exists, this identity may not open it.
 * - `not_public`: no known identity, and the document is not shared publicly.
 * - `session`: no valid session, so the room could not be judged.
 * - `transient`: a lookup failed; trying again can succeed.
 * - `site_refused`: a site draft that is not seeded yet or too large.
 *
 * The free-text reason stays in the service log. Before these codes the client got the literal
 * `permission-denied` for every refusal; `packages/collab` still reads that value as `denied`.
 *
 * Imported by the Hocuspocus service as `@gruenerator/contracts/collab-auth`, so it must stay
 * free of imports.
 */
export const COLLAB_AUTH_FAILURE_CODES = [
  'deleted',
  'denied',
  'not_public',
  'session',
  'transient',
  'site_refused',
] as const;

export type CollabAuthFailureCode = (typeof COLLAB_AUTH_FAILURE_CODES)[number];
