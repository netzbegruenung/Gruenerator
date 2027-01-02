import { getProductName } from '../../lib/instanceState';
import { cn } from '../../lib/utils';

/**
 * The composer's outer look, shared by the real composer and the light shell
 * that stands in for it while the chat runtime loads (`ComposerShell`). Both
 * read it here: the swap between them is only invisible as long as every box
 * has the same size. No assistant-ui import, the shell must stay light.
 */
export type ComposerVariant = 'card' | 'pill';

export const COMPOSER_AREA_CLASS =
  'px-[var(--thread-inline,1rem)] pb-[max(0.25rem,env(safe-area-inset-bottom))] sm:px-[var(--thread-inline,1.5rem)] sm:pb-[max(1rem,env(safe-area-inset-bottom))] lg:px-[var(--thread-inline,2rem)]';

/** The one row of the pill variant. */
export const COMPOSER_PILL_ROW_CLASS = 'flex items-center gap-0.5 px-1.5 py-1 max-sm:flex-wrap';

/** The toolbar under the input of the card variant. */
export const COMPOSER_TOOLBAR_CLASS = 'flex items-center justify-between px-2 pb-1';

export const ROUND_BTN_BASE =
  'flex items-center justify-center rounded-full transition-[background-color,color,transform,opacity]';
export const roundBtnSize = (isCompact: boolean) => (isCompact ? 'm-1.5 h-7 w-7' : 'm-2 h-8 w-8');

export const defaultComposerPlaceholder = (isMobile: boolean) =>
  isMobile ? 'Schreibe...' : `${getProductName()} schreiben…`;

/**
 * Capped by the visible viewport, not a row count: a fixed 8 rows hid most
 * of a pasted long prompt behind a scrollbar even on a tall screen. The
 * keyboard offset is subtracted because `dvh` ignores the mobile keyboard.
 * Compact panels shorter than the window declare `container-type: size`
 * so `cqh` caps the composer to the panel; elsewhere `cqh` falls back to
 * the viewport.
 */
export function composerInputClass(variant: ComposerVariant, isCompact: boolean): string {
  if (variant === 'pill') {
    return 'max-h-[calc((100dvh_-_var(--mobile-keyboard-offset,0px))_*_0.4)] min-h-0 w-full min-w-0 flex-1 resize-none overflow-y-auto bg-transparent px-1.5 py-3 text-foreground max-sm:order-first max-sm:basis-full max-sm:px-2.5 max-sm:pb-1 text-base outline-none placeholder:text-foreground-muted';
  }
  return isCompact
    ? 'max-h-[min(calc((100dvh_-_var(--mobile-keyboard-offset,0px))_*_0.3),40cqh)] min-h-0 w-full flex-grow resize-none overflow-y-auto bg-transparent px-3 pt-2 pb-1.5 text-[13px] text-foreground outline-none placeholder:text-foreground-muted'
    : 'max-h-[calc((100dvh_-_var(--mobile-keyboard-offset,0px))_*_0.4)] min-h-0 w-full flex-grow resize-none overflow-y-auto bg-transparent px-5 pt-3.5 pb-2.5 text-base text-foreground outline-none placeholder:text-foreground-muted';
}

export function composerRootClass(variant: ComposerVariant, isMistral: boolean): string {
  const isPill = variant === 'pill';
  return cn(
    'composer-root relative mx-auto flex w-full max-w-3xl flex-col border bg-white transition-shadow dark:bg-surface',
    // The keyboard-focus indicator. The composer had none: the textarea
    // carries an unconditional `outline-none` (see below), and the app's
    // global `:focus-visible` ring lives in the `legacy` layer, which
    // Tailwind's `utilities` layer outranks. What was left was a shadow
    // stepping up one size — a blur difference, not a contrast one, so it
    // could not meet the 3:1 that WCAG 1.4.11 asks of a focus indicator.
    //
    // `outline`, not a ring: `box-shadow` is dropped entirely under
    // `forced-colors: active` (Windows-Kontrastmodus), where this surface
    // already loses its tint. An outline survives — the system recolours
    // it and keeps drawing it — so the one property covers both cases and
    // needs no `@media` companion.
    //
    // `has-[textarea:focus]` rather than `focus-within`: the toolbar
    // buttons inside carry their own ring from the global rule, and
    // outlining the whole capsule while tabbing through them would read as
    // noise. What a person means by "the composer has focus" is the text
    // field.
    //
    // `kbd:` in front of it, because :focus was never the whole story: the
    // CSS spec exempts text entry from the mouse-click rule, so a textarea
    // matches :focus AND :focus-visible when clicked into. Swapping one for
    // the other changes nothing here — only the input modality does. See
    // focusModality.ts.
    //
    // Two colours because no single one clears 3:1 on both grounds. Light:
    // primary-600 (#316049) at 7.2:1 on white and 6.3:1 on the glow band's
    // strongest tint. Dark: primary-300 (#8AC9B0) at 8.0:1 on the page and
    // 7.0:1 on the composer's own fill. The app's usual ring colour,
    // primary-500, drops to ~3.2:1 against the band — it was chosen for
    // plain surfaces, not for a tinted one.
    'kbd:has-[textarea:focus]:outline-2 kbd:has-[textarea:focus]:outline-offset-2',
    'kbd:has-[textarea:focus]:outline-primary-600 dark:kbd:has-[textarea:focus]:outline-primary-300',
    // Design v2: the pill keeps its resting border/shadow on focus.
    //
    // 1.875rem is half the composer's resting one-row height, so the shape
    // is a true pill while it's one row — but stays a rounded rect once an
    // attachment tile or extra text rows make it taller. `rounded-full`
    // would keep tracking half the GROWN height (86px at one image tile)
    // and sweep the corner arc straight across the tile.
    isPill
      ? 'rounded-[1.875rem] shadow-md focus-within:shadow-lg dark:shadow-sm'
      : 'rounded-3xl shadow-lg focus-within:border-primary/30 focus-within:shadow-xl dark:shadow-sm dark:focus-within:shadow-md',
    // The Mistral brand border reads as a focus ring on the slim pill —
    // card layout only.
    //
    // Otherwise the border colour comes from a variable, not from the
    // token directly: a surface that supplies its own tinted ground under
    // the composer (the chat backgrounds, the thread's glow band) sets
    // `--chat-composer-border: transparent` and the fill alone separates
    // it — which is how the app draws it. Surfaces that set nothing (the
    // notebook composer, /suche) fall back to the token and keep their
    // border, so this stays a per-surface decision rather than a prop
    // threaded through four call sites.
    isMistral && !isPill
      ? 'border-[#003399]'
      : 'border-[color:var(--chat-composer-border,var(--color-border))]'
  );
}
