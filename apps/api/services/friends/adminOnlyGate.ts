/**
 * Gate: Grünerator Friends ist experimentell und vorerst nur für Instanz-Admins.
 * Wirkt an drei Stellen: `requireInstanceAdminMiddleware` vor `/api/friends`
 * (routes.ts), der proaktive Worker läuft nur für Admins, und im Web zeigt die
 * Seitenleiste den Abschnitt nur Admins (`useCanSeeAdminTools` in
 * `FriendsSidebarSection.tsx`). Freigeben heißt: alle drei zurücknehmen. Die App
 * fragt nur den Server und braucht keine eigene Änderung.
 */
export const FRIENDS_ADMIN_ONLY = true;
