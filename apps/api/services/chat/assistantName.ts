/** How prompts and texts refer to the assistant, declined in German. */
import { CURRENT_PRODUCT } from '../../config/product.js';

const { name, partyMembership } = CURRENT_PRODUCT;

export const ASSISTANT = partyMembership
  ? {
      nominative: 'der Grünerator',
      genitive: 'des Grünerators',
      dative: 'dem Grünerator',
      accusative: 'den Grünerator',
    }
  : { nominative: name, genitive: `von ${name}`, dative: name, accusative: name };
