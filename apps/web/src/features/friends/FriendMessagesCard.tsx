import {
  FRIEND_RUN_HOURS,
  type FriendId,
  type FriendSettingsBody,
  type FriendSettingsResponse,
} from '@gruenerator/contracts';
import { getFriend } from '@gruenerator/shared/agents';
import { friendWeekdaysLabel } from '@gruenerator/shared/hooks';
import { cn, Switch } from '@gruenerator/ui';
import { useId } from 'react';

import { FriendSettingsColumns } from './FriendSettingsColumns';
import { CARD_FOOT, CARD_TITLE, FRIEND_CARD, MAIN_BUTTON, TEXT_BUTTON } from './friendStyles';
import { useOpenFriendChat } from './useOpenFriendChat';

import { useSettingsDialogStore } from '@/features/settings/settingsDialogStore';

const INVITE: Record<FriendId, string> = {
  assistenz:
    'Gerade schreibt dir Groala nur, wenn du fragst. Schalte die Nachrichten ein, dann bekommst du morgens dein Tagesbriefing: was bei dir ansteht und was in den Medien läuft.',
  social:
    'Gerade schreibt dir Soli nur, wenn du fragst. Schalte die Nachrichten ein, dann meldet sich Soli, sobald es einen Anlass zum Posten gibt.',
};

function whenText(settings: FriendSettingsResponse): string {
  if (settings.friendId !== 'assistenz') {
    const hour = settings.runHour ?? FRIEND_RUN_HOURS.social.start;
    return `Du bekommst sie ab ${hour} Uhr im Chat, wenn es einen Anlass gibt.`;
  }
  const hour = settings.runHour ?? FRIEND_RUN_HOURS.assistenz.start;
  const where = settings.push ? 'im Chat und aufs Handy' : 'im Chat';
  return `Du bekommst sie ${friendWeekdaysLabel(settings.weekdays)} ab ${hour} Uhr ${where}.`;
}

/** Der Schalter für die Nachrichten eines Friends und, aufgeklappt, seine Einstellungen. */
export function FriendMessagesCard({
  friendId,
  settings,
  set,
  adjusting,
  onAdjust,
  className,
}: {
  friendId: FriendId;
  settings: FriendSettingsResponse;
  set: (patch: FriendSettingsBody) => void;
  adjusting: boolean;
  onAdjust: (open: boolean) => void;
  className: string;
}) {
  const label = `Nachrichten von ${getFriend(friendId).title}`;
  const bodyId = useId();
  const { open, isPending } = useOpenFriendChat();
  const openSettings = useSettingsDialogStore((s) => s.openSettings);
  const paused = settings.pausedReason === 'failures';

  return (
    <section
      aria-label={label}
      style={{ gridArea: 'messages' }}
      className={cn(FRIEND_CARD, className)}
    >
      <div className="flex min-h-11 items-center gap-3">
        <h3 className={cn(CARD_TITLE, 'min-w-0 flex-1')}>{label}</h3>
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

      {settings.proactive ? (
        <p className="m-0 max-w-[62ch]">{whenText(settings)}</p>
      ) : paused ? (
        <p className="m-0 max-w-[62ch]">
          <strong>Pausiert.</strong> <span>Das Nachsehen ist mehrmals fehlgeschlagen.</span>
        </p>
      ) : (
        <p className="m-0 max-w-[62ch]">{INVITE[friendId]}</p>
      )}
      {!settings.proactive && (
        <div className={CARD_FOOT}>
          {paused ? (
            <button type="button" className={MAIN_BUTTON} onClick={() => set({ proactive: true })}>
              Nachrichten wieder einschalten
            </button>
          ) : (
            <button
              type="button"
              className={MAIN_BUTTON}
              disabled={isPending}
              onClick={() => open(friendId)}
            >
              Chat öffnen
            </button>
          )}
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
