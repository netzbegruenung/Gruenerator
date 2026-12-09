import { z } from 'zod';

/**
 * The landscape sizes for the web: headers and banners. They are not sharepic
 * sizes: the sharepic composer lays out on a 1080 wide sheet, so these start
 * from „Leere Seite" only. The ids are stored with documents (F0).
 */
export const wideFormatIdSchema = z.enum([
  'newsletter-header',
  'post-landscape',
  'cover-wide',
  'web-banner',
]);
export type WideFormatId = z.infer<typeof wideFormatIdSchema>;

export interface WideFormat {
  label: string;
  /** Where the size is used, for the size line in the format picker. */
  use: string;
  width: number;
  height: number;
}

export const WIDE_FORMATS: Readonly<Record<WideFormatId, WideFormat>> = {
  'newsletter-header': { label: 'Newsletter-Header', use: 'E-Mail', width: 1200, height: 400 },
  'post-landscape': {
    label: 'Querformat-Post',
    use: 'Link-Vorschau, Bluesky, Mastodon, Facebook',
    width: 1200,
    height: 630,
  },
  'cover-wide': { label: 'Titelbild', use: 'Facebook, Veranstaltung', width: 1640, height: 624 },
  'web-banner': { label: 'Website-Banner', use: 'Website', width: 1600, height: 600 },
};
