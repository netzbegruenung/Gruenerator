import { getInstance } from '@gruenerator/shared/instances';
import { getProduct } from '@gruenerator/shared/products';

import { CURRENT_INSTANCE } from './instance';

export const CURRENT_PRODUCT = getProduct(getInstance(CURRENT_INSTANCE).product);
