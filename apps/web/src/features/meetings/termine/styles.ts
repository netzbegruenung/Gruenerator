import { isEmbedded } from '../../../utils/platform';

/** Shapes the form and the poll page share. */
export const textButton =
  'inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border-none bg-transparent px-3 font-[inherit] text-[15px] text-primary-700 hover:bg-primary-50 disabled:cursor-default disabled:text-muted-foreground disabled:hover:bg-transparent dark:text-primary-200 dark:hover:bg-primary-900';

/** Two choices side by side, the chosen one raised. */
export const segments = 'rounded-full bg-grey-100 p-1 dark:bg-grey-800';
export const segment =
  'h-10 flex-1 rounded-full px-4.5 text-[15px] font-normal text-foreground hover:bg-transparent hover:text-foreground data-[state=on]:bg-background data-[state=on]:font-bold data-[state=on]:text-foreground data-[state=on]:shadow-sm data-[state=on]:inset-ring-0';

/** On a phone the menu button floats above the page, but not in the app's viewer. */
export const formPage = `max-w-[1128px] ${isEmbedded() ? '' : 'max-md:pt-14'}`;

/** A focused field scrolls clear of the bar at the bottom instead of hiding behind it. */
export const clearOfBar =
  '[&_button]:scroll-mb-28 [&_input]:scroll-mb-28 [&_textarea]:scroll-mb-28';
