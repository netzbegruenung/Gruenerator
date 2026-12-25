import {
  useApplyNotificationLevel,
  useNotificationPreferences,
} from '@gruenerator/shared/notifications';
import { NOTIFICATION_LEVEL_OPTIONS, getSettingsEntry } from '@gruenerator/shared/settings';
import { Alert } from 'react-native';

import { PushSettingsSection } from '../../components/settings/PushSettingsSection';
import {
  SettingsFootnote,
  SettingsRow,
  SettingsScreen,
  SettingsSection,
} from '../../components/settings/SettingsScreen';

/**
 * „Wie viel wir melden", die kontoweite Stufe hinter der Glocke und den
 * E-Mails (#6708). Einzelne Arten je Kanal stellt man am Rechner ein; wer das
 * getan hat, steht auf „Individuell", und eine Stufe hier überschreibt es.
 */
export default function BenachrichtigungenScreen() {
  const { data, isError } = useNotificationPreferences();
  const level = data?.level ?? null;
  const { mutate: setLevel } = useApplyNotificationLevel();

  return (
    <SettingsScreen title="Benachrichtigungen">
      {isError ? (
        <SettingsFootnote>Die Einstellung konnte nicht geladen werden.</SettingsFootnote>
      ) : (
        <SettingsSection
          title={getSettingsEntry('benachrichtigungen.stufe').title}
          note={
            level === 'custom'
              ? 'Du hast am Rechner einzelne Benachrichtigungen eingestellt. Eine Stufe hier ersetzt das.'
              : 'Gilt für die Glocke und E-Mails, auf allen Geräten. Einzelne Arten stellst du am Rechner ein.'
          }
        >
          {NOTIFICATION_LEVEL_OPTIONS.map((option) => (
            <SettingsRow
              key={option.value}
              title={option.label}
              subtitle={option.description}
              control={{ kind: 'radio', selected: level === option.value }}
              disabled={level === null}
              onPress={() => {
                if (option.value === level) return;
                setLevel(option.value, {
                  onError: () =>
                    Alert.alert('Fehler', 'Einstellung konnte nicht gespeichert werden.'),
                });
              }}
            />
          ))}
        </SettingsSection>
      )}
      <PushSettingsSection />
    </SettingsScreen>
  );
}
