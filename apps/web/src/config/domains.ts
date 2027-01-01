/**
 * Centralized Domain Configuration (Frontend)
 *
 * To change: Update VITE_PRIMARY_DOMAIN in .env.production
 */

export const PRIMARY_DOMAIN =
  (import.meta.env.VITE_PRIMARY_DOMAIN as string | undefined) ?? 'gruenerator.eu';
export const PRIMARY_URL = `https://${PRIMARY_DOMAIN}`;
/**
 * Build a full URL with the primary domain
 */
export const buildUrl = (path = ''): string => {
  const normalizedPath = path.startsWith('/') ? path : path ? '/' + path : '';
  return `${PRIMARY_URL}${normalizedPath}`;
};
