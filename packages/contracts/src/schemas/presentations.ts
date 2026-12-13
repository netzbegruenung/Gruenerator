import { z } from 'zod';

import { localeSchema } from './userProfile.js';

/**
 * Presentations (reveal.js decks, collaborative_documents subtype
 * 'presentations'). A deck is an ordered list of slides; each slide has a
 * layout, a title, a markdown body, and speaker notes. Slides live directly in
 * a shared Y.Doc (see presentationsYdoc.ts) — reveal.js is only a renderer, so
 * there is no mutation-log bridge like sheets.
 *
 * The chat cannot edit the deck itself — POST /api/presentations/:id/ai turns a
 * natural-language request into a list of presentation operations, which the
 * editor applies client-side in one Yjs transaction. Mirrors the sheets
 * plan-then-apply pattern (schemas/sheets.ts).
 */

export const slideLayoutSchema = z.enum(['title', 'content', 'split', 'quote', 'image', 'code']);

export type SlideLayout = z.infer<typeof slideLayoutSchema>;

/** reveal.js transition names (per-slide or deck default). */
export const slideTransitionSchema = z.enum(['none', 'fade', 'slide', 'convex', 'concave', 'zoom']);

export type SlideTransition = z.infer<typeof slideTransitionSchema>;

/**
 * Per-slide font-size preset. Absent/null = "Auto": the renderer shrinks the
 * type scale step by step until the content fits the 960×540 surface
 * (PowerPoint-style shrink-on-overflow). The px multiplier per preset lives in
 * `PRESENTATION_FONT_SIZE_SCALE` (presentationsYdoc.ts).
 */
export const slideFontSizeSchema = z.enum(['xs', 's', 'm', 'l', 'xl']);

export type SlideFontSize = z.infer<typeof slideFontSizeSchema>;

/**
 * Per-slide text alignment for the text-led layouts (`title`, `quote`).
 * Absent/null = the variant decides (title Klassisch and quote Sand centre,
 * every other variant is left-aligned). Ignored by the other layouts.
 */
export const slideTextAlignSchema = z.enum(['left', 'center', 'right']);

export type SlideTextAlign = z.infer<typeof slideTextAlignSchema>;

/** Layouts whose text alignment a slide may override (see slideTextAlignSchema). */
export const TEXT_ALIGN_LAYOUTS = ['title', 'quote'] as const satisfies readonly SlideLayout[];

/**
 * One slide. `body` is markdown (or source code for the `code` layout).
 * `background` is a CSS color, an image/video URL, or a `linear-gradient(...)`
 * string — the renderer picks the matching reveal `data-background-*`.
 * `fragments` reveals the body's list items step by step; `autoAnimate` morphs
 * matching elements from the previous slide; `hidden` skips the slide in
 * present mode without deleting it.
 */
export const slideSchema = z.object({
  id: z.string(),
  layout: slideLayoutSchema,
  title: z.string(),
  body: z.string(),
  notes: z.string(),
  background: z.string().nullish(),
  transition: slideTransitionSchema.nullish(),
  fragments: z.boolean().nullish(),
  autoAnimate: z.boolean().nullish(),
  hidden: z.boolean().nullish(),
  /** Language for the `code` layout (e.g. "typescript", "python"). */
  codeLanguage: z.string().nullish(),
  /**
   * Design variant within the layout (0-based). Meaning depends on `layout`:
   * title → 0 Klassisch / 1 Geteilt / 2 Sand; content → 0 Liste / 1 Karten /
   * 2 Nummeriert; quote → 0 Grün / 1 Sand; image → 0 Groß / 1 Geteilt.
   */
  variant: z.number().int().min(0).max(2).nullish(),
  /** Font-size preset; null/absent = auto-fit (see slideFontSizeSchema). */
  fontSize: slideFontSizeSchema.nullish(),
  /** Text alignment; null/absent = the variant decides (see slideTextAlignSchema). */
  textAlign: slideTextAlignSchema.nullish(),
});

export type Slide = z.infer<typeof slideSchema>;

/**
 * AI operations. Slides are addressed by 1-based position (`slide`) — the same
 * numbering the serialized context shows the model, which is far more reliable
 * than UUIDs. Patch semantics on update_slide: only present fields change.
 */
export const presentationOperationSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('add_slide'),
    layout: slideLayoutSchema,
    title: z.string(),
    /** Markdown body. Use '- ' bullet lists for content slides. */
    body: z.string(),
    notes: z.string().nullish(),
    /** 1-based insert position; appended to the end when omitted. */
    at: z.number().int().positive().nullish(),
    /** Font-size preset; omitted or 'auto' creates the slide on auto-fit. */
    fontSize: z.enum(['auto', 'xs', 's', 'm', 'l', 'xl']).nullish(),
    /** Text alignment (title/quote only); omitted or 'auto' leaves it to the variant. */
    textAlign: z.enum(['auto', 'left', 'center', 'right']).nullish(),
  }),
  z.object({
    type: z.literal('update_slide'),
    /** 1-based slide number. */
    slide: z.number().int().positive(),
    title: z.string().nullish(),
    body: z.string().nullish(),
    notes: z.string().nullish(),
    layout: slideLayoutSchema.nullish(),
    /** CSS color, image/video URL, or `linear-gradient(...)`. */
    background: z.string().nullish(),
    transition: slideTransitionSchema.nullish(),
    fragments: z.boolean().nullish(),
    autoAnimate: z.boolean().nullish(),
    hidden: z.boolean().nullish(),
    codeLanguage: z.string().nullish(),
    /** Design variant within the layout (0–2); see slideSchema.variant. */
    variant: z.number().int().min(0).max(2).nullish(),
    /**
     * Font-size preset. 'auto' resets the slide to auto-fit — an explicit
     * literal because null means "no change" under patch semantics.
     */
    fontSize: z.enum(['auto', 'xs', 's', 'm', 'l', 'xl']).nullish(),
    /**
     * Text alignment (title and quote slides only). 'auto' hands it back to
     * the variant — an explicit literal because null means "no change".
     */
    textAlign: z.enum(['auto', 'left', 'center', 'right']).nullish(),
  }),
  z.object({
    type: z.literal('delete_slide'),
    slide: z.number().int().positive(),
  }),
  z.object({
    type: z.literal('move_slide'),
    /** 1-based source position. */
    from: z.number().int().positive(),
    /** 1-based target position. */
    to: z.number().int().positive(),
  }),
  z.object({
    type: z.literal('set_deck_option'),
    defaultTransition: slideTransitionSchema.nullish(),
    /** Advance automatically after N ms (kiosk mode); 0/null disables. */
    autoSlide: z.number().int().nonnegative().nullish(),
    loop: z.boolean().nullish(),
    /** Show reveal slide numbers. */
    slideNumber: z.boolean().nullish(),
    /** Deck brand accent colour (CSS color); drives titles, markers, bars. */
    accentColor: z.string().nullish(),
  }),
]);

export type PresentationOperation = z.infer<typeof presentationOperationSchema>;

export const presentationOperationsSchema = z.array(presentationOperationSchema).max(40);

/**
 * Request body for POST /api/presentations/:id/ai. `presentationContext` is the
 * serialized (markdown outline) state of the deck the frontend produced — the
 * server never reads the Y.Doc for live edits (frontend is the canonical
 * editor).
 */
export const presentationAiRequestBodySchema = z.object({
  userPrompt: z.string(),
  presentationContext: z.string(),
  referenceContent: z.string().nullish(),
  /** Deck country brand — steers the accent palette the planner may pick. */
  brand: localeSchema.nullish(),
});

export type PresentationAiRequestBody = z.infer<typeof presentationAiRequestBodySchema>;

export const presentationAiResponseSchema = z.object({
  operations: z.array(presentationOperationSchema),
});

export type PresentationAiResponse = z.infer<typeof presentationAiResponseSchema>;

export const presentationErrorResponseSchema = z.object({
  error: z.string(),
  details: z.string().optional(),
});

/**
 * Request body for POST /api/presentations/generate — a direct, non-chat
 * generator that produces a full deck from a natural-language description and
 * returns the created presentation document (Y.Doc seeded server-side).
 * Mirrors POST /api/docs/generate and POST /api/boards/generate.
 */
export const generatePresentationBodySchema = z.object({
  description: z.string(),
});

export type GeneratePresentationBody = z.infer<typeof generatePresentationBodySchema>;

export const generatePresentationResponseSchema = z.object({
  id: z.string(),
  title: z.string(),
});

export type GeneratePresentationResponse = z.infer<typeof generatePresentationResponseSchema>;

/**
 * Response for GET /api/presentations/:id/content — the decoded deck read-model
 * (loadPresentationState) for a read-only viewer, without a live collab
 * connection. Slides carry markdown bodies, so a native renderer needs no
 * TipTap/reveal.
 */
export const presentationContentResponseSchema = z.object({
  id: z.string(),
  title: z.string(),
  slides: z.array(slideSchema),
  accentColor: z.string().nullable(),
  /** Country CI; legacy decks resolve to the requesting user's locale. */
  brand: localeSchema.nullable(),
  showLogo: z.boolean(),
});

export type PresentationContentResponse = z.infer<typeof presentationContentResponseSchema>;
