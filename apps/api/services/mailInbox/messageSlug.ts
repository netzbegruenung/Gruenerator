import { slugifyName } from '@gruenerator/shared/utils';

/** The URL part of a mail: readable prefix, the suffix is the lookup key. */
export function mailInboxSlug(subject: string | null, slugSuffix: string): string {
  return `${slugifyName(subject ?? 'mail')}-${slugSuffix}`;
}
