import { type MarketplaceItemOf } from '@gruenerator/contracts';
import {
  type Shelf as SharedShelf,
  type ShelfEntry as SharedShelfEntry,
} from '@gruenerator/shared/notebooks';
import { buildNotebookSlug } from '@gruenerator/shared/utils';

import { type NotebookConfigEntry } from '../config/notebooksConfig';

import type { NotebookCollection } from '../../../types/notebook';

/** Ein Eintrag in der aufgeklappten Liste einer Kachel. */
export type ShelfEntry = SharedShelfEntry<
  NotebookConfigEntry,
  NotebookCollection,
  MarketplaceItemOf<'notebook'>
>;

/**
 * Eine Kachel unter „Deine Notebooks": klappt eine Liste auf (`entries`) oder
 * öffnet direkt ein Notebook (`notebook`). `meta` ist `null`, solange die
 * Zählung noch lädt.
 */
export type Shelf = SharedShelf<
  NotebookConfigEntry,
  NotebookCollection,
  MarketplaceItemOf<'notebook'>
>;

/** URL-Fragment eines Nutzer-Notebooks: Notion-Slug, für Altzeilen ohne Suffix die UUID. */
export const collectionSlug = (
  c: Pick<NotebookCollection, 'id' | 'name' | 'slug_suffix'>
): string => (c.slug_suffix ? buildNotebookSlug(c.name, c.slug_suffix) : c.id);
