import autoUntertitel from '@gruenerator/shared/assets/format-icons/auto-untertitel.svg';
import board from '@gruenerator/shared/assets/format-icons/board.svg';
import dokument from '@gruenerator/shared/assets/format-icons/dokument.svg';
import facebookBeitrag from '@gruenerator/shared/assets/format-icons/facebook-beitrag.svg';
import faltflyer from '@gruenerator/shared/assets/format-icons/faltflyer.svg';
import instagramBeitrag from '@gruenerator/shared/assets/format-icons/instagram-beitrag.svg';
import instagramStory from '@gruenerator/shared/assets/format-icons/instagram-story.svg';
import kiSchnitt from '@gruenerator/shared/assets/format-icons/ki-schnitt.svg';
import linkedinBeitrag from '@gruenerator/shared/assets/format-icons/linkedin-beitrag.svg';
import linkseite from '@gruenerator/shared/assets/format-icons/linkseite.svg';
import newsletterHeader from '@gruenerator/shared/assets/format-icons/newsletter-header.svg';
import plakat from '@gruenerator/shared/assets/format-icons/plakat.svg';
import praesentation from '@gruenerator/shared/assets/format-icons/praesentation.svg';
import profilbild from '@gruenerator/shared/assets/format-icons/profilbild.svg';
import sticker from '@gruenerator/shared/assets/format-icons/sticker.svg';
import tabelle from '@gruenerator/shared/assets/format-icons/tabelle.svg';
import titelbild from '@gruenerator/shared/assets/format-icons/titelbild.svg';
import video from '@gruenerator/shared/assets/format-icons/video.svg';
import visitenkarteDigital from '@gruenerator/shared/assets/format-icons/visitenkarte-digital.svg';
import visitenkarte from '@gruenerator/shared/assets/format-icons/visitenkarte.svg';
import websiteBanner from '@gruenerator/shared/assets/format-icons/website-banner.svg';
import website from '@gruenerator/shared/assets/format-icons/website.svg';
import whiteboard from '@gruenerator/shared/assets/format-icons/whiteboard.svg';
import { type StudioFormatId } from '@gruenerator/shared/studio';

/**
 * The drawings of the format tiles, the same files as on web. They all share one
 * 120 × 92 canvas. PDF, import and the template gallery are no tiles in the app.
 */
const FORMAT_ICONS: Record<Exclude<StudioFormatId, 'pdf' | 'import' | 'vorlagen'>, number> = {
  sharepic: instagramBeitrag,
  quadrat: facebookBeitrag,
  story: instagramStory,
  praesentation,
  dokument,
  tabelle,
  board,
  whiteboard,
  reel: video,
  untertitel: autoUntertitel,
  'ki-schnitt': kiSchnitt,
  'post-landscape': linkedinBeitrag,
  'newsletter-header': newsletterHeader,
  'cover-wide': titelbild,
  'web-banner': websiteBanner,
  profilbild,
  sticker,
  visitenkarte,
  plakat,
  flyer: faltflyer,
  website,
  linkseite,
  'visitenkarte-digital': visitenkarteDigital,
};

/** Null for a tile without a drawing in this build. */
export const formatIcon = (id: StudioFormatId): number | null =>
  id in FORMAT_ICONS ? FORMAT_ICONS[id as keyof typeof FORMAT_ICONS] : null;
