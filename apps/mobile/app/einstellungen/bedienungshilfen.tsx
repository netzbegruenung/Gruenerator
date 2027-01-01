import { useAuth } from '@gruenerator/shared/hooks';
import { getSettingsEntry } from '@gruenerator/shared/settings';
import { useAuthStore } from '@gruenerator/shared/stores';
import { Alert } from 'react-native';

import {
  SettingsRow,
  SettingsScreen,
  SettingsSection,
} from '../../components/settings/SettingsScreen';

/**
 * Both switches sit on top of the device setting: switched off, the device
 * decides; switched on, the app reduces regardless.
 */
export default function BedienungshilfenScreen() {
  const { user } = useAuth();
  const updateProfile = useAuthStore((s) => s.updateProfile);
  if (!user) return null;

  const toggle = (field: 'reduce_motion' | 'reduce_transparency') =>
    ({
      kind: 'switch',
      value: user[field] ?? false,
      onChange: (value: boolean) => {
        void updateProfile({ [field]: value }).catch(() => {
          Alert.alert('Fehler', 'Einstellung konnte nicht gespeichert werden.');
        });
      },
    }) as const;

  return (
    <SettingsScreen title="Bedienungshilfen">
      <SettingsSection
        title="Bewegung und Flächen"
        note="Ausgeschaltet gilt die Einstellung deines Geräts."
      >
        <SettingsRow
          icon="pulse-outline"
          title={getSettingsEntry('barrierefreiheit.animationen').title}
          control={toggle('reduce_motion')}
        />
        <SettingsRow
          icon="layers-outline"
          title={getSettingsEntry('barrierefreiheit.transparenz').title}
          subtitle="Deckt durchscheinende Flächen wie die Tab-Leiste ab"
          control={toggle('reduce_transparency')}
        />
      </SettingsSection>
    </SettingsScreen>
  );
}
