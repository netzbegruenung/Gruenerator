import { useScrollToTop } from 'expo-router';
import { useRef } from 'react';
import {
  Platform,
  RefreshControl,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
} from 'react-native';

import { useNeutralPageColor } from '../../../components/common/NeutralBackdrop';
import { TabScreen } from '../../../components/navigation/TabScreen';
import {
  NotebooksArea,
  ProjectsArea,
  RecentArea,
  RecipesArea,
} from '../../../components/projekte/ProjekteAreas';
import { useProjekteActions } from '../../../components/projekte/useProjekteActions';
import { useProjekteRefresh } from '../../../components/projekte/useProjekteRefresh';
import { useTabQuery } from '../../../stores/tabSearchStore';
import { spacing } from '../../../theme';
import { CONTENT_MAX_WIDTH } from '../../../theme/layout';

/**
 * Projekte — die mobile Ansicht dessen, was das Web Gruppen nennt.
 *
 * Was im Projekt selbst geht, steht in `[id]/info` (Stummschalten, Umbenennen,
 * Einladungslink, Rollen, Verlassen); angelegt wird es über das Plus. Im Web bleiben: Einladung
 * per E-Mail, Profilbild, Links und Anweisungen bearbeiten, Löschen, öffentliche
 * Projekte, Beitrittsanfragen und Sichtbarkeit. Ein Einladungslink funktioniert
 * weiter; `app/gruppen-join/[token]` fängt ihn ab.
 *
 * Eine Seite wie der Workplace: „Zuletzt“ mischt Projekte und Notebooks, darunter
 * Projekte, Notebooks und Rezepte mit ihren ersten Einträgen; die Überschrift öffnet
 * alle. Die Suche filtert nach Namen über alle drei.
 */
export default function ProjekteScreen() {
  const pageColor = useNeutralPageColor('eucalyptus');
  const query = useTabQuery('projekte');
  const { newProject, newRecipe, sheet } = useProjekteActions();
  const refresh = useProjekteRefresh();
  // A second tap on the tab scrolls back to the top (Android; iOS does it natively).
  const scrollRef = useRef<ScrollViewInstance>(null);
  useScrollToTop(scrollRef);

  return (
    <TabScreen
      pageColor={pageColor}
      title="Projekte"
      search="projekte"
      actions={[newProject, newRecipe]}
    >
      <ScrollView
        ref={Platform.OS === 'ios' ? undefined : scrollRef}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl {...refresh} />}
      >
        {query.trim() === '' && <RecentArea />}
        <ProjectsArea query={query} />
        <NotebooksArea query={query} />
        <RecipesArea query={query} />
      </ScrollView>
      {sheet}
    </TabScreen>
  );
}

const styles = StyleSheet.create({
  // Reading measure on a tablet; a phone is narrower than the cap anyway.
  content: {
    width: '100%',
    maxWidth: CONTENT_MAX_WIDTH,
    alignSelf: 'center',
    paddingHorizontal: spacing.medium,
    paddingTop: spacing.xsmall,
    gap: spacing.large,
    paddingBottom: spacing.xxlarge * 2,
  },
});
