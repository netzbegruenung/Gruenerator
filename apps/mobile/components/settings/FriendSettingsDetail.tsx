/**
 * Die Einstellungen eines Grünerator Friends in der App, dieselben Felder wie
 * im Web (`GrueneratorFriendsSettings`). Laden, Speichern und woher ein leerer
 * Wert kommt, teilen beide über `useFriendSettings`.
 *
 * Uhrzeit, Projekt und Landesverband sind eigene Seiten des Sheets
 * (`friendHour` …), deren „Zurück“ hierher führt. Die Vorgaben für alle im
 * Projekt bleiben am Rechner: sie gelten für andere Personen, und die App
 * zeigt sie nur an.
 */
import {
  FRIEND_LANDESVERBAND_LABELS,
  FRIEND_RUN_HOURS,
  type FriendId,
  type FriendLandesverband,
  type FriendPlatform,
  type FriendSettingsBody,
  type FriendSettingsResponse,
  type FriendTone,
} from '@gruenerator/contracts';
import { friendFallbacks, useFriendSettings } from '@gruenerator/shared/hooks';
import { getSettingsEntry } from '@gruenerator/shared/settings';
import { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  StyleSheet,
  Switch,
  Text,
  TextInput as RNTextInput,
  View,
} from 'react-native';

import { useTheme } from '../../hooks/useTheme';
import { type SettingsDetail } from '../../stores/settingsSheetStore';
import { colors, spacing, BODY_FONT } from '../../theme';
import { ChipGroup } from '../common/ChipGroup';
import { ListGroup, ListRow } from '../common/ListRow';

import { SettingsNote } from './SettingsNote';

const TONES: { value: FriendTone; label: string }[] = [
  { value: 'locker', label: 'Locker' },
  { value: 'sachlich', label: 'Sachlich' },
  { value: 'knapp', label: 'Knapp' },
];

const PLATFORMS: { value: FriendPlatform; label: string }[] = [
  { value: 'instagram', label: 'Instagram' },
  { value: 'facebook', label: 'Facebook' },
];

const HOURS = Array.from(
  { length: FRIEND_RUN_HOURS.last - FRIEND_RUN_HOURS.first + 1 },
  (_, i) => FRIEND_RUN_HOURS.first + i
);

const LANDESVERBAENDE = Object.keys(FRIEND_LANDESVERBAND_LABELS) as FriendLandesverband[];

const title = (id: string) => getSettingsEntry(id).title;
const description = (id: string) => getSettingsEntry(id).description ?? null;

const hourLabel = (hour: number | null) =>
  hour === null ? `Ab ${FRIEND_RUN_HOURS.first} Uhr (Standard)` : `Ab ${hour} Uhr`;

export function FriendSettingsDetail({
  friendId,
  detail,
  setDetail,
}: {
  friendId: FriendId;
  detail: SettingsDetail;
  setDetail: (detail: SettingsDetail | null) => void;
}) {
  const { settings, save } = useFriendSettings(friendId, {
    onError: (message) => Alert.alert('Nicht gespeichert', message),
  });
  const data = settings.data;

  if (!data) {
    return settings.isError ? (
      <SettingsNote>Die Einstellungen konnten nicht geladen werden.</SettingsNote>
    ) : (
      <ActivityIndicator color={colors.primary[600]} />
    );
  }

  const set = (patch: FriendSettingsBody) => save.mutate(patch);
  // A picker page saves and returns: the choice is the whole point of the page.
  const pick = (patch: FriendSettingsBody) => {
    set(patch);
    setDetail('friendSettings');
  };

  if (detail === 'friendHour') {
    return (
      <ListGroup>
        {[null, ...HOURS].map((hour, i) => (
          <ListRow
            key={hour ?? 'default'}
            dense
            title={hourLabel(hour)}
            selected={data.runHour === hour}
            last={i === HOURS.length}
            onPress={() => pick({ runHour: hour })}
          />
        ))}
      </ListGroup>
    );
  }

  if (detail === 'friendProject') {
    const options = data.projectOptions ?? [];
    const current = data.project?.id ?? null;
    return (
      <>
        <SettingsNote>{description('friends.social.projekt')}</SettingsNote>
        <ListGroup>
          <ListRow
            dense
            title={options.length === 0 ? 'Du bist in keinem Projekt' : 'Kein Projekt'}
            selected={current === null}
            last={options.length === 0}
            onPress={() => pick({ projectId: null })}
          />
          {options.map((option, i) => (
            <ListRow
              key={option.id}
              dense
              title={option.name}
              selected={current === option.id}
              last={i === options.length - 1}
              onPress={() => pick({ projectId: option.id })}
            />
          ))}
        </ListGroup>
      </>
    );
  }

  if (detail === 'friendLandesverband') {
    const fallback = friendFallbacks(data);
    const source =
      fallback.landesverbandFrom === 'project' ? 'Aus dem Projekt' : 'Aus deinen Rollen';
    return (
      <ListGroup>
        <ListRow
          dense
          title={`${source}: ${fallback.landesverband ? FRIEND_LANDESVERBAND_LABELS[fallback.landesverband] : 'keiner'}`}
          selected={data.landesverband === null}
          onPress={() => pick({ landesverband: null })}
        />
        {LANDESVERBAENDE.map((code, i) => (
          <ListRow
            key={code}
            dense
            title={FRIEND_LANDESVERBAND_LABELS[code]}
            selected={data.landesverband === code}
            last={i === LANDESVERBAENDE.length - 1}
            onPress={() => pick({ landesverband: code })}
          />
        ))}
      </ListGroup>
    );
  }

  return <FriendSettingsMain settings={data} set={set} setDetail={setDetail} />;
}

function FriendSettingsMain({
  settings,
  set,
  setDetail,
}: {
  settings: FriendSettingsResponse;
  set: (patch: FriendSettingsBody) => void;
  setDetail: (detail: SettingsDetail) => void;
}) {
  const off = !settings.proactive;
  const fallback = friendFallbacks(settings);
  const project = settings.project ?? null;
  const projectOptions = settings.projectOptions ?? [];
  const suggestions = settings.suggestions?.postsFor ?? [];
  const lv = settings.landesverband ?? fallback.landesverband;

  const toggle = (
    label: string,
    value: boolean,
    onChange: (next: boolean) => void,
    disabled = false
  ) => (
    <Switch
      accessibilityLabel={label}
      value={value}
      disabled={disabled}
      onValueChange={onChange}
      trackColor={{ true: colors.primary[600], false: colors.grey[300] }}
    />
  );

  return (
    <>
      <SettingsNote>{description('friends.lernen')}</SettingsNote>
      <ListGroup>
        <ListRow
          icon="notifications-outline"
          title={title('friends.social.proaktiv')}
          value={description('friends.social.proaktiv')}
          valueLines={2}
          accessory={toggle(title('friends.social.proaktiv'), settings.proactive, (proactive) =>
            set({ proactive })
          )}
        />
        <ListRow
          icon="time-outline"
          title={title('friends.social.uhrzeit')}
          value={hourLabel(settings.runHour)}
          disabled={off}
          onPress={() => setDetail('friendHour')}
        />
        <ListRow
          icon="image-outline"
          title={title('friends.social.sharepic')}
          value={description('friends.social.sharepic')}
          valueLines={2}
          accessory={toggle(
            title('friends.social.sharepic'),
            settings.sharepic,
            (sharepic) => set({ sharepic }),
            off
          )}
        />
        <ListRow
          icon="mail-outline"
          title={title('friends.social.mail')}
          value={description('friends.social.mail')}
          valueLines={2}
          accessory={toggle(
            title('friends.social.mail'),
            settings.email,
            (email) => set({ email }),
            off
          )}
          last
        />
      </ListGroup>
      {settings.pausedReason === 'failures' && (
        <SettingsNote>
          Nach mehreren Fehlschlägen an einem Tag hat er sich selbst abgeschaltet.
        </SettingsNote>
      )}

      <ListGroup>
        <ListRow
          icon="folder-outline"
          title={title('friends.social.projekt')}
          value={
            project?.name ??
            (projectOptions.length === 0 ? 'Du bist in keinem Projekt' : 'Kein Projekt')
          }
          disabled={projectOptions.length === 0 && !project}
          onPress={() => setDetail('friendProject')}
          last
        />
      </ListGroup>
      {project?.canEditDefaults && (
        <SettingsNote>{`Was für alle in „${project.name}“ gilt, legst du am Rechner fest.`}</SettingsNote>
      )}

      <View testID="friend-text-settings" style={styles.field}>
        <ListGroup>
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
        </ListGroup>
        {suggestions.length > 0 && (
          <ChipGroup
            options={suggestions.map((option) => ({ id: option, label: option }))}
            selected={settings.postsFor ?? ''}
            onSelect={(next) => set({ postsFor: String(next) })}
          />
        )}
        <SettingsNote>
          {!settings.postsFor && fallback.postsFor
            ? `Leer: „${fallback.postsFor}“ ${fallback.postsForFrom === 'project' ? 'aus dem Projekt' : 'aus deinen Rollen'}`
            : null}
        </SettingsNote>
        <SettingsNote>
          {!settings.account && fallback.account
            ? `Leer: „${fallback.account}“ aus dem Projekt`
            : null}
        </SettingsNote>
      </View>

      <ListGroup>
        <ListRow
          icon="map-outline"
          title={title('friends.social.landesverband')}
          value={
            settings.landesverband
              ? FRIEND_LANDESVERBAND_LABELS[settings.landesverband]
              : `${lv ? FRIEND_LANDESVERBAND_LABELS[lv] : 'Keiner'} · ${fallback.landesverbandFrom === 'project' ? 'aus dem Projekt' : 'aus deinen Rollen'}`
          }
          onPress={() => setDetail('friendLandesverband')}
        />
        {PLATFORMS.map((p) => {
          const checked = settings.platforms.includes(p.value);
          // Mindestens eine Plattform: die letzte lässt sich nicht abwählen.
          const last = checked && settings.platforms.length === 1;
          return (
            <ListRow
              key={p.value}
              icon={p.value === 'instagram' ? 'logo-instagram' : 'logo-facebook'}
              title={p.label}
              value={title('friends.social.plattformen')}
              accessory={toggle(
                p.label,
                checked,
                (next) =>
                  set({
                    platforms: next
                      ? [...settings.platforms, p.value]
                      : settings.platforms.filter((v) => v !== p.value),
                  }),
                last
              )}
            />
          );
        })}
        <ListRow
          icon="calendar-outline"
          title={title('friends.social.jahrestage')}
          value={description('friends.social.jahrestage')}
          valueLines={2}
          accessory={toggle(
            title('friends.social.jahrestage'),
            settings.anniversaries,
            (anniversaries) => set({ anniversaries })
          )}
          last
        />
      </ListGroup>

      <SettingsNote>{`${title('friends.social.ton')}: ${description('friends.social.ton') ?? ''}`}</SettingsNote>
      <ListGroup>
        {TONES.map((tone, i) => (
          <ListRow
            key={tone.value}
            dense
            title={tone.label}
            selected={settings.tone === tone.value}
            last={i === TONES.length - 1}
            onPress={() => set({ tone: tone.value })}
          />
        ))}
      </ListGroup>
    </>
  );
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
  const [draft, setDraft] = useState(value ?? '');
  const commit = () => {
    if (draft.trim() !== (value ?? '')) onSave(draft);
  };
  return (
    <View
      style={[
        styles.textRow,
        !last && { borderBottomColor: theme.border, borderBottomWidth: StyleSheet.hairlineWidth },
      ]}
    >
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
  textRow: {
    paddingHorizontal: spacing.small,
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
