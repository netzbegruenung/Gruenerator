import {
  FORMAT_THUMBS,
  THUMB_PALETTES,
  thumbColor,
  type StudioFormatId,
  type ThumbLocale,
  type ThumbShape,
} from '@gruenerator/shared/studio';
import { createElement, type ComponentType, type ReactElement } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

/**
 * The miniature of each format tile, drawn from the same shape data as the web
 * Studio (`@gruenerator/shared/studio` `FORMAT_THUMBS`). Decorative (the tile's
 * text names it). The greens follow the country and stay the same in dark mode.
 */

// Boundary cast: the shape data carries each tag's own SVG attributes as
// strings, which every one of these components accepts.
const TAGS = { rect: Rect, circle: Circle, path: Path } as unknown as Record<
  ThumbShape['tag'],
  ComponentType<Record<string, string>>
>;

/**
 * One format's miniature at the given height; the width follows the drawing's
 * own proportions. Hidden from screen readers (the tile's text names the format).
 */
export function FormatSymbol({
  id,
  locale,
  height,
}: {
  id: StudioFormatId;
  locale: ThumbLocale;
  height: number;
}): ReactElement {
  const drawing = FORMAT_THUMBS[id];
  const palette = THUMB_PALETTES[locale];
  const width = (height * drawing.width) / drawing.height;
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ width, height }}
    >
      {
        // The shapes go in as separate children, so a fixed drawing needs no keys.
        createElement(
          Svg,
          { width, height, viewBox: `0 0 ${drawing.width} ${drawing.height}` },
          ...drawing.shapes.map((shape) =>
            createElement(TAGS[shape.tag], {
              ...shape.attrs,
              ...(shape.fill && { fill: thumbColor(shape.fill, palette) }),
              ...(shape.stroke && { stroke: thumbColor(shape.stroke, palette) }),
            })
          )
        )
      }
    </View>
  );
}
