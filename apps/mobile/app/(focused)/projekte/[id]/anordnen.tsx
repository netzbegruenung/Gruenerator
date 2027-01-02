import { type ProjectSidebarCard } from '@gruenerator/contracts';
import {
  placeWidget,
  placeWidgetInList,
  PROJECT_SIDEBAR_CARD_LABELS,
  type ProjectWidgetLayout,
  removeWidget,
} from '@gruenerator/shared/groups';
import { useLocalSearchParams } from 'expo-router';
import { AccessibilityInfo, Pressable, ScrollView, StyleSheet, Text } from 'react-native';

import { SkeletonRows } from '../../../../components/common';
import { StaticUnderHeader, UnderHeader } from '../../../../components/navigation/SubpageScreen';
import { LinkedProject } from '../../../../components/projekte/LinkedProject';
import { ProjectScreen } from '../../../../components/projekte/ProjectScreen';
import { useProjectSurface } from '../../../../components/projekte/projectSurface';
import { HiddenWidgets, SortableWidgets } from '../../../../components/projekte/SortableWidgets';
import { useProjectPage } from '../../../../hooks/useProjectPage';
import { useProjectWidgets } from '../../../../hooks/useProjectWidgets';
import { BODY_FONT, spacing } from '../../../../theme';
import { CONTENT_MAX_WIDTH } from '../../../../theme/layout';

/**
 * Welche Widgets auf der Projektseite stehen und in welcher Reihenfolge: je
 * Person, gespeichert nach jeder Änderung, dieselbe Anordnung wie im Web.
 */
export default function AnordnenScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <LinkedProject link={id} title="Anordnen" skeleton={<SkeletonRows count={6} leading={0} />}>
      {(projectId) => <Arrange id={projectId} />}
    </LinkedProject>
  );
}

function Arrange({ id }: { id: string }) {
  const surface = useProjectSurface();
  const project = useProjectPage(id);
  const { layout, save, reset } = useProjectWidgets(project);
  const shown = [...layout.main, ...layout.side];

  if (project.isPending || !project.membership) {
    return (
      <ProjectScreen title="Anordnen">
        <StaticUnderHeader>
          <SkeletonRows count={6} leading={0} />
        </StaticUnderHeader>
      </ProjectScreen>
    );
  }

  const change = (next: ProjectWidgetLayout, card: ProjectSidebarCard) => {
    const list = [...next.main, ...next.side];
    if (list.join() === shown.join()) return;
    save(next);
    const place = list.indexOf(card);
    const name = PROJECT_SIDEBAR_CARD_LABELS[card];
    AccessibilityInfo.announceForAccessibility(
      place < 0 ? `${name} ausgeblendet.` : `${name}: Platz ${place + 1} von ${list.length}.`
    );
  };

  return (
    <ProjectScreen title="Anordnen">
      <UnderHeader>
        <ScrollView contentContainerStyle={styles.content}>
          <Text style={[styles.hint, { color: surface.muted }]}>
            Zum Sortieren am Griff ziehen oder auf den Namen tippen. Gilt nur für dich, hier und im
            Web.
          </Text>
          <SortableWidgets
            cards={shown}
            onMove={(card, index) => change(placeWidgetInList(layout, card, index), card)}
            onHide={(card) => change(removeWidget(layout, card), card)}
          />
          {layout.removed.length > 0 ? (
            <>
              <Text style={[styles.heading, { color: surface.text }]} accessibilityRole="header">
                Ausgeblendet
              </Text>
              <HiddenWidgets
                cards={layout.removed}
                onShow={(card) =>
                  change(placeWidget(layout, card, 'side', layout.side.length), card)
                }
              />
            </>
          ) : null}
          {reset ? (
            <Pressable
              onPress={reset}
              accessibilityRole="button"
              style={({ pressed }) => [styles.reset, pressed && styles.pressed]}
            >
              <Text style={[styles.resetText, { color: surface.icon }]}>
                Standard wiederherstellen
              </Text>
            </Pressable>
          ) : null}
        </ScrollView>
      </UnderHeader>
    </ProjectScreen>
  );
}

const styles = StyleSheet.create({
  content: {
    width: '100%',
    maxWidth: CONTENT_MAX_WIDTH,
    alignSelf: 'center',
    paddingTop: spacing.xsmall,
    paddingHorizontal: 16,
    paddingBottom: 48,
    gap: 16,
  },
  hint: { fontFamily: BODY_FONT, fontSize: 15, lineHeight: 21, paddingHorizontal: 20 },
  heading: {
    fontFamily: BODY_FONT,
    fontSize: 17,
    fontWeight: '700',
    paddingHorizontal: 20,
    paddingTop: spacing.xsmall,
  },
  reset: {
    minHeight: 48,
    justifyContent: 'center',
    alignSelf: 'center',
    paddingHorizontal: spacing.medium,
  },
  resetText: { fontFamily: BODY_FONT, fontSize: 16, fontWeight: '700' },
  pressed: { opacity: 0.6 },
});
