import autoUntertitel from '@gruenerator/shared/assets/format-icons/auto-untertitel.svg';
import board from '@gruenerator/shared/assets/format-icons/board.svg';
import dokument from '@gruenerator/shared/assets/format-icons/dokument.svg';
import facebookBeitrag from '@gruenerator/shared/assets/format-icons/facebook-beitrag.svg';
import faltflyer from '@gruenerator/shared/assets/format-icons/faltflyer.svg';
import gruppeOffice from '@gruenerator/shared/assets/format-icons/gruppe-office.svg';
import gruppePrint from '@gruenerator/shared/assets/format-icons/gruppe-print.svg';
import gruppeProfilbildSticker from '@gruenerator/shared/assets/format-icons/gruppe-profilbild-sticker.svg';
import gruppeSocialMedia from '@gruenerator/shared/assets/format-icons/gruppe-social-media.svg';
import gruppeWeitere from '@gruenerator/shared/assets/format-icons/gruppe-weitere.svg';
import importieren from '@gruenerator/shared/assets/format-icons/importieren.svg';
import instagramBeitrag from '@gruenerator/shared/assets/format-icons/instagram-beitrag.svg';
import instagramStory from '@gruenerator/shared/assets/format-icons/instagram-story.svg';
import kiSchnitt from '@gruenerator/shared/assets/format-icons/ki-schnitt.svg';
import linkedinBeitrag from '@gruenerator/shared/assets/format-icons/linkedin-beitrag.svg';
import linkseite from '@gruenerator/shared/assets/format-icons/linkseite.svg';
import newsletterHeader from '@gruenerator/shared/assets/format-icons/newsletter-header.svg';
import pdfOeffnen from '@gruenerator/shared/assets/format-icons/pdf-oeffnen.svg';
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
 * The drawings of the format tiles. They all share one 120 × 92 canvas with the
 * shadow drawn in, so they are shown whole and never cropped: that keeps the
 * names under a row on one line. One set of colours for every country and theme.
 */

/** „Vorlagen" is never a tile. */
const FORMAT_ICONS: Record<Exclude<StudioFormatId, 'vorlagen'>, string> = {
  sharepic: instagramBeitrag,
  quadrat: facebookBeitrag,
  story: instagramStory,
  praesentation,
  dokument,
  tabelle,
  board,
  whiteboard,
  pdf: pdfOeffnen,
  import: importieren,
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

const GROUP_ICONS = {
  social: gruppeSocialMedia,
  profil: gruppeProfilbildSticker,
  office: gruppeOffice,
  print: gruppePrint,
  weitere: gruppeWeitere,
};

const lookup = (icons: Readonly<Record<string, string>>, id: string): string | null =>
  Object.hasOwn(icons, id) ? icons[id] : null;

/** Null for a tile this build does not know. */
export const formatIcon = (id: string): string | null => lookup(FORMAT_ICONS, id);

/** Null for a group without a drawing of its own; it shows its first format's. */
export const groupIcon = (id: string): string | null => lookup(GROUP_ICONS, id);
