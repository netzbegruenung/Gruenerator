/**
 * Zod schemas for GET /api/workplace: which sections and format tiles the
 * Workplace shows this person, in their order. Web and app render from it, so
 * a change to the page reaches app binaries already in the stores.
 *
 * Tile and section ids travel as plain strings on purpose. A binary shipped
 * today must accept a tile added next year: it opens one it does not know by
 * its `href` (in the web viewer, if `embeddable`) and skips a section it does
 * not know. A `z.enum` here would make such an answer fail to parse. The ids
 * the code knows are `WORKPLACE_SECTION_IDS` below and `STUDIO_FORMATS` in
 * `@gruenerator/shared/studio`.
 */
import { z } from 'zod';

/** The sections of the Workplace page, in their default order. */
export const WORKPLACE_SECTION_IDS = [
  /** The format strip „Woran arbeitest du heute?". */
  'formats',
  /** Collections the person subscribed to in the Marktplatz (web only so far). */
  'collections',
  /** „Deine Inhalte": the person's designs, documents, media. */
  'library',
  'vorlagen-categories',
  'vorlagen-popular',
  /** „Oder lieber mit Canva?“: the most liked Canva templates of the Marktplatz. */
  'vorlagen-canva',
] as const;

export const workplaceSectionIdSchema = z.enum(WORKPLACE_SECTION_IDS);
export type WorkplaceSectionId = z.infer<typeof workplaceSectionIdSchema>;

export const isWorkplaceSectionId = (value: string): value is WorkplaceSectionId =>
  (WORKPLACE_SECTION_IDS as readonly string[]).includes(value);

export const workplaceTileSchema = z.object({
  id: z.string(),
  title: z.string(),
  /** The size or kind line under the title. */
  detail: z.string(),
  /** Width to height of the miniature sheet. */
  ratio: z.tuple([z.number().positive(), z.number().positive()]),
  /** The web page the tile opens; null for a tile that acts on the page instead. */
  href: z.string().nullable(),
  /** Whether the app's web viewer may open `href` (the WebView handoff allowlist). */
  embeddable: z.boolean(),
});
export type WorkplaceTile = z.infer<typeof workplaceTileSchema>;

export const workplaceManifestSchema = z.object({
  sections: z.array(z.string()),
  tiles: z.array(workplaceTileSchema),
});
export type WorkplaceManifest = z.infer<typeof workplaceManifestSchema>;

export const workplaceErrorSchema = z.object({ error: z.string() });
