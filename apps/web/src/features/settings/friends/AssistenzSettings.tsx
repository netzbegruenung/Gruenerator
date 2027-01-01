/**
 * Groalas Zeilen: das Tagesbriefing, wann und wie es kommt und was darin steht.
 * Ist es aus, bleiben nur Ton und Konnektor bedienbar, die auch im Chat gelten.
 */
import { type FriendSettingsBody, type FriendSettingsResponse } from '@gruenerator/contracts';
import { Switch } from '@gruenerator/ui';

import SettingsRow from '../components/SettingsRow';
import { useSettingsDialogStore } from '../settingsDialogStore';

import {
  CalendarRow,
  ConnectorSelect,
  FolderPicker,
  HourSelect,
  ToneControl,
  WeekdayPicker,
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
        <WeekdayPicker
          value={settings.weekdays}
          disabled={off}
          onChange={(weekdays) => set({ weekdays })}
        />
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
