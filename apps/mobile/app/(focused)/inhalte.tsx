import { useDebouncedSearch } from '@gruenerator/shared/studio-assets';
import { useState } from 'react';
import { ScrollView, StyleSheet } from 'react-native';

import { useNeutralPageColor } from '../../components/common/NeutralBackdrop';
import { SubpageScreen, UnderHeader } from '../../components/navigation/SubpageScreen';
import { LibrarySection } from '../../components/studio/LibrarySection';
import { useLoadOnScroll } from '../../hooks/useMediathek';
import { spacing } from '../../theme';
import { GRID_MAX_WIDTH } from '../../theme/layout';

/** Everything in „Deine Inhalte", opened from its heading in the Workplace. */
export default function InhalteScreen() {
  const [query, setQuery] = useState('');
  const search = useDebouncedSearch(query);
  const loadOnScroll = useLoadOnScroll(search);
  return (
    <SubpageScreen
      title="Deine Inhalte"
      pageColor={useNeutralPageColor('green')}
      search={{ placeholder: 'Deine Inhalte durchsuchen', onChange: setQuery }}
    >
      <UnderHeader>
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          onScroll={loadOnScroll}
          scrollEventThrottle={100}
        >
          <LibrarySection search={search} isPage />
        </ScrollView>
      </UnderHeader>
    </SubpageScreen>
  );
}

const styles = StyleSheet.create({
  content: {
    width: '100%',
    maxWidth: GRID_MAX_WIDTH,
    alignSelf: 'center',
    paddingTop: spacing.small,
    paddingBottom: spacing.xxlarge,
  },
});
