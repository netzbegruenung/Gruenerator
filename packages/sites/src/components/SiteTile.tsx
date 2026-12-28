import {
  SITE_STATUS_LABEL,
  siteFormLabel,
  siteStatus,
  type SiteListItem,
  type SiteStatus,
  type SiteSummary,
  type SupportedLocale,
} from '@gruenerator/contracts';
import { cn } from '@gruenerator/shared/utils';
import { siteTileCover } from '@gruenerator/sites-design';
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
 * The image of the site's page head, cropped to the card (`siteTileCover` picks it; the app
 * draws the same), on a quiet ground in the site's palette that also stands alone without one.
 */
function SiteCover({ site, locale }: { site: SiteSummary; locale: SupportedLocale }) {
  const { photo, ground } = siteTileCover(site, locale);
  return (
    <span
      aria-hidden="true"
      className="relative block aspect-[16/9] overflow-hidden rounded-xl border border-black/5 shadow-[0_1px_2px_rgba(0,0,0,.06)]"
      style={{ backgroundColor: ground }}
    >
      {photo && (
        <img
          src={photo}
          alt=""
          loading="lazy"
          className="absolute inset-0 size-full object-cover object-[50%_30%]"
        />
      )}
    </span>
  );
}

/**
 * One site in the Workplace library, shaped like the Projekte `TileCard`: one tab stop for the whole card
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
  const label = siteFormLabel(site.preview?.format);
  const { unpublish, remove, rename, duplicate } = useSiteLifecycle(site.id, label);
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
        <SiteCover site={site} locale={locale} />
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
                    Offline nehmen
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem variant="destructive" onSelect={() => openDialog('delete')}>
                  <FiTrash2 aria-hidden />
                  {label} löschen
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
          {/* Under the name, not on the thumbnail: there it covered the page's own header. */}
          <span className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-[#3C6479] dark:text-[#8FB6CB]">
            <span className={cn('rounded-full px-2 py-0.5 font-semibold', STATUS_CLASS[status])}>
              {SITE_STATUS_LABEL[status]}
            </span>
            {edited}
          </span>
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
          label={label}
          currentTitle={site.site_title}
          onOpenChange={closeDialog}
          onRename={(title) => void rename(title)}
          returnFocusRef={menuTriggerRef}
        />
      )}
      {isAdmin && (
        <>
          <SiteShareDialog
            label={label}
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
            label={label}
            returnFocusRef={menuTriggerRef}
          />
          <DeleteSiteDialog
            open={dialog === 'delete'}
            onOpenChange={closeDialog}
            onConfirm={() => void remove()}
            label={label}
            returnFocusRef={menuTriggerRef}
          />
        </>
      )}
    </>
  );
}
