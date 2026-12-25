import {
  FORMAT_THUMBS,
  THUMB_PALETTES,
  thumbColor,
  type StudioFormatId,
  type ThumbLocale,
} from '@gruenerator/shared/studio';
import { createElement, type JSX } from 'react';

/**
 * The miniature of each format tile. The drawings live in
 * `@gruenerator/shared/studio` so the app draws the same pictures; decorative
 * (the tile's text names it).
 */
export function FormatThumb({
  format,
  locale,
}: {
  format: StudioFormatId;
  locale: ThumbLocale;
}): JSX.Element {
  const drawing = FORMAT_THUMBS[format];
  const palette = THUMB_PALETTES[locale];
  // The shapes go in as separate children, so a fixed drawing needs no keys.
  return createElement(
    'svg',
    {
      viewBox: `0 0 ${drawing.width} ${drawing.height}`,
      className: 'block size-full',
      'aria-hidden': true,
      focusable: 'false',
    },
    ...drawing.shapes.map((shape) =>
      createElement(shape.tag, {
        ...shape.attrs,
        ...(shape.fill && { fill: thumbColor(shape.fill, palette) }),
        ...(shape.stroke && { stroke: thumbColor(shape.stroke, palette) }),
      })
    )
  );
}
