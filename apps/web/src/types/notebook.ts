/**
 * Notebook/Q&A Collection Types
 */

import {
  type LinkedDocRef,
  type TransformedCollection,
  type WolkeFolderRef,
  type WordpressSiteRef,
} from '@gruenerator/contracts';

/**
 * Discloses why a notebook was published. Captured alongside the is_public flag.
 */
export type NotebookPublicOwnership = 'owner' | 'public_data';

/**
 * A notebook collection as the API returns it.
 *
 * Aliased to the contract schema rather than re-declared: the hand-written twin
 * that used to live here had drifted — it required `view_count` and
 * `public_url_token`, which the backend never sends, and offered a
 * `selection_mode: 'mixed'` that exists nowhere else. Every call site had to be
 * bridged with `as unknown as`, which is precisely how the two shapes managed
 * to disagree unnoticed.
 */
export type NotebookCollection = TransformedCollection;

/**
 * Notebook collection creation/update request payload
 */
export interface NotebookCollectionInput {
  name: string;
  // Nullable like the contract body they are sent as: these fields are routinely
  // filled straight from a loaded collection (inline rename, hero edit), where a
  // cleared description legitimately reads `null`.
  description?: string | null;
  custom_prompt?: string | null;
  /**
   * Tolerated as a plain string because it is usually copied off a collection,
   * where the wire type is an open string. `profileApiService` narrows it to the
   * two values the API accepts before sending.
   */
  selectionMode?: string | null;
  documents?: (string | number)[];
  wolkeShareLinks?: string[];
  labels?: string[] | null;
  auto_sync?: boolean | null;
  remove_missing_on_sync?: boolean | null;
  is_public?: boolean | null;
  public_ownership?: NotebookPublicOwnership | null;
  wolkeFolders?: WolkeFolderRef[];
  linkedDocs?: LinkedDocRef[];
  wordpressSites?: WordpressSiteRef[];
}
