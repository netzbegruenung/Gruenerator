import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet } from 'react-native';

import { useNeutralPageColor } from '../../../components/common/NeutralBackdrop';
import { SubpageAdd } from '../../../components/navigation/SubpageAdd';
import { SubpageScreen, UnderHeader } from '../../../components/navigation/SubpageScreen';
import {
  NotebooksArea,
  PROJEKTE_AREAS,
  ProjectsArea,
  RecipesArea,
} from '../../../components/projekte/ProjekteAreas';
import { useProjekteActions } from '../../../components/projekte/useProjekteActions';
import { useProjekteRefresh } from '../../../components/projekte/useProjekteRefresh';
import { spacing } from '../../../theme';
import { CONTENT_MAX_WIDTH } from '../../../theme/layout';

/** One area of the Projekte tab with all its entries, opened from its heading. */
export default function ProjekteAlleScreen() {
  const pageColor = useNeutralPageColor('eucalyptus');
  const { bereich } = useLocalSearchParams<{ bereich?: string }>();
  const area = PROJEKTE_AREAS.find((name) => name === bereich) ?? 'Projekte';
  const [query, setQuery] = useState('');
  const { newProject, newRecipe, sheet } = useProjekteActions();
  const refresh = useProjekteRefresh();
  // A notebook is made on the web.
  const add = area === 'Projekte' ? newProject : area === 'Rezepte' ? newRecipe : null;
  const List =
    area === 'Projekte' ? ProjectsArea : area === 'Notebooks' ? NotebooksArea : RecipesArea;

  return (
    <SubpageScreen
      title={area}
      pageColor={pageColor}
      search={{ placeholder: `${area} durchsuchen`, onChange: setQuery }}
    >
      <UnderHeader>
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          refreshControl={<RefreshControl {...refresh} />}
        >
          <List query={query} isPage />
        </ScrollView>
      </UnderHeader>
      {add && <SubpageAdd label={add.label} run={add.run} />}
      {sheet}
    </SubpageScreen>
  );
}

const styles = StyleSheet.create({
  content: {
    width: '100%',
    maxWidth: CONTENT_MAX_WIDTH,
    alignSelf: 'center',
    paddingHorizontal: spacing.medium,
    paddingTop: spacing.xsmall,
    // Clear of Android's floating button.
    paddingBottom: 96,
  },
});
