/**
 * Groalas Einstellungen in der App, dieselben Felder in derselben Reihenfolge
 * wie im Web. Ist das Tagesbriefing aus, bleiben nur Ton und Konnektor
 * bedienbar, die auch im Chat gelten.
 */
import { type FriendSettingsBody, type FriendSettingsResponse } from '@gruenerator/contracts';
import { friendStatus, friendWeekdaysLabel } from '@gruenerator/shared/hooks';
import * as WebBrowser from 'expo-web-browser';
import { type ComponentProps } from 'react';

import { WEB_ORIGIN } from '../../services/webOrigin';

import {
  CalendarRow,
  ConnectorRow,
  FolderRow,
  ToneSection,
  description,
  hourLabel,
  switchControl,
  title,
} from './friendSettingsRows';
import { type FriendSettingsPane } from './openSettings';
import { SettingsFootnote, SettingsRow, SettingsSection } from './SettingsScreen';

type AssistenzSettingsResponse = Extract<FriendSettingsResponse, { friendId: 'assistenz' }>;

/** Die Hinweise sagen, was drinsteht: sie werden ganz gezeigt. */
const HINT_LINES = 5;

const openConnectors = () => {
  void WebBrowser.openBrowserAsync(`${WEB_ORIGIN}/settings/konnektoren`).catch((err: unknown) =>
    console.warn('[FriendSettings] failed to open connectors', err)
  );
};

const row = (id: string) => `friends.assistenz.${id}`;

export function AssistenzSettings({
  settings,
  set,
  onOpenPane,
}: {
  settings: AssistenzSettingsResponse;
  set: (patch: FriendSettingsBody) => void;
  onOpenPane: (pane: FriendSettingsPane) => void;
}) {
  const off = !settings.proactive;
  // Fehlt in der Antwort auf ein Speichern, bevor je geladen wurde.
  const sources = settings.sources ?? null;

  const switchRow = (
    id: string,
    icon: ComponentProps<typeof SettingsRow>['icon'],
    value: boolean,
    onChange: (next: boolean) => void
  ) => (
    <SettingsRow
      icon={icon}
      title={title(row(id))}
      subtitle={description(row(id))}
      subtitleLines={HINT_LINES}
      control={switchControl(value, onChange, off)}
    />
  );

  return (
    <>
      <SettingsFootnote>{friendStatus(settings)}</SettingsFootnote>
      <SettingsSection
        note={
          settings.pausedReason === 'failures'
            ? 'Nach mehreren Fehlschlägen an einem Tag hat er sich selbst abgeschaltet.'
            : null
        }
      >
        <SettingsRow
          icon="sunny-outline"
          title={title(row('tagesbriefing'))}
          subtitle={description(row('tagesbriefing'))}
          subtitleLines={HINT_LINES}
          control={switchControl(settings.proactive, (proactive) => set({ proactive }))}
        />
        <SettingsRow
          icon="time-outline"
          title={title(row('uhrzeit'))}
          value={hourLabel('assistenz', settings.runHour)}
          subtitle={description(row('uhrzeit'))}
          subtitleLines={HINT_LINES}
          disabled={off}
          onPress={() => onOpenPane('uhrzeit')}
        />
        <SettingsRow
          icon="calendar-outline"
          title={title(row('wochentage'))}
          value={friendWeekdaysLabel(settings.weekdays)}
          disabled={off}
          onPress={() => onOpenPane('wochentage')}
        />
        {switchRow('push', 'notifications-outline', settings.push, (push) => set({ push }))}
        {switchRow('mail', 'mail-outline', settings.email, (email) => set({ email }))}
      </SettingsSection>

      <SettingsSection title="Deine Sachen">
        {switchRow('boards', 'albums-outline', settings.readBoards, (readBoards) =>
          set({ readBoards })
        )}
        {sources && (
          <CalendarRow
            id={row('kalender')}
            settings={settings}
            sources={sources}
            set={set}
            off={off}
            subtitleLines={HINT_LINES}
          />
        )}
        {sources && !sources.calendarConnected && (
          <SettingsRow
            icon="link-outline"
            title="Kalender verbinden"
            subtitle="Öffnet die Konnektoren im Browser"
            subtitleLines={HINT_LINES}
            control={{ kind: 'external' }}
            onPress={openConnectors}
          />
        )}
        {sources && (
          <FolderRow
            id={row('ordner')}
            settings={settings}
            sources={sources}
            off={off}
            onOpenPane={onOpenPane}
            subtitleLines={HINT_LINES}
          />
        )}
      </SettingsSection>

      <SettingsSection title="Außerdem im Briefing">
        {switchRow('lage', 'newspaper-outline', settings.lagebild, (lagebild) => set({ lagebild }))}
        {switchRow('parteinews', 'megaphone-outline', settings.partyNews, (partyNews) =>
          set({ partyNews })
        )}
        {switchRow('rueckblick', 'bulb-outline', settings.recap, (recap) => set({ recap }))}
      </SettingsSection>

      <ToneSection id={row('ton')} value={settings.tone} set={set} />

      {sources && (
        <SettingsSection note={description(row('konnektor'))}>
          <ConnectorRow
            id={row('konnektor')}
            settings={settings}
            sources={sources}
            onOpenPane={onOpenPane}
          />
        </SettingsSection>
      )}
    </>
  );
}
