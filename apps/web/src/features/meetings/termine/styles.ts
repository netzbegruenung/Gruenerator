import { isEmbedded } from '../../../utils/platform';

/** Shapes the form and the poll page share. */
export const textButton =
  'inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border-none bg-transparent px-3 font-[inherit] text-widget text-primary-700 hover:bg-primary-50 disabled:cursor-default disabled:text-muted-foreground disabled:hover:bg-transparent dark:text-primary-200 dark:hover:bg-primary-900';

/** Two choices side by side, the chosen one raised. */
export const segments = 'rounded-full bg-grey-100 p-1 dark:bg-grey-800';
export const segment =
  'h-9 flex-1 rounded-full px-4.5 text-widget font-normal text-foreground hover:bg-transparent hover:text-foreground data-[state=on]:bg-background data-[state=on]:text-foreground data-[state=on]:shadow-sm data-[state=on]:inset-ring-0 pointer-coarse:h-11';

/** An input on these pages: white and round like the cards; the example text must not look typed in. */
export const field =
  'h-11 rounded-control border-input bg-background text-widget placeholder:text-muted-foreground';

/** On a phone the menu button floats above the page, but not in the app's viewer. */
export const formPage = `max-w-[1128px] text-widget ${isEmbedded() ? '' : 'max-md:pt-14'}`;

/** A focused field scrolls clear of the bar at the bottom instead of hiding behind it. */
export const clearOfBar =
  '[&_button]:scroll-mb-28 [&_input]:scroll-mb-28 [&_textarea]:scroll-mb-28';
