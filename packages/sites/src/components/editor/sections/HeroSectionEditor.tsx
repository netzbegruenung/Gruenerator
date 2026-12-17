import { isPhotoHeroLayout, SITE_URL_MAX } from '@gruenerator/contracts';
import { getHeroClaimFragment } from '@gruenerator/contracts/site-ydoc';
import { Button, Input, Label, Skeleton } from '@gruenerator/ui';
import { lazy, Suspense, useMemo, useState } from 'react';
import { FiX } from 'react-icons/fi';

import {
  useDraft,
  useDraftActions,
  useDraftBlock,
  useSiteYdoc,
} from '../../../draft/SiteDraftContext';
import { useFieldRegistry } from '../../../hooks/useFieldRegistry';
import { Field, SectionHeading } from '../common/Field';

const DEFAULT_PLATFORMS = ['instagram', 'facebook'] as const;

const ALL_PLATFORMS = [
  { key: 'instagram', label: 'Instagram', placeholder: 'https://instagram.com/...' },
  { key: 'facebook', label: 'Facebook', placeholder: 'https://facebook.com/...' },
  { key: 'twitter', label: 'X/Twitter', placeholder: 'https://x.com/...' },
  { key: 'linkedin', label: 'LinkedIn', placeholder: 'https://linkedin.com/in/...' },
  { key: 'mastodon', label: 'Mastodon', placeholder: 'https://mastodon.social/@...' },
  { key: 'youtube', label: 'YouTube', placeholder: 'https://youtube.com/...' },
] as const;

// Tiptap loads in its own chunk, only when the claim field shows.
const ClaimEditor = lazy(() => import('../common/ClaimEditor'));

export function HeroSectionEditor({ blockId }: { blockId: string }) {
  const { registerField, handleFieldFocus, handleFieldBlur } = useFieldRegistry();
  const { setField } = useDraftActions();
  const hero = useDraftBlock(blockId, 'hero');
  const ydoc = useSiteYdoc();
  const claimFragment = useMemo(() => getHeroClaimFragment(ydoc, blockId), [ydoc, blockId]);
  const claimPath = `blocks.${blockId}.claim`;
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
      <SectionHeading>Kopfbereich</SectionHeading>
      <p className="mb-md text-sm text-grey-600 dark:text-grey-400">
        Alle Texte im Kopfbereich änderst du direkt auf der Seite, das Bild per Klick darauf. Das
        Aussehen wählst du oben in der Werkzeugleiste.
      </p>

      {isPhotoHeroLayout(hero?.layout) && (
        <Field panel={blockId} path={claimPath} htmlFor={`${blockId}-claim`} label="Spruch">
          <Suspense fallback={<Skeleton className="h-24 rounded-md" />}>
            <ClaimEditor
              id={`${blockId}-claim`}
              fragment={claimFragment}
              onFocus={() => handleFieldFocus(blockId, claimPath)}
              onBlur={handleFieldBlur}
            />
          </Suspense>
        </Field>
      )}

      <div className="h-px bg-grey-200 dark:bg-grey-700 my-md" />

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
                  onBlur={handleFieldBlur}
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
    </div>
  );
}
