import { useAuth } from '@gruenerator/shared/hooks';
import { getSettingsEntry } from '@gruenerator/shared/settings';
import { useAuthStore } from '@gruenerator/shared/stores';
import { router } from 'expo-router';
import { Alert } from 'react-native';

import { LOCALE_OPTIONS, type Locale } from '../../components/settings/settingsLabels';
import {
  SettingsRow,
  SettingsScreen,
  SettingsSection,
} from '../../components/settings/SettingsScreen';

export default function RegionScreen() {
  const { user } = useAuth();
  const updateLocale = useAuthStore((s) => s.updateLocale);
  const locale = (user?.locale ?? 'de-DE') as Locale;

  return (
    <SettingsScreen title={getSettingsEntry('allgemein.sprache').title}>
      <SettingsSection note="Bestimmt Wortwahl und Inhalte, zum Beispiel welche Programme durchsucht werden.">
        {LOCALE_OPTIONS.map((option) => (
          <SettingsRow
            key={option.value}
            title={option.label}
            subtitle={option.language}
            control={{ kind: 'radio', selected: locale === option.value }}
            onPress={() => {
              if (option.value !== locale) {
                void updateLocale(option.value).catch(() => {
                  Alert.alert('Fehler', 'Region konnte nicht gespeichert werden.');
                });
              }
              router.back();
            }}
          />
        ))}
      </SettingsSection>
    </SettingsScreen>
  );
}
