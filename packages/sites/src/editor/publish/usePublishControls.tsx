import { siteFormLabel, type SiteLegalDraft, type SitePublishIssue } from '@gruenerator/contracts';
import { cn } from '@gruenerator/shared/utils';
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Popover,
  PopoverAnchor,
  PopoverContent,
} from '@gruenerator/ui';
import { type HocuspocusProvider } from '@hocuspocus/provider';
import { useRef, useState, type ReactNode } from 'react';
import { FiChevronDown } from 'react-icons/fi';

import { useDraft } from '../../draft/SiteDraftContext';
import { useDraftFormat } from '../../draft/useDraftFormat';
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

import { LegalPublishDialog, legalPrefill } from './LegalPublishDialog';
import { PublishIssues } from './PublishIssues';
import { publishState } from './publishState';
import { waitForSynced } from './waitForSynced';

export const PUBLISH_SYNC_TIMEOUT_MS = 5000;

const NOT_SAVED_MESSAGE =
  'Noch nicht alles gespeichert. Prüfe deine Verbindung und versuche es noch einmal.';

/** Something to do with the whole site, for the arrow of the publish button. */
export interface SiteAction {
  key: string;
  label: string;
  /** Gets the button that opened the menu, for a dialog that should hand focus back to it. */
  onSelect: (trigger: HTMLElement | null) => void;
}

interface PublishControlsProps {
  site: SiteData;
  provider: Pick<HocuspocusProvider, 'unsyncedChanges' | 'on' | 'off'>;
  /** What to do with the whole site besides publishing it (preview, sharing). */
  entries: SiteAction[];
  /**
   * The app's bar draws the publish button (`primary`): `button` is then only the invisible
   * anchor its issue list and Impressum dialog open from.
   */
  native?: boolean;
}

/**
 * Publishing for the top bar: `button` publishes on its word and opens, on its arrow, what else
 * is done with the site (preview, live page, sharing).
 */
export function usePublishControls({
  site,
  provider,
  entries,
  native = false,
}: PublishControlsProps): {
  button: ReactNode;
  /** The publish button as a native bar shows it. */
  primary: { label: string; disabled: boolean; run: () => void };
} {
  const locale = useSiteLocale();
  const toast = useToast();
  const { togglePublish, updateSite, publicOrigin } = useSite();
  const { user } = useAuth();
  const label = siteFormLabel(useDraftFormat());
  const { busy, guarded } = useSiteLifecycle(site.id, label);
  const focusPath = useEditorStore((s) => s.focusPath);
  const focusInSettings = useEditorStore((s) => s.focusInSettings);
  const draft = useDraft((d) => d);
  const { status, issues } = publishState({ draft, site, locale });

  const triggerRef = useRef<HTMLButtonElement>(null);
  const moreRef = useRef<HTMLButtonElement>(null);
  const publishErrorId = useRef<string | number | null>(null);
  const pickedIssue = useRef(false);
  const [serverIssues, setServerIssues] = useState<SitePublishIssue[] | null>(null);
  const [issuesOpen, setIssuesOpen] = useState(false);
  // Only the Impressum is missing: its fields instead of the issue list.
  const [legalOnly, setLegalOnly] = useState(false);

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
    toast.success(`${label} veröffentlicht`);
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
    const kind = parseFieldPath(path)?.kind;
    const panel = kind === 'page' ? 'page' : blockIdForPath(path, draft);
    // A form has its own fields, its blocks' and those of the site in the settings, not on the page.
    if (draft.format && (panel !== null || kind === 'site' || path.startsWith('sections.format'))) {
      focusInSettings(path);
    } else focusPath(panel ?? 'legal', path);
    setIssuesOpen(false);
  };

  const publishLabel =
    status === 'live'
      ? 'Veröffentlicht'
      : status === 'changed'
        ? 'Änderungen veröffentlichen'
        : 'Veröffentlichen';

  const upToDate = status === 'live';

  const button = (
    <Popover open={issuesOpen} onOpenChange={setIssuesOpen}>
      <PopoverAnchor asChild>
        {native ? (
          <span aria-hidden="true" className="block h-0 w-0" />
        ) : (
          <div className="flex items-center gap-px">
            <Button
              ref={triggerRef}
              size="sm"
              variant={upToDate ? 'ghost' : 'default'}
              onClick={() => void publish()}
              disabled={upToDate || busy}
              title={publishLabel}
              className={cn(
                TOUCH_TEXT,
                'max-canvas-mobile:px-2.5',
                upToDate
                  ? 'font-normal text-grey-600 disabled:opacity-100 dark:text-grey-400'
                  : 'rounded-r-none'
              )}
            >
              {upToDate ? 'Veröffentlicht' : 'Veröffentlichen'}
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  ref={moreRef}
                  size="sm"
                  variant={upToDate ? 'ghost' : 'default'}
                  aria-label="Weitere Aktionen"
                  title="Weitere Aktionen"
                  className={cn(
                    TOUCH_TEXT,
                    'w-9 px-0 has-[>svg]:px-0 max-canvas-mobile:w-11',
                    !upToDate && 'rounded-l-none'
                  )}
                >
                  <FiChevronDown aria-hidden="true" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-52">
                {entries.map((entry) => (
                  <DropdownMenuItem
                    key={entry.key}
                    onSelect={() => entry.onSelect(moreRef.current)}
                    className="max-canvas-mobile:min-h-12"
                  >
                    {entry.label}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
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

  return {
    button,
    primary: {
      label: publishLabel,
      disabled: status === 'live' || busy,
      run: () => void publish(),
    },
  };
}
