import { createProductText } from '@gruenerator/shared/products';

import { CURRENT_PRODUCT } from '../config/product.js';

/** Our copy in the words of the product this process serves; see `inProductWords`. */
export const productText = createProductText(CURRENT_PRODUCT);
