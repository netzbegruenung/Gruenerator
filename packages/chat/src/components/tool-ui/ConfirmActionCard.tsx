import { GROUPS_QUERY_KEY } from '@gruenerator/shared/groups';
import { FRIENDS_LIST_KEY } from '@gruenerator/shared/hooks';
import { useAnnouncement } from '@gruenerator/ui';
import { useQueryClient } from '@tanstack/react-query';
import {
  FileText,
  Pencil,
  LayoutGrid,
  LayoutTemplate,
  Share2,
  Users,
  UserPlus,
  Cloud,
  FolderInput,
  Eye,
  Repeat,
  Bot,
  Check,
  ClipboardList,
  X,
  ArrowRight,
  Loader2,
  Settings,
} from 'lucide-react';
import { memo, useCallback } from 'react';

import { useReadonlyMode } from '../../context/ReadonlyModeContext';
import { requestFriendVisitNow } from '../../hooks/useFriendVisit';
import { useArtifactLiveStore } from '../../stores/artifactLiveStore';
import {
  countOpenConfirmCards,
  useConfirmActionStore,
  useConfirmCard,
  type ConfirmOutcomeHandler,
} from '../../stores/confirmActionStore';

import { SiteFormChoiceCard } from './SiteFormChoiceCard';

import type { ConfirmActionData, ConfirmActionType } from '../../types/messageMetadata';

const ICON_MAP: Record<ConfirmActionType, typeof FileText> = {
  save_as_doc: FileText,
  modify_doc: Pencil,
  modify_board: LayoutGrid,
  share_doc: Share2,
  create_group: Users,
  join_group: UserPlus,
  add_cloud_connection: Cloud,
  attach_wolke_folder: FolderInput,
  set_notebook_visibility: Eye,
  share_notebook: Share2,
  set_group_visibility: Eye,
  add_project_text: FileText,
  create_recurring_task: Repeat,
  create_user_agent: Bot,
  share_user_agent: Share2,
  share_text_form: Share2,
  apply_canvas_deck_edit: LayoutGrid,
  create_antragsgruen_site: ClipboardList,
  create_antragsgruen_motion: ClipboardList,
  set_antragsgruen_agenda: ClipboardList,
  edit_doc_text: Pencil,
  wolke_reorganize: FolderInput,
  change_friend_settings: Settings,
  create_site_form: LayoutTemplate,
};

const GROUP_ACTION_TYPES: ReadonlySet<ConfirmActionType> = new Set([
  'create_group',
  'join_group',
  // Die Karte verlinkt danach das Projekt, nicht das Notebook.
  'share_notebook',
  'set_group_visibility',
  'add_project_text',
  'share_user_agent',
  'share_text_form',
]);
const NOTEBOOK_ACTION_TYPES: ReadonlySet<ConfirmActionType> = new Set([
  'attach_wolke_folder',
  'set_notebook_visibility',
]);

/**
 * Aktionen, die die eigene Mitgliedschaftsliste ändern — nur sie machen die
 * zwischengespeicherte Projektliste falsch. Etwas IN eine Gruppe zu teilen
 * (`share_notebook`, `share_user_agent`, …) ändert sie nicht, darum ist das
 * hier eine andere Menge als `GROUP_ACTION_TYPES` oben, das die Beschriftung
 * des Links steuert.
 */
const GROUP_LIST_CHANGING_TYPES: ReadonlySet<ConfirmActionType> = new Set([
  'create_group',
  'join_group',
]);

/** Was nach einer Entscheidung im Web zusätzlich passiert — für Einzelklick und „Alle bestätigen". */
function useOutcomeHandler(): ConfirmOutcomeHandler {
  const queryClient = useQueryClient();
  return useCallback(
    (action, outcome) => {
      if (outcome.status !== 'confirmed') return;
      // `confirmChatAction` POSTet an React Query vorbei, und `useUserGroups`
      // hält seine Antwort zwei Minuten für frisch. Ohne das hier zeigten
      // /projekte und die Sidebar das eben angelegte Projekt so lange nicht.
      if (GROUP_LIST_CHANGING_TYPES.has(action.type)) {
        void queryClient.invalidateQueries({ queryKey: GROUPS_QUERY_KEY });
      }
      // Wie auf der Einstellungsseite: ein eben eingeschalteter Friend schreibt gleich.
      if (action.type === 'change_friend_settings') {
        void queryClient.invalidateQueries({ queryKey: FRIENDS_LIST_KEY });
        requestFriendVisitNow();
      }
      if (outcome.appliedPassages?.length) {
        const docId = outcome.url?.match(/^\/document\/([^/?#]+)/)?.[1];
        if (docId) useArtifactLiveStore.getState().requestHighlight(docId, outcome.appliedPassages);
      }
    },
    [queryClient]
  );
}

/** /document/<id> is the API's canonical path; the web office route is /office/<id>. */
function webResultUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  return url.startsWith('/document/') ? `/office/${url.replace('/document/', '')}` : url;
}

/**
 * Alle Bestätigungskarten einer Antwort. Ab zwei offenen gibt es „Alle
 * bestätigen": das Modell schlägt oft mehrere gleichartige Aktionen auf einmal
 * vor (13 Board-Karten aus einem Protokoll).
 */
export const ConfirmActionList = memo(function ConfirmActionList({
  actions,
}: {
  actions: ConfirmActionData[];
}) {
  const onOutcome = useOutcomeHandler();
  const cards = useConfirmActionStore((s) => s.cards);
  const confirmAll = useConfirmActionStore((s) => s.confirmAll);
  const open = countOpenConfirmCards(cards, actions);
  const busy = actions.some((a) => cards[a.actionId]?.status === 'loading');
  const readonly = useReadonlyMode();

  return (
    <div>
      {open >= 2 && !readonly && (
        <div className="mt-3 flex items-center gap-2">
          <button
            type="button"
            onClick={() => void confirmAll(actions, onOutcome)}
            disabled={busy}
            className="px-3 py-1.5 text-sm rounded-full bg-primary-600 text-white hover:bg-primary-600/90 disabled:opacity-60 disabled:cursor-not-allowed transition-colors cursor-pointer inline-flex items-center gap-1.5"
          >
            {busy ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Check className="h-3.5 w-3.5" />
            )}
            Alle bestätigen ({open})
          </button>
        </div>
      )}
      {actions.map((action) => (
        <ConfirmActionCard key={action.actionId} action={action} onOutcome={onOutcome} />
      ))}
    </div>
  );
});

export const ConfirmActionCard = memo(function ConfirmActionCard({
  action,
  onOutcome,
}: {
  action: ConfirmActionData;
  onOutcome: ConfirmOutcomeHandler;
}) {
  const { status, url, error: errorMessage } = useConfirmCard(action);
  const decide = useConfirmActionStore((s) => s.decide);
  const reset = useConfirmActionStore((s) => s.reset);
  const resultUrl = status === 'confirmed' ? webResultUrl(url) : null;
  // Im geteilten Chat bestätigt nur, wer den Chat führt (confirmController antwortet sonst 403).
  const readonly = useReadonlyMode();

  const Icon = ICON_MAP[action.type] || FileText;

  // The design card is gone by then, so its own announcement cannot say it.
  useAnnouncement(action.type === 'create_site_form' && status === 'confirmed' ? 'Angelegt' : '');

  // Open or failed, the design card asks for a design; once decided it is a line like the others.
  if (
    action.type === 'create_site_form' &&
    (status === 'idle' || status === 'loading' || status === 'error')
  ) {
    return <SiteFormChoiceCard action={action} onOutcome={onOutcome} />;
  }

  function handleConfirm(confirmed: boolean) {
    void decide(action, confirmed, onOutcome);
  }

  if (status === 'confirmed') {
    return (
      <div className="my-2 text-sm">
        <div className="inline-flex items-center gap-1.5 rounded-full bg-primary/5 px-2.5 py-1">
          <Check className="h-3.5 w-3.5 text-primary" />
          <span className="font-medium text-foreground">{action.title}</span>
          {resultUrl && (
            <>
              <span className="text-foreground-muted">&middot;</span>
              <a
                href={resultUrl}
                {...(/^https?:\/\//.test(resultUrl)
                  ? { target: '_blank', rel: 'noopener noreferrer' }
                  : {})}
                className="inline-flex items-center gap-1 text-primary hover:text-primary/80 transition-colors"
              >
                {action.type === 'create_site_form'
                  ? 'Im Editor öffnen'
                  : action.type === 'change_friend_settings'
                    ? 'Einstellungen öffnen'
                    : action.type === 'modify_board'
                      ? 'Board öffnen'
                      : action.type === 'create_antragsgruen_site'
                        ? 'Seite öffnen'
                        : action.type === 'create_antragsgruen_motion'
                          ? 'Antrag öffnen'
                          : action.type === 'set_antragsgruen_agenda'
                            ? 'Tagesordnung öffnen'
                            : action.type === 'create_recurring_task'
                              ? 'Aufgaben öffnen'
                              : action.type === 'create_user_agent'
                                ? 'Grünerator-Agent öffnen'
                                : GROUP_ACTION_TYPES.has(action.type)
                                  ? 'Projekt öffnen'
                                  : NOTEBOOK_ACTION_TYPES.has(action.type)
                                    ? 'Notebook öffnen'
                                    : 'Dokument öffnen'}
                <ArrowRight className="h-3 w-3" />
              </a>
            </>
          )}
        </div>
      </div>
    );
  }

  if (status === 'rejected' || status === 'expired') {
    const label = status === 'rejected' ? 'Abgebrochen' : 'Aktion abgelaufen';
    return (
      <div className="my-2 text-sm">
        <div className="inline-flex items-center gap-1.5 rounded-full bg-grey-100 dark:bg-grey-800 px-2.5 py-1">
          <X className="h-3.5 w-3.5 text-foreground-muted" />
          <span className="text-foreground-muted">{label}</span>
        </div>
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div className="my-5 rounded-xl border border-red-300 dark:border-red-700 bg-red-50 dark:bg-red-950/30 px-4 py-3">
        <p className="text-sm text-red-700 dark:text-red-400 mb-2">{errorMessage}</p>
        <button
          onClick={() => reset(action.actionId)}
          className="px-3 py-1.5 text-sm rounded-full border border-primary/30 bg-background text-foreground hover:bg-primary/10 hover:border-primary/50 transition-colors cursor-pointer"
        >
          Erneut versuchen
        </button>
      </div>
    );
  }

  return (
    <div className="my-5 rounded-xl border border-primary/20 bg-primary/5 px-4 py-3">
      <div className="flex items-start gap-2 mb-2">
        <Icon className="h-4 w-4 text-primary mt-0.5 flex-shrink-0" />
        <div>
          <p className="text-sm font-medium text-foreground">{action.title}</p>
          {action.description && (
            <p className="text-xs text-foreground-muted mt-0.5">{action.description}</p>
          )}
        </div>
      </div>

      {action.metadata.length > 0 && (
        <div className="flex flex-wrap gap-x-4 gap-y-1 mb-3 ml-6 text-xs text-foreground-muted">
          {action.metadata.map((m) => (
            <span key={m.key}>
              {m.key}: <span className="text-foreground">{m.value}</span>
            </span>
          ))}
        </div>
      )}

      {readonly ? (
        <p className="ml-6 text-xs text-foreground-muted">Wartet auf Bestätigung</p>
      ) : (
        <div className="flex items-center gap-2 ml-6">
          <button
            onClick={() => handleConfirm(true)}
            disabled={status === 'loading'}
            className="px-3 py-1.5 text-sm rounded-full bg-primary-600 text-white hover:bg-primary-600/90 disabled:opacity-60 disabled:cursor-not-allowed transition-colors cursor-pointer inline-flex items-center gap-1.5"
          >
            {status === 'loading' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Check className="h-3.5 w-3.5" />
            )}
            {action.confirmLabel}
          </button>
          <button
            onClick={() => handleConfirm(false)}
            disabled={status === 'loading'}
            className="px-3 py-1.5 text-sm rounded-full border border-grey-300 dark:border-grey-600 bg-background text-foreground hover:bg-grey-100 dark:hover:bg-grey-800 disabled:opacity-60 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            {action.cancelLabel}
          </button>
        </div>
      )}
    </div>
  );
});
