import {
  isPhotoHeroLayout,
  SITE_TAGLINE_MAX,
  SITE_TITLE_MAX,
  SITE_URL_MAX,
  siteHeroLayoutSchema,
  type SiteHeroLayout,
} from '@gruenerator/contracts';
import { getHeroClaimFragment } from '@gruenerator/contracts/site-ydoc';
import {
  Button,
  Input,
  Label,
  Skeleton,
  Textarea,
  ToggleGroup,
  ToggleGroupItem,
} from '@gruenerator/ui';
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
import { FocalPointPicker } from '../common/FocalPointPicker';
import { ImageUpload } from '../common/ImageUpload';

const DEFAULT_PLATFORMS = ['instagram', 'facebook'] as const;

const ALL_PLATFORMS = [
  { key: 'instagram', label: 'Instagram', placeholder: 'https://instagram.com/...' },
  { key: 'facebook', label: 'Facebook', placeholder: 'https://facebook.com/...' },
  { key: 'twitter', label: 'X/Twitter', placeholder: 'https://x.com/...' },
  { key: 'linkedin', label: 'LinkedIn', placeholder: 'https://linkedin.com/in/...' },
  { key: 'mastodon', label: 'Mastodon', placeholder: 'https://mastodon.social/@...' },
  { key: 'youtube', label: 'YouTube', placeholder: 'https://youtube.com/...' },
] as const;

const LAYOUT_LABELS: Record<SiteHeroLayout, string> = {
  portrait: 'Porträt',
  vollbild: 'Vollbild',
  karte: 'Karte',
};

// Tiptap loads in its own chunk, only when the claim field shows.
const ClaimEditor = lazy(() => import('../common/ClaimEditor'));

export function HeroSectionEditor({ blockId }: { blockId: string }) {
  const { registerField, handleFieldFocus, handleFieldBlur } = useFieldRegistry();
  const { setField, setBlockField } = useDraftActions();
  const layout = useDraftBlock(blockId, 'hero')?.layout ?? 'portrait';
  const ydoc = useSiteYdoc();
  const claimFragment = useMemo(() => getHeroClaimFragment(ydoc, blockId), [ydoc, blockId]);
  const claimPath = `blocks.${blockId}.claim`;
  const name = useDraft((d) => d.site_title);
  const tagline = useDraft((d) => d.tagline);
  const profileImage = useDraft((d) => d.profile_image);
  const profileFocus = useDraft((d) => d.profileImageFocus ?? null);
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
      <SectionHeading>Profil</SectionHeading>

      <div className="mb-md">
        <p id={`${blockId}-layout`} className="mb-1.5 block text-sm font-medium text-foreground">
          Kopfbereich
        </p>
        <ToggleGroup
          type="single"
          value={layout}
          onValueChange={(next) => {
            const parsed = siteHeroLayoutSchema.safeParse(next);
            if (parsed.success) setBlockField(blockId, 'hero', { layout: parsed.data });
          }}
          variant="outline"
          aria-labelledby={`${blockId}-layout`}
          className="flex-wrap justify-start"
        >
          {siteHeroLayoutSchema.options.map((option) => (
            <ToggleGroupItem key={option} value={option} className="h-auto px-3 py-2">
              {LAYOUT_LABELS[option]}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>

      {isPhotoHeroLayout(layout) && (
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

      <div className="flex gap-6 items-stretch mb-5 max-[600px]:flex-col max-[600px]:items-center">
        <div className="shrink-0 basis-[120px] w-[120px] min-w-[120px] flex flex-col max-[600px]:w-[100px]">
          <ImageUpload
            value={profileImage}
            onChange={(url) => setField('profile_image', url)}
            placeholder="Bild"
            size="fill"
          />
          {profileImage && (
            <FocalPointPicker
              src={profileImage}
              value={profileFocus}
              onChange={(focus) => setField('profileImageFocus', focus)}
            />
          )}
        </div>

        <div className="flex-1 min-w-0 flex flex-col">
          <Field panel={blockId} path="site_title" htmlFor="hero-name" label="Name">
            <Input
              ref={(el) => registerField('site_title', el)}
              id="hero-name"
              value={name}
              onChange={(e) => setField('site_title', e.target.value)}
              onFocus={() => handleFieldFocus(blockId, 'site_title')}
              onBlur={handleFieldBlur}
              placeholder="Max Mustermann"
              maxLength={SITE_TITLE_MAX}
            />
          </Field>

          <Field panel={blockId} path="tagline" htmlFor="hero-tagline" label="Tagline / Slogan">
            <Textarea
              ref={(el) => registerField('tagline', el)}
              id="hero-tagline"
              value={tagline}
              onChange={(e) => setField('tagline', e.target.value)}
              onFocus={() => handleFieldFocus(blockId, 'tagline')}
              onBlur={handleFieldBlur}
              placeholder="Kandidat*in für..."
              rows={2}
              maxLength={SITE_TAGLINE_MAX}
            />
          </Field>
        </div>
      </div>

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
