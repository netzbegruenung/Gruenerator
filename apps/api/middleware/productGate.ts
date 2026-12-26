/**
 * Serves only the API prefixes of the running product.
 *
 * The product names what it serves, so a route added later answers 404 on
 * Greendesk until someone lists it. Matching is on whole path segments and
 * case-insensitive, because Express routes match case-insensitively too.
 */
import type { ProductDefinition } from '@gruenerator/shared/products';
import type { RequestHandler } from 'express';

export function createProductGate(product: ProductDefinition): RequestHandler {
  if (product.apiPrefixes === null) {
    return (_req, _res, next) => next();
  }
  const prefixes = product.apiPrefixes.map((prefix) => prefix.toLowerCase());

  return (req, res, next) => {
    const path = req.path.toLowerCase();
    if (prefixes.some((prefix) => path === prefix || path.startsWith(`${prefix}/`))) {
      next();
      return;
    }
    res.status(404).json({ error: 'Not found' });
  };
}
