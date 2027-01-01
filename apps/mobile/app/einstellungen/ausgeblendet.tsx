import { HiddenMembersDetail } from '../../components/settings/HiddenMembersDetail';
import { SettingsScreen } from '../../components/settings/SettingsScreen';

export default function AusgeblendetScreen() {
  return (
    <SettingsScreen title="Ausgeblendete Personen">
      <HiddenMembersDetail />
    </SettingsScreen>
  );
}
