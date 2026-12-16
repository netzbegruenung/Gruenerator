import { Stack } from 'expo-router';
import { useColorScheme } from 'react-native';

import { lightTheme, darkTheme } from '../../theme';

export default function FocusedLayout() {
  const colorScheme = useColorScheme();
  const theme = colorScheme === 'dark' ? darkTheme : lightTheme;

  // The tools draw no header of their own; the native one carries their title
  // and the way back.
  const toolHeader = {
    headerShown: true,
    headerStyle: { backgroundColor: theme.background },
    headerTintColor: theme.text,
    // Without it iOS names the back button after the screen below, in its route
    // spelling: VoiceOver read "wissen" on Vorlagen (#6271).
    headerBackTitle: 'Zurück',
    headerShadowVisible: false,
  };

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        animation: 'slide_from_right',
        gestureEnabled: true,
        gestureDirection: 'horizontal',
        contentStyle: {
          backgroundColor: theme.background,
        },
      }}
    >
      <Stack.Screen name="reel" options={{ ...toolHeader, title: 'Reel' }} />
      <Stack.Screen name="uebersetzer" options={{ ...toolHeader, title: 'Übersetzer' }} />
      <Stack.Screen name="studio" options={{ ...toolHeader, title: 'Workplace' }} />
      <Stack.Screen name="sites/index" options={{ ...toolHeader, title: 'Sites' }} />
      <Stack.Screen name="sites/[id]" options={{ headerShown: false, title: 'Website' }} />
      <Stack.Screen name="sites/blog/[id]" options={{ headerShown: false, title: 'Blog' }} />
      <Stack.Screen
        name="sites/artikel/[postId]"
        options={{ headerShown: false, title: 'Artikel' }}
      />
      <Stack.Screen name="vorlagen" options={{ ...toolHeader, title: 'Vorlagen' }} />
      <Stack.Screen name="profilbild" options={{ ...toolHeader, title: 'Profilbild' }} />
      <Stack.Screen name="sticker" options={{ ...toolHeader, title: 'Sticker & Hintergründe' }} />
      <Stack.Screen name="marktplatz" options={{ ...toolHeader, title: 'Marktplatz' }} />
      <Stack.Screen
        name="marktplatz/landesverband/[slug]"
        options={{ ...toolHeader, title: 'Marktplatz' }}
      />
      <Stack.Screen name="parteitage/index" options={{ ...toolHeader, title: 'Parteitage' }} />
      <Stack.Screen
        name="parteitage/[slug]/index"
        options={{ ...toolHeader, title: 'Parteitag' }}
      />
      <Stack.Screen
        name="parteitage/[slug]/rede/[speechId]"
        options={{ ...toolHeader, title: 'Rede' }}
      />
      <Stack.Screen name="sticker-neu" options={{ ...toolHeader, title: 'Sticker erstellen' }} />
      <Stack.Screen
        name="projekte/[id]/text"
        options={{
          presentation: 'formSheet',
          sheetAllowedDetents: [0.6, 1],
          sheetGrabberVisible: true,
          animation: 'default',
        }}
      />
      <Stack.Screen
        name="projekte/[id]/wolke"
        options={{
          presentation: 'formSheet',
          sheetAllowedDetents: [0.7, 1],
          sheetGrabberVisible: true,
          animation: 'default',
        }}
      />
      <Stack.Screen
        name="projekte/[id]/beitrag"
        options={{
          presentation: 'formSheet',
          sheetAllowedDetents: [0.7, 1],
          sheetGrabberVisible: true,
          animation: 'default',
        }}
      />
      <Stack.Screen
        name="projekte/[id]/bearbeiten"
        options={{
          presentation: 'formSheet',
          sheetAllowedDetents: [0.5, 1],
          sheetGrabberVisible: true,
          animation: 'default',
        }}
      />
      <Stack.Screen
        name="projekte/[id]/notiz"
        options={{
          presentation: 'formSheet',
          sheetAllowedDetents: [0.45, 1],
          sheetGrabberVisible: true,
          animation: 'default',
        }}
      />
    </Stack>
  );
}
