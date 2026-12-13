import {
  defaultSiteBlocks,
  isPhotoHeroLayout,
  readSiteVariant,
  type SiteGroundBlock,
  type SiteSummary,
  type SupportedLocale,
} from '@gruenerator/contracts';
import { cn } from '@gruenerator/shared/utils';
import { variantPreview } from '@gruenerator/sites-design';
import {
  CardActionsMenu,
  DropdownMenuItem,
  InteractiveCard,
  interactiveCardControl,
} from '@gruenerator/ui';
import { type MouseEvent } from 'react';
import { FiCopy, FiExternalLink } from 'react-icons/fi';
import { useNavigate } from 'react-router-dom';

import { useToast } from '../hooks/useToast';
import { FROM_OVERVIEW_STATE } from '../SitesContext';
import { formatAddress } from '../utils/siteAddress';

type Status = 'published' | 'draft' | 'hidden';

function statusOf(site: SiteSummary): Status {
  if (site.moderation !== 'ok') return 'hidden';
  return site.is_published ? 'published' : 'draft';
}

const STATUS: Record<Status, { label: string; className: string }> = {
  published: {
    label: 'Veröffentlicht',
    className: 'bg-primary-100 text-primary-800 dark:bg-primary-900/60 dark:text-primary-200',
  },
  draft: {
    label: 'Entwurf',
    className: 'bg-grey-100 text-grey-700 dark:bg-grey-700 dark:text-grey-200',
  },
  hidden: {
    label: 'Ausgeblendet',
    className: 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-200',
  },
};

function editedLabel(updatedAt: string | null): string | null {
  if (!updatedAt) return null;
  const date = new Date(updatedAt);
  if (Number.isNaN(date.getTime())) return null;
  return `Bearbeitet am ${date.toLocaleDateString('de-DE', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })}`;
}

// Sites without stored sections (none from the editor) draw the standard layout.
let previewIds = 0;
const PREVIEW_BLOCKS = defaultSiteBlocks(() => `preview-${previewIds++}`);

/** Up to two initials for the portrait circle of a site without a photo. */
function initialsOf(title: string): string {
  const words = title.trim().split(/\s+/).filter(Boolean);
  const letters = words.length > 1 ? [words[0], words[words.length - 1]] : words;
  return letters
    .map((word) => Array.from(word ?? '')[0] ?? '')
    .join('')
    .toUpperCase();
}

/** The photo a band stands on, as the page draws it; null for every other band. */
function bandPhoto(block: SiteGroundBlock | undefined, portrait: string): string | null {
  if (block?.type === 'hero') return portrait || null;
  if (block?.type === 'contact') return block.backgroundImageUrl || null;
  if (block?.type === 'heroImage') return block.imageUrl || null;
  return null;
}

/**
 * The home page in miniature, header to footer: its shown blocks in their real order and
 * colours, as last published. The hero carries what the page shows there: the claim on the
 * photo, otherwise name and tagline beside the portrait (initials without one). Drafts and
 * hidden sites are desaturated.
 */
function SiteThumbnail({
  site,
  locale,
  muted,
}: {
  site: SiteSummary;
  locale: SupportedLocale;
  muted: boolean;
}) {
  const portrait = site.profile_image ?? '';
  const blocks: readonly SiteGroundBlock[] = site.preview?.blocks ?? PREVIEW_BLOCKS;
  const byId = new Map(blocks.map((block) => [block.id, block]));
  const [header, ...bands] = variantPreview(
    blocks,
    portrait !== '',
    readSiteVariant(site.theme),
    locale
  );
  const heroBlock = blocks.find((block) => block.type === 'hero' && !block.hidden);
  const claim = site.preview?.claim ?? '';
  const tagline = site.preview?.tagline ?? '';
  return (
    <span
      aria-hidden="true"
      className={cn(
        'relative flex aspect-[16/9] flex-col overflow-hidden rounded-xl border border-black/5 shadow-[0_1px_2px_rgba(0,0,0,.06)]',
        muted && 'saturate-[.35]'
      )}
    >
      {header && (
        <span
          className="flex flex-[1.2] items-center justify-between gap-2 px-[8%]"
          style={{ backgroundColor: header.colour }}
        >
          <span
            className="truncate text-[7px] font-extrabold leading-none"
            style={{ color: header.heading }}
          >
            {site.site_title}
          </span>
          <span className="flex shrink-0 gap-1">
            <span className="h-[3px] w-3 rounded-full bg-black/15" />
            <span className="h-[3px] w-3 rounded-full bg-black/15" />
            <span className="h-[3px] w-3 rounded-full" style={{ backgroundColor: header.action }} />
          </span>
        </span>
      )}
      {bands.map((band) => {
        const photo = band.ground === 'photo' ? bandPhoto(byId.get(band.key), portrait) : null;
        const backdrop = photo && (
          <>
            <img src={photo} alt="" className="absolute inset-0 size-full object-cover" />
            <span
              className="absolute inset-0 opacity-70"
              style={{ backgroundColor: band.colour }}
            />
          </>
        );
        if (band.key !== heroBlock?.id) {
          return (
            <span
              key={band.key}
              className="relative flex-1"
              style={{ backgroundColor: band.colour }}
            >
              {backdrop}
            </span>
          );
        }
        const onPhoto = band.ground === 'photo';
        const showsClaim = onPhoto && claim !== '';
        return (
          <span
            key={band.key}
            className="relative flex flex-[5] items-center justify-between gap-2 px-[8%]"
            style={{ backgroundColor: band.colour }}
          >
            {backdrop}
            <span className="relative flex min-w-0 flex-col gap-1">
              <span
                className="line-clamp-2 text-[15px] font-extrabold leading-[1.05]"
                style={{ color: band.heading }}
              >
                {showsClaim ? claim : site.site_title}
              </span>
              {!showsClaim && tagline !== '' ? (
                <span
                  className="line-clamp-1 text-[8px] font-semibold leading-tight"
                  style={{ color: band.heading }}
                >
                  {tagline}
                </span>
              ) : (
                <>
                  <span
                    className="h-[3px] w-16 rounded-full opacity-50"
                    style={{ backgroundColor: band.heading }}
                  />
                  <span
                    className="h-[3px] w-11 rounded-full opacity-50"
                    style={{ backgroundColor: band.heading }}
                  />
                </>
              )}
              <span
                className="mt-1 h-2.5 w-11 rounded-full"
                style={{ backgroundColor: band.action }}
              />
            </span>
            {!onPhoto &&
              !isPhotoHeroLayout(heroBlock.layout) &&
              (portrait ? (
                <img
                  src={portrait}
                  alt=""
                  className="relative size-[54px] shrink-0 rounded-full border-2 border-white object-cover"
                />
              ) : (
                <span
                  className="relative flex size-[54px] shrink-0 items-center justify-center rounded-full text-[16px] font-bold"
                  style={{ backgroundColor: band.action, color: band.actionInk }}
                >
                  {initialsOf(site.site_title)}
                </span>
              ))}
          </span>
        );
      })}
    </span>
  );
}

/**
 * One site on `/sites`, shaped like the Projekte `TileCard`: one tab stop for the whole card
 * (opens the editor), the "…" menu stays its own control.
 */
export function SiteTile({
  site,
  href,
  publicOrigin,
  locale,
  projectName = null,
}: {
  site: SiteSummary;
  href: string;
  publicOrigin: string | null;
  locale: SupportedLocale;
  /** Owning project of a project site, shown inside the card. */
  projectName?: string | null;
}) {
  const navigate = useNavigate();
  const toast = useToast();
  const status = statusOf(site);
  const edited = editedLabel(site.updated_at);
  const liveUrl =
    status === 'published' && publicOrigin ? `${publicOrigin}/${site.subdomain}` : null;

  const activate = (e: MouseEvent<HTMLElement>) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    void navigate(href, { state: FROM_OVERVIEW_STATE });
  };

  const copyLink = (url: string) => {
    navigator.clipboard.writeText(url).then(
      () => toast.success('Link kopiert'),
      () => toast.error('Link konnte nicht kopiert werden')
    );
  };

  return (
    <InteractiveCard
      href={href}
      label={`${site.site_title} bearbeiten`}
      onActivate={activate}
      className={cn(
        'flex flex-col gap-3 rounded-2xl bg-[#DCEAF2] p-2.5 pb-4 dark:bg-[#142430]',
        'transition-shadow duration-150 hover:shadow-[0_4px_12px_rgba(0,0,0,0.08)]',
        'dark:hover:shadow-[0_4px_12px_rgba(0,0,0,0.30)]'
      )}
    >
      <SiteThumbnail site={site} locale={locale} muted={status !== 'published'} />
      <span
        className={cn(
          'absolute left-4 top-4 rounded-full px-2 py-0.5 text-[12px] font-semibold shadow-sm',
          STATUS[status].className
        )}
      >
        {STATUS[status].label}
      </span>
      {liveUrl && (
        // Position after `interactiveCardControl`: its `relative` would otherwise win the merge
        // and drop the menu into the flow below the thumbnail.
        <CardActionsMenu
          className={cn(
            interactiveCardControl,
            'absolute right-4 top-4 rounded-full bg-white/90 shadow-sm [&_button]:text-grey-700'
          )}
        >
          <DropdownMenuItem onSelect={() => window.open(liveUrl, '_blank', 'noopener')}>
            <FiExternalLink aria-hidden />
            Live ansehen
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => copyLink(liveUrl)}>
            <FiCopy aria-hidden />
            Link kopieren
          </DropdownMenuItem>
        </CardActionsMenu>
      )}
      <span className="flex min-w-0 flex-col gap-0.5 px-1.5">
        <span className="block text-[15px] font-bold leading-tight text-[#123F57] line-clamp-2 sm:text-[16px] dark:text-[#A8D2E8]">
          {site.site_title}
        </span>
        <span className="block truncate text-[13px] text-[#3C6479] dark:text-[#8FB6CB]">
          {formatAddress(publicOrigin, site.subdomain)}
        </span>
        {edited && (
          <span className="mt-1 block text-[12px] text-[#3C6479] dark:text-[#8FB6CB]">
            {edited}
          </span>
        )}
        {projectName && (
          <span className="mt-1 block truncate text-[12px] text-[#3C6479] dark:text-[#8FB6CB]">
            Projekt: {projectName}
          </span>
        )}
      </span>
    </InteractiveCard>
  );
}
