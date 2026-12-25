/**
 * Gate: while true, Grünerator Wrapped is visible only to instance admins, so
 * the stories can be checked on prod before everyone sees them; non-admins get
 * 403 on every `/api/wrapped` route. Open since 21.12.2026 — closing it again
 * also needs the `wrapped` row back in the web's `adminToolsGate.tsx`. Computing and publishing
 * runs from the admin page (`/api/auth/admin/wrapped`), which is admin-only
 * regardless of this gate.
 */
export const WRAPPED_ADMIN_ONLY = false;
