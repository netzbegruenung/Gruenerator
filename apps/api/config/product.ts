/**
 * Which product this API process serves, and the check that refuses to start a
 * half-configured one.
 *
 * `resolveInstance` falls back to `production` for a missing or misspelled
 * `INSTANCE_ID`. For the Grünerator that is the safe landing spot; a Greendesk
 * deployment would silently come up as the Grünerator. `PRODUCT` is baked into
 * the image, so it still knows what it is when `INSTANCE_ID` is wrong.
 */
import { getInstance, isInstanceId } from '@gruenerator/shared/instances';
import { getProduct, type ProductDefinition, type ProductId } from '@gruenerator/shared/products';

import { env } from './env.js';

// Spelled out rather than `getProduct(env.PRODUCT)`: many tests replace `env`
// wholesale, and modules read this constant while loading.
export const CURRENT_PRODUCT: ProductDefinition = getProduct(
  env.PRODUCT === 'greendesk' ? 'greendesk' : 'gruenerator'
);

export function assertProductConfig(input: {
  product: ProductId;
  instanceId: string | undefined;
  /** The raw variable: `env.PRIMARY_DOMAIN` defaults to gruenerator.eu. */
  primaryDomain: string | undefined;
}): void {
  const { product, instanceId, primaryDomain } = input;
  const known = isInstanceId(instanceId) ? getInstance(instanceId) : null;

  if (product === 'gruenerator') {
    if (known && known.product !== product) {
      throw new Error(`INSTANCE_ID "${instanceId}" needs PRODUCT=${known.product}`);
    }
    return;
  }
  if (known?.product !== product) {
    throw new Error(`PRODUCT=${product} needs a matching INSTANCE_ID, got "${instanceId ?? ''}"`);
  }
  if (!primaryDomain) {
    throw new Error(`PRODUCT=${product} needs PRIMARY_DOMAIN`);
  }
}
