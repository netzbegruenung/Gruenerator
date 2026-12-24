import { getInstance } from '@gruenerator/shared/instances';
import { getProduct } from '@gruenerator/shared/products';
import { matchPath } from 'react-router-dom';

import { CURRENT_INSTANCE } from './instance';

export const CURRENT_PRODUCT = getProduct(getInstance(CURRENT_INSTANCE).product);

/** For what only the Grünerator has and no allowlist of the registry names. */
export const IS_GRUENERATOR = CURRENT_PRODUCT.id === 'gruenerator';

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
