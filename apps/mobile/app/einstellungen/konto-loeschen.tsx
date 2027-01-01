import { DeleteAccountDetail } from '../../components/settings/DeleteAccountDetail';
import { SettingsScreen } from '../../components/settings/SettingsScreen';

export default function KontoLoeschenScreen() {
  return (
    <SettingsScreen title="Konto löschen">
      <DeleteAccountDetail />
    </SettingsScreen>
  );
}
