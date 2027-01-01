/**
 * Die Einstellungen eines Grünerator Friends in der App, dieselben Felder wie
 * im Web (`GrueneratorFriendsSettings`). Laden, Speichern und woher ein leerer
 * Wert kommt, teilen beide über `useFriendSettings`.
 *
 * Uhrzeit, Projekt, Landesverband und Konnektor sind eigene Seiten (`pane`), die
 * nach der Wahl zurückführen; bei Ordnern und Wochentagen wählt man mehrere und
 * bleibt. Die Vorgaben für alle im Projekt bleiben am Rechner: sie gelten für
 * andere Personen, und die App zeigt sie nur an. Hier steht Solis Hauptseite,
 * Groalas in `AssistenzSettings`.
 */
import { requestFriendVisitNow } from '@gruenerator/chat';
import {
  FRIEND_CLOUD_FOLDERS_MAX,
  FRIEND_LANDESVERBAND_LABELS,
  FRIEND_RUN_HOURS,
  type FriendId,
  type FriendLandesverband,
  type FriendPlatform,
  type FriendSettingsBody,
  type SocialFriendSettingsResponse,
} from '@gruenerator/contracts';
import {
  FRIEND_WEEKDAYS,
  friendFallbacks,
  friendFolderKey,
  toggleFriendWeekday,
  useFriendSettings,
} from '@gruenerator/shared/hooks';
import { useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  StyleSheet,
  Text,
  TextInput as RNTextInput,
  View,
  useColorScheme,
} from 'react-native';

import { useTheme } from '../../hooks/useTheme';
import { colors, spacing, BODY_FONT } from '../../theme';
import { ChipGroup } from '../common/ChipGroup';

import { AssistenzSettings } from './AssistenzSettings';
import {
  CalendarRow,
  ConnectorRow,
  FolderRow,
  ToneSection,
  description,
  hourLabel,
  switchControl as switchOf,
  title,
} from './friendSettingsRows';
import { type FriendSettingsPane } from './openSettings';
import { SettingsFootnote, SettingsRow, SettingsSection } from './SettingsScreen';

const PLATFORMS: { value: FriendPlatform; label: string }[] = [
  { value: 'instagram', label: 'Instagram' },
  { value: 'facebook', label: 'Facebook' },
];

const hours = (friendId: FriendId) => {
  const { first, last } = FRIEND_RUN_HOURS[friendId];
  return Array.from({ length: last - first + 1 }, (_, i) => first + i);
};

const LANDESVERBAENDE = Object.keys(FRIEND_LANDESVERBAND_LABELS) as FriendLandesverband[];

export function FriendSettingsDetail({
  friendId,
  pane,
  onOpenPane,
  onPicked,
}: {
  friendId: FriendId;
  /** `undefined` is the main page; the others are its pickers. */
  pane?: FriendSettingsPane;
  onOpenPane: (pane: FriendSettingsPane) => void;
  /** A picker saved its choice: leave the picker. */
  onPicked: () => void;
}) {
  const { settings, save } = useFriendSettings(friendId, {
    onError: (message) => Alert.alert('Nicht gespeichert', message),
  });
  const data = settings.data;

  if (!data) {
    return settings.isError ? (
      <SettingsFootnote>Die Einstellungen konnten nicht geladen werden.</SettingsFootnote>
    ) : (
      <ActivityIndicator color={colors.primary[600]} />
    );
  }

  const set = (patch: FriendSettingsBody) => {
    // Erst nach dem Speichern: der Besuch kennt sonst die neue Einstellung nicht.
    if (friendId === 'assistenz' && (patch.proactive || patch.weekdays))
      void save.mutateAsync(patch).then(requestFriendVisitNow, () => {});
    else save.mutate(patch);
  };
  // A picker page saves and returns: the choice is the whole point of the page.
  const pick = (patch: FriendSettingsBody) => {
    set(patch);
    onPicked();
  };

  if (pane === 'uhrzeit') {
    return (
      <SettingsSection
        note={data.friendId === 'assistenz' ? description('friends.assistenz.uhrzeit') : null}
      >
        {[null, ...hours(friendId)].map((hour) => (
          <SettingsRow
            key={hour ?? 'default'}
            title={hourLabel(friendId, hour)}
            control={{ kind: 'radio', selected: data.runHour === hour }}
            onPress={() => pick({ runHour: hour })}
          />
        ))}
      </SettingsSection>
    );
  }

  if (pane === 'ordner') {
    const options = data.sources?.cloudFolders ?? [];
    const chosen = new Set(data.cloudFolders.map(friendFolderKey));
    return (
      <SettingsSection note={description(`friends.${friendId}.ordner`)}>
        {options.length === 0 && <SettingsRow title="Kein Ordner verbunden" disabled />}
        {options.map(({ connectionId, path, label }) => {
          const key = friendFolderKey({ connectionId, path });
          const checked = chosen.has(key);
          return (
            <SettingsRow
              key={key}
              title={label}
              control={{
                kind: 'switch',
                value: checked,
                disabled: !checked && chosen.size >= FRIEND_CLOUD_FOLDERS_MAX,
                onChange: (next) =>
                  set({
                    cloudFolders: next
                      ? [...data.cloudFolders, { connectionId, path }]
                      : data.cloudFolders.filter((f) => friendFolderKey(f) !== key),
                  }),
              }}
            />
          );
        })}
      </SettingsSection>
    );
  }

  if (pane === 'konnektor') {
    const options = data.sources?.connectors ?? [];
    return (
      <SettingsSection note={description(`friends.${friendId}.konnektor`)}>
        <SettingsRow
          title={options.length === 0 ? 'Kein Konnektor verbunden' : 'Keiner'}
          control={{ kind: 'radio', selected: data.connectorId === null }}
          onPress={() => pick({ connectorId: null })}
        />
        {options.map((option) => (
          <SettingsRow
            key={option.id}
            title={option.name}
            control={{ kind: 'radio', selected: data.connectorId === option.id }}
            onPress={() => pick({ connectorId: option.id })}
          />
        ))}
      </SettingsSection>
    );
  }

  if (data.friendId === 'assistenz') {
    if (pane === 'wochentage') {
      return (
        <SettingsSection
          note={`${description('friends.assistenz.wochentage')}. Mindestens ein Tag bleibt gewählt.`}
        >
          {FRIEND_WEEKDAYS.map(({ day, name }) => {
            const next = toggleFriendWeekday(data.weekdays, day);
            return (
              <SettingsRow
                key={day}
                title={name}
                control={switchOf(
                  data.weekdays.includes(day),
                  () => {
                    if (next) set({ weekdays: next });
                  },
                  next === null
                )}
              />
            );
          })}
        </SettingsSection>
      );
    }
    return <AssistenzSettings settings={data} set={set} onOpenPane={onOpenPane} />;
  }

  if (pane === 'projekt') {
    const options = data.projectOptions ?? [];
    const current = data.project?.id ?? null;
    return (
      <SettingsSection note={description('friends.social.projekt')}>
        <SettingsRow
          title={options.length === 0 ? 'Du bist in keinem Projekt' : 'Kein Projekt'}
          control={{ kind: 'radio', selected: current === null }}
          onPress={() => pick({ projectId: null })}
        />
        {options.map((option) => (
          <SettingsRow
            key={option.id}
            title={option.name}
            control={{ kind: 'radio', selected: current === option.id }}
            onPress={() => pick({ projectId: option.id })}
          />
        ))}
      </SettingsSection>
    );
  }

  if (pane === 'landesverband') {
    const fallback = friendFallbacks(data);
    const source =
      fallback.landesverbandFrom === 'project' ? 'Aus dem Projekt' : 'Aus deinen Rollen';
    return (
      <SettingsSection>
        <SettingsRow
          title={`${source}: ${fallback.landesverband ? FRIEND_LANDESVERBAND_LABELS[fallback.landesverband] : 'keiner'}`}
          control={{ kind: 'radio', selected: data.landesverband === null }}
          onPress={() => pick({ landesverband: null })}
        />
        {LANDESVERBAENDE.map((code) => (
          <SettingsRow
            key={code}
            title={FRIEND_LANDESVERBAND_LABELS[code]}
            control={{ kind: 'radio', selected: data.landesverband === code }}
            onPress={() => pick({ landesverband: code })}
          />
        ))}
      </SettingsSection>
    );
  }

  return <FriendSettingsMain settings={data} set={set} onOpenPane={onOpenPane} />;
}

function FriendSettingsMain({
  settings,
  set,
  onOpenPane,
}: {
  settings: SocialFriendSettingsResponse;
  set: (patch: FriendSettingsBody) => void;
  onOpenPane: (pane: FriendSettingsPane) => void;
}) {
  const off = !settings.proactive;
  const fallback = friendFallbacks(settings);
  const project = settings.project ?? null;
  const projectOptions = settings.projectOptions ?? [];
  const suggestions = settings.suggestions?.postsFor ?? [];
  const lv = settings.landesverband ?? fallback.landesverband;
  // Fehlt bei einem älteren Server.
  const sources = settings.sources ?? null;

  const emptyNotes = [
    !settings.postsFor && fallback.postsFor
      ? `Leer: „${fallback.postsFor}“ ${fallback.postsForFrom === 'project' ? 'aus dem Projekt' : 'aus deinen Rollen'}`
      : null,
    !settings.account && fallback.account ? `Leer: „${fallback.account}“ aus dem Projekt` : null,
  ].filter((note): note is string => note !== null);

  return (
    <>
      <SettingsFootnote>{description('friends.lernen') ?? ''}</SettingsFootnote>
      <SettingsSection
        title="Von selbst"
        note={
          settings.pausedReason === 'failures'
            ? 'Nach mehreren Fehlschlägen an einem Tag hat er sich selbst abgeschaltet.'
            : null
        }
      >
        <SettingsRow
          icon="notifications-outline"
          title={title('friends.social.proaktiv')}
          subtitle={description('friends.social.proaktiv')}
          control={switchOf(settings.proactive, (proactive) => set({ proactive }))}
        />
        <SettingsRow
          icon="time-outline"
          title={title('friends.social.uhrzeit')}
          value={hourLabel('social', settings.runHour)}
          disabled={off}
          onPress={() => onOpenPane('uhrzeit')}
        />
        <SettingsRow
          icon="image-outline"
          title={title('friends.social.sharepic')}
          subtitle={description('friends.social.sharepic')}
          control={switchOf(settings.sharepic, (sharepic) => set({ sharepic }), off)}
        />
        <SettingsRow
          icon="mail-outline"
          title={title('friends.social.mail')}
          subtitle={description('friends.social.mail')}
          control={switchOf(settings.email, (email) => set({ email }), off)}
        />
      </SettingsSection>

      <SettingsSection
        title="Für wen"
        note={
          project?.canEditDefaults
            ? `Was für alle in „${project.name}“ gilt, legst du am Rechner fest.`
            : null
        }
      >
        <SettingsRow
          icon="folder-outline"
          title={title('friends.social.projekt')}
          value={
            project?.name ??
            (projectOptions.length === 0 ? 'Du bist in keinem Projekt' : 'Kein Projekt')
          }
          disabled={projectOptions.length === 0 && !project}
          onPress={() => onOpenPane('projekt')}
        />
        <SettingsRow
          icon="map-outline"
          title={title('friends.social.landesverband')}
          value={
            settings.landesverband
              ? FRIEND_LANDESVERBAND_LABELS[settings.landesverband]
              : `${lv ? FRIEND_LANDESVERBAND_LABELS[lv] : 'Keiner'} · ${fallback.landesverbandFrom === 'project' ? 'aus dem Projekt' : 'aus deinen Rollen'}`
          }
          onPress={() => onOpenPane('landesverband')}
        />
      </SettingsSection>

      <View testID="friend-text-settings" style={styles.field}>
        <SettingsSection bare>
          <TextFields>
            <TextSetting
              key={`postsFor-${settings.postsFor ?? ''}`}
              label={title('friends.social.postet_fuer')}
              value={settings.postsFor}
              placeholder={fallback.postsFor ?? 'z. B. Ortsverband Alfter'}
              maxLength={120}
              onSave={(postsFor) => set({ postsFor })}
            />
            <TextSetting
              key={`account-${settings.account ?? ''}`}
              label={title('friends.social.account')}
              value={settings.account}
              placeholder={fallback.account ?? '@gruene_hennef'}
              maxLength={60}
              onSave={(account) => set({ account })}
              last
            />
          </TextFields>
        </SettingsSection>
        {suggestions.length > 0 && (
          <ChipGroup
            options={suggestions.map((option) => ({ id: option, label: option }))}
            selected={settings.postsFor ?? ''}
            onSelect={(next) => set({ postsFor: String(next) })}
          />
        )}
        {emptyNotes.map((note) => (
          <SettingsFootnote key={note}>{note}</SettingsFootnote>
        ))}
      </View>

      <SettingsSection title="Posts">
        {PLATFORMS.map((p) => {
          const checked = settings.platforms.includes(p.value);
          // Mindestens eine Plattform: die letzte lässt sich nicht abwählen.
          const onlyOne = checked && settings.platforms.length === 1;
          return (
            <SettingsRow
              key={p.value}
              icon={p.value === 'instagram' ? 'logo-instagram' : 'logo-facebook'}
              title={p.label}
              subtitle={title('friends.social.plattformen')}
              control={switchOf(
                checked,
                (next) =>
                  set({
                    platforms: next
                      ? [...settings.platforms, p.value]
                      : settings.platforms.filter((v) => v !== p.value),
                  }),
                onlyOne
              )}
            />
          );
        })}
        <SettingsRow
          icon="calendar-outline"
          title={title('friends.social.jahrestage')}
          subtitle={description('friends.social.jahrestage')}
          control={switchOf(settings.anniversaries, (anniversaries) => set({ anniversaries }))}
        />
      </SettingsSection>

      {sources && (
        <SettingsSection title="Eigene Inhalte">
          <SettingsRow
            icon="albums-outline"
            title={title('friends.social.boards')}
            subtitle={description('friends.social.boards')}
            control={switchOf(settings.readBoards, (readBoards) => set({ readBoards }), off)}
          />
          <FolderRow
            id="friends.social.ordner"
            settings={settings}
            sources={sources}
            off={off}
            onOpenPane={onOpenPane}
          />
          <CalendarRow
            id="friends.social.kalender"
            settings={settings}
            sources={sources}
            set={set}
            off={off}
          />
          <ConnectorRow
            id="friends.social.konnektor"
            settings={settings}
            sources={sources}
            onOpenPane={onOpenPane}
          />
        </SettingsSection>
      )}

      <ToneSection id="friends.social.ton" value={settings.tone} set={set} />
    </>
  );
}

/** The two text fields as one card, in the settings' own surface. */
function TextFields({ children }: { children: ReactNode }) {
  const theme = useTheme();
  return <View style={[styles.textCard, { backgroundColor: theme.card }]}>{children}</View>;
}

/**
 * Ein Textfeld, das beim Verlassen speichert, nicht bei jedem Tastendruck. Ein
 * neuer gespeicherter Wert setzt den Entwurf über den `key` am Aufrufer zurück.
 */
function TextSetting({
  label,
  value,
  placeholder,
  maxLength,
  onSave,
  last = false,
}: {
  label: string;
  value: string | null;
  placeholder: string;
  maxLength: number;
  onSave: (next: string) => void;
  last?: boolean;
}) {
  const theme = useTheme();
  const separator = useColorScheme() === 'dark' ? colors.grey[700] : colors.neutral[700];
  const [draft, setDraft] = useState(value ?? '');
  const commit = () => {
    if (draft.trim() !== (value ?? '')) onSave(draft);
  };
  return (
    <View style={[styles.textRow, !last && { borderBottomColor: separator, borderBottomWidth: 1 }]}>
      <Text style={[styles.textLabel, { color: theme.text }]}>{label}</Text>
      <RNTextInput
        accessibilityLabel={label}
        style={[styles.textInput, { color: theme.text }]}
        placeholderTextColor={theme.textSecondary}
        value={draft}
        maxLength={maxLength}
        placeholder={placeholder}
        autoCorrect={false}
        returnKeyType="done"
        onChangeText={setDraft}
        onEndEditing={commit}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  field: {
    gap: spacing.xsmall,
  },
  textCard: {
    borderRadius: Platform.OS === 'ios' ? 26 : 16,
    borderCurve: 'continuous',
    overflow: 'hidden',
  },
  textRow: {
    paddingHorizontal: 18,
    paddingVertical: 12,
    gap: 4,
  },
  textLabel: {
    fontFamily: BODY_FONT,
    fontSize: 15,
    fontWeight: '500',
  },
  textInput: {
    fontFamily: BODY_FONT,
    fontSize: 17,
    padding: 0,
  },
});
