import {
  SITE_STATUS_LABEL,
  siteStatus,
  type SiteListItem,
  type SiteStatus,
  type SiteSummary,
  type SupportedLocale,
} from '@gruenerator/contracts';
import { cn } from '@gruenerator/shared/utils';
import { siteTilePreview } from '@gruenerator/sites-design';
import {
  CardActionsMenu,
  DropdownMenuItem,
  DropdownMenuSeparator,
  InteractiveCard,
  interactiveCardControl,
} from '@gruenerator/ui';
import { useRef, useState, type MouseEvent } from 'react';
import {
  FiCopy,
  FiEdit2,
  FiExternalLink,
  FiEyeOff,
  FiLayers,
  FiTrash2,
  FiType,
  FiUserPlus,
} from 'react-icons/fi';
import { useNavigate } from 'react-router-dom';

import { DeleteSiteDialog, UnpublishSiteDialog } from '../editor/publish/DeleteSiteDialog';
import { SiteShareDialog } from '../editor/share/SiteShareDialog';
import { useSiteLifecycle } from '../hooks/useSiteLifecycle';
import { useToast } from '../hooks/useToast';
import { FROM_OVERVIEW_STATE } from '../SitesContext';
import { formatAddress } from '../utils/siteAddress';

import { RenameSiteDialog } from './RenameSiteDialog';

type TileDialog = 'rename' | 'share' | 'unpublish' | 'delete';

const STATUS_CLASS: Record<SiteStatus, string> = {
  published: 'bg-primary-100 text-primary-800 dark:bg-primary-900/60 dark:text-primary-200',
  draft: 'bg-grey-100 text-grey-700 dark:bg-grey-700 dark:text-grey-200',
  hidden: 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-200',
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

/**
 * The home page in miniature, header to footer (`siteTilePreview` decides what it shows; the app
 * draws the same). Drafts and hidden sites are desaturated.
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
  const { header, bands, heroText, tagline, portrait } = siteTilePreview(site, locale);
  return (
    <span
      aria-hidden="true"
      className={cn(
        'relative flex aspect-[16/9] flex-col overflow-hidden rounded-xl border border-black/5 shadow-[0_1px_2px_rgba(0,0,0,.06)]',
        muted && 'saturate-[.35]'
      )}
    >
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
      {bands.map((band) => {
        const backdrop = band.photo && (
          <>
            <img src={band.photo} alt="" className="absolute inset-0 size-full object-cover" />
            <span
              className="absolute inset-0 opacity-70"
              style={{ backgroundColor: band.colour }}
            />
          </>
        );
        if (!band.hero) {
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
                {heroText}
              </span>
              {tagline !== null ? (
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
            {portrait?.kind === 'photo' ? (
              <img
                src={portrait.url}
                alt=""
                className="relative size-[54px] shrink-0 rounded-full border-2 border-white object-cover"
              />
            ) : portrait?.kind === 'initials' ? (
              <span
                className="relative flex size-[54px] shrink-0 items-center justify-center rounded-full text-[16px] font-bold"
                style={{ backgroundColor: band.action, color: band.actionInk }}
              >
                {portrait.text}
              </span>
            ) : null}
          </span>
        );
      })}
    </span>
  );
}

/**
 * One site on `/sites`, shaped like the Projekte `TileCard`: one tab stop for the whole card
 * (opens the editor), the "…" menu stays its own control. The menu carries what needs no open
 * draft, by role; publishing stays in the editor, where its checks can point at the field.
 * Renaming writes the draft and the listed title; a copy starts as a new, unpublished site.
 */
export function SiteTile({
  site,
  href,
  publicOrigin,
  locale,
  projectName = null,
}: {
  site: SiteListItem;
  href: string;
  publicOrigin: string | null;
  locale: SupportedLocale;
  /** Owning project of a project site, shown inside the card. */
  projectName?: string | null;
}) {
  const navigate = useNavigate();
  const toast = useToast();
  const status = siteStatus(site);
  const edited = editedLabel(site.updated_at);
  const liveUrl =
    status === 'published' && publicOrigin ? `${publicOrigin}/${site.subdomain}` : null;
  const isAdmin = site.role === 'admin';
  const canEdit = site.role !== 'viewer';
  const { unpublish, remove, rename, duplicate } = useSiteLifecycle(site.id);
  const [dialog, setDialog] = useState<TileDialog | null>(null);
  // The "…" button, for a dialog to hand focus back to: the menu item that opened it is gone.
  const menuWrapRef = useRef<HTMLSpanElement>(null);
  const menuTriggerRef = useRef<HTMLElement | null>(null);
  const openDialog = (next: TileDialog) => {
    menuTriggerRef.current = menuWrapRef.current?.querySelector('button') ?? null;
    setDialog(next);
  };
  const closeDialog = (open: boolean) => {
    if (!open) setDialog(null);
  };

  const openEditor = () => void navigate(href, { state: FROM_OVERVIEW_STATE });

  const activate = (e: MouseEvent<HTMLElement>) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    openEditor();
  };

  const copyLink = (url: string) => {
    navigator.clipboard.writeText(url).then(
      () => toast.success('Link kopiert'),
      () => toast.error('Link konnte nicht kopiert werden')
    );
  };

  return (
    <>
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
            STATUS_CLASS[status]
          )}
        >
          {SITE_STATUS_LABEL[status]}
        </span>
        <span ref={menuWrapRef} className="contents">
          {/* Position after `interactiveCardControl`: its `relative` would otherwise win the merge
            and drop the menu into the flow below the thumbnail. */}
          <CardActionsMenu
            className={cn(
              interactiveCardControl,
              'absolute right-4 top-4 rounded-full bg-white/90 shadow-sm [&_button]:text-grey-700'
            )}
          >
            <DropdownMenuItem onSelect={openEditor}>
              <FiEdit2 aria-hidden />
              {canEdit ? 'Bearbeiten' : 'Öffnen'}
            </DropdownMenuItem>
            {canEdit && (
              <DropdownMenuItem onSelect={() => openDialog('rename')}>
                <FiType aria-hidden />
                Umbenennen
              </DropdownMenuItem>
            )}
            {isAdmin && (
              <DropdownMenuItem onSelect={() => void duplicate()}>
                <FiLayers aria-hidden />
                Duplizieren
              </DropdownMenuItem>
            )}
            {liveUrl && (
              <>
                <DropdownMenuItem onSelect={() => window.open(liveUrl, '_blank', 'noopener')}>
                  <FiExternalLink aria-hidden />
                  Live ansehen
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => copyLink(liveUrl)}>
                  <FiCopy aria-hidden />
                  Link kopieren
                </DropdownMenuItem>
              </>
            )}
            {isAdmin && (
              <>
                <DropdownMenuItem onSelect={() => openDialog('share')}>
                  <FiUserPlus aria-hidden />
                  Teilen
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                {site.is_published && (
                  <DropdownMenuItem onSelect={() => openDialog('unpublish')}>
                    <FiEyeOff aria-hidden />
                    Veröffentlichung zurückziehen
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem variant="destructive" onSelect={() => openDialog('delete')}>
                  <FiTrash2 aria-hidden />
                  Website löschen
                </DropdownMenuItem>
              </>
            )}
          </CardActionsMenu>
        </span>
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
      {/* Outside the card: a click in a dialog would bubble through the portal to the card's link. */}
      {dialog === 'rename' && (
        <RenameSiteDialog
          currentTitle={site.site_title}
          onOpenChange={closeDialog}
          onRename={(title) => void rename(title)}
          returnFocusRef={menuTriggerRef}
        />
      )}
      {isAdmin && (
        <>
          <SiteShareDialog
            site={site}
            isProjectSite={site.group !== null}
            open={dialog === 'share'}
            onOpenChange={closeDialog}
            returnFocusRef={menuTriggerRef}
          />
          <UnpublishSiteDialog
            open={dialog === 'unpublish'}
            onOpenChange={closeDialog}
            onConfirm={() => void unpublish()}
            returnFocusRef={menuTriggerRef}
          />
          <DeleteSiteDialog
            open={dialog === 'delete'}
            onOpenChange={closeDialog}
            onConfirm={() => void remove()}
            returnFocusRef={menuTriggerRef}
          />
        </>
      )}
    </>
  );
}
