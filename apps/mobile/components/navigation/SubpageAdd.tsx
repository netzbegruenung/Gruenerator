import { Stack } from 'expo-router';
import { Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { spacing } from '../../theme';
import { Fab } from '../common/Fab';

/** The one thing a pushed page makes: a plus in the bar on iOS, the floating button on Android. */
export function SubpageAdd({ label, run }: { label: string; run: () => void }) {
  const insets = useSafeAreaInsets();
  if (Platform.OS === 'ios') {
    return (
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button icon="plus" accessibilityLabel={label} onPress={run} />
      </Stack.Toolbar>
    );
  }
  return (
    <Fab
      icon="add"
      label={label}
      onPress={run}
      style={{ bottom: Math.max(insets.bottom, spacing.medium) }}
    />
  );
}
