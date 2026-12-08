/**
 * Swatches for the eight caption looks, so the picker shows what each one
 * does. The colours mirror KI_CAPTION_STYLES in the API's render/captionsAss.ts
 * (the web may not import API code); they only draw the preview tile.
 */
import { type VideoAiCaptionTemplate } from '@gruenerator/contracts';

const TANNE = '#005538';
const GRASHALM = '#8ABD24';

export interface CaptionPreview {
  label: string;
  /** Colour of the spoken word. */
  highlight: string;
  /** Fill behind the spoken word. */
  highlightBackground: string | null;
  /** Opaque bar behind the line. */
  bar: string | null;
  shadow: boolean;
}

export const CAPTION_PREVIEWS: Record<VideoAiCaptionTemplate, CaptionPreview> = {
  tanne: {
    label: 'Tanne',
    highlight: '#FFFFFF',
    highlightBackground: TANNE,
    bar: null,
    shadow: true,
  },
  grashalm: {
    label: 'Grashalm',
    highlight: TANNE,
    highlightBackground: GRASHALM,
    bar: null,
    shadow: true,
  },
  schatten: {
    label: 'Schatten',
    highlight: GRASHALM,
    highlightBackground: null,
    bar: null,
    shadow: true,
  },
  klar: { label: 'Klar', highlight: GRASHALM, highlightBackground: null, bar: null, shadow: false },
  weiss: {
    label: 'Weiß',
    highlight: '#FFFFFF',
    highlightBackground: null,
    bar: null,
    shadow: true,
  },
  'balken-schwarz': {
    label: 'Balken schwarz',
    highlight: '#FFFFFF',
    highlightBackground: null,
    bar: '#000000',
    shadow: false,
  },
  'balken-tanne': {
    label: 'Balken Tanne',
    highlight: '#FFFFFF',
    highlightBackground: null,
    bar: TANNE,
    shadow: false,
  },
  'weiss-pur': {
    label: 'Weiß pur',
    highlight: '#FFFFFF',
    highlightBackground: null,
    bar: null,
    shadow: false,
  },
};
