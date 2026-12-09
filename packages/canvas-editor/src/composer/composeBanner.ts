/**
 * The starter design of a wide web format (newsletter header, landscape post,
 * cover image, website banner): kicker, headline with one accented part and a
 * subline on the brand green, with the flower (Germany) or the logo (Austria). Same output shape as
 * `composePrint`, so the editor treats it like any other freeform canvas.
 *
 * One layout for all four: they differ in proportion, not in what they say.
 * The type unit `u` is a twelfth of the height; the text column takes the
 * left 62 % and is centred vertically.
 *
 * Pure: no React, no Konva. Text is measured through the injected `measure`.
 */

import { type TextAccent } from '@ggraphic/editor/text';
import { WIDE_FORMATS, type WideFormatId } from '@gruenerator/contracts';

import { getBrandTheme } from '../brand/theme';

import {
  AT_EMPHASIS_STYLE,
  defaultMeasure,
  layoutTextLines,
  LIME,
  SHAREPIC_COLOR_HEX,
  type MeasureText,
} from './chromeParts';
import { type ComposedSlide } from './composeSharepic';
import { brandFont } from './fontRole';
import { ART, BODY_LEADING, HEAD_LEADING, page, WHITE, type Block } from './printFrame';

/** The placeholder words of each format; `==…==` marks the accented part. */
export const BANNER_TEXTS: Record<
  WideFormatId,
  { dachzeile: string; headline: string; subline: string }
> = {
  'newsletter-header': {
    dachzeile: 'Newsletter · Ortsverband Musterstadt',
    headline: 'Grüne ==Post==',
    subline: 'Was bei uns passiert und was als Nächstes ansteht.',
  },
  'post-landscape': {
    dachzeile: 'Jetzt mitmachen',
    headline: 'Mehr Busse ==aufs Land==',
    subline: 'Jede Stunde ein Bus, auch am Abend.',
  },
  'cover-wide': {
    dachzeile: 'Samstag, 14 Uhr · Marktplatz',
    headline: 'Sommerfest ==im Park==',
    subline: 'Komm vorbei und bring Freund*innen mit.',
  },
  'web-banner': {
    dachzeile: 'Willkommen',
    headline: 'Grün für ==Musterstadt==',
    subline: 'Termine, Themen und Menschen vor Ort.',
  },
};

export interface ComposedBanner {
  templateType: 'freeform' | 'freeform-at';
  format: WideFormatId;
  slides: [ComposedSlide];
}

export function composeBanner(
  format: WideFormatId,
  locale: 'de-DE' | 'de-AT',
  options: { measure?: MeasureText } = {}
): ComposedBanner {
  const measure = options.measure ?? defaultMeasure;
  const { width, height } = WIDE_FORMATS[format];
  const isAt = locale === 'de-AT';
  const theme = getBrandTheme(locale);
  const texts = BANNER_TEXTS[format];
  const u = height / 12;
  const margin = 1.4 * u;
  const column = 0.62 * width - margin;
  const leading = HEAD_LEADING[theme.locale];
  const hervor = isAt ? WHITE : SHAREPIC_COLOR_HEX.mint;
  const accent: TextAccent = isAt
    ? {
        fill: theme.colors.accent,
        fontFamily: theme.fonts.quoteEmphasis,
        fontStyle: AT_EMPHASIS_STYLE,
      }
    : { fill: LIME };

  const p = page(isAt ? theme.colors.primary : SHAREPIC_COLOR_HEX.tanne);

  if (!isAt) {
    // Drawn first, so nothing sits under it: the flower leaves the page top right.
    const size = 1.15 * height;
    p.asset('bn-blume', 'sunflower', width - 0.06 * width, 0.08 * height, size);
  }

  const blocksFor = (headSize: number): Block[] => [
    {
      before: 0,
      props: {
        id: 'bn-dachzeile',
        text: texts.dachzeile,
        type: 'subheader',
        fontSize: 0.95 * u,
        ...brandFont(theme.fonts, 'headline'),
        fontStyle: 'normal',
        fill: hervor,
        lineHeight: leading,
      },
    },
    {
      before: 0.5 * u,
      props: {
        id: 'bn-headline',
        text: texts.headline,
        type: 'header',
        fontSize: headSize,
        ...brandFont(theme.fonts, 'headline'),
        fontStyle: 'normal',
        fill: WHITE,
        lineHeight: leading,
        accent,
      },
    },
    {
      before: 0.6 * u,
      props: {
        id: 'bn-subline',
        text: texts.subline,
        type: 'body',
        fontSize: 0.9 * u,
        ...brandFont(theme.fonts, 'body'),
        fontStyle: 'normal',
        fill: WHITE,
        lineHeight: BODY_LEADING,
      },
    },
  ];
  const heightOf = (block: Block) =>
    layoutTextLines(
      measure,
      block.props.text,
      column,
      block.props.fontSize,
      block.props.fontFamily,
      block.props.fontStyle ?? 'normal',
      block.props.accent ?? null
    ).length *
    block.props.fontSize *
    (block.props.lineHeight ?? 1.2);
  const stackHeight = (blocks: Block[]) =>
    blocks.reduce((sum, block, i) => sum + (i > 0 ? block.before : 0) + heightOf(block), 0);

  // The headline shrinks until the stack fits between the margins.
  const room = height - 2 * margin;
  let headSize = 3.2 * u;
  while (headSize > 1.4 * u && stackHeight(blocksFor(headSize)) > room) headSize *= 0.95;
  const blocks = blocksFor(headSize);
  let y = margin + Math.max(0, room - stackHeight(blocks)) / 2;
  blocks.forEach((block, i) => {
    if (i > 0) y += block.before;
    p.text({ ...block.props, x: margin, y, width: column });
    y += heightOf(block);
  });

  // Germany carries the flower as its mark; Austria has none, so the logo stands in.
  if (isAt) {
    const logoH = 2.6 * u;
    const logoW = logoH * (ART.atLogo.w / ART.atLogo.h);
    p.asset(
      'bn-logo',
      'gruene-at-logo-weiss',
      width - margin - logoW / 2,
      height - margin - logoH / 2,
      Math.max(logoW, logoH)
    );
  }

  return { templateType: isAt ? 'freeform-at' : 'freeform', format, slides: [p.out] };
}
