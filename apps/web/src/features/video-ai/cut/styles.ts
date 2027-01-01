/** Class lists the cut screen's parts share. */
const press = 'cursor-pointer disabled:cursor-default disabled:opacity-40 aria-disabled:opacity-40';

export const iconButton = `inline-flex size-11 shrink-0 items-center justify-center rounded-xl text-muted-foreground hover:bg-hover-alt ${press}`;
export const textButton = `inline-flex min-h-9 items-center gap-2 rounded-[10px] px-3 text-[15px] whitespace-nowrap hover:bg-hover-alt pointer-coarse:min-h-11 ${press}`;
export const accentButton = `${textButton} font-bold text-primary-600 dark:text-primary-200`;
/** Grey track with one white pill in it: the steps in the header, the logo choice. */
export const pillTrack = 'flex w-fit gap-1 rounded-[14px] bg-hover-alt p-1';
export const pill =
  'flex min-h-9 cursor-pointer items-center rounded-[10px] px-[18px] text-[15px] text-muted-foreground aria-[current=step]:bg-background aria-[current=step]:font-bold aria-[current=step]:text-foreground aria-[current=step]:shadow-sm has-checked:bg-background has-checked:font-bold has-checked:text-foreground has-checked:shadow-sm has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary-500';
export const line = 'border-grey-200 dark:border-grey-700';
export const panelHeading = 'text-base font-bold';
/** The one big step of a screen, on `Button`. */
export const primaryButton = 'h-[52px] rounded-[14px] px-7 text-[17px] font-bold';
/** The quieter one beside it. */
export const secondaryButton = `${textButton} min-h-[52px] justify-center px-[18px] text-base`;
