import { Stack } from 'expo-router';

import { useStackScreenOptions } from '../../../components/navigation/stackHeader';

/**
 * Detailseiten, Editoren und Teilen der Grüneratoren: der native Kopf wie bei
 * allen geschobenen Seiten (`useStackScreenOptions`). Titel und Zurück kommen
 * vom System, Speichern sitzt rechts darin. Jede Seite setzt ihren Titel selbst
 * über `<Stack.Screen options={…} />`. Die erste Seite bekommt ihren
 * Zurück-Knopf von dort, weil der Stack darunter eine Ebene höher liegt.
 */
export default function GrueneratorenLayout() {
  const screenOptions = useStackScreenOptions('/(focused)/agents');
  return <Stack screenOptions={screenOptions} />;
}
