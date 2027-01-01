import { getInstance } from '@gruenerator/shared/instances';
import { createProductText, getProduct, isAllowed } from '@gruenerator/shared/products';
import { matchPath } from 'react-router-dom';

import { CURRENT_INSTANCE } from './instance';

export const CURRENT_PRODUCT = getProduct(getInstance(CURRENT_INSTANCE).product);

/** Our copy in the words of this product; see `inProductWords`. */
export const productText = createProductText(CURRENT_PRODUCT);

/** For what only the Grünerator has and no allowlist of the registry names. */
export const IS_GRUENERATOR = CURRENT_PRODUCT.id === 'gruenerator';

/** Whether boards can hand cards to the AI agent: only where its worker runs. */
export const HAS_BOARD_AGENT = isAllowed(CURRENT_PRODUCT.jobs, 'boardAgent');

/** Whether dictation and reading aloud are served; both are billed per use. */
export const HAS_VOICE = isAllowed(CURRENT_PRODUCT.apiPrefixes, '/api/voice/realtime');

/** Whether letterheads can be saved; typing one into an export works without. */
export const HAS_LETTERHEADS = isAllowed(CURRENT_PRODUCT.apiPrefixes, '/api/auth/letterheads');

/** Whether OneDrive and Google Drive accounts can be connected. */
export const HAS_DRIVES = isAllowed(CURRENT_PRODUCT.apiPrefixes, '/api/connections');

/** Whether the product has calendars, and with them a match of polls against them. */
export const HAS_CALENDAR = isAllowed(CURRENT_PRODUCT.apiPrefixes, '/api/calendar');

/**
 * Whether this product serves the page a link points at. Tiles, search entries,
 * menu items and favourites all ask this instead of keeping their own id lists.
 * The catch-all route does not count: it serves the 404 page.
 */
export function servesPath(path: string): boolean {
  const { webPaths } = CURRENT_PRODUCT;
  if (webPaths === null) return true;
  const pathname = path.split(/[?#]/)[0] || '/';
  return webPaths.some((pattern) => pattern !== '*' && matchPath(pattern, pathname) !== null);
}

/** `path` where the product serves it, else the product's home. */
export const productPath = (path: string): string =>
  servesPath(path) ? path : CURRENT_PRODUCT.homePath;
