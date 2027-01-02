import {
  resolveProjectView,
  WORKPLACE_FILTERS,
  workplaceItems,
  type GroupFeedItem,
  type WorkplaceFilter,
} from '@gruenerator/shared/groups';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MenuActionSheet } from '../../../../components/chat/MenuActionSheet';
import { GlassSurface } from '../../../../components/common/GlassSurface';
import { UnderHeader } from '../../../../components/navigation/SubpageScreen';
import { buildAddActions } from '../../../../components/projekte/addMenu';
import { ProjectScreen } from '../../../../components/projekte/ProjectScreen';
import { useProjectSurface } from '../../../../components/projekte/projectSurface';
import { WorkplaceTile } from '../../../../components/projekte/WorkplaceTile';
import { useProjectAddActions } from '../../../../hooks/useProjectAddActions';
import { useProjectPage } from '../../../../hooks/useProjectPage';
import { usePullToRefresh } from '../../../../hooks/usePullToRefresh';
import { useTheme } from '../../../../hooks/useTheme';
import { BODY_FONT } from '../../../../theme';
import { gridColumns } from '../../../../theme/layout';

const EDGE = 16;
const GAP = 12;
const ANDROID = Platform.OS === 'android';

const EMPTY: Record<WorkplaceFilter, string> = {
  alle: 'Noch nichts da. Gemeinsame Dokumente, Bilder und Videos stehen hier.',
  dokumente: 'Noch keine Dokumente.',
  medien: 'Noch keine Bilder oder Videos.',
};

/** Der Workplace eines Projekts: alles gemeinsam Erstellte, Filter und Plus schweben unten. */
export default function ProjektWorkplaceScreen() {
  const { id, art } = useLocalSearchParams<{ id: string; art?: string }>();
  const theme = useTheme();
  const surface = useProjectSurface();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const project = useProjectPage(id);
  const refresh = usePullToRefresh(project.feed.refetch);
  const add = useProjectAddActions(id ?? null);
  const [filter, setFilter] = useState<WorkplaceFilter>(
    () =>
      resolveProjectView(
        { ansicht: 'workplace', art: art ?? null, beitrag: null },
        { austausch: false, aufgaben: false }
      ).filter
  );
  const [addOpen, setAddOpen] = useState(false);
  const [menuItem, setMenuItem] = useState<GroupFeedItem | null>(null);
  const items = workplaceItems(project.items, filter);
  const columns = gridColumns(width - 2 * EDGE, 180, GAP);

  const options = WORKPLACE_FILTERS.map(({ id: value, label }) => {
    const on = value === filter;
    const color = on ? (ANDROID ? surface.onControl : surface.onPlate) : surface.text;
    return (
      <Pressable
        key={value}
        onPress={() => setFilter(value)}
        accessibilityRole="radio"
        accessibilityState={{ checked: on }}
        accessibilityLabel={label}
        style={[
          styles.option,
          on && { backgroundColor: ANDROID ? surface.control : surface.plateStrong },
        ]}
      >
        <Text style={[styles.optionText, (on || ANDROID) && styles.bold, { color }]}>{label}</Text>
      </Pressable>
    );
  });
  const plus = (
    <Pressable
      onPress={() => setAddOpen(true)}
      disabled={add.busy}
      accessibilityRole="button"
      accessibilityLabel="Hinzufügen"
      style={styles.plusPress}
    >
      {add.busy ? (
        <ActivityIndicator color={surface.onControl} />
      ) : (
        <Ionicons name="add" size={28} color={surface.onControl} />
      )}
    </Pressable>
  );

  return (
    <ProjectScreen title="Workplace">
      <UnderHeader>
        <FlatList
          // Eine andere Spaltenzahl braucht eine neue Liste (Drehen auf dem Tablet).
          key={columns}
          data={items}
          numColumns={columns}
          keyExtractor={(item) => item.key}
          contentContainerStyle={styles.grid}
          columnWrapperStyle={styles.columns}
          renderItem={({ item }) => (
            <WorkplaceTile
              item={item}
              height={128}
              onOpen={project.open}
              onMenu={project.shareActions.actionsFor(item).length > 0 ? setMenuItem : null}
              style={{ width: (width - 2 * EDGE - (columns - 1) * GAP) / columns }}
            />
          )}
          ListEmptyComponent={
            project.feed.isPending ? (
              <ActivityIndicator style={styles.empty} color={surface.icon} />
            ) : (
              <Text style={[styles.empty, { color: surface.muted }]}>
                {project.feed.isError ? 'Inhalte konnten nicht geladen werden.' : EMPTY[filter]}
              </Text>
            )
          }
          {...refresh}
        />
      </UnderHeader>
      <View style={[styles.dock, { bottom: Math.max(insets.bottom, 16) }]} pointerEvents="box-none">
        <View accessibilityRole="radiogroup" accessibilityLabel="Filter">
          {ANDROID ? (
            <View style={[styles.toolbar, { backgroundColor: surface.card }]}>{options}</View>
          ) : (
            <GlassSurface style={styles.glass}>{options}</GlassSurface>
          )}
        </View>
        {!project.canAdd ? null : ANDROID ? (
          <View style={[styles.fab, { backgroundColor: surface.control }]}>{plus}</View>
        ) : (
          <GlassSurface style={styles.plus} tintColor={surface.control}>
            {plus}
          </GlassSurface>
        )}
      </View>
      <MenuActionSheet
        visible={addOpen}
        theme={theme}
        heading="Zum Projekt hinzufügen"
        actions={buildAddActions()}
        onSelect={add.run}
        onClose={() => setAddOpen(false)}
      />
      <MenuActionSheet
        visible={menuItem !== null}
        theme={theme}
        heading={menuItem?.title ?? ''}
        actions={menuItem ? project.shareActions.actionsFor(menuItem) : []}
        onSelect={(action) => {
          if (menuItem) project.shareActions.run(menuItem, action);
        }}
        onClose={() => setMenuItem(null)}
      />
    </ProjectScreen>
  );
}

const styles = StyleSheet.create({
  grid: { paddingHorizontal: EDGE, paddingTop: 8, paddingBottom: 128, gap: 18 },
  columns: { gap: GAP },
  empty: { fontFamily: BODY_FONT, fontSize: 16, textAlign: 'center', padding: 40 },
  dock: {
    position: 'absolute',
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 10,
  },
  glass: { flexDirection: 'row', padding: 4, borderRadius: 28 },
  toolbar: { flexDirection: 'row', gap: 4, padding: 8, borderRadius: 32, elevation: 4 },
  option: {
    height: 48,
    paddingHorizontal: ANDROID ? 16 : 18,
    borderRadius: 24,
    justifyContent: 'center',
  },
  optionText: { fontFamily: BODY_FONT, fontSize: 16 },
  bold: { fontWeight: '700' },
  plus: { width: 56, height: 56, borderRadius: 28 },
  fab: { width: 64, height: 64, borderRadius: 20, elevation: 6 },
  plusPress: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
