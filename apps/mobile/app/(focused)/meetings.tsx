import { Stack, useLocalSearchParams } from 'expo-router';
import { Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Fab } from '../../components/common/Fab';
import { TermineView } from '../../components/meetings/TermineView';
import { SubpageScreen } from '../../components/navigation/SubpageScreen';
import { spacing } from '../../theme';

/** „Termine“ opened by a link; `/meetings/kalender` or `/meetings/termine` names its tab. */
export default function MeetingsScreen() {
  const insets = useSafeAreaInsets();
  const { tab } = useLocalSearchParams<{ tab?: string }>();
  return (
    <TermineView initialTab={tab ?? 'Aufnahmen'}>
      {({ content, search, add }) => (
        <SubpageScreen title="Termine" {...(search && { search })}>
          {content}
          {add && Platform.OS === 'ios' && (
            <Stack.Toolbar placement="right">
              <Stack.Toolbar.Button icon="plus" accessibilityLabel={add.label} onPress={add.run} />
            </Stack.Toolbar>
          )}
          {add && Platform.OS !== 'ios' && (
            <Fab
              icon="add"
              label={add.label}
              onPress={add.run}
              style={{ bottom: Math.max(insets.bottom, spacing.medium) }}
            />
          )}
        </SubpageScreen>
      )}
    </TermineView>
  );
}
