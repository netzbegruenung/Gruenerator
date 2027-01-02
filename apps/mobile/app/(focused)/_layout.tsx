import { type NativeStackNavigationOptions, Stack } from 'expo-router';

import { useStackScreenOptions } from '../../components/navigation/stackHeader';

/** A sheet with a form: grabber, rests at `detent`, grows to full height. */
const formSheet = (detent: number): NativeStackNavigationOptions => ({
  presentation: 'formSheet',
  sheetAllowedDetents: [detent, 1],
  sheetGrabberVisible: true,
  animation: 'default',
  headerShown: false,
});

/**
 * Pushed pages. Every page gets the native header (`useStackScreenOptions`) and
 * sets its title, here or with `SubpageScreen`. Without a header: the chat
 * (it has the drawer, like Start), the Sites editor pages (a glass bar over
 * the site preview), the nested Grüneratoren
 * stack (its own native header), the search (its field sits at the foot) and
 * the form sheets (Abbrechen | Speichern).
 */
export default function FocusedLayout() {
  // Where a page opened by link goes back to: the tab it belongs to, else Start.
  const screenOptions = useStackScreenOptions((name) =>
    name.startsWith('projekte/') ? '/projekte' : name === 'inhalte' ? '/studio' : '/start'
  );

  return (
    <Stack screenOptions={screenOptions}>
      <Stack.Screen name="reel" options={{ title: 'Reel' }} />
      <Stack.Screen name="friends" options={{ title: 'Friends' }} />
      <Stack.Screen name="sites/index" options={{ title: 'Websites' }} />
      <Stack.Screen name="sites/[id]" options={{ headerShown: false, title: 'Website' }} />
      <Stack.Screen name="sites/blog/[id]" options={{ headerShown: false, title: 'Blog' }} />
      <Stack.Screen name="inhalte" options={{ title: 'Deine Inhalte' }} />
      <Stack.Screen name="vorlagen" options={{ title: 'Vorlagen' }} />
      <Stack.Screen name="profilbild" options={{ title: 'Profilbild' }} />
      <Stack.Screen name="sticker" options={{ title: 'Sticker & Hintergründe' }} />
      <Stack.Screen name="marktplatz/index" options={{ title: 'Marktplatz' }} />
      <Stack.Screen name="marktplatz/landesverband/[slug]" options={{ title: 'Marktplatz' }} />
      <Stack.Screen name="meetings" options={{ title: 'Termine' }} />
      <Stack.Screen name="parteitage/index" options={{ title: 'Parteitage' }} />
      <Stack.Screen name="parteitage/[slug]/index" options={{ title: 'Parteitag' }} />
      <Stack.Screen name="parteitage/[slug]/rede/[speechId]" options={{ title: 'Rede' }} />
      <Stack.Screen name="sticker-neu" options={{ title: 'Sticker erstellen' }} />
      <Stack.Screen name="projekte/alle" options={{ title: 'Projekte' }} />
      <Stack.Screen name="projekte/[id]/text" options={formSheet(0.6)} />
      <Stack.Screen name="projekte/[id]/wolke" options={formSheet(0.7)} />
      <Stack.Screen name="projekte/[id]/beitrag" options={formSheet(0.7)} />
      <Stack.Screen name="projekte/[id]/bearbeiten" options={formSheet(0.7)} />
      <Stack.Screen name="projekte/[id]/notiz" options={formSheet(0.45)} />
      <Stack.Screen name="projekte/[id]/einladen" options={formSheet(0.45)} />
      <Stack.Screen name="projekte/[id]/anweisungen-bearbeiten" options={formSheet(0.7)} />
      <Stack.Screen name="chat-conversation" options={{ headerShown: false }} />
      <Stack.Screen name="sites/erstellen" options={{ headerShown: false }} />
      <Stack.Screen name="grueneratoren" options={{ headerShown: false }} />
      <Stack.Screen name="suche" options={{ headerShown: false, title: 'Suche' }} />
    </Stack>
  );
}
