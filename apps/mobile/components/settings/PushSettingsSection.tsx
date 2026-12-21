import {
  PUSH_NOTIFICATION_GROUPS,
  type NotifChannelPreferences,
  type PushGroupId,
} from '@gruenerator/contracts';
import { getContractsClient } from '@gruenerator/shared/api';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Linking } from 'react-native';

import { disablePush, enablePush, isPushEnabled } from '../../services/push/pushRegistration';

import { SettingsRow, SettingsSection } from './SettingsScreen';

type Preferences = Record<string, NotifChannelPreferences>;

/** A group is on when every type in it pushes. */
function groupOn(prefs: Preferences, types: readonly string[]): boolean {
  return types.every((t) => prefs[t]?.push === true && prefs[t]?.in_app === true);
}

/** Flip push on this device; explains every way switching on can fail. */
async function switchDevice(value: boolean): Promise<boolean> {
  if (!value) {
    await disablePush();
    return false;
  }
  const result = await enablePush();
  if (result === 'denied') {
    Alert.alert(
      'Mitteilungen sind aus',
      'Erlaube dem Grünerator Mitteilungen in den Systemeinstellungen.',
      [
        { text: 'Abbrechen', style: 'cancel' },
        { text: 'Einstellungen', onPress: () => void Linking.openSettings() },
      ]
    );
  } else if (result === 'unavailable') {
    Alert.alert('Nicht verfügbar', 'Push ist in dieser App-Version nicht verfügbar.');
  } else if (result === 'failed') {
    Alert.alert('Fehler', 'Push konnte nicht eingeschaltet werden.');
  }
  return result === 'enabled';
}

/**
 * App push for this device: one opt-in switch, then the groups from
 * `PUSH_NOTIFICATION_GROUPS`. The groups write the same per-type preferences
 * the web shows; push needs in-app on as well (the server only pushes what the
 * bell shows), so switching a group on switches both.
 */
export function PushSettingsSection() {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [prefs, setPrefs] = useState<Preferences | null>(null);

  useEffect(() => {
    void isPushEnabled().then(setEnabled);
    void getContractsClient()
      .notifications.getPreferences()
      .then((res) => {
        if (res.status === 200) setPrefs(res.body.preferences);
      })
      .catch(() => {});
  }, []);

  const toggleDevice = useCallback((value: boolean) => {
    setBusy(true);
    void switchDevice(value)
      .then(setEnabled)
      .catch(() => Alert.alert('Fehler', 'Push konnte nicht umgestellt werden.'))
      .finally(() => setBusy(false));
  }, []);

  const toggleGroup = useCallback(
    async (id: PushGroupId, value: boolean) => {
      const group = PUSH_NOTIFICATION_GROUPS.find((g) => g.id === id);
      if (!group || !prefs) return;
      const channels = value ? { push: true, in_app: true } : { push: false };
      const previous = prefs;
      const next = { ...prefs };
      for (const t of group.types) {
        const current = prefs[t] ?? { email: false, push: false, in_app: false };
        next[t] = { ...current, push: value, in_app: value || current.in_app };
      }
      setPrefs(next);
      const results = await Promise.all(
        group.types.map((category) =>
          getContractsClient()
            .notifications.updatePreferences({ body: { category, channels } })
            .then((res) => res.status === 200)
            .catch(() => false)
        )
      );
      if (results.some((ok) => !ok)) {
        setPrefs(previous);
        Alert.alert('Fehler', 'Einstellung konnte nicht gespeichert werden.');
      }
    },
    [prefs]
  );

  return (
    <>
      <SettingsSection
        title="Push"
        note="Push-Mitteilungen kommen verschlüsselt auf dieses Gerät. Apple bzw. Google sehen nur, dass eine Nachricht kommt – nicht, was drinsteht."
      >
        <SettingsRow
          icon="notifications-outline"
          title="Push auf diesem Gerät"
          control={{
            kind: 'switch',
            value: enabled === true,
            onChange: toggleDevice,
            disabled: enabled === null || busy,
          }}
        />
      </SettingsSection>
      {enabled && prefs ? (
        <SettingsSection title="Push-Mitteilungen für">
          {PUSH_NOTIFICATION_GROUPS.map((group) => (
            <SettingsRow
              key={group.id}
              title={group.label}
              control={{
                kind: 'switch',
                value: groupOn(prefs, group.types),
                onChange: (value) => void toggleGroup(group.id, value),
              }}
            />
          ))}
        </SettingsSection>
      ) : null}
    </>
  );
}
