import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useColorScheme } from 'react-native';

import { darkTheme, lightTheme } from '../../theme';

export default function FullscreenLayout() {
  const theme = useColorScheme() === 'dark' ? darkTheme : lightTheme;
  return (
    <>
      <StatusBar hidden />
      <Stack
        screenOptions={{
          headerShown: false,
          animation: 'fade',
          gestureEnabled: true,
          gestureDirection: 'vertical',
          // Without it a screen that has not drawn yet (the redirect in `doc-editor.tsx`) flashes
          // white in dark mode.
          contentStyle: { backgroundColor: theme.background },
        }}
      />
    </>
  );
}
