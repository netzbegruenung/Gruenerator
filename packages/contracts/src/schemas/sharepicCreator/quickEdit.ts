import { z } from 'zod';

import { sharepicSizeSchema } from './enums.js';
import { SHAREPIC_ITEM_LABELS, type SharepicItem } from './items.js';
import { accentLines } from './primitives.js';
import { isSharepicSceneRef, isSharepicVorlageRef } from './refs.js';
import { sharepicPhotoAttributionSchema } from './source.js';
import { sharepicSpecSchema, type SharepicSpec } from './spec.js';

/**
 * Quick edit of a chat creator sharepic („Text bearbeiten“, „Hintergrund
 * tauschen“, „Größe ändern“): no model, the person types the words. The client sends what
 * changed; the server applies it to the persisted spec and validates the
 * result against the spec schema, so a limit that holds for a draft holds
 * here too.
 */
export const sharepicQuickEditBodySchema = z
  .object({
    /** The slide to edit; the panel only opens single sharepics, so mostly 0. */
    slide: z.number().int().min(0).optional(),
    /** One entry per changed text; `item` is the index in the slide's `items`. */
    texts: z
      .array(z.object({ item: z.number().int().min(0), text: z.string().trim().min(1).max(600) }))
      .min(1)
      .max(6)
      .optional(),
    /** A stock-photo query the server resolves; the client never sends a photo URL. */
    background: z.object({ query: z.string().trim().min(2).max(100) }).optional(),
    /** Another size for the whole sharepic; set, not redrafted, like `edit_sharepic.groesse`. */
    size: sharepicSizeSchema.optional(),
  })
  .refine(
    (body) => body.texts !== undefined || body.background !== undefined || body.size !== undefined,
    {
      message: 'Mindestens eine Änderung nötig',
    }
  );
export type SharepicQuickEditBody = z.infer<typeof sharepicQuickEditBodySchema>;

/** The saved sharepic: the client renders its new props from this. */
export const sharepicQuickEditResponseSchema = z.object({
  creatorSpec: sharepicSpecSchema,
  attributions: z.array(sharepicPhotoAttributionSchema.nullable()),
  /** The variant had been opened in the editor; that canvas no longer follows it. */
  editorChangesDropped: z.literal(true).optional(),
  /**
   * The canvas the variant is saved as, which the editor left alone: it follows
   * the edit once the browser saves the edited sharepic into it (#6572).
   */
  followingCanvasId: z.string().optional(),
});
export type SharepicQuickEditResponse = z.infer<typeof sharepicQuickEditResponseSchema>;

export interface SharepicQuickEditField {
  item: number;
  label: string;
  text: string;
  multiline: boolean;
}

const lines = (text: string): string[] =>
  text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

function textOf(item: SharepicItem): string | null {
  switch (item.type) {
    case 'dachzeile':
    case 'text':
    case 'absatz':
    case 'zitat':
    case 'frage':
    case 'button':
    case 'aufruf':
      return item.text;
    case 'headline':
      return item.lines.join('\n');
    case 'liste':
      return item.items.join('\n');
    default:
      return null;
  }
}

/** The texts of a slide a person may retype, in reading order. */
export function sharepicQuickEditFields(spec: SharepicSpec, slide = 0): SharepicQuickEditField[] {
  const items = spec.slides[slide]?.items ?? [];
  return items.flatMap((item, index) => {
    const text = textOf(item);
    return text === null
      ? []
      : [
          {
            item: index,
            label: SHAREPIC_ITEM_LABELS[item.type],
            text,
            multiline: item.type === 'headline' || item.type === 'liste' || text.length > 60,
          },
        ];
  });
}

function withText(item: SharepicItem, text: string): SharepicItem | null {
  switch (item.type) {
    case 'dachzeile':
    case 'text':
    case 'absatz':
    case 'zitat':
    case 'frage':
    case 'button':
    case 'aufruf':
      return { ...item, text };
    case 'headline': {
      const next = lines(text);
      if (next.length === 0) return null;
      // Rewording keeps the emphasis on the lines that are still there.
      const kept = accentLines(item.akzent).filter((i) => i < next.length);
      const { akzent: _old, ...rest } = item;
      return {
        ...rest,
        lines: next,
        ...(kept.length ? { akzent: kept.length === 1 ? kept[0]! : kept } : {}),
      };
    }
    case 'liste': {
      const next = lines(text);
      // One line per point, so every point keeps its emoji.
      return item.zeichen && next.length !== item.zeichen.length ? null : { ...item, items: next };
    }
    default:
      return null;
  }
}

/** The spec with the texts replaced; null when an item cannot take text or the result breaks the schema. */
export function applySharepicTextEdits(
  spec: SharepicSpec,
  slide: number,
  edits: ReadonlyArray<{ item: number; text: string }>
): SharepicSpec | null {
  const target = spec.slides[slide];
  if (!target) return null;
  const items = [...target.items];
  for (const edit of edits) {
    const current = items[edit.item];
    const next = current ? withText(current, edit.text) : null;
    if (!next) return null;
    items[edit.item] = next;
  }
  const slides = spec.slides.map((s, i) => (i === slide ? { ...s, items } : s));
  const parsed = sharepicSpecSchema.safeParse({ ...spec, slides });
  return parsed.success ? parsed.data : null;
}

/** The spec with a stock photo as the slide's ground; null when the ground is not ours to swap. */
export function applySharepicBackground(
  spec: SharepicSpec,
  slide: number,
  filename: string
): SharepicSpec | null {
  const target = spec.slides[slide];
  if (!target || target.items.some((i) => i.type === 'steckbrief')) return null;
  const current = target.background;
  // A painted scene and a Vorlage's photo belong to the design, not to a stock search.
  if (
    current.kind !== 'farbe' &&
    (isSharepicSceneRef(current.filename) || isSharepicVorlageRef(current.filename))
  ) {
    return null;
  }
  const background =
    current.kind === 'farbe'
      ? {
          kind: 'foto' as const,
          filename,
          textSeite: target.position === 'oben' ? ('oben' as const) : ('unten' as const),
        }
      : { ...current, filename };
  const slides = spec.slides.map((s, i) => (i === slide ? { ...s, background } : s));
  const parsed = sharepicSpecSchema.safeParse({ ...spec, slides });
  return parsed.success ? parsed.data : null;
}
