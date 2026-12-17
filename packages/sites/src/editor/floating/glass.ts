/**
 * The surface of the controls that float over the preview, after Apple's Liquid Glass (HIG „Tab
 * bars“: the bar floats above content, its items rest on a material that lets content peek
 * through): a light, blurred and saturated layer with a bright inner edge and a soft shadow.
 * Opaque where people ask for less transparency, so labels stay legible over any site colour.
 */
export const GLASS = [
  'bg-white/72 backdrop-blur-xl backdrop-saturate-[1.8]',
  'shadow-[inset_0_1px_0_rgb(255_255_255/0.7),0_8px_28px_rgb(0_0_0/0.14),0_1px_3px_rgb(0_0_0/0.08)]',
  'ring-1 ring-black/[0.06]',
  'dark:bg-grey-900/65 dark:shadow-[inset_0_1px_0_rgb(255_255_255/0.12),0_8px_28px_rgb(0_0_0/0.4)] dark:ring-white/10',
  '[@media(prefers-reduced-transparency:reduce)]:bg-white [@media(prefers-reduced-transparency:reduce)]:backdrop-blur-none',
  'dark:[@media(prefers-reduced-transparency:reduce)]:bg-grey-900',
].join(' ');

/**
 * The same material for the top bar once the site scrolls under it: edge to edge, so no ring or
 * drop shadow, only a hairline below.
 */
export const GLASS_BAR = [
  'border-black/[0.06] bg-white/72 backdrop-blur-xl backdrop-saturate-[1.8]',
  'dark:border-white/10 dark:bg-grey-900/65',
  '[@media(prefers-reduced-transparency:reduce)]:bg-white [@media(prefers-reduced-transparency:reduce)]:backdrop-blur-none',
  'dark:[@media(prefers-reduced-transparency:reduce)]:bg-grey-900',
].join(' ');

/** A context menu (and its submenus) on the same glass as the bars over the preview. */
export const GLASS_MENU = `${GLASS} z-[1110] rounded-2xl border-0 p-1.5`;
