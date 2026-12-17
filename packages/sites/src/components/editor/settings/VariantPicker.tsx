import { siteVariantSchema, type SiteVariant } from '@gruenerator/contracts';
import { variantPreview } from '@gruenerator/sites-design';

import { useDraft, useDraftActions } from '../../../draft/SiteDraftContext';
import { useSiteLocale } from '../../../hooks/useSite';

export const VARIANT_LABELS: Record<SiteVariant, string> = {
  dunkel: 'Dunkel',
  hell: 'Hell',
  leuchtend: 'Leuchtend',
};

/**
 * One card per colour variant: the hero as the variant paints it, the rest of the page as
 * stripes below (header to footer), and the radio with the variant's name.
 */
export function VariantPicker() {
  const variant = useDraft((d) => d.variant);
  const blocks = useDraft((d) => d.pages[0]?.blocks ?? []);
  const portrait = useDraft((d) => d.profile_image);
  const name = useDraft((d) => d.site_title);
  const { setField } = useDraftActions();
  const locale = useSiteLocale();

  return (
    <div role="radiogroup" aria-label="Farbvariante" className="flex flex-col gap-3">
      {siteVariantSchema.options.map((option) => {
        const bands = variantPreview(blocks, portrait !== '', option, locale);
        // The first band is the white header; the hero follows and carries the variant.
        const hero = bands[1] ?? bands[0];
        return (
          <label
            key={option}
            className="block cursor-pointer overflow-hidden rounded-[14px] bg-white shadow-[inset_0_0_0_1px_var(--color-grey-200)] has-[:checked]:shadow-[0_0_0_3px_var(--color-primary-600)] has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-primary-600 dark:bg-grey-900 dark:shadow-[inset_0_0_0_1px_var(--color-grey-700)]"
          >
            <span aria-hidden="true" className="block">
              {hero && (
                <span
                  className="relative flex h-[108px] items-center overflow-hidden px-4"
                  style={{ backgroundColor: hero.colour }}
                >
                  <span
                    className="max-w-[60%] text-[22px] leading-tight font-bold"
                    style={{ color: hero.heading }}
                  >
                    Hallo, ich bin
                    <br />
                    {name.trim() || 'Name'}!
                  </span>
                  {portrait !== '' && (
                    <img
                      src={portrait}
                      alt=""
                      className="absolute right-4 bottom-0 h-[88px] w-[70px] rounded-t-md object-cover"
                    />
                  )}
                </span>
              )}
              <span className="flex flex-col">
                {bands.map((band) => (
                  <span key={band.key} className="h-1.5" style={{ backgroundColor: band.colour }} />
                ))}
              </span>
            </span>
            <span className="flex min-h-11 items-center gap-2 px-4 py-2">
              <input
                type="radio"
                name="site-variant"
                value={option}
                checked={variant === option}
                onChange={() => setField('variant', option)}
                className="size-4 accent-primary-600"
              />
              <span className="font-semibold text-foreground">{VARIANT_LABELS[option]}</span>
            </span>
          </label>
        );
      })}
    </div>
  );
}
