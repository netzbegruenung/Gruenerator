import { defaultSiteBlock, type SiteHeroLayout, type SitePage } from './sites.js';

export const BLOG_DESIGNS = [
  { value: 'none', label: 'Ohne Blog' },
  { value: 'cards', label: 'Blog als Karten' },
  { value: 'list', label: 'Blog als Liste' },
] as const;
export type BlogDesign = (typeof BLOG_DESIGNS)[number]['value'];

/** What the person chose for the look of a new site: the top and whether it has a blog. */
export interface SiteDesign {
  heroLayout: SiteHeroLayout;
  blog: BlogDesign;
}

export const DEFAULT_SITE_DESIGN: SiteDesign = { heroLayout: 'portrait', blog: 'none' };

/**
 * Shared by the create flow in the editor and the chat tool `site_anlegen`, so a site looks the
 * same whichever way it was made.
 *
 * The home page with the chosen design: the hero in its layout and, with a blog, „Neueste
 * Artikel“ before the contact block (at the end without one). A page that already has the block
 * keeps it. Further pages are left as they are.
 */
export function withSiteDesign(
  pages: readonly SitePage[],
  design: SiteDesign,
  newId: () => string = () => crypto.randomUUID()
): SitePage[] {
  const [home, ...further] = pages;
  if (!home) return [...pages];
  const blocks = home.blocks.map((block) =>
    block.type === 'hero' ? { ...block, layout: design.heroLayout } : block
  );
  if (design.blog !== 'none' && !blocks.some((block) => block.type === 'posts')) {
    const posts = {
      ...defaultSiteBlock('posts', newId),
      ...(design.blog === 'list' ? { columns: 2 as const } : {}),
    };
    const contact = blocks.findIndex((block) => block.type === 'contact');
    blocks.splice(contact === -1 ? blocks.length : contact, 0, posts);
  }
  return [{ ...home, blocks }, ...further];
}

/**
 * The site creator's first message, the example in its empty composer and the note under it —
 * one wording for the web creator and the app's.
 */
export const SITE_CREATE_OPENING = {
  text: 'Erzähl mir in ein paar Sätzen von dir: wer du bist, wofür du kandidierst und welche Themen dir wichtig sind. Stichpunkte reichen, ein Lebenslauf oder Flyer als PDF auch. Du siehst deine Website dabei entstehen und kannst danach alles im Editor ändern.',
  example:
    'Ich bin Anna, Erzieherin, und kandidiere für den Gemeinderat in Freiburg. Mir sind Radwege und Kinderbetreuung wichtig.',
  hint: 'Nichts wird veröffentlicht: Deine Website bleibt ein Entwurf, bis du sie freigibst.',
} as const;

/**
 * Window event the chat card of `site_skizze` fires in the site creator: what the conversation
 * knows so far, drawn on the phone beside it. `detail`: {@link SiteSketchEventDetail}.
 */
export const SITE_SKETCH_EVENT = 'gruenerator:site-sketch';
export interface SiteSketchEventDetail {
  name?: string;
  ueber?: string;
  themen?: string[];
  adresse?: string;
  kopf?: SiteHeroLayout;
  blog?: boolean;
  /**
   * The yes/no question being asked now about the proposal in `kopf` or `blog`: the phone
   * shows the sketch with it, marked, and Ja/Nein beneath.
   */
  frage?: SiteSketchQuestion;
}
export type SiteSketchQuestion = 'kopf' | 'blog';

/**
 * Window event the creator fires when the person taps Ja or Nein under the phone; the chat
 * sends `detail.text` as their answer. `detail`: {@link SiteChoiceEventDetail}.
 */
export const SITE_CHOICE_EVENT = 'gruenerator:site-choice';
export interface SiteChoiceEventDetail {
  text: string;
}

/**
 * Window event the chat card of `site_anlegen` fires when a Website was created live (not when
 * an old message is drawn again). `detail`: {@link SiteCreatedEventDetail}.
 */
export const SITE_CREATED_EVENT = 'gruenerator:site-created';
export interface SiteCreatedEventDetail {
  adresse: string;
}
