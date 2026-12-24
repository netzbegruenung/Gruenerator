/**
 * The products built from this code base. A product sits above the instances:
 * every instance (`../instances`) belongs to exactly one.
 *
 * Restrictions are allowlists. `null` means "no restriction" and is what the
 * Grünerator has everywhere, so new content appears there by default. Any other
 * product names what it serves, so new content stays out until someone adds it.
 *
 * Pure data and pure functions, no `import.meta.env`: web, mobile and API share
 * this module.
 */
export interface ProductDefinition {
  id: string;
  name: string;
  /** Route patterns of the web app, spelled as in `apps/web/src/config/routes.ts`. */
  webPaths: readonly string[] | null;
}

export const PRODUCTS = [
  { id: 'gruenerator', name: 'Grünerator', webPaths: null },
  { id: 'greendesk', name: 'Greendesk', webPaths: ['/', '*'] },
] as const satisfies readonly ProductDefinition[];

export type ProductId = (typeof PRODUCTS)[number]['id'];

const PRODUCT_BY_ID = new Map<string, ProductDefinition>(PRODUCTS.map((p) => [p.id, p]));

export function getProduct(id: ProductId): ProductDefinition {
  // Non-null by construction: `ProductId` is derived from the same array.
  return PRODUCT_BY_ID.get(id) as ProductDefinition;
}

export function isAllowed(list: readonly string[] | null, value: string): boolean {
  return list === null || list.includes(value);
}
