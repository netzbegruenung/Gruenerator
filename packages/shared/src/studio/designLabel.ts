import {
  sharepicFormatSchema,
  WIDE_FORMATS,
  wideFormatIdSchema,
  type CanvasContentItem,
} from '@gruenerator/contracts';

/**
 * What a canvas document is called on its card. The format is a stored string
 * (a newer client may have written one this build does not know), so anything
 * unrecognised is simply a „Design".
 */
export function designLabel({ format, pageCount }: CanvasContentItem): string {
  const pages = pageCount ?? 1;
  if (format === 'slide-16-9') {
    return pages > 1 ? `Präsentation · ${pages} Folien` : 'Präsentation';
  }
  const wide = wideFormatIdSchema.safeParse(format);
  if (wide.success) return WIDE_FORMATS[wide.data].label;
  if (format == null || sharepicFormatSchema.safeParse(format).success) {
    if (pages > 1) return `Karussell · ${pages} Seiten`;
    return format === 'story-portrait' ? 'Story' : 'Sharepic';
  }
  return 'Design';
}
