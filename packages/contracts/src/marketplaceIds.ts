/**
 * The closed value sets of the Marktplatz, without zod, so the web's boot path
 * can read them (#5891). The wire enums over them are in schemas/marketplace.ts.
 */

/** F0. `template` matches the `entity_likes`/`entity_favorites` type; URL slugs live in the client registry. */
export const MARKETPLACE_KINDS = [
  'agent',
  'recipe',
  'template',
  'sticker',
  'background',
  'notebook',
] as const;

/** F0 — the same values as the Agentura's `?von=`. */
export const MARKETPLACE_ORIGIN_IDS = ['offiziell', 'landesverband', 'oeffentlich'] as const;

export const MARKETPLACE_SORT_IDS = ['empfohlen', 'neu', 'beliebt'] as const;

/**
 * F0 — the shelves of the front page („Start"), in the order the server returns them.
 * `rezepte` was added later: the server sends it to web only, so shipped mobile
 * binaries never meet an id their enum does not know.
 */
export const MARKETPLACE_FRONTPAGE_SHELF_IDS = [
  'landesverband',
  'rezepte',
  'neu',
  'beliebt',
  'gestalten',
] as const;

/** F0 — the `?kollektion=` value in shared links; title and copy live in the client registry. */
export const MARKETPLACE_COLLECTION_IDS = [
  'starter',
  'barrierefreiheit',
  'canva',
  'wahlkampf-moritz',
  'mustergruen-wahlkampf',
  'gleichstellung',
  'queer',
  'europa',
  'gruene-jugend',
  'gruene-jugend-oesterreich',
] as const;
