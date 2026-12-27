/**
 * KI-Schnitt: raw footage in, an editable cut out. The backend owns the cut as
 * a versioned plan (EDL); the private video editor compiles it into its own
 * timeline. Persisted EDLs are F0 — every enum value and field name here is
 * frozen once a row carries it; change additively and bump `version` only for
 * a shape the editor must read differently.
 *
 * Optional fields use `.nullish()` (2026-04-12 rule).
 */
import { z } from 'zod';

export const VIDEO_AI_LIMITS = {
  maxClips: 10,
  /** Sum of all footage clips. */
  maxFootageSeconds: 15 * 60,
  maxAssets: 20,
  maxTargetSeconds: 180,
  /** Gemma-written texts on screen; the editor wraps, it does not shrink. */
  maxOverlayTextChars: 80,
  maxOverlays: 20,
} as const;

/**
 * Mode `highlights`: one long recording yields scored clip proposals; each
 * chosen proposal becomes a normal KI-Schnitt child project (own limits).
 */
export const VIDEO_AI_HIGHLIGHT_LIMITS = {
  maxClips: 1,
  /** 3 hours of material. */
  maxFootageSeconds: 3 * 60 * 60,
} as const;

/**
 * Search price of the highlights mode, per second of material: one Baum per
 * 15 minutes. Provisional (not measured against provider prices); every
 * chosen clip then books like a normal KI-Schnitt by its own length.
 */
export const VIDEO_AI_HIGHLIGHT_SECONDS_PER_TREE = 900;

/**
 * Price of a KI-Schnitt in tree units (hundredths of a Baum), per second of
 * clips: one Baum per two minutes, at least one. Here, not in the API's
 * treeCosts.ts, so the page's estimate and the booking are the same number.
 * Not yet measured against provider prices (evals/video-ai/spike-2026-11-10.md).
 */
export const VIDEO_AI_SECONDS_PER_TREE = 120;

export function videoAiTreeUnits(clipSeconds: number): number {
  return Math.max(100, Math.ceil((Math.max(0, clipSeconds) * 100) / VIDEO_AI_SECONDS_PER_TREE));
}

/** Missing `brief.mode` means `statement`. */
export const videoAiModeSchema = z.enum(['statement', 'highlights']);
export type VideoAiMode = z.infer<typeof videoAiModeSchema>;

export function videoAiHighlightTreeUnits(footageSeconds: number): number {
  return Math.max(
    100,
    Math.ceil((Math.max(0, footageSeconds) * 100) / VIDEO_AI_HIGHLIGHT_SECONDS_PER_TREE)
  );
}

export const videoAiFormatSchema = z.enum(['9:16', '4:5', '1:1', '16:9']);
export type VideoAiFormat = z.infer<typeof videoAiFormatSchema>;

/** Horizontal position of the person, used to place a narrower crop. */
export const videoAiFramingSchema = z.enum(['links', 'mitte', 'rechts']);
export type VideoAiFraming = z.infer<typeof videoAiFramingSchema>;

/** `nah` is a static punch-in, the classic jump-cut look. */
export const videoAiZoomSchema = z.enum(['normal', 'nah']);
export type VideoAiZoom = z.infer<typeof videoAiZoomSchema>;

/**
 * Caption looks the editor renders (GRUENERATOR_CAPTION_TEMPLATES in the
 * private editor app, all WCAG-checked there). Same keys on both sides.
 */
export const videoAiCaptionTemplateSchema = z.enum([
  'tanne',
  'grashalm',
  'schatten',
  'klar',
  'weiss',
  'balken-schwarz',
  'balken-tanne',
  'weiss-pur',
]);
export type VideoAiCaptionTemplate = z.infer<typeof videoAiCaptionTemplateSchema>;

/**
 * What each caption look is made of, shared by the web preview tiles and the
 * API's burned-in render (which adds its ASS-only fields). Values mirror the
 * editor's caption templates.
 */
export interface VideoAiCaptionLook {
  /** German name for the picker. */
  label: string;
  /** Text colour, `#RRGGBB`. */
  primary: string;
  /** Colour of the spoken word. */
  highlight: string;
  /** Fill behind the spoken word; null = none. */
  highlightBackground: string | null;
  /** The spoken word grows by this factor; 1 = not. */
  highlightScale: number;
  /** One opaque bar behind each line; null = none. */
  bar: string | null;
  /** Drop shadow depth as a fraction of the font size; 0 = none. */
  shadow: number;
  /** Shadow opacity, 0..1. */
  shadowOpacity: number;
}

const CAPTION_TANNE = '#005538';
const CAPTION_GRASHALM = '#8ABD24';
const CAPTION_WHITE = '#FFFFFF';

export const VIDEO_AI_CAPTION_LOOKS: Record<VideoAiCaptionTemplate, VideoAiCaptionLook> = {
  tanne: {
    label: 'Tanne',
    primary: CAPTION_WHITE,
    highlight: CAPTION_WHITE,
    highlightBackground: CAPTION_TANNE,
    highlightScale: 1.05,
    bar: null,
    shadow: 0.035,
    shadowOpacity: 0.5,
  },
  grashalm: {
    label: 'Grashalm',
    primary: CAPTION_WHITE,
    highlight: CAPTION_TANNE,
    highlightBackground: CAPTION_GRASHALM,
    highlightScale: 1.05,
    bar: null,
    shadow: 0.035,
    shadowOpacity: 0.5,
  },
  schatten: {
    label: 'Schatten',
    primary: CAPTION_WHITE,
    highlight: CAPTION_GRASHALM,
    highlightBackground: null,
    highlightScale: 1.05,
    bar: null,
    shadow: 0.05,
    shadowOpacity: 0.8,
  },
  klar: {
    label: 'Klar',
    primary: CAPTION_WHITE,
    highlight: CAPTION_GRASHALM,
    highlightBackground: null,
    highlightScale: 1,
    bar: null,
    shadow: 0,
    shadowOpacity: 0,
  },
  weiss: {
    label: 'Weiß',
    primary: CAPTION_WHITE,
    highlight: CAPTION_WHITE,
    highlightBackground: null,
    highlightScale: 1,
    bar: null,
    shadow: 0.035,
    shadowOpacity: 0.5,
  },
  'balken-schwarz': {
    label: 'Balken schwarz',
    primary: CAPTION_WHITE,
    highlight: CAPTION_WHITE,
    highlightBackground: null,
    highlightScale: 1,
    bar: '#000000',
    shadow: 0,
    shadowOpacity: 0,
  },
  'balken-tanne': {
    label: 'Balken Tanne',
    primary: CAPTION_WHITE,
    highlight: CAPTION_WHITE,
    highlightBackground: null,
    highlightScale: 1,
    bar: CAPTION_TANNE,
    shadow: 0,
    shadowOpacity: 0,
  },
  'weiss-pur': {
    label: 'Weiß pur',
    primary: CAPTION_WHITE,
    highlight: CAPTION_WHITE,
    highlightBackground: null,
    highlightScale: 1,
    bar: null,
    shadow: 0,
    shadowOpacity: 0,
  },
};

/** Look of the cut; each id is a style block in apps/api/prompts/video-ai/stile/. */
export const videoAiStyleSchema = z.enum([
  'talking-head-ruhig',
  'talking-head-dynamisch',
  'statement-mit-bild',
]);
export type VideoAiStyle = z.infer<typeof videoAiStyleSchema>;

/** Footage clip ids are `c1`, `c2`, … in upload order. */
export const videoAiClipIdSchema = z.string().regex(/^c\d+$/);

/** A transcript unit (one sentence or one breath) of a clip: `c1.s12`. */
export const videoAiUnitIdSchema = z.string().regex(/^c\d+\.s\d+$/);
export type VideoAiUnitId = z.infer<typeof videoAiUnitIdSchema>;

export const videoAiSegmentSchema = z.object({
  unitId: videoAiUnitIdSchema,
  framing: videoAiFramingSchema.nullish(),
  zoom: videoAiZoomSchema.nullish(),
  /** True when the person set `framing` by hand; automatic framing must not overwrite it. */
  framingManual: z.boolean().nullish(),
});
export type VideoAiSegment = z.infer<typeof videoAiSegmentSchema>;

/**
 * A named part of the reel. `unitIds` lists every sentence of the scene in
 * order, the ones cut out included: the cut (`segments`) is the scenes one
 * after the other, without what is out. A sentence is in exactly one scene.
 */
export const videoAiSceneIdSchema = z.string().regex(/^s\d+$/);

export const videoAiSceneSchema = z.object({
  id: videoAiSceneIdSchema,
  name: z.string().trim().min(1).max(40),
  unitIds: z.array(videoAiUnitIdSchema).min(1),
  /** The sentences that were in when the whole scene was taken out; brings them back as they were. */
  parked: z.array(videoAiSegmentSchema).nullish(),
});
export type VideoAiScene = z.infer<typeof videoAiSceneSchema>;

/** Stable address of an overlay; absent on plans stored before scenes (readers number them). */
const overlayId = z.string().min(1).max(40);

const overlayText = z.string().trim().min(1).max(VIDEO_AI_LIMITS.maxOverlayTextChars);
const overlaySeconds = z.number().min(0.5).max(15);

/**
 * On-screen elements. Text is always rendered by the editor from a preset in
 * brand type — the model only picks the preset and writes the words. Name and
 * role in the lower third come from the briefing, never from the model.
 * `atUnit` is the sentence the element starts on, so it moves with that
 * sentence when a round removes or pulls others.
 */
export const videoAiOverlaySchema = z.discriminatedUnion('kind', [
  z.object({
    id: overlayId.nullish(),
    kind: z.literal('titel'),
    preset: z.enum(['hook', 'statement']),
    text: overlayText,
    atUnit: videoAiUnitIdSchema,
    durationSeconds: overlaySeconds,
  }),
  z.object({
    id: overlayId.nullish(),
    kind: z.literal('bauchbinde'),
    atUnit: videoAiUnitIdSchema,
    durationSeconds: overlaySeconds,
  }),
  z.object({
    id: overlayId.nullish(),
    kind: z.literal('asset'),
    assetId: z.string().min(1),
    layout: z.enum(['vollbild', 'bild-im-bild', 'sticker']),
    atUnit: videoAiUnitIdSchema,
    durationSeconds: overlaySeconds,
  }),
  z.object({
    /** A silent cutaway from a b-roll clip over the running speech. */
    id: overlayId.nullish(),
    kind: z.literal('broll'),
    clipId: videoAiClipIdSchema,
    sourceStart: z.number().min(0),
    atUnit: videoAiUnitIdSchema,
    durationSeconds: overlaySeconds,
  }),
  z.object({
    id: overlayId.nullish(),
    kind: z.literal('logo'),
    placement: z.enum(['ecke', 'abspann']),
  }),
]);
export type VideoAiOverlay = z.infer<typeof videoAiOverlaySchema>;

export const videoAiCaptionFixSchema = z.object({
  unitId: videoAiUnitIdSchema,
  /** Source start of the word, seconds — as in the timeline's `words`. */
  start: z.number().min(0),
  /** Empty = the word is not shown (two wrong words that are really one). */
  text: z.string().trim().max(40),
});
export type VideoAiCaptionFix = z.infer<typeof videoAiCaptionFixSchema>;

export const videoAiHookArtSchema = z.enum(['widerspruch', 'ergebnis', 'frage']);
export type VideoAiHookArt = z.infer<typeof videoAiHookArtSchema>;

export const videoAiHookTitleVariantSchema = z.object({
  art: videoAiHookArtSchema,
  text: z.string().min(1).max(VIDEO_AI_LIMITS.maxOverlayTextChars),
});
export type VideoAiHookTitleVariant = z.infer<typeof videoAiHookTitleVariantSchema>;

export const videoAiEdlSchema = z.object({
  version: z.literal(1),
  format: videoAiFormatSchema,
  segments: z.array(videoAiSegmentSchema).min(1),
  /** Absent on plans stored before 12/2026; readers then see one scene (`ensureScenes`). */
  scenes: z.array(videoAiSceneSchema).min(1).nullish(),
  /**
   * The unit pulled to the front as the hook; it is then `segments[0]`.
   * Null = no hook. Absent on plans stored before 18.11.2026 — readers infer
   * it from the order there (first segment spoken after the second).
   */
  hook: videoAiUnitIdSchema.nullish(),
  captions: z.object({
    enabled: z.boolean(),
    template: videoAiCaptionTemplateSchema.nullish(),
  }),
  overlays: z.array(videoAiOverlaySchema).max(VIDEO_AI_LIMITS.maxOverlays),
  music: z
    .object({
      assetId: z.string().min(1),
      volume: z.enum(['leise', 'mittel']),
    })
    .nullish(),
  /**
   * Caption words the transcription got wrong, corrected by the person. Keyed
   * by the word's source start time inside its unit; the timing stays.
   */
  captionFixes: z.array(videoAiCaptionFixSchema).max(200).nullish(),
  /** Alternative hook titles (one per kind) the person can pick from. */
  hookTitleVariants: z.array(videoAiHookTitleVariantSchema).max(3).nullish(),
});
export type VideoAiEdl = z.infer<typeof videoAiEdlSchema>;

// ---------------------------------------------------------------------------
// Projects: one KI-Schnitt job from upload to editable cut.
// ---------------------------------------------------------------------------

/**
 * What a Mediathek item is in the cut. Clips (`footage`, `broll`) get ids
 * `c1`, `c2`, …; everything else `a1`, `a2`, … — in the order sent.
 */
export const videoAiInputRoleSchema = z.enum(['footage', 'broll', 'image', 'logo', 'audio']);
export type VideoAiInputRole = z.infer<typeof videoAiInputRoleSchema>;

export const videoAiInputSchema = z.object({
  mediaId: z.string().guid(),
  role: videoAiInputRoleSchema,
});
export type VideoAiInput = z.infer<typeof videoAiInputSchema>;

const briefTarget = z
  .object({
    minSeconds: z.number().int().min(5).max(VIDEO_AI_LIMITS.maxTargetSeconds),
    maxSeconds: z.number().int().min(5).max(VIDEO_AI_LIMITS.maxTargetSeconds),
  })
  .refine((t) => t.minSeconds <= t.maxSeconds, {
    message: 'Die Mindestlänge ist größer als die Höchstlänge.',
  });

export const videoAiKeytermsSchema = z.array(z.string().trim().min(2).max(40)).max(20);

export const videoAiProjectTitleSchema = z.string().trim().min(1).max(120);

/**
 * The stored briefing. The page asks for nothing but the files (like the reel
 * Grünerator), so everything but title, format and style may be empty: the
 * topic then comes from the transcript, the length from the material, and
 * without a name there is no lower third.
 */
export const videoAiBriefSchema = z.object({
  /** Absent = `statement` (projects stored before the highlights mode). */
  mode: videoAiModeSchema.nullish(),
  title: videoAiProjectTitleSchema,
  /** What the video is about, in the person's words; null = read it from the transcript. */
  topic: z.string().trim().max(500).nullish(),
  format: videoAiFormatSchema,
  style: videoAiStyleSchema,
  /** Null = as short as the content allows. */
  target: briefTarget.nullish(),
  /** Name and role for the lower third; never written by the model. */
  person: z
    .object({
      name: z.string().trim().min(1).max(80),
      role: z.string().trim().max(80),
    })
    .nullish(),
  /** Names and terms the transcription should spell right. */
  keyterms: videoAiKeytermsSchema.nullish(),
  hints: z.string().trim().max(1000).nullish(),
});
export type VideoAiBrief = z.infer<typeof videoAiBriefSchema>;

export const videoAiStatusSchema = z.enum([
  'queued',
  'analyzing',
  'cutting',
  'designing',
  'ready',
  'failed',
  'cancelled',
]);
export type VideoAiStatus = z.infer<typeof videoAiStatusSchema>;

/** Statuses the worker still has to move. */
export const VIDEO_AI_ACTIVE_STATUSES = [
  'queued',
  'analyzing',
  'cutting',
  'designing',
] as const satisfies readonly VideoAiStatus[];

/**
 * The files and, if the person wants, names to spell right; the API fills the
 * rest of the brief (`completeBrief`). Name and target length come back as body
 * fields once a page asks for them.
 */
export const createVideoAiProjectBodySchema = z.object({
  /** Absent = `statement`; `highlights` takes exactly one long recording. */
  mode: videoAiModeSchema.nullish(),
  inputs: z
    .array(videoAiInputSchema)
    .min(1)
    .max(VIDEO_AI_LIMITS.maxClips + VIDEO_AI_LIMITS.maxAssets),
  /** "Namen und Orte": what the transcription should spell right. */
  keyterms: videoAiKeytermsSchema.nullish(),
  /** "Worum geht’s?" in the person's words. */
  topic: z.string().trim().max(500).nullish(),
  /** Wanted length; absent = as short as the content allows. */
  targetSeconds: z.number().int().min(10).max(VIDEO_AI_LIMITS.maxTargetSeconds).nullish(),
});
export type CreateVideoAiProjectBody = z.infer<typeof createVideoAiProjectBodySchema>;

export const renameVideoAiProjectBodySchema = z.object({ title: videoAiProjectTitleSchema });
export type RenameVideoAiProjectBody = z.infer<typeof renameVideoAiProjectBodySchema>;

export const createVideoAiProjectResponseSchema = z.object({
  id: z.string().guid(),
  slugSuffix: z.string(),
});

export const videoAiProjectInputDtoSchema = videoAiInputSchema.extend({
  /** `c1` / `a1` — the id the plan refers to. */
  id: z.string(),
  title: z.string(),
  /** Length of a video; null for pictures and where it was never read. */
  durationSeconds: z.number().nullish(),
});

/** Files put into a finished cut. */
export const addVideoAiMaterialBodySchema = z.object({
  inputs: z
    .array(videoAiInputSchema)
    .min(1)
    .max(VIDEO_AI_LIMITS.maxClips + VIDEO_AI_LIMITS.maxAssets),
});
export type AddVideoAiMaterialBody = z.infer<typeof addVideoAiMaterialBodySchema>;

export const videoAiOmittedUnitSchema = z.object({
  unitId: videoAiUnitIdSchema,
  text: z.string(),
  reason: z.string(),
  /** File the sentence is from and its source second; absent from older servers. */
  clipTitle: z.string().nullish(),
  start: z.number().nullish(),
});

export const videoAiVersionSummarySchema = z.object({
  version: z.number().int().min(1),
  summary: z.string(),
  createdAt: z.string(),
  /** The version this one was made from: undo goes there. Null on the first cut and old rows. */
  base: z.number().int().min(1).nullish(),
});

/** A sentence of the material as the page shows it, in the cut or out of it. */
export const videoAiSentenceSchema = z.object({
  unitId: videoAiUnitIdSchema,
  clipId: videoAiClipIdSchema,
  /** As transcribed. */
  text: z.string(),
  /** As the captions show it, corrections applied. */
  caption: z.string(),
  /** Output time; null while the sentence is out. */
  outStart: z.number().nullable(),
  outEnd: z.number().nullable(),
  /** Why it is out; null while it is in. */
  reason: z.string().nullable(),
  /** Other takes of the same statement. */
  takes: z.array(videoAiUnitIdSchema),
  /** Which words of `caption` (split at spaces, from 0) may be misheard. */
  doubtful: z.array(z.number().int().min(0)).nullish(),
});
export type VideoAiSentence = z.infer<typeof videoAiSentenceSchema>;

/** One change of a correction round, which can be taken back on its own. */
export const videoAiChangeSchema = z.object({
  id: z.string().min(1).max(40),
  label: z.string(),
  /** False once it was taken back ("Wieder an" brings it back). */
  active: z.boolean(),
});
export type VideoAiChange = z.infer<typeof videoAiChangeSchema>;

export const videoAiRoundSchema = z.object({
  version: z.number().int().min(1),
  /** The scene the round was limited to; null = whole reel. */
  sceneId: videoAiSceneIdSchema.nullable(),
  feedback: z.string(),
  reply: z.string(),
  changes: z.array(videoAiChangeSchema),
});
export type VideoAiRound = z.infer<typeof videoAiRoundSchema>;

/** A topic of the raw material; each becomes a reel of its own unless the person says otherwise. */
export const videoAiThemeSchema = z.object({
  id: z.string().regex(/^t\d+$/),
  title: z.string().min(1).max(60),
  /** A sentence from the material, word for word. */
  quote: z.string(),
  /** Speech of the topic without repeated takes. */
  seconds: z.number().min(0),
  clipIds: z.array(videoAiClipIdSchema),
  /** The topic the person described in the brief. */
  matchesBrief: z.boolean(),
});
export type VideoAiTheme = z.infer<typeof videoAiThemeSchema>;

/** "Reel schneiden": one reel per topic, or all of them in one. */
export const chooseVideoAiThemesBodySchema = z.object({
  themeIds: z.array(videoAiThemeSchema.shape.id).min(1).max(VIDEO_AI_LIMITS.maxClips),
  together: z.boolean(),
});
export type ChooseVideoAiThemesBody = z.infer<typeof chooseVideoAiThemesBodySchema>;

export const chooseVideoAiThemesResponseSchema = z.object({
  projects: z.array(createVideoAiProjectResponseSchema).min(1),
});

/** `ki` = chosen by the model, `ohne-ki` = fallback by speech density ("ohne KI gewählt"). */
export const videoAiHighlightSourceSchema = z.enum(['ki', 'ohne-ki']);
export type VideoAiHighlightSource = z.infer<typeof videoAiHighlightSourceSchema>;

/** One proposed clip of a long video. `start`/`end` are source seconds. */
/** A word, not a grade: grades read as a verdict on a real person's speech. */
export const videoAiHighlightRatingSchema = z.enum(['stark', 'mittel', 'schwach']);
export type VideoAiHighlightRating = z.infer<typeof videoAiHighlightRatingSchema>;

/** Sub-ratings behind a proposal's score. Shown only; sorting stays by `score`. */
export const videoAiHighlightRatingsSchema = z.object({
  /** Does the first sentence pull a viewer in? */
  einstieg: videoAiHighlightRatingSchema,
  /** Is there a clear point? */
  aussage: videoAiHighlightRatingSchema,
  /** Does it make sense without the rest of the video? */
  verstaendlich: videoAiHighlightRatingSchema,
});
export type VideoAiHighlightRatings = z.infer<typeof videoAiHighlightRatingsSchema>;

export const videoAiHighlightSchema = z
  .object({
    id: z.string().min(1).max(40),
    fromUnit: z.string().min(1),
    toUnit: z.string().min(1),
    start: z.number().min(0),
    end: z.number().min(0),
    titel: z.string().trim().min(1).max(80),
    grund: z.string().trim().max(200),
    score: z.number().min(0).max(1),
    source: videoAiHighlightSourceSchema,
    /** Set once the person cut this proposal; choosing it again opens that project. */
    childProjectId: z.string().guid().nullable(),
    /** "Verwerfen": hidden on the grid, can be shown again. Missing in rows before 12/2026. */
    dismissed: z.boolean().default(false),
    /** From the model with the score; absent before 12/2026 and on the fallback (`ohne-ki`). */
    bewertung: videoAiHighlightRatingsSchema.nullish(),
    /**
     * Face centre (0–1) the card's still is cropped around, so the hover video
     * frames the same person. Computed when the DTO is built, never stored.
     */
    focusX: z.number().min(0).max(1).nullish(),
  })
  .refine((h) => h.start < h.end, { message: 'Der Anfang liegt nicht vor dem Ende.' });
export type VideoAiHighlight = z.infer<typeof videoAiHighlightSchema>;

export const dismissVideoAiHighlightBodySchema = z.object({ dismissed: z.boolean() });

export const cutVideoAiHighlightResponseSchema = z.object({
  projectId: z.string().guid(),
  slugSuffix: z.string(),
});

export const videoAiPostPlatformSchema = z.enum([
  'instagram',
  'tiktok',
  'youtube_shorts',
  'linkedin',
  'bluesky',
  'mastodon',
]);
export type VideoAiPostPlatform = z.infer<typeof videoAiPostPlatformSchema>;

/** How the networks are called in front of people. */
export const VIDEO_AI_POST_PLATFORM_LABELS = {
  instagram: 'Instagram',
  tiktok: 'TikTok',
  youtube_shorts: 'YouTube',
  linkedin: 'LinkedIn',
  bluesky: 'Bluesky',
  mastodon: 'Mastodon',
} as const satisfies Record<VideoAiPostPlatform, string>;

export const videoAiRenderStatusSchema = z.enum([
  'queued',
  'rendering',
  'ready',
  'failed',
  'cancelled',
]);
export type VideoAiRenderStatus = z.infer<typeof videoAiRenderStatusSchema>;

/** Partial: a platform without a text (generation failed for it) is simply absent. */
export const videoAiPostTextsSchema = z.partialRecord(videoAiPostPlatformSchema, z.string());
export type VideoAiPostTexts = z.infer<typeof videoAiPostTextsSchema>;

export const videoAiRenderDtoSchema = z.object({
  id: z.string().guid(),
  version: z.number().int().min(1),
  status: videoAiRenderStatusSchema,
  /** Set when `failed` — a sentence for the person. */
  error: z.string().nullable(),
  videoShareToken: z.string().nullable(),
  coverShareToken: z.string().nullable(),
  /** What the person changed wins over what was generated; there before the video is. */
  postTexts: videoAiPostTextsSchema.nullable(),
  /** Percent of the video written so far. */
  progress: z.number().int().min(0).max(100).nullish(),
  /** The sentence whose picture is the cover; one is picked when the render starts. */
  coverUnitId: z.string().nullish(),
  createdAt: z.string(),
});
export type VideoAiRenderDto = z.infer<typeof videoAiRenderDtoSchema>;

/** Both can change while the video is still being written, and after. */
export const updateVideoAiRenderBodySchema = z.object({
  postTexts: z.partialRecord(videoAiPostPlatformSchema, z.string().max(5000)).optional(),
  coverUnitId: z.string().max(40).optional(),
});
export type UpdateVideoAiRenderBody = z.infer<typeof updateVideoAiRenderBodySchema>;

export const createVideoAiRenderBodySchema = z.object({ version: z.number().int().min(1) });

export const videoAiProjectDtoSchema = z.object({
  id: z.string().guid(),
  slugSuffix: z.string(),
  title: z.string(),
  status: videoAiStatusSchema,
  /** Set when `failed` — a sentence for the person, never a stack trace. */
  error: z.string().nullable(),
  brief: videoAiBriefSchema,
  inputs: z.array(videoAiProjectInputDtoSchema),
  /** Hints about the material (blurry, too quiet, no speech), shown before the plan. */
  warnings: z.array(z.string()),
  version: z.number().int().nullable(),
  edl: videoAiEdlSchema.nullable(),
  versions: z.array(videoAiVersionSummarySchema),
  omitted: z.array(videoAiOmittedUnitSchema),
  /** Every sentence of the footage, in recording order. Absent from older servers. */
  sentences: z.array(videoAiSentenceSchema).nullish(),
  /** The correction rounds that led to the current version, oldest first. */
  conversation: z.array(videoAiRoundSchema).nullish(),
  /** Why the cut looks like this; or why the plan is the conservative fallback. */
  rationale: z.string().nullable(),
  /** Opened in the editor: from then on the editor's autosave is the truth, no more rounds. */
  handedOff: z.boolean(),
  /** Highlights mode: the proposals; null/absent otherwise. Old clients ignore it. */
  highlights: z.array(videoAiHighlightSchema).nullish(),
  /** Child project of a highlights project; null once the parent is gone. */
  parentProjectId: z.string().guid().nullish(),
  /** Topics found in the material; null/absent with one topic. */
  themes: z.array(videoAiThemeSchema).nullish(),
  /** Which of them this reel is about; null while the question is open. */
  chosenThemeIds: z.array(z.string()).nullish(),
  /** Failed or cancelled: starting again costs nothing, the price was not given back. */
  retryPaid: z.boolean().nullish(),
  /** Failed for good: nobody speaks in the videos, so another try ends the same. */
  retryPointless: z.boolean().nullish(),
  /** Clips already looked at, while the job runs. */
  analysedClipIds: z.array(videoAiClipIdSchema).nullish(),
  /** Clips that could not be used, with a sentence for the person. */
  skippedClips: z.array(z.object({ clipId: videoAiClipIdSchema, reason: z.string() })).nullish(),
  createdAt: z.string(),
  /** Finished-video renders, newest first. The server always fills it; optional for old clients. */
  renders: z.array(videoAiRenderDtoSchema).optional(),
});
export type VideoAiProjectDto = z.infer<typeof videoAiProjectDtoSchema>;

export const videoAiProjectListItemSchema = videoAiProjectDtoSchema
  .pick({
    id: true,
    slugSuffix: true,
    title: true,
    status: true,
    createdAt: true,
    /** Lets the list nest a cut highlight under its long video. Old clients ignore it. */
    parentProjectId: true,
  })
  .extend({
    /** The project waits for the answer to "which topic?". */
    needsAnswer: z.boolean().nullish(),
    /** Length of the current cut; null without one. */
    seconds: z.number().nullish(),
    /** Sentence or clip for the picture (`stills/:ref`); null while nothing was looked at. */
    stillRef: z.string().nullish(),
  });
export type VideoAiProjectListItem = z.infer<typeof videoAiProjectListItemSchema>;

export const videoAiErrorSchema = z.object({ error: z.string() });

// ---------------------------------------------------------------------------
// Correction rounds: a fixed vocabulary of changes, applied to the current
// plan. Sentences are addressed by unit id, never by position, so several
// changes in one round cannot shift each other. Overlays are addressed by
// their index in the plan BEFORE the round and anchored by `atUnit`, which
// must be in the cut AFTER the round.
// ---------------------------------------------------------------------------

const overlayIndex = z.number().int().min(0);

export const videoAiOpSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('remove_segment'), unitId: videoAiUnitIdSchema }),
  /**
   * Back in, at its place in spoken order (after the hook). `ownScene`: its clip
   * comes in as a whole and gets a scene of its own.
   */
  z.object({
    kind: z.literal('restore_unit'),
    unitId: videoAiUnitIdSchema,
    ownScene: z.boolean().nullish(),
  }),
  /**
   * The only move validation allows: one sentence pulled to the front, the
   * rest in spoken order. `null` = no hook. Applied after the other sentence
   * ops of the round.
   */
  z.object({ kind: z.literal('set_hook'), unitId: videoAiUnitIdSchema.nullable() }),
  /** Another take of the same statement in its place. */
  z.object({
    kind: z.literal('swap_take'),
    unitId: videoAiUnitIdSchema,
    withUnitId: videoAiUnitIdSchema,
  }),
  z.object({
    kind: z.literal('set_framing'),
    unitId: videoAiUnitIdSchema,
    framing: videoAiFramingSchema,
  }),
  z.object({ kind: z.literal('set_zoom'), unitId: videoAiUnitIdSchema, zoom: videoAiZoomSchema }),
  z.object({ kind: z.literal('add_overlay'), overlay: videoAiOverlaySchema }),
  /**
   * Only the fields that change; they are laid over the existing overlay and
   * the result is checked whole. Gemma sends just the changed fields and could
   * not be talked into repeating the rest (10.11.2026).
   */
  z.object({
    kind: z.literal('update_overlay'),
    /** `overlayId` wins; `index` is the position in the plan before the round. */
    index: overlayIndex.nullish(),
    overlayId: overlayId.nullish(),
    overlay: z.record(z.string(), z.unknown()),
  }),
  z.object({
    kind: z.literal('remove_overlay'),
    index: overlayIndex.nullish(),
    overlayId: overlayId.nullish(),
  }),
  z.object({
    kind: z.literal('set_captions'),
    enabled: z.boolean(),
    template: videoAiCaptionTemplateSchema.nullish(),
  }),
  z.object({
    kind: z.literal('set_music'),
    music: z.object({ assetId: z.string().min(1), volume: z.enum(['leise', 'mittel']) }).nullable(),
  }),
  z.object({
    kind: z.literal('set_caption_text'),
    unitId: videoAiUnitIdSchema,
    start: z.number().min(0),
    text: z.string().trim().max(40),
  }),
  /**
   * Caption text by its wording instead of by time: `from` is a run of words as
   * the caption shows them now (up to the whole sentence), `to` what should be
   * there. The API finds the words and stores them as `captionFixes`; the cut
   * and the timing stay.
   */
  z.object({
    kind: z.literal('correct_caption'),
    unitId: videoAiUnitIdSchema,
    from: z.string().trim().min(1).max(1000),
    to: z.string().trim().min(1).max(1000),
  }),
  z.object({
    kind: z.literal('set_hook_title'),
    text: z.string().min(1).max(VIDEO_AI_LIMITS.maxOverlayTextChars),
  }),
  /**
   * The moves below are the person's alone: the model stays bound to spoken
   * order (`VIDEO_AI_PERSON_ONLY_OPS`), so it can never change what was meant.
   * Within the scene, past the next sentence that is in the cut.
   */
  z.object({
    kind: z.literal('move_unit'),
    unitId: videoAiUnitIdSchema,
    direction: z.enum(['earlier', 'later']),
  }),
  z.object({
    kind: z.literal('move_scene'),
    sceneId: videoAiSceneIdSchema,
    direction: z.enum(['earlier', 'later']),
  }),
  /** A whole scene out, or back in with the sentences it had. */
  z.object({
    kind: z.literal('set_scene_enabled'),
    sceneId: videoAiSceneIdSchema,
    enabled: z.boolean(),
  }),
  z.object({ kind: z.literal('set_logo'), mode: z.enum(['immer', 'ende', 'aus']) }),
]);
export type VideoAiOp = z.infer<typeof videoAiOpSchema>;

export const VIDEO_AI_PERSON_ONLY_OPS = [
  'move_unit',
  'move_scene',
] as const satisfies readonly VideoAiOp['kind'][];

/** Every change by hand is a version; past this the oldest one goes. */
export const VIDEO_AI_MAX_VERSIONS = 100;

/** Direct changes from the preview (restore a sentence, fix a caption word); no model. */
export const applyVideoAiOpsBodySchema = z.object({
  baseVersion: z.number().int().min(1),
  /** One op per sentence when a whole clip comes in: more than 15 minutes of speech hold. */
  ops: z.array(videoAiOpSchema).min(1).max(1000),
  summary: z.string().trim().min(1).max(80).nullish(),
});
export type ApplyVideoAiOpsBody = z.infer<typeof applyVideoAiOpsBodySchema>;

/** Takes one change of a round back (`active: false`) or puts it on again. */
export const setVideoAiChangeBodySchema = z.object({
  baseVersion: z.number().int().min(1),
  active: z.boolean(),
});
export type SetVideoAiChangeBody = z.infer<typeof setVideoAiChangeBodySchema>;

/** A correction in the person's words; `times` are preview seconds they pointed at. */
export const reviseVideoAiBodySchema = z.object({
  baseVersion: z.number().int().min(1),
  feedback: z.string().trim().min(2).max(1000),
  times: z.array(z.number().min(0)).max(5).nullish(),
  /** Only this scene may change; the server refuses anything outside it. */
  sceneId: videoAiSceneIdSchema.nullish(),
});
export type ReviseVideoAiBody = z.infer<typeof reviseVideoAiBodySchema>;

export const reviseVideoAiResponseSchema = z.object({
  project: videoAiProjectDtoSchema,
  /** One or two sentences to the person: what changed, or why nothing could. */
  reply: z.string(),
});

/**
 * Crop track of a timeline piece (window in the EDL format over the source frame).
 * `t` is output time in seconds (same clock as `outStart`). Keys are sorted by `t` and linearly
 * interpolated; two keys with the same `t` are a hard cut (the second applies
 * from there on); before the first / after the last key that key holds.
 * `x`/`y` are the window centre in 0..1 of the source (`y` missing = 0.5),
 * `scale` is the crop window height / source height (1 = full source height, missing = 1).
 * `mode: 'fit'` has exactly one key and means "whole frame over a blurred
 * background".
 */
export const videoAiCropKeySchema = z.object({
  t: z.number(),
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1).optional(),
  scale: z.number().gt(0).max(1).optional(),
});
export type VideoAiCropKey = z.infer<typeof videoAiCropKeySchema>;

export const videoAiCropSchema = z.object({
  mode: z.enum(['crop', 'fit']),
  keys: z.array(videoAiCropKeySchema),
});
export type VideoAiCrop = z.infer<typeof videoAiCropSchema>;

/** Face box of a piece in 0..1 of the OUTPUT frame (after the crop); x/y = top-left corner. */
export const videoAiFaceBoxSchema = z.object({
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  w: z.number().min(0).max(1),
  h: z.number().min(0).max(1),
});
export type VideoAiFaceBox = z.infer<typeof videoAiFaceBoxSchema>;

// ---------------------------------------------------------------------------
// The compiled plan for the editor: everything it needs to build its own
// timeline, in seconds.
// ---------------------------------------------------------------------------

const videoAiLayoutBoxSchema = z.object({
  left: z.number(),
  top: z.number(),
  width: z.number(),
  height: z.number(),
});
/** Where text and logo sit, as shares of the canvas. */
export const videoAiLayoutSchema = z.object({
  captions: videoAiLayoutBoxSchema,
  hook: videoAiLayoutBoxSchema,
  statement: videoAiLayoutBoxSchema,
  name: videoAiLayoutBoxSchema,
  rolle: videoAiLayoutBoxSchema,
  /** Width as a share of the short side; margins as shares of width and height. */
  logo: z.object({ width: z.number(), right: z.number(), top: z.number() }),
});
export type VideoAiLayout = z.infer<typeof videoAiLayoutSchema>;

/**
 * The one place for these numbers: the renderer reads them here, the preview and
 * the video editor get them with the timeline. The apps cover the bottom fifth
 * and the lower right edge of a reel, so everything stays clear of both.
 */
export const VIDEO_AI_LAYOUT: VideoAiLayout = {
  hook: { left: 0.1, top: 0.12, width: 0.8, height: 0.15 },
  statement: { left: 0.1, top: 0.36, width: 0.8, height: 0.12 },
  name: { left: 0.06, top: 0.5, width: 0.62, height: 0.055 },
  rolle: { left: 0.06, top: 0.555, width: 0.62, height: 0.04 },
  captions: { left: 0.14, top: 0.62, width: 0.72, height: 0.15 },
  logo: { width: 0.24, right: 0.06, top: 0.05 },
};

export const videoAiTimelineSchema = z.object({
  projectId: z.string().guid(),
  version: z.number().int().min(1),
  locale: z.enum(['de-DE', 'de-AT']),
  edl: videoAiEdlSchema,
  duration: z.number(),
  pieces: z.array(
    z.object({
      segmentIndex: z.number().int(),
      unitId: videoAiUnitIdSchema,
      clipId: videoAiClipIdSchema,
      sourceStart: z.number(),
      sourceEnd: z.number(),
      outStart: z.number(),
      outEnd: z.number(),
      crop: videoAiCropSchema.optional(),
      faceBox: videoAiFaceBoxSchema.optional(),
    })
  ),
  /** Caption words in output time, corrections applied. */
  words: z.array(
    z.object({
      text: z.string(),
      outStart: z.number(),
      outEnd: z.number(),
      segmentIndex: z.number().int(),
      /** The sentence the word belongs to, for `correct_caption`; absent from older servers. */
      unitId: videoAiUnitIdSchema.optional(),
    })
  ),
  clips: z.array(
    z.object({
      id: videoAiClipIdSchema,
      role: z.enum(['footage', 'broll']),
      /** The working copy; streams through /api/share/:token/stream. */
      shareToken: z.string(),
      duration: z.number(),
      width: z.number().int().nullable(),
      height: z.number().int().nullable(),
    })
  ),
  assets: z.array(
    z.object({
      id: z.string(),
      kind: z.enum(['image', 'logo', 'audio']),
      title: z.string(),
      /** Null once the item left the Mediathek. */
      shareToken: z.string().nullable(),
      durationSeconds: z.number().nullable(),
    })
  ),
  person: z.object({ name: z.string(), role: z.string() }).nullable(),
  /** Absent from older servers. */
  layout: videoAiLayoutSchema.nullish(),
});
export type VideoAiTimeline = z.infer<typeof videoAiTimelineSchema>;

/** A finished resumable upload (TUS on /api/audio/upload) into the Mediathek. */
export const importVideoAiUploadBodySchema = z.object({
  uploadId: z.string().regex(/^[a-zA-Z0-9_-]{8,64}$/),
  title: z.string().trim().max(200).nullish(),
});
export type ImportVideoAiUploadBody = z.infer<typeof importVideoAiUploadBodySchema>;

export const importVideoAiUploadResponseSchema = z.object({
  mediaId: z.string().guid(),
  mediaType: z.enum(['video', 'audio']),
  title: z.string(),
  durationSeconds: z.number(),
});
