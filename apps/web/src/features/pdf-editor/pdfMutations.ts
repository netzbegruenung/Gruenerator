/**
 * Barrel of all Y.Doc mutations of the PDF-Editor. Each tool task adds one
 * export line for its own file in `./mutations/`:
 *   items.ts (Task 9), pages.ts (Task 10), fields.ts (Task 11).
 */
export * from './mutations/transact';
export * from './mutations/items';
export * from './mutations/pages';
export * from './mutations/fields';
