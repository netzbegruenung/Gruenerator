import { siteVariantSchema } from '@gruenerator/contracts';
import {
  formatVariantLabels,
  formatVariantSwatch,
  variantPreview,
} from '@gruenerator/sites-design';
import { FiCheck } from 'react-icons/fi';

import { useDraft, useDraftActions } from '../../../draft/SiteDraftContext';
import { useDraftFormat } from '../../../draft/useDraftFormat';
import { useSiteLocale } from '../../../hooks/useSite';

/** The variant's own look, not this page's: a head without a photo, which would hide the colour. */
const PLAIN_HEAD = [{ id: 'hero', type: 'hero' as const }];

/**
 * The colour variants side by side, each a field in its ground with a heading letter and the
 * button colour. A choice shows on the page at once; the page itself is the preview. A link page
 * names and paints its own colours; a form without a choice does not show this.
 */
export function VariantPicker({ labelledBy }: { labelledBy: string }) {
  const variant = useDraft((d) => d.variant);
  const { setField } = useDraftActions();
  const locale = useSiteLocale();
  const format = useDraftFormat();
  const labels = formatVariantLabels(format, locale);
  if (!labels) return null;

  return (
    <div role="radiogroup" aria-labelledby={labelledBy} className="grid grid-cols-3 gap-3">
      {siteVariantSchema.options.map((option) => {
        // The first band is the white header; the hero follows and carries the variant.
        const look =
          (format && formatVariantSwatch(format, option, locale)) ??
          variantPreview(PLAIN_HEAD, option, locale)[1]!;
        const checked = variant === option;
        return (
          <label key={option} className="group flex cursor-pointer flex-col items-center gap-2">
            <input
              type="radio"
              name="site-variant"
              value={option}
              checked={checked}
              onChange={() => setField('variant', option)}
              className="sr-only"
            />
            <span
              aria-hidden="true"
              data-swatch=""
              className="relative flex h-[72px] w-full flex-col items-center justify-center gap-1.5 rounded-[14px] shadow-[inset_0_0_0_1px_rgb(0_0_0/0.12)] ring-offset-2 ring-offset-grey-50 group-has-[:checked]:ring-2 group-has-[:checked]:ring-primary-600 group-has-[:focus-visible]:outline-2 group-has-[:focus-visible]:outline-offset-[6px] group-has-[:focus-visible]:outline-primary-600 dark:ring-offset-grey-950 dark:group-has-[:checked]:ring-primary-400 dark:group-has-[:focus-visible]:outline-primary-400"
              style={{ backgroundColor: look.colour }}
            >
              <span className="text-2xl leading-none font-bold" style={{ color: look.heading }}>
                Aa
              </span>
              <span className="h-1.5 w-7 rounded-full" style={{ backgroundColor: look.action }} />
              {checked && (
                <span className="absolute -top-2 -end-2 flex size-6 items-center justify-center rounded-full bg-primary-600 text-white ring-2 ring-grey-50 dark:ring-grey-950">
                  <FiCheck className="size-3.5" />
                </span>
              )}
            </span>
            <span className="text-sm text-foreground group-has-[:checked]:font-bold">
              {labels[option]}
            </span>
          </label>
        );
      })}
    </div>
  );
}
