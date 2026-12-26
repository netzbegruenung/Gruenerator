import {
  PUSH_NOTIFICATION_GROUPS,
  type NotifChannelPreferences,
  type PushGroupId,
} from '@gruenerator/contracts';
import { getContractsClient } from '@gruenerator/shared/api';
import { useAuthStore } from '@gruenerator/shared/stores';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Linking, Platform } from 'react-native';

import { DEV_AUTH_BYPASS } from '../../services/devAuth';
import {
  disablePush,
  enablePush,
  isPushEnabled,
  sendTestPush,
} from '../../services/push/pushRegistration';
import { openUrl } from '../../services/share';

import { SettingsRow, SettingsSection } from './SettingsScreen';

type Preferences = Record<string, NotifChannelPreferences>;

/** A group is on when every type in it pushes. */
function groupOn(prefs: Preferences, types: readonly string[]): boolean {
  return types.every((t) => prefs[t]?.push === true && prefs[t]?.in_app === true);
}

const PUSH_PRIVACY_URL = 'https://gruenerator.eu/datenschutz#push-mitteilungen';

/**
 * Ausdrückliche Einwilligung vor dem Systemdialog (#6820).
 *
 * Zwei Gründe, beide aus der Datenschutzerklärung („Push-Mitteilungen der
 * GRÜNERATOR-App“), die diesen Text wörtlich tragen muss:
 * - Art. 9 Abs. 2 lit. a DSGVO: Apple bzw. Google sehen, dass das Gerät
 *   Mitteilungen der GRÜNERATOR-App bekommt (apns-topic, Firebase-Projekt).
 *   Das kann eine politische Haltung offenlegen (EuGH C-252/21, Rn. 68 ff.).
 * - nur iOS, Art. 49 Abs. 1 lit. a DSGVO: Apple Inc. ist nicht nach dem
 *   EU-US Data Privacy Framework zertifiziert, und der Apple-Entwicklervertrag
 *   bietet für APNs keine Standardvertragsklauseln (nur für iCloud). Die
 *   Einwilligung muss deshalb über die Risiken aufklären.
 *
 * Ein Alert statt Häkchen-Dialog: der Knopf „Zustimmen“ unter dem Text ist die
 * ausdrückliche Handlung, Abbrechen lässt alles aus. Nachweis (Art. 7 Abs. 1):
 * `push_devices.consented_at` (Serverzeit des ersten Anmeldens nach
 * „Zustimmen“, bei Tokenwechseln übernommen) und `consent_version`
 * (`PUSH_CONSENT_VERSION`). Wer diesen Text ändert, hebt die Version.
 */
function askPushConsent(): Promise<boolean> {
  const transfer =
    Platform.OS === 'ios'
      ? 'Zugestellt werden sie über den Apple Push Notification service von Apple Inc. in den USA. ' +
        'Apple ist nicht nach dem EU-US Data Privacy Framework zertifiziert und bietet für diesen ' +
        'Dienst keine Standardvertragsklauseln an. Dein Schutz in den USA ist deshalb nicht ' +
        'gleichwertig gesichert, etwa gegen Zugriffe von US-Behörden, und Du kannst Dich dort ' +
        'womöglich nicht wirksam dagegen wehren.'
      : 'Zugestellt werden sie über Firebase Cloud Messaging von Google LLC in den USA ' +
        '(zertifiziert nach dem EU-US Data Privacy Framework).';
  const message =
    `${transfer}\n\nDen Inhalt verschlüsseln wir vorher. Sichtbar bleibt, dass und wann Dein ` +
    'Gerät eine Mitteilung der GRÜNERATOR-App bekommt. Weil das auf Deine politische Haltung ' +
    'schließen lassen kann, brauchen wir dafür Deine ausdrückliche Einwilligung. Widerrufen ' +
    'kannst Du sie jederzeit, indem Du Push wieder ausschaltest.';
  return new Promise((resolve) => {
    Alert.alert(
      'Push einschalten?',
      message,
      [
        {
          text: 'Datenschutz',
          onPress: () => {
            void openUrl(PUSH_PRIVACY_URL);
            resolve(false);
          },
        },
        { text: 'Abbrechen', style: 'cancel', onPress: () => resolve(false) },
        { text: 'Zustimmen', onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) }
    );
  });
}

/** Flip push on this device; explains every way switching on can fail. */
async function switchDevice(value: boolean): Promise<boolean> {
  if (!value) {
    await disablePush();
    return false;
  }
  if (!(await askPushConsent())) return false;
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

/** Instance admins only (the server checks too): does a push reach this device? */
function PushTestSection() {
  const [sending, setSending] = useState(false);

  const send = () => {
    setSending(true);
    void sendTestPush()
      .then((problem) => {
        if (problem) Alert.alert('Test-Push nicht gesendet', problem);
      })
      .catch(() => Alert.alert('Fehler', 'Der Server ist nicht erreichbar.'))
      .finally(() => setSending(false));
  };

  return (
    <SettingsSection title="Admin" note="Schickt eine Mitteilung nur an dieses Gerät.">
      <SettingsRow title="Test-Push senden" action="default" onPress={send} disabled={sending} />
    </SettingsSection>
  );
}

/**
 * App push for this device: one opt-in switch, then the groups from
 * `PUSH_NOTIFICATION_GROUPS`. The groups write the same per-type preferences
 * the web shows; push needs in-app on as well (the server only pushes what the
 * bell shows), so switching a group on switches both.
 */
export function PushSettingsSection() {
  const isAdmin = useAuthStore((s) => s.user?.is_admin === true) || DEV_AUTH_BYPASS;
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
      {enabled && isAdmin ? <PushTestSection /> : null}
    </>
  );
}
