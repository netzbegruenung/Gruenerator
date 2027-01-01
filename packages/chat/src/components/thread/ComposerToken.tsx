'use client';

import { cn } from '@gruenerator/ui';
import { X } from 'lucide-react';

import { legibleBrandColor } from '../../lib/connectorBrand';

interface ComposerTokenProps {
  /** Vendor logo or feature glyph. Drawn with the brand colour. */
  icon?: React.ComponentType<{ className?: string }> | null;
  /** Emoji shown when there is no icon component. */
  glyph?: string | null;
  /** Brand colour, applied to the icon only — never to the label. */
  brandColor?: string;
  label: string;
  onRemove: () => void;
  removeLabel: string;
}

/**
 * One attachment chip in the composer — a pinned connector or an @-mention.
 *
 * Reads as the first word of the message rather than as a form tag: no ground
 * at rest, the label in the theme's primary (role themes recolour that scale,
 * so the token follows the role), and the remove control appears only when it
 * is wanted. The leading icon IS the remove button — on hover or keyboard focus
 * it turns into the ×, the way the ChatGPT composer does it.
 *
 * Touch screens have no hover, so there a separate × trails the label. It is
 * `aria-hidden` and out of the tab order: the leading button already carries
 * the accessible name, and a second one would announce the action twice.
 *
 * The brand colour rides on the icon alone. It cannot carry the label: measured
 * against the chip ground, all 27 registry colours miss the 4.5:1 text floor in
 * dark mode (Sally's indigo lands at 1.78:1) and 16 of them miss it in light
 * mode too. The label takes `primary-600` (7.7:1 on white) and `primary-300`
 * in dark mode.
 *
 * Both chips were once separate copies of this markup and drifted apart; the
 * connector one lost the icon-only rule its twin documented. One component now.
 */
export function ComposerToken({
  icon: Icon,
  glyph,
  brandColor,
  label,
  onRemove,
  removeLabel,
}: ComposerTokenProps) {
  // Resolved for both themes and handed to CSS, so the chip needs no knowledge
  // of the active theme — `dark:` picks the variant the same way it picks the
  // ground these were measured against.
  const iconColor = brandColor
    ? {
        '--token-icon': legibleBrandColor(brandColor, 'light'),
        '--token-icon-dark': legibleBrandColor(brandColor, 'dark'),
      }
    : undefined;
  const hasMark = Boolean(Icon || glyph);

  return (
    <span className="group/token inline-flex shrink-0 items-center gap-0.5 rounded-full py-0.5 pl-0.5 pr-2.5 text-[15px] font-semibold text-primary-600 transition-colors hover:bg-primary-600/10 focus-within:bg-primary-600/10 dark:text-primary-300 dark:hover:bg-primary-300/15 dark:focus-within:bg-primary-300/15">
      <button
        type="button"
        aria-label={removeLabel}
        onClick={onRemove}
        // 28 px hit area (WCAG 2.2 SC 2.5.8) around the 16 px mark.
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-600/60 dark:focus-visible:ring-primary-300/60"
      >
        {hasMark && (
          <span className="flex group-focus-within/token:hidden group-hover/token:hidden">
            {Icon ? (
              // The wrapper carries the colour: the shared icon type only accepts
              // className, and the marks draw with currentColor.
              <span
                aria-hidden="true"
                className={cn(
                  'flex',
                  iconColor && 'text-[var(--token-icon)] dark:text-[var(--token-icon-dark)]'
                )}
                style={iconColor as React.CSSProperties | undefined}
              >
                <Icon className="h-4 w-4" />
              </span>
            ) : (
              <span aria-hidden="true" className="text-sm leading-none">
                {glyph}
              </span>
            )}
          </span>
        )}
        <X
          aria-hidden="true"
          className={cn(
            'h-4 w-4',
            hasMark && 'hidden group-focus-within/token:block group-hover/token:block'
          )}
        />
      </button>
      <span className="max-w-40 truncate">{label}</span>
      <button
        type="button"
        aria-hidden="true"
        tabIndex={-1}
        onClick={onRemove}
        className={cn(
          '-my-1 -mr-1.5 ml-0.5 hidden h-6 w-6 shrink-0 items-center justify-center rounded-full text-foreground-muted',
          hasMark && '[@media(hover:none)]:flex'
        )}
      >
        <X className="h-3 w-3" />
      </button>
    </span>
  );
}
