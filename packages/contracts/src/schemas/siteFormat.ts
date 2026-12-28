import { z } from 'zod';

import { type SiteBlockType } from './sites.js';

/**
 * The form of a site: `sections.format`. Absent means a website. `kind`, `design` and the field
 * names are stored and published, so they never change (F0).
 *
 * `sites.ts` builds its schemas from this file, so only types may come back from there; what needs
 * its functions lives in `siteFormatContent.ts`.
 */
export const SITE_FORMAT_TEXT_MAX = 160;

const formatText = z
  .string()
  .max(SITE_FORMAT_TEXT_MAX, `Höchstens ${SITE_FORMAT_TEXT_MAX} Zeichen`);

export const siteLinksDesignSchema = z.enum(['klar', 'plakat', 'kacheln']);
export const siteCardDesignSchema = z.enum(['karte', 'bild', 'plakat']);

export const siteFormatSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('links'),
    design: siteLinksDesignSchema,
    /** Whether new articles are shown; absent means yes. */
    live: z.boolean().optional(),
    /** The site whose articles are shown; absent means this one. */
    postsFrom: z.string().guid().optional(),
  }),
  z.object({
    kind: z.literal('card'),
    design: siteCardDesignSchema,
    intro: formatText.optional(),
    address: formatText.optional(),
  }),
]);
export type SiteFormat = z.infer<typeof siteFormatSchema>;
export type SiteLinksFormat = Extract<SiteFormat, { kind: 'links' }>;
export type SiteCardFormat = Extract<SiteFormat, { kind: 'card' }>;

/** How long the short text may be on the published page, by design. */
export const SITE_CARD_INTRO_MAX: Record<SiteCardFormat['design'], number> = {
  karte: SITE_FORMAT_TEXT_MAX,
  bild: SITE_FORMAT_TEXT_MAX,
  plakat: 80,
};

/** What publishing checks on top: a draft may keep a text that is too long for its design. */
export const publishedSiteFormatSchema = siteFormatSchema.superRefine((format, ctx) => {
  if (format.kind !== 'card') return;
  const max = SITE_CARD_INTRO_MAX[format.design];
  // The general limit already has its own issue from the schema.
  if (max < SITE_FORMAT_TEXT_MAX && (format.intro?.length ?? 0) > max) {
    ctx.addIssue({
      code: 'custom',
      path: ['intro'],
      message: `Beim Plakat höchstens ${max} Zeichen`,
    });
  }
});

/** The visible name of a link page; every surface reads it from here. */
export const LINK_PAGE_NAME = 'Linkseite';

/** All three are feminine, so a sentence takes any of them („Die … ist offline“). */
export type SiteFormLabel = 'Website' | typeof LINK_PAGE_NAME | 'Visitenkarte';

export function siteFormLabel(format: SiteFormat | null | undefined): SiteFormLabel {
  if (!format) return 'Website';
  return format.kind === 'links' ? LINK_PAGE_NAME : 'Visitenkarte';
}

/** Whether a form shows new articles; else it shows its fixed links alone. */
export function showsArticles(format: SiteFormat | null | undefined): format is SiteLinksFormat {
  return format?.kind === 'links' && format.design !== 'kacheln' && format.live !== false;
}

/** The block types a form draws besides the hero; null means all of them (a website). */
export function formatBlockTypes(
  format: SiteFormat | null | undefined
): readonly SiteBlockType[] | null {
  if (!format) return null;
  return format.kind === 'links' && format.design !== 'kacheln' ? ['actions', 'themes'] : [];
}

/** A stored or half-typed form: a text over the limit is cut, so typing never loses the form. */
export function readSiteFormat(value: unknown): SiteFormat | null {
  if (!value || typeof value !== 'object') return null;
  const cut = Object.fromEntries(
    Object.entries(value).map(([key, entry]) => [
      key,
      (key === 'intro' || key === 'address') && typeof entry === 'string'
        ? entry.slice(0, SITE_FORMAT_TEXT_MAX)
        : (entry as unknown),
    ])
  );
  const parsed = siteFormatSchema.safeParse(cut);
  return parsed.success ? parsed.data : null;
}

/** Absent fields stay as they are; an empty string removes a text or the article source. */
export interface SiteFormatPatch {
  design?: SiteFormat['design'] | undefined;
  intro?: string | undefined;
  address?: string | undefined;
  live?: boolean | undefined;
  postsFrom?: string | undefined;
}

/** The one place that changes a form, for the editor and for `set_format`. */
export function patchSiteFormat(
  format: SiteFormat | null | undefined,
  patch: SiteFormatPatch
): { ok: true; format: SiteFormat } | { ok: false; message: string } {
  const refuse = (message: string) => ({ ok: false as const, message });
  if (!format) {
    return refuse(
      'Das ist eine Website. Aus ihr wird keine Linkseite und keine Visitenkarte; leg dafür eine neue Seite an.'
    );
  }
  const label = siteFormLabel(format);
  const foreign = (['intro', 'address', 'live', 'postsFrom'] as const).find(
    (key) =>
      patch[key] !== undefined &&
      (key === 'intro' || key === 'address') !== (format.kind === 'card')
  );
  if (foreign) return refuse(`„${foreign}“ gibt es bei der Form ${label} nicht.`);

  if (format.kind === 'links') {
    const design = siteLinksDesignSchema.safeParse(patch.design ?? format.design);
    if (!design.success) {
      return refuse(
        `Die Form ${label} hat nur die Designs ${siteLinksDesignSchema.options.join(', ')}.`
      );
    }
    const live = patch.live ?? format.live;
    const postsFrom = patch.postsFrom ?? format.postsFrom;
    return {
      ok: true,
      format: {
        kind: 'links',
        design: design.data,
        // `true` is the default. It is left out only where the patch sets it, so an untouched
        // stored value never reads as changed.
        ...(live === undefined || patch.live === true ? {} : { live }),
        ...(postsFrom ? { postsFrom } : {}),
      },
    };
  }

  const design = siteCardDesignSchema.safeParse(patch.design ?? format.design);
  if (!design.success) {
    return refuse(
      `Die Form ${label} hat nur die Designs ${siteCardDesignSchema.options.join(', ')}.`
    );
  }
  const intro = patch.intro ?? format.intro;
  const address = patch.address ?? format.address;
  return {
    ok: true,
    format: {
      kind: 'card',
      design: design.data,
      ...(intro ? { intro } : {}),
      ...(address ? { address } : {}),
    },
  };
}
