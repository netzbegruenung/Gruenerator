import { type SupportedLocale } from '@gruenerator/contracts';

import { datenschutzAt, impressumAt } from './at.js';
import { datenschutzDe, impressumDe, withChatbot, withUnsplash } from './de.js';
import { type LegalDocumentKind, type LegalTemplate } from './types.js';

export { datenschutzAt, impressumAt, datenschutzDe, impressumDe };
export * from './types.js';

export function legalTemplate(
  locale: SupportedLocale,
  document: LegalDocumentKind,
  options: { unsplash?: boolean; chatbot?: boolean } = {}
): LegalTemplate {
  if (document === 'impressum') return locale === 'de-AT' ? impressumAt : impressumDe;
  const datenschutz = locale === 'de-AT' ? datenschutzAt : datenschutzDe;
  const photos = options.unsplash ? withUnsplash(datenschutz) : datenschutz;
  return options.chatbot ? withChatbot(photos) : photos;
}
