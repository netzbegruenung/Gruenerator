import { useLocalSearchParams } from 'expo-router';

import { SpeechView } from '../../../../../components/parteitage/SpeechView';

/** Eine Rede eines Parteitags. */
export default function SpeechScreen() {
  const { speechId = '' } = useLocalSearchParams<{ speechId: string }>();
  return <SpeechView speechId={speechId} />;
}
