/**
 * The product name of the scheduling polls. A rename changes this file, the docs
 * prose and the regenerated files; ids, paths and symbols keep the domain name.
 *
 * Use these only as bare labels. A sentence with an article, adjective or pronoun
 * says „Umfrage“ instead, so that a new name never breaks the grammar.
 */
export const SCHEDULE_POLL_COPY = {
  name: 'Terminumfrage',
  plural: 'Terminumfragen',
  newTitle: 'Neue Terminumfrage',
  /** Current and former names, for intent detection and search. Append only. */
  searchWords: ['terminumfrage', 'grudel'],
} as const;
