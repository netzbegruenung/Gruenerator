/**
 * Gate: Grünerator Friends ist experimentell und vorerst nur für Instanz-Admins.
 * Wirkt an drei Stellen: `requireInstanceAdminMiddleware` vor `/api/friends`
 * (routes.ts), der proaktive Worker läuft nur für Admins, und im Web zeigt die
 * Seitenleiste den Abschnitt nur `is_admin`. Freigeben heißt: alle drei
 * zurücknehmen (Web: `FRIENDS_ADMIN_ONLY` in `packages/chat`).
 */
export const FRIENDS_ADMIN_ONLY = true;
