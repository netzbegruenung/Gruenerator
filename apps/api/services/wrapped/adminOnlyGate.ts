/**
 * Gate: Grünerator Wrapped is visible only to instance admins for now, so the
 * stories can be checked on prod before everyone sees them. Set to false to
 * open it up, together with the `wrapped` row in the web's `adminToolsGate.tsx`.
 * Non-admins get 403 on every `/api/wrapped` route; the compute run under
 * `/api/internal/wrapped` keeps its own admin-token gate.
 */
export const WRAPPED_ADMIN_ONLY = true;
