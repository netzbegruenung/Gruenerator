/** Die Zeilen, die die Einstellungs-Seiten der Friends in der App teilen. */
import {
  FRIEND_RUN_HOURS,
  type FriendId,
  type FriendSettingsBody,
  type FriendSettingsResponse,
  type FriendTone,
} from '@gruenerator/contracts';
import { getSettingsEntry } from '@gruenerator/shared/settings';

import { type FriendSettingsPane } from './openSettings';
import { SettingsRow, SettingsSection } from './SettingsScreen';

const TONES: { value: FriendTone; label: string }[] = [
  { value: 'locker', label: 'Locker' },
  { value: 'sachlich', label: 'Sachlich' },
  { value: 'knapp', label: 'Knapp' },
];

export const title = (id: string) => getSettingsEntry(id).title;
export const description = (id: string) => getSettingsEntry(id).description ?? null;

export const hourLabel = (friendId: FriendId, hour: number | null) =>
  hour === null ? `Ab ${FRIEND_RUN_HOURS[friendId].start} Uhr (Standard)` : `Ab ${hour} Uhr`;

export const switchControl = (
  value: boolean,
  onChange: (next: boolean) => void,
  disabled = false
) => ({ kind: 'switch', value, onChange, disabled }) as const;

interface SourceRowProps {
  settings: FriendSettingsResponse;
  sources: NonNullable<FriendSettingsResponse['sources']>;
}

export function FolderRow({
  id,
  settings,
  sources,
  off,
  onOpenPane,
  subtitleLines,
}: SourceRowProps & {
  id: string;
  off: boolean;
  onOpenPane: (pane: FriendSettingsPane) => void;
  subtitleLines?: number;
}) {
  return (
    <SettingsRow
      icon="cloud-outline"
      title={title(id)}
      // Nur Groala erklärt die Ordner schon auf der Hauptseite.
      subtitle={subtitleLines ? description(id) : null}
      subtitleLines={subtitleLines}
      value={
        settings.cloudFolders.length > 0
          ? `${settings.cloudFolders.length} ausgewählt`
          : sources.cloudFolders.length === 0
            ? 'Kein Ordner verbunden'
            : 'Keine'
      }
      disabled={off || sources.cloudFolders.length === 0}
      onPress={() => onOpenPane('ordner')}
    />
  );
}

export function CalendarRow({
  id,
  settings,
  sources,
  set,
  off,
  subtitleLines,
}: SourceRowProps & {
  id: string;
  set: (patch: FriendSettingsBody) => void;
  off: boolean;
  subtitleLines?: number;
}) {
  return (
    <SettingsRow
      icon="calendar-number-outline"
      title={title(id)}
      subtitle={sources.calendarConnected ? description(id) : 'Noch kein Kalender verbunden'}
      subtitleLines={subtitleLines}
      control={switchControl(
        settings.readCalendar,
        (readCalendar) => set({ readCalendar }),
        off || (!sources.calendarConnected && !settings.readCalendar)
      )}
    />
  );
}

export function ConnectorRow({
  id,
  settings,
  sources,
  onOpenPane,
}: SourceRowProps & { id: string; onOpenPane: (pane: FriendSettingsPane) => void }) {
  return (
    <SettingsRow
      icon="extension-puzzle-outline"
      title={title(id)}
      value={sources.connectors.find((c) => c.id === settings.connectorId)?.name ?? 'Keiner'}
      disabled={sources.connectors.length === 0 && !settings.connectorId}
      onPress={() => onOpenPane('konnektor')}
    />
  );
}

export function ToneSection({
  id,
  value,
  set,
}: {
  id: string;
  value: FriendTone;
  set: (patch: FriendSettingsBody) => void;
}) {
  return (
    <SettingsSection title={title(id)} note={description(id)}>
      {TONES.map((tone) => (
        <SettingsRow
          key={tone.value}
          title={tone.label}
          control={{ kind: 'radio', selected: value === tone.value }}
          onPress={() => set({ tone: tone.value })}
        />
      ))}
    </SettingsSection>
  );
}
