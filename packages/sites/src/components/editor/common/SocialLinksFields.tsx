import { completeSocialLink, SITE_URL_MAX } from '@gruenerator/contracts';
import { Button, Input, Label } from '@gruenerator/ui';
import { useState } from 'react';
import { FiX } from 'react-icons/fi';

import { useDraft, useDraftActions } from '../../../draft/SiteDraftContext';
import { useFieldRegistry } from '../../../hooks/useFieldRegistry';

const DEFAULT_PLATFORMS = ['instagram', 'facebook'] as const;

const ALL_PLATFORMS = [
  { key: 'instagram', label: 'Instagram', placeholder: '@name oder Link' },
  { key: 'facebook', label: 'Facebook', placeholder: '@name oder Link' },
  { key: 'twitter', label: 'X/Twitter', placeholder: '@name oder Link' },
  { key: 'linkedin', label: 'LinkedIn', placeholder: '@name oder Link' },
  { key: 'mastodon', label: 'Mastodon', placeholder: '@name@server oder Link' },
  { key: 'youtube', label: 'YouTube', placeholder: '@name oder Link' },
] as const;

/**
 * The site's social media links, shown as icons in the contact block. One value for the whole
 * site (`social_links`); `blockId` is the block whose panel holds the fields.
 */
export function SocialLinksFields({ blockId }: { blockId: string }) {
  const { registerField, handleFieldFocus, handleFieldBlur } = useFieldRegistry();
  const { setField } = useDraftActions();
  const socialLinks = useDraft((d) => d.social_links);

  const [visiblePlatforms, setVisiblePlatforms] = useState<string[]>(() => {
    const withValues = ALL_PLATFORMS.filter((p) => socialLinks[p.key]).map((p) => p.key);
    return [...new Set([...DEFAULT_PLATFORMS, ...withValues])];
  });

  const updateSocialLink = (platform: string, url: string) => {
    const next = { ...socialLinks };
    if (url === '') delete next[platform];
    else next[platform] = url;
    setField('social_links', next);
  };

  const removePlatform = (key: string) => {
    setVisiblePlatforms((prev) => prev.filter((p) => p !== key));
    updateSocialLink(key, '');
  };

  const availableToAdd = ALL_PLATFORMS.filter((p) => !visiblePlatforms.includes(p.key));

  return (
    <div>
      <h4 className="text-sm font-semibold mb-3 text-foreground">Social Media</h4>
      <div className="flex flex-col gap-2.5">
        {ALL_PLATFORMS.filter((p) => visiblePlatforms.includes(p.key)).map(
          ({ key, label, placeholder }) => (
            <div key={key}>
              <div className="flex items-center justify-between mb-1.5">
                <Label htmlFor={`social-${key}`} className="text-xs font-medium text-foreground">
                  {label}
                </Label>
                {!DEFAULT_PLATFORMS.some((p) => p === key) && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    onClick={() => removePlatform(key)}
                    aria-label={`${label} entfernen`}
                  >
                    <FiX aria-hidden="true" />
                  </Button>
                )}
              </div>
              <Input
                ref={(el) => registerField(`social_links.${key}`, el)}
                id={`social-${key}`}
                type="url"
                value={socialLinks[key] ?? ''}
                onChange={(e) => updateSocialLink(key, e.target.value)}
                onFocus={() => handleFieldFocus(blockId, `social_links.${key}`)}
                onBlur={() => {
                  // `@anna` or `instagram.com/anna` becomes the full address once typed.
                  const value = socialLinks[key] ?? '';
                  const complete = completeSocialLink(key, value);
                  if (complete !== value) updateSocialLink(key, complete);
                  handleFieldBlur();
                }}
                placeholder={placeholder}
                maxLength={SITE_URL_MAX}
              />
            </div>
          )
        )}
      </div>

      {availableToAdd.length > 0 && (
        <div className="mt-2">
          <Label htmlFor="social-add" className="sr-only">
            Weiteres Netzwerk hinzufügen
          </Label>
          <select
            id="social-add"
            onChange={(e) => {
              const key = e.target.value;
              if (key) setVisiblePlatforms((prev) => [...prev, key]);
            }}
            className="py-1.5 px-2.5 text-[13px] border border-dashed border-grey-300 dark:border-grey-700 rounded bg-grey-50 dark:bg-grey-900 text-grey-600 dark:text-grey-400 cursor-pointer"
            value=""
          >
            <option value="" disabled>
              + Weiteres Netzwerk hinzufügen
            </option>
            {availableToAdd.map(({ key, label }) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </div>
      )}
    </div>
  );
}
