import { useAuth } from '@gruenerator/shared/hooks';
import { getSettingsEntry } from '@gruenerator/shared/settings';
import { useAuthStore } from '@gruenerator/shared/stores';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert } from 'react-native';

import { settingsHref } from '../../components/settings/openSettings';
import {
  SettingsRow,
  SettingsScreen,
  SettingsSection,
} from '../../components/settings/SettingsScreen';
import { useHiddenMembers } from '../../hooks/useHiddenMembers';
import { exportPrivacyData } from '../../services/privacyExport';

export default function DatenschutzScreen() {
  const { user } = useAuth();
  const updateProfile = useAuthStore((s) => s.updateProfile);
  const setAiConsent = useAuthStore((s) => s.setAiConsent);
  const hiddenCount = useHiddenMembers().length;
  const [exporting, setExporting] = useState(false);
  if (!user) return null;

  const consentAt = typeof user.ai_consent_at === 'string' ? user.ai_consent_at : null;
  // Unset means on, as on the web: the column defaults to true.
  const memoryEnabled = user.memory_enabled !== false;

  const runExport = () => {
    setExporting(true);
    exportPrivacyData()
      .catch((error: unknown) => {
        Alert.alert(
          'Export fehlgeschlagen',
          error instanceof Error ? error.message : 'Der Export ist fehlgeschlagen.'
        );
      })
      .finally(() => setExporting(false));
  };

  return (
    <SettingsScreen title="Datenschutz">
      <SettingsSection
        title="Deine Daten"
        note="Der Grünerator merkt sich, was du ihm ausdrücklich sagst. Was er behalten hat, siehst und löschst du am Rechner."
      >
        <SettingsRow
          icon="bulb-outline"
          title={getSettingsEntry('erinnerungen.gedaechtnis').title}
          control={{
            kind: 'switch',
            value: memoryEnabled,
            onChange: (value) => {
              void updateProfile({ memory_enabled: value }).catch(() => {
                Alert.alert('Fehler', 'Einstellung konnte nicht gespeichert werden.');
              });
            },
          }}
        />
        <SettingsRow
          icon="download-outline"
          title={getSettingsEntry('datenschutz.export').title}
          value={exporting ? 'Wird erstellt…' : null}
          subtitle={exporting ? null : 'Als ZIP-Datei'}
          disabled={exporting}
          control={{ kind: 'none' }}
          onPress={runExport}
        />
      </SettingsSection>

      <SettingsSection
        title="KI-Verarbeitung"
        note="Weil über den Grünerator politische Inhalte entstehen, können sich aus deinen Eingaben politische Meinungen ergeben — besondere Kategorien im Sinne des Art. 9 DSGVO. Nimmst du die Einwilligung zurück, fragen wir sofort wieder; ohne sie lassen sich die KI-Funktionen nicht nutzen."
      >
        <SettingsRow
          icon="shield-checkmark-outline"
          title={getSettingsEntry('datenschutz.ki-einwilligung').title}
          subtitle={
            consentAt
              ? `Erteilt am ${new Date(consentAt).toLocaleDateString('de-DE')}`
              : 'Nicht erteilt'
          }
          control={{
            kind: 'switch',
            value: consentAt != null,
            onChange: (value) => {
              void setAiConsent(value).catch(() => {
                Alert.alert('Fehler', 'Einwilligung konnte nicht gespeichert werden.');
              });
            },
          }}
        />
      </SettingsSection>

      <SettingsSection title="In Projekten">
        <SettingsRow
          icon="eye-off-outline"
          title="Ausgeblendete Personen"
          value={String(hiddenCount)}
          onPress={() => router.push(settingsHref('ausgeblendet'))}
        />
      </SettingsSection>
    </SettingsScreen>
  );
}
