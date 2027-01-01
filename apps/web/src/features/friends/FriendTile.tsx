import { type FriendId } from '@gruenerator/contracts';
import { getFriend } from '@gruenerator/shared/agents';
import { berlinDay } from '@gruenerator/shared/utils';
import { Badge, Button, cn, Switch } from '@gruenerator/ui';
import { useEffect, useState } from 'react';

import { FriendFigure } from './FriendFigure';
import { friendPose } from './friendPoses';
import { FriendTileSections } from './FriendTileSections';
import { FriendUnavailable, TileSkeleton } from './FriendTileStates';
import { type FriendGesture } from './useFriendMotion';
import { useOpenFriendChat } from './useOpenFriendChat';

import {
  DASH_ACCENT_TEXT,
  DASH_CARD,
  DASH_DISPLAY,
  DASH_FOCUS,
  DASH_HEADING,
  DASH_MUTED,
} from '@/components/dashboard/dashboardStyles';
import { useEditFriendSettings } from '@/features/settings/friends/useEditFriendSettings';
import { useSettingsDialogStore } from '@/features/settings/settingsDialogStore';

const CHEER_MS = 1_300;

const TEXT: Record<FriendId, { intro: string; toggle: string }> = {
  assistenz: {
    intro:
      'Groala liest die Nachrichten und behält im Blick, was bei dir ansteht. Morgens bekommst du daraus dein Tagesbriefing.',
    toggle: 'Tagesbriefing',
  },
  social: {
    intro:
      'Soli kennt die Posts der Grünen und weiß, was gerade läuft. Gibt es einen Anlass zum Posten, bekommst du eine Nachricht.',
    toggle: 'Meldet sich von selbst',
  },
};

const TEXT_BUTTON = cn(
  'min-h-11 shrink-0 cursor-pointer rounded-md border-0 bg-transparent px-1.5 text-base font-bold',
  DASH_ACCENT_TEXT,
  DASH_FOCUS
);

/** Ein Friend: die Figur auf der Oberkante, sein Schalter und, aufgeklappt, seine Einstellungen. */
export function FriendTile({
  friendId,
  open,
  onToggle,
  gesture,
}: {
  friendId: FriendId;
  open: boolean;
  onToggle: () => void;
  gesture: FriendGesture | null;
}) {
  const { title } = getFriend(friendId);
  const { intro, toggle } = TEXT[friendId];
  const { settings: query, set } = useEditFriendSettings(friendId);
  const { open: openChat, isPending } = useOpenFriendChat();
  const openSettings = useSettingsDialogStore((s) => s.openSettings);
  const [hover, setHover] = useState(false);
  const [cheering, setCheering] = useState(false);
  const [day] = useState(() => berlinDay(new Date()));

  useEffect(() => {
    if (!cheering) return;
    const timer = window.setTimeout(() => setCheering(false), CHEER_MS);
    return () => window.clearTimeout(timer);
  }, [cheering]);

  const settings = query.data;
  if (!settings) {
    return query.isError ? (
      <FriendUnavailable
        text={`${title} ist gerade nicht erreichbar.`}
        onRetry={() => void query.refetch()}
      />
    ) : (
      <TileSkeleton />
    );
  }

  return (
    <section
      aria-label={title}
      className={cn(
        'relative flex min-w-0 flex-col rounded-[20px] px-5 pt-3.5 pb-6 min-[761px]:px-6 min-[1101px]:px-8 min-[1101px]:pt-[18px]',
        DASH_CARD
      )}
    >
      {/* Nur für die Maus: Tastatur und Vorlesen nutzen den Knopf „Mehr". */}
      <div
        aria-hidden="true"
        className="friend-stand"
        data-friend={friendId}
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
        onClick={() => {
          setCheering(true);
          onToggle();
        }}
      >
        <FriendFigure
          friendId={friendId}
          pose={friendPose({
            friendId,
            off: !settings.proactive,
            cheering,
            gesture: gesture?.friendId === friendId ? gesture.pose : null,
            open,
            hover,
            day,
          })}
        />
      </div>

      <div className="flex min-h-11 items-center justify-between gap-4">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-1">
          <h2 className={cn('m-0 text-[22px] font-bold leading-tight', DASH_DISPLAY, DASH_HEADING)}>
            {title}
          </h2>
          <Badge variant="outline">Testphase</Badge>
        </div>
        <button
          type="button"
          aria-expanded={open}
          aria-label={`${open ? 'Weniger' : 'Mehr'} Einstellungen für ${title}`}
          onClick={onToggle}
          className={TEXT_BUTTON}
        >
          {open ? 'Weniger' : 'Mehr'}
        </button>
        <Switch
          checked={settings.proactive}
          onCheckedChange={(proactive) => {
            if (proactive) setCheering(true);
            set({ proactive });
          }}
          aria-label={toggle}
        />
      </div>
      <p className={cn('m-0 mt-0.5 text-base leading-normal text-pretty', DASH_MUTED)}>{intro}</p>
      {settings.pausedReason === 'failures' && (
        <p className="m-0 mt-2 text-base leading-normal">
          <strong>Pausiert</strong>{' '}
          <span className={DASH_MUTED}>Das Nachsehen ist mehrmals fehlgeschlagen.</span>
        </p>
      )}

      {open && (
        <div className="friend-unfold flex flex-col gap-2.5 pt-2">
          <FriendTileSections settings={settings} set={set} />
          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1.5">
            <Button
              type="button"
              variant="brand-outline"
              size="brand-md"
              disabled={isPending}
              onClick={() => openChat(friendId)}
            >
              Chat öffnen
            </Button>
            <button type="button" className={TEXT_BUTTON} onClick={() => openSettings('friends')}>
              Alle Einstellungen
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
