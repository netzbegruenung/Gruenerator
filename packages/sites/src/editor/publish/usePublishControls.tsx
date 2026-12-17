import { useIsCanvasMobile } from '@ggraphic/editor-chrome';
import { type SiteLegalDraft, type SitePublishIssue } from '@gruenerator/contracts';
import { cn } from '@gruenerator/shared/utils';
import { Button, Popover, PopoverAnchor, PopoverContent } from '@gruenerator/ui';
import { type HocuspocusProvider } from '@hocuspocus/provider';
import { useRef, useState, type ReactNode } from 'react';

import { useDraft } from '../../draft/SiteDraftContext';
import {
  enqueueLegalSave,
  forgetLegal,
  rememberedLegal,
  rememberLegal,
  settleLegalSave,
} from '../../hooks/legalSaveGate';
import { SitePublishError, useSite, useSiteLocale, type SiteData } from '../../hooks/useSite';
import { useSiteLifecycle } from '../../hooks/useSiteLifecycle';
import { useToast } from '../../hooks/useToast';
import { blockIdForPath, parseFieldPath } from '../../preview/fieldPaths';
import { useAuth } from '../../SitesContext';
import { useEditorStore } from '../../stores/editorStore';
import { SitesApiError } from '../../utils/errorHandler';
import { TOUCH_TEXT } from '../EditorTopBar';
import { SiteMenu, type SiteMenuEntry } from '../SiteMenu';

import { DeleteSiteDialog, UnpublishSiteDialog } from './DeleteSiteDialog';
import { LegalPublishDialog, legalPrefill } from './LegalPublishDialog';
import { PublishIssues } from './PublishIssues';
import { publishState, type PublishStatus } from './publishState';
import { waitForSynced } from './waitForSynced';

export const PUBLISH_SYNC_TIMEOUT_MS = 5000;

// Heads the site menu: the bar itself carries no status badge.
const STATUS_LABELS: Record<PublishStatus, string> = {
  unpublished: 'Nicht veröffentlicht',
  live: 'Live · aktuell',
  changed: 'Live · Entwurf hat Änderungen',
};

const NOT_SAVED_MESSAGE =
  'Noch nicht alles gespeichert. Prüfe deine Verbindung und versuche es noch einmal.';

interface PublishControlsProps {
  site: SiteData;
  provider: Pick<HocuspocusProvider, 'unsyncedChanges' | 'on' | 'off'>;
  /** Shows the published state in the canvas; offered once there is one. */
  onShowLive?: () => void;
  /** Heads the menu: what the phone bar leaves out (preview, sharing). */
  extraEntries?: SiteMenuEntry[];
  /** Phone only, see `SiteMenu`. */
  badge?: ReactNode;
  note?: ReactNode;
  /**
   * The app's bar draws the publish button (`primary`): `button` is then only the invisible
   * anchor its issue list and Impressum dialog open from.
   */
  native?: boolean;
}

/**
 * Publishing, split for the top bar: `menu` is the site name with everything about the site
 * (status, live page, unpublish, delete), `button` the one publish action. One state behind
 * both, so an unpublish cannot start while a publish is running.
 */
export function usePublishControls({
  site,
  provider,
  onShowLive,
  extraEntries = [],
  badge,
  note,
  native = false,
}: PublishControlsProps): {
  menu: ReactNode;
  /** Unpublish and delete confirmations, opened from the menu entries. */
  dialogs: ReactNode;
  button: ReactNode;
  /** The menu's entries, for a native "…" menu. */
  entries: SiteMenuEntry[];
  /** The publish button as a native bar shows it. */
  primary: { label: string; disabled: boolean; run: () => void };
} {
  const locale = useSiteLocale();
  const toast = useToast();
  const { togglePublish, updateSite, publicOrigin } = useSite();
  const { user } = useAuth();
  const { busy, guarded, unpublish, remove } = useSiteLifecycle(site.id);
  const focusPath = useEditorStore((s) => s.focusPath);
  const draft = useDraft((d) => d);
  const { status, issues } = publishState({ draft, site, locale });

  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLButtonElement>(null);
  const publishErrorId = useRef<string | number | null>(null);
  const pickedIssue = useRef(false);
  const [serverIssues, setServerIssues] = useState<SitePublishIssue[] | null>(null);
  const [issuesOpen, setIssuesOpen] = useState(false);
  // Only the Impressum is missing: its fields instead of the issue list.
  const [legalOnly, setLegalOnly] = useState(false);
  const [unpublishOpen, setUnpublishOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  const shownIssues = serverIssues ?? issues;
  const prefill = legalPrefill(rememberedLegal(site.id) ?? site.legal ?? {}, user);

  const failed = (error: unknown) => {
    if (error instanceof SitePublishError) {
      setServerIssues(error.issues);
      setLegalOnly(false);
      setIssuesOpen(true);
    } else if (error instanceof SitesApiError && error.status === 503) {
      publishErrorId.current = toast.error('Veröffentlichen gerade nicht möglich', error.message);
    } else {
      toast.error('Veröffentlichen fehlgeschlagen');
    }
  };

  /** The draft is checked: wait for it to be stored, then publish. */
  const send = async () => {
    try {
      await waitForSynced(provider, PUBLISH_SYNC_TIMEOUT_MS);
    } catch {
      toast.error(NOT_SAVED_MESSAGE);
      return;
    }
    await togglePublish({ id: site.id, publish: true });
    if (publishErrorId.current !== null) toast.remove(publishErrorId.current);
    publishErrorId.current = null;
    toast.success('Website veröffentlicht');
  };

  const publish = () =>
    guarded(async () => {
      setServerIssues(null);
      try {
        const legal = await settleLegalSave(site.id);
        if (!legal.ok) {
          toast.error('Impressum nicht gespeichert', NOT_SAVED_MESSAGE);
          return;
        }
        // A pending Impressum save makes the local issue list stale; the server decides then.
        if (!legal.pending && issues.length > 0) {
          setLegalOnly(
            issues.every((issue) => issue.path === 'legal' || issue.path.startsWith('legal.'))
          );
          setIssuesOpen(true);
          return;
        }
        await send();
      } catch (error) {
        failed(error);
      }
    });

  /** Saves the Impressum from the dialog (in line with the form's autosaves), then publishes. */
  const publishWithLegal = (legal: SiteLegalDraft) =>
    guarded(async () => {
      try {
        rememberLegal(site.id, legal);
        const saved = await enqueueLegalSave(site.id, async () => {
          try {
            await updateSite({ id: site.id, data: { legal } });
            forgetLegal(site.id, legal);
            return true;
          } catch {
            return false;
          }
        });
        if (!saved) {
          toast.error('Impressum nicht gespeichert', NOT_SAVED_MESSAGE);
          return;
        }
        setIssuesOpen(false);
        await send();
      } catch (error) {
        failed(error);
      }
    });

  const pickIssue = (path: string) => {
    pickedIssue.current = true;
    const panel = parseFieldPath(path)?.kind === 'page' ? 'page' : blockIdForPath(path, draft);
    focusPath(panel ?? 'legal', path);
    setIssuesOpen(false);
  };

  const liveUrl = site.is_published && publicOrigin ? `${publicOrigin}/${site.subdomain}` : null;

  const siteName = draft.site_title.trim() || 'Website';

  const entries: SiteMenuEntry[] = [
    ...extraEntries,
    ...(liveUrl
      ? [
          {
            key: 'live-open',
            label: 'Live-Seite öffnen',
            onSelect: () => window.open(liveUrl, '_blank', 'noopener'),
          },
        ]
      : []),
    ...(onShowLive && site.published_snapshot
      ? [{ key: 'live-show', label: 'Live-Stand ansehen', onSelect: onShowLive }]
      : []),
    ...(site.is_published
      ? [
          {
            key: 'unpublish',
            label: 'Veröffentlichung zurückziehen',
            onSelect: () => setUnpublishOpen(true),
            separated: true,
          },
        ]
      : []),
    {
      key: 'delete',
      label: 'Website löschen',
      onSelect: () => setDeleteOpen(true),
      destructive: true,
      separated: !site.is_published,
    },
  ];

  const isPhone = useIsCanvasMobile();
  const publishLabel =
    status === 'live'
      ? 'Veröffentlicht'
      : status === 'changed'
        ? 'Änderungen veröffentlichen'
        : 'Veröffentlichen';

  const button = (
    <Popover open={issuesOpen} onOpenChange={setIssuesOpen}>
      <PopoverAnchor asChild>
        {native ? (
          <span aria-hidden="true" className="block h-0 w-0" />
        ) : (
          <Button
            ref={triggerRef}
            size="sm"
            variant={status === 'live' ? 'ghost' : 'default'}
            onClick={() => void publish()}
            disabled={status === 'live' || busy}
            title={publishLabel}
            className={cn(
              TOUCH_TEXT,
              status === 'live' && 'font-normal text-grey-600 dark:text-grey-400'
            )}
          >
            {/* On a phone the long word took the room of the site name; the short one is also
                the button's name there, so what is seen is what a voice command says. */}
            {isPhone ? (status === 'live' ? 'Ist live' : 'Live') : publishLabel}
          </Button>
        )}
      </PopoverAnchor>
      <PopoverContent
        align="end"
        className={
          legalOnly && serverIssues === null ? 'w-[432px] max-w-[calc(100vw-24px)] p-6' : 'w-80'
        }
        aria-labelledby={legalOnly && serverIssues === null ? undefined : 'publish-issues-title'}
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          // After picking an issue the target field owns the focus, not the trigger.
          if (pickedIssue.current) pickedIssue.current = false;
          else if (!native) triggerRef.current?.focus();
        }}
      >
        {legalOnly && serverIssues === null ? (
          <LegalPublishDialog
            initial={prefill.legal}
            fromProfile={prefill.fromProfile}
            addressNote={
              site.last_published === null && publicOrigin
                ? `${publicOrigin.replace(/^https?:\/\//, '')}/${site.subdomain}`
                : null
            }
            busy={busy}
            onSubmit={(legal) => void publishWithLegal(legal)}
          />
        ) : (
          <PublishIssues issues={shownIssues} draft={draft} onPick={pickIssue} />
        )}
      </PopoverContent>
    </Popover>
  );

  const menu = (
    <SiteMenu
      title={siteName}
      status={{
        heading: STATUS_LABELS[status],
        detail: publicOrigin
          ? `${publicOrigin.replace(/^https?:\/\//, '')}/${site.subdomain}`
          : null,
      }}
      entries={entries}
      badge={badge}
      note={note}
      triggerRef={menuRef}
    />
  );

  const dialogs = (
    <>
      <UnpublishSiteDialog
        open={unpublishOpen}
        onOpenChange={setUnpublishOpen}
        onConfirm={() => void unpublish()}
        returnFocusRef={menuRef}
      />
      <DeleteSiteDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        onConfirm={() => void remove()}
        returnFocusRef={menuRef}
      />
    </>
  );

  return {
    menu,
    dialogs,
    button,
    entries,
    primary: {
      label: publishLabel,
      disabled: status === 'live' || busy,
      run: () => void publish(),
    },
  };
}
