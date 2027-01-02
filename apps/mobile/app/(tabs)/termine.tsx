import { Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Fab } from '../../components/common/Fab';
import { useNeutralPageColor } from '../../components/common/NeutralBackdrop';
import { TermineView } from '../../components/meetings/TermineView';
import { ScreenScaffold } from '../../components/navigation/ScreenScaffold';
import { spacing } from '../../theme';

/** The Termine tab: calendar, recordings and Grudels. */
export default function TermineScreen() {
  const pageColor = useNeutralPageColor('green');
  const insets = useSafeAreaInsets();
  // On iOS the insets include the tab bar; on Android the scaffold ends above it.
  const bottom = (Platform.OS === 'ios' ? insets.bottom : 0) + spacing.medium;
  return (
    <TermineView initialTab="Kalender">
      {({ content, search, add }) => (
        <ScreenScaffold title="Termine" pageColor={pageColor} {...(search && { search })}>
          {content}
          {add && (
            <Fab icon="add" onPress={add.run} accessibilityLabel={add.label} style={{ bottom }} />
          )}
        </ScreenScaffold>
      )}
    </TermineView>
  );
}
