/**
 * Groalas Zeilen: das Tagesbriefing, wann und wie es kommt und was darin steht.
 * Ist es aus, bleiben nur Ton und Konnektor bedienbar, die auch im Chat gelten.
 */
import { type FriendSettingsBody, type FriendSettingsResponse } from '@gruenerator/contracts';
import { FRIEND_WEEKDAYS, toggleFriendWeekday } from '@gruenerator/shared/hooks';
import { cn, pillActive, pillBase, pillInactive, Switch } from '@gruenerator/ui';

import SettingsRow from '../components/SettingsRow';
import { useSettingsDialogStore } from '../settingsDialogStore';

import {
  CalendarRow,
  ConnectorSelect,
  FolderPicker,
  HourSelect,
  ToneControl,
} from './friendControls';

type AssistenzSettingsResponse = Extract<FriendSettingsResponse, { friendId: 'assistenz' }>;

type SwitchKey = 'push' | 'email' | 'readBoards' | 'lagebild' | 'partyNews' | 'recap';

export default function AssistenzSettings({
  settings,
  set,
}: {
  settings: AssistenzSettingsResponse;
  set: (patch: FriendSettingsBody) => void;
}) {
  const openSettings = useSettingsDialogStore((s) => s.openSettings);
  const off = !settings.proactive;
  const switchRow = (id: string, key: SwitchKey, label: string) => (
    <SettingsRow id={`friends.assistenz.${id}`}>
      <Switch
        checked={settings[key]}
        disabled={off}
        onCheckedChange={(checked) => set({ [key]: checked })}
        aria-label={label}
      />
    </SettingsRow>
  );

  return (
    <>
      <SettingsRow id="friends.assistenz.tagesbriefing">
        <Switch
          checked={settings.proactive}
          onCheckedChange={(checked) => set({ proactive: checked })}
          aria-label="Tagesbriefing"
        />
      </SettingsRow>

      <SettingsRow id="friends.assistenz.uhrzeit">
        <HourSelect
          friendId="assistenz"
          label="Uhrzeit fürs Briefing"
          value={settings.runHour}
          disabled={off}
          onChange={(runHour) => set({ runHour })}
        />
      </SettingsRow>

      <SettingsRow id="friends.assistenz.wochentage">
        <div role="group" aria-label="Wochentage" className="flex flex-wrap gap-1.5">
          {FRIEND_WEEKDAYS.map(({ day, short, name }) => {
            const pressed = settings.weekdays.includes(day);
            const next = toggleFriendWeekday(settings.weekdays, day);
            return (
              <button
                key={day}
                type="button"
                aria-label={name}
                aria-pressed={pressed}
                // Mindestens ein Tag: der letzte lässt sich nicht abwählen.
                aria-disabled={next === null || undefined}
                disabled={off}
                onClick={() => {
                  if (next) set({ weekdays: next });
                }}
                className={cn(
                  pillBase,
                  'min-w-9 justify-center disabled:cursor-not-allowed disabled:opacity-50',
                  pressed ? pillActive : pillInactive
                )}
              >
                {short}
              </button>
            );
          })}
        </div>
      </SettingsRow>

      {switchRow('push', 'push', 'Push aufs Handy')}
      {switchRow('mail', 'email', 'Briefing auch per Mail')}
      {switchRow('boards', 'readBoards', 'Boards und Projekte lesen')}

      {settings.sources && (
        <>
          <CalendarRow
            id="friends.assistenz.kalender"
            settings={settings}
            set={set}
            off={off}
            ariaLabel="Kalender im Briefing"
            onConnect={() => openSettings('konnektoren')}
          />
          <SettingsRow id="friends.assistenz.ordner">
            <FolderPicker settings={settings} set={set} ariaLabel="Ordner fürs Briefing" />
          </SettingsRow>
        </>
      )}

      {switchRow('lage', 'lagebild', 'Lage des Tages')}
      {switchRow('parteinews', 'partyNews', 'Neues von den Grünen')}
      {switchRow('rueckblick', 'recap', 'Rückblick und Vorschläge')}

      <SettingsRow id="friends.assistenz.ton">
        <ToneControl
          value={settings.tone}
          label="Ton von Groala"
          onChange={(tone) => set({ tone })}
        />
      </SettingsRow>

      {settings.sources && (
        <SettingsRow id="friends.assistenz.konnektor">
          <ConnectorSelect settings={settings} set={set} label="Konnektor im Chat mit Groala" />
        </SettingsRow>
      )}
    </>
  );
}
