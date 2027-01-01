/** The buttons of these pages: all 44px high, round and in regular weight, like the project page. */
const base =
  'inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-full border-none px-5 font-[inherit] text-widget font-normal disabled:cursor-default';

/** 7:1 with white text; the brand button only reaches 4.1:1. */
export const primaryButton = `${base} bg-primary-600 text-white hover:bg-primary-600/90 disabled:bg-grey-200 disabled:text-grey-600 dark:disabled:bg-grey-700 dark:disabled:text-grey-300`;

export const plainButton = `${base} bg-transparent text-primary-700 hover:bg-hover-alt dark:text-primary-200`;

/** On a `Button` with `brand-outline` or `brand-ghost`: the size and type of the two above. */
export const quietButton = 'h-11 px-5 text-widget font-normal has-[>svg]:px-5';
