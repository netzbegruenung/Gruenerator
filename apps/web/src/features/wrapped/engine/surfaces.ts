/**
 * Ported from Bundestag Wrapped (github.com/Movm/Bundestag_Wrapped, AGPL-3.0)
 *
 * Which coloured field a slide sits on is decided by its role (the slide-id
 * prefix), never per slide. A new slide only needs a conventional id.
 */
export const SURFACES = ['ink', 'deep', 'mint', 'sand'] as const;
export type Surface = (typeof SURFACES)[number];

export const SLIDE_ROLES = [
  'cover',
  'section',
  'quiz',
  'info',
  'reveal',
  'share',
  'finale',
] as const;
export type SlideRole = (typeof SLIDE_ROLES)[number];

const ROLE_SURFACE: Record<SlideRole, Surface> = {
  cover: 'ink',
  section: 'deep',
  quiz: 'mint',
  info: 'sand',
  reveal: 'ink',
  share: 'sand',
  finale: 'ink',
};

export function slideRole(slideId: string): SlideRole {
  if (slideId === 'intro') return 'cover';
  if (slideId === 'share') return 'share';
  if (slideId === 'outro' || slideId === 'finale') return 'finale';
  if (slideId.startsWith('quiz')) return 'quiz';
  if (slideId.startsWith('info')) return 'info';
  if (slideId.startsWith('intro-')) return 'section';
  return 'reveal';
}

export function surfaceForSlide(slideId: string): Surface {
  return ROLE_SURFACE[slideRole(slideId)];
}
