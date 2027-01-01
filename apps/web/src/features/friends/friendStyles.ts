import { cn } from '@gruenerator/ui';

import {
  DASH_ACCENT_TEXT,
  DASH_CARD,
  DASH_FOCUS,
  DASH_HEADING,
} from '@/components/dashboard/dashboardStyles';

// Die Karten der Friends-Seite: eine Schrift, drei Größen (20, 16, 14), Grün nur zum Anklicken.

export const FRIEND_CARD = cn(
  'flex min-w-0 flex-col gap-3.5 rounded-[20px] px-[clamp(20px,2.4vw,32px)] py-[clamp(20px,2.4vw,30px)] text-base leading-normal',
  DASH_CARD
);
/** `[font-family:inherit]`: Überschriften sind in der App sonst Raleway. */
export const CARD_TITLE = cn(
  'm-0 flex min-h-11 items-center [font-family:inherit] text-xl font-bold leading-[1.3]',
  DASH_HEADING
);
export const CARD_SUBTITLE = cn(
  'm-0 mb-2.5 [font-family:inherit] text-base font-bold leading-[1.4]',
  DASH_HEADING
);
export const TEXT_BUTTON = cn(
  'min-h-11 cursor-pointer rounded-md border-0 bg-transparent p-0 text-left text-base hover:underline disabled:cursor-default',
  DASH_ACCENT_TEXT,
  DASH_FOCUS
);
/** Der eine Hauptknopf einer Karte. */
export const MAIN_BUTTON = cn(
  'min-h-11 cursor-pointer rounded-[10px] border border-(--dash-mg) bg-transparent px-[18px] py-2 text-base font-bold hover:bg-(--dash-mg-tint) disabled:cursor-default',
  DASH_ACCENT_TEXT,
  DASH_FOCUS
);
export const CARD_FOOT = 'mt-auto flex flex-wrap items-center gap-x-6 gap-y-1.5 pt-1.5';
