import {
  type FriendId,
  type FriendSettingsBody,
  type FriendSettingsResponse,
} from '@gruenerator/contracts';
import { getFriend } from '@gruenerator/shared/agents';
import { cn, Popover, PopoverContent, PopoverTrigger, Switch } from '@gruenerator/ui';
import { CircleQuestionMark } from 'lucide-react';
import { useId } from 'react';

import { FriendSettingsColumns } from './FriendSettingsColumns';
import { CARD_FOOT, CARD_TITLE, FRIEND_CARD, MAIN_BUTTON, TEXT_BUTTON } from './friendStyles';
import { useOpenFriendChat } from './useOpenFriendChat';

import { DASH_FOCUS } from '@/components/dashboard/dashboardStyles';
import { useSettingsDialogStore } from '@/features/settings/settingsDialogStore';

const INVITE: Record<FriendId, string> = {
  assistenz:
    'Gerade schreibt dir Groala nur, wenn du fragst. Schalte die Nachrichten ein, dann bekommst du morgens dein Tagesbriefing: was bei dir ansteht und was in den Medien läuft.',
  social:
    'Gerade schreibt dir Soli nur, wenn du fragst. Schalte die Nachrichten ein, dann meldet sich Soli, sobald es einen Anlass zum Posten gibt.',
};

/** Was der Schalter bewirkt, hinter dem Fragezeichen neben dem Titel. */
const HELP: Record<FriendId, string> = {
  assistenz:
    'Ist der Schalter an, schreibt dir Groala von sich aus ein Tagesbriefing in euren Chat: was bei dir ansteht und was in den Medien läuft. Ist er aus, antwortet Groala nur, wenn du schreibst.',
  social:
    'Ist der Schalter an, schreibt dir Soli von sich aus in euren Chat, sobald es einen Anlass zum Posten gibt. Ist er aus, antwortet Soli nur, wenn du schreibst.',
};

/** Der Schalter für die Nachrichten eines Friends und, aufgeklappt, seine Einstellungen. */
export function FriendMessagesCard({
  friendId,
  settings,
  hasChat,
  set,
  adjusting,
  onAdjust,
  className,
}: {
  friendId: FriendId;
  settings: FriendSettingsResponse;
  /** Die Person hat den Chat mit diesem Friend schon einmal geöffnet. */
  hasChat: boolean;
  set: (patch: FriendSettingsBody) => void;
  adjusting: boolean;
  onAdjust: (open: boolean) => void;
  className: string;
}) {
  const label = `Nachrichten von ${getFriend(friendId).title}`;
  const bodyId = useId();
  const openSettings = useSettingsDialogStore((s) => s.openSettings);
  const { open: openChat, isPending } = useOpenFriendChat();
  // Groalas Chat legt der Server an, Soli schreibt nur in einen schon geöffneten.
  const needsChat = settings.proactive && friendId === 'social' && !hasChat;
  const paused = settings.pausedReason === 'failures';

  return (
    <section
      aria-label={label}
      style={{ gridArea: 'messages' }}
      className={cn(
        FRIEND_CARD,
        settings.proactive && !needsChat && !adjusting && 'py-3',
        className
      )}
    >
      <div className="flex min-h-11 items-center gap-3">
        <div className="flex min-w-0 flex-1 items-center gap-1">
          <h3 className={cn(CARD_TITLE, 'min-w-0')}>{label}</h3>
          <Popover>
            <PopoverTrigger
              aria-label={`Was sind ${label}?`}
              className={cn(
                'inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent p-0 text-muted-foreground hover:text-foreground',
                DASH_FOCUS
              )}
            >
              <CircleQuestionMark aria-hidden className="size-[18px]" />
            </PopoverTrigger>
            <PopoverContent align="start" className="w-72 text-sm leading-normal">
              {HELP[friendId]}
            </PopoverContent>
          </Popover>
        </div>
        <button
          type="button"
          aria-expanded={adjusting}
          aria-controls={adjusting ? bodyId : undefined}
          aria-label={adjusting ? `Fertig mit ${label}` : `${label} anpassen`}
          onClick={() => onAdjust(!adjusting)}
          className={TEXT_BUTTON}
        >
          {adjusting ? 'Fertig' : 'Anpassen'}
        </button>
        <Switch
          checked={settings.proactive}
          onCheckedChange={(proactive) => set({ proactive })}
          aria-label={label}
        />
      </div>

      {needsChat && (
        <>
          <p className="m-0 max-w-[62ch]">
            Öffne einmal euren Chat, sonst kann Soli dir nicht schreiben.
          </p>
          <div className={CARD_FOOT}>
            <button
              type="button"
              className={MAIN_BUTTON}
              disabled={isPending}
              onClick={() => openChat('social')}
            >
              Chat öffnen
            </button>
          </div>
        </>
      )}
      {settings.proactive ? null : paused ? (
        <p className="m-0 max-w-[62ch]">
          <strong>Pausiert.</strong> <span>Das Nachsehen ist mehrmals fehlgeschlagen.</span>
        </p>
      ) : (
        <p className="m-0 max-w-[62ch]">{INVITE[friendId]}</p>
      )}
      {paused && !settings.proactive && (
        <div className={CARD_FOOT}>
          <button type="button" className={MAIN_BUTTON} onClick={() => set({ proactive: true })}>
            Nachrichten wieder einschalten
          </button>
        </div>
      )}

      {adjusting && (
        <div
          id={bodyId}
          className="friend-unfold mt-1 border-0 border-t border-solid border-border pt-[18px]"
        >
          <FriendSettingsColumns settings={settings} set={set} />
          <button
            type="button"
            className={cn(TEXT_BUTTON, 'mt-1')}
            onClick={() => openSettings('friends')}
          >
            Alle Einstellungen
          </button>
        </div>
      )}
    </section>
  );
}
