import SegmentedControl from '@expo/ui/community/segmented-control';
import { useUserLandesverbaende } from '@gruenerator/chat';
import { LANDESVERBAENDE } from '@gruenerator/shared/agents';
import { pickRecentEntries, sortGroups, splitArchivedGroups } from '@gruenerator/shared/groups';
import { sortByUsage } from '@gruenerator/shared/utils';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useRouter, useScrollToTop } from 'expo-router';
import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Alert,
  View,
  Text,
  StyleSheet,
  ScrollView,
  Platform,
  useColorScheme,
  Pressable,
  RefreshControl,
  type ScrollViewInstance,
} from 'react-native';

import { Cards, IconBadge, Note, Section } from '../../../components/common/CardSection';
import { RenameSheet } from '../../../components/common/RenameSheet';
import { SkeletonBar, SkeletonGroup } from '../../../components/common/Skeleton';
import { TabScreen } from '../../../components/navigation/TabScreen';
import { groupColorTone } from '../../../components/projekte/groupColorTone';
import { ProjectCard, ProjectListItem } from '../../../components/projekte/ProjectList';
import { useProjectSurface } from '../../../components/projekte/projectSurface';
import { GroupAvatar } from '../../../components/workplace/GroupAvatar';
import { MOBILE_SYSTEM_NOTEBOOKS } from '../../../config/notebooksConfig';
import { useAddedRecipes } from '../../../hooks/agents/useAddedRecipes';
import { useOwnRecipes } from '../../../hooks/agents/useOwnRecipes';
import { useCreateGroup, useUserGroups, type GroupSummary } from '../../../hooks/useGroups';
import { useItemUsage } from '../../../hooks/useItemUsage';
import { useNotebookCollections } from '../../../hooks/useNotebookCollections';
import { useTabQuery } from '../../../stores/tabSearchStore';
import {
  colors,
  spacing,
  typography,
  borderRadius,
  lightTheme,
  darkTheme,
  BODY_FONT,
} from '../../../theme';
import { CONTENT_MAX_WIDTH } from '../../../theme/layout';
import { routeWithParams } from '../../../types/routes';

/**
 * Projekte — die mobile Ansicht dessen, was das Web Gruppen nennt.
 *
 * Was im Projekt selbst geht, steht in `[id]/info` (Stummschalten, Umbenennen,
 * Einladungslink, Rollen, Verlassen); angelegt wird es über das Plus. Im Web bleiben: Einladung
 * per E-Mail, Profilbild, Links und Anweisungen bearbeiten, Löschen, öffentliche
 * Projekte, Beitrittsanfragen und Sichtbarkeit. Ein Einladungslink funktioniert
 * weiter; `app/gruppen-join/[token]` fängt ihn ab.
 *
 * Vier Tabs wie in Termine: „Zuletzt“ mischt Projekte und Notebooks, dahinter
 * Projekte, Notebooks und Rezepte, je Eintrag eine Karte. Die Suche
 * filtert nach Namen über alle drei; ihre Treffer stehen in Abschnitten.
 */
export default function ProjekteScreen() {
  const colorScheme = useColorScheme();
  const theme = colorScheme === 'dark' ? darkTheme : lightTheme;
  const router = useRouter();
  const surface = useProjectSurface();
  // A second tap on the tab scrolls back to the top (Android; iOS does it natively).
  const scrollRef = useRef<ScrollViewInstance>(null);
  useScrollToTop(scrollRef);

  const [showArchived, setShowArchived] = useState(false);
  const query = useTabQuery('projekte');
  const [isNaming, setNaming] = useState(false);
  const createGroup = useCreateGroup();
  const needle = query.trim().toLocaleLowerCase('de');
  const searching = needle.length > 0;
  const matches = (name: string) => !searching || name.toLocaleLowerCase('de').includes(needle);
  const { data: groups = [], isPending, isRefetching, error, refetch } = useUserGroups();
  const { data: projectUsage, isLoading: usageLoading } = useItemUsage('project');
  const { data: notebookUsage } = useItemUsage('notebook');
  const { collections: notebooks, isLoading: notebooksLoading } = useNotebookCollections();
  // Die Notebooks der eigenen Landesverbände kommen über die Rolle, ohne Merken
  // (wie im Web); nur was diese Instanz anbietet.
  const { lvIds } = useUserLandesverbaende();
  const lvNotebooks = useMemo(() => {
    const ids = new Set<string>(
      LANDESVERBAENDE.filter((lv) => lvIds?.includes(lv.id)).map((lv) => lv.notebookId)
    );
    return MOBILE_SYSTEM_NOTEBOOKS.filter((nb) => ids.has(nb.id));
  }, [lvIds]);
  const own = useOwnRecipes();
  const added = useAddedRecipes();
  // Web's order: own first, then what came from the Marktplatz, each A–Z.
  const recipes = useMemo(() => {
    const byTitle = <T extends { title: string }>(list: T[]) =>
      [...list].sort((a, b) => a.title.localeCompare(b.title, 'de'));
    const toTile = (r: { title: string; mention: string; description?: string | null }) => ({
      title: r.title,
      mention: r.mention,
      meta: r.description || `@${r.mention}`,
    });
    return [
      ...byTitle(own.data ?? []).map((r) => ({ key: `r-${r.id}`, ...toTile(r) })),
      ...byTitle(added.skills).map((s) => ({ key: `s-${s.mention}`, ...toTile(s) })),
      ...byTitle(added.forms).map((r) => ({ key: `p-${r.id}`, ...toTile(r) })),
    ];
  }, [own.data, added.skills, added.forms]);
  const recipesLoaded = own.isSuccess && (added.loaded || added.failed);
  const recipesFailed = own.isError;
  // Eigene und die der Landesverbände, zuletzt Genutztes vorn.
  const notebookRows = useMemo(
    () =>
      sortByUsage(
        [
          ...notebooks.map((c) => ({ id: c.id, title: c.name, detail: c.description ?? '' })),
          ...lvNotebooks.map((nb) => ({
            id: nb.id,
            title: nb.title,
            detail: 'Dein Landesverband',
          })),
        ],
        (row) => row.id,
        notebookUsage ?? {}
      ),
    [notebooks, lvNotebooks, notebookUsage]
  );
  // Eigene und System-Notebooks: der Chat und der Notebook-Bildschirm verbuchen
  // beide (UUID bzw. Registry-Id).
  const recent = useMemo(
    () =>
      pickRecentEntries(
        groups.filter((g) => !g.archived_at),
        [
          ...notebooks.map((c) => ({ id: c.id, title: c.name, detail: c.description ?? '' })),
          ...MOBILE_SYSTEM_NOTEBOOKS.map((nb) => ({ id: nb.id, title: nb.title, detail: '' })),
        ],
        projectUsage,
        notebookUsage,
        RECENT_SHOWN
      ),
    [groups, notebooks, projectUsage, notebookUsage]
  );

  // Nothing opened yet: no empty „Zuletzt“, the projects come first.
  const tabs = [...(usageLoading || recent.length > 0 ? [RECENT] : []), ...AREAS];
  const [chosen, setChosen] = useState(RECENT);
  const tab = tabs.includes(chosen) ? chosen : 'Projekte';

  const openGroup = useCallback(
    (groupId: string) => router.push(`/(focused)/projekte/${groupId}`),
    [router]
  );

  const openNotebook = useCallback(
    (id: string, title: string) => router.push(routeWithParams('/notebook/[id]', { id, title })),
    [router]
  );
  const openRecipe = useCallback(
    (mention: string) =>
      router.push({ pathname: '/(focused)/grueneratoren/rezept/[mention]', params: { mention } }),
    [router]
  );

  // Web's meta rule: only the exceptions are labelled.
  const metaFor = (group: GroupSummary): string =>
    group.archived_at ? 'Archiviert' : group.is_system ? 'Für alle' : '';

  // The search also finds what „Zuletzt“ shows: system notebooks opened from the Marktplatz.
  const opened = recent.flatMap((e) => (e.kind === 'notebook' ? [e.item] : []));
  const shownNotebooks = searching
    ? [
        ...notebookRows,
        ...opened.filter((nb) => !notebookRows.some((row) => row.id === nb.id)),
      ].filter((row) => matches(row.title))
    : notebookRows;
  const shownRecipes = recipes.filter((r) => matches(r.title));

  /** `kind` stands in for the details where projects and notebooks are mixed. */
  const renderProject = (group: GroupSummary, kind?: string) => {
    const tone = groupColorTone(group.color, colorScheme === 'dark');
    return (
      <EntryCard
        key={group.id}
        title={group.name}
        detail={kind ? [kind] : [metaFor(group), group.description]}
        badge={
          <GroupAvatar
            groupId={group.id}
            name={group.name}
            avatarUrl={group.avatar_url}
            size={40}
            {...(tone ? { colors: { fill: tone.bg, ink: tone.title } } : {})}
          />
        }
        onPress={() => openGroup(group.id)}
      />
    );
  };
  const renderNotebook = (nb: { id: string; title: string; detail: string }, kind?: string) => (
    <EntryCard
      key={nb.id}
      title={nb.title}
      detail={[kind ?? nb.detail]}
      badge={<IconBadge icon="library-outline" />}
      onPress={() => openNotebook(nb.id, nb.title)}
    />
  );

  // The cards below, in outline, without claiming to know how many there are.
  const skeleton = (
    <SkeletonGroup style={styles.cards}>
      {[0, 1, 2, 3, 4].map((i) => (
        <SkeletonBar key={i} width="100%" height={76} radius={24} />
      ))}
    </SkeletonGroup>
  );
  let body: ReactNode;
  if (isPending || usageLoading) {
    body = skeleton;
  } else if (error) {
    body = (
      <View style={styles.centered}>
        <Ionicons name="alert-circle" size={44} color={colors.semantic.error} />
        {/* Deliberately not the hook's own message: it comes from the shared
            groups client and still says "Projekte", web's word for this. */}
        <Text style={[styles.centeredText, { color: colors.semantic.error }]}>
          Projekte konnten nicht geladen werden.
        </Text>
        <Pressable
          onPress={() => void refetch()}
          style={({ pressed }) => [
            styles.retryButton,
            { backgroundColor: surface.control, opacity: pressed ? 0.85 : 1 },
          ]}
          accessibilityRole="button"
        >
          <Text style={styles.retryButtonText}>Erneut versuchen</Text>
        </Pressable>
      </View>
    );
  } else if (groups.length === 0) {
    body = (
      <View style={styles.centered}>
        <Ionicons name="people-outline" size={44} color={theme.textSecondary} />
        <Text style={[styles.centeredText, { color: theme.text }]}>Keine Projekte</Text>
        <Text style={[styles.centeredText, { color: theme.textSecondary }]}>
          Lege über das Plus eins an oder tritt einem über einen Einladungslink bei.
        </Text>
      </View>
    );
  } else {
    const split = splitArchivedGroups(groups.filter((g) => matches(g.name)));
    const active = sortGroups(split.active, 'recommended', projectUsage ?? {});
    const archived = split.archived;
    body = (
      <>
        {active.length > 0 ? (
          <Cards limit={Infinity}>{active.map((g) => renderProject(g))}</Cards>
        ) : (
          searching && <Note>Kein Projekt passt zu „{query.trim()}“.</Note>
        )}
        {archived.length > 0 && (
          <>
            <Pressable
              onPress={() => setShowArchived((v) => !v)}
              accessibilityRole="button"
              accessibilityState={{ expanded: showArchived }}
              style={styles.footer}
            >
              <Text style={[styles.footerText, { color: surface.muted }]}>
                Archiviert ({archived.length})
              </Text>
              <Ionicons
                name={showArchived ? 'chevron-up' : 'chevron-down'}
                size={16}
                color={surface.muted}
              />
            </Pressable>
            {(showArchived || searching) && (
              <Cards limit={Infinity}>{archived.map((g) => renderProject(g))}</Cards>
            )}
          </>
        )}
      </>
    );
  }

  const recentList = usageLoading ? (
    skeleton
  ) : (
    <Cards limit={Infinity}>
      {recent.map((e) =>
        e.kind === 'project' ? renderProject(e.item, 'Projekt') : renderNotebook(e.item, 'Notebook')
      )}
    </Cards>
  );
  const notebookList =
    shownNotebooks.length > 0 ? (
      <Cards limit={Infinity}>{shownNotebooks.map((nb) => renderNotebook(nb))}</Cards>
    ) : (
      !notebooksLoading && (
        <Note>
          {searching ? `Kein Notebook passt zu „${query.trim()}“.` : 'Noch keine Notebooks.'}
        </Note>
      )
    );
  const recipeList =
    shownRecipes.length > 0 ? (
      <Cards limit={Infinity}>
        {shownRecipes.map((r) => (
          <EntryCard
            key={r.key}
            title={r.title}
            detail={[r.meta]}
            badge={<IconBadge icon="reader-outline" />}
            onPress={() => openRecipe(r.mention)}
          />
        ))}
      </Cards>
    ) : recipesFailed ? (
      <Note>Deine Rezepte konnten nicht geladen werden.</Note>
    ) : (
      recipesLoaded && (
        <Note>{searching ? `Kein Rezept passt zu „${query.trim()}“.` : 'Noch keine Rezepte.'}</Note>
      )
    );

  return (
    <TabScreen
      pageColor={surface.page}
      title="Projekte"
      search="projekte"
      actions={[
        { label: 'Neues Projekt', icon: 'folder.badge.plus', run: () => setNaming(true) },
        {
          label: 'Neues Rezept',
          icon: 'text.badge.plus',
          run: () => router.push('/(focused)/grueneratoren/rezept/neu'),
        },
      ]}
    >
      <ScrollView
        ref={Platform.OS === 'ios' ? undefined : scrollRef}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={[styles.column, styles.scrollContent]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={isRefetching} onRefresh={() => void refetch()} />
        }
      >
        {searching ? (
          <>
            <Section title="Projekte">{body}</Section>
            <Section title="Notebooks">{notebookList}</Section>
            <Section title="Rezepte">{recipeList}</Section>
          </>
        ) : (
          <>
            <SegmentedControl
              values={tabs}
              selectedIndex={tabs.indexOf(tab)}
              onValueChange={setChosen}
              accessibilityLabel="Bereich"
            />
            <View>
              {tab === RECENT && recentList}
              {tab === 'Projekte' && body}
              {tab === 'Notebooks' && notebookList}
              {tab === 'Rezepte' && recipeList}
            </View>
          </>
        )}
      </ScrollView>
      <RenameSheet
        title={isNaming ? '' : null}
        heading="Neues Projekt"
        saveLabel="Anlegen"
        onSave={(name) =>
          createGroup.mutate(
            { name },
            {
              onSuccess: (group) => openGroup(group.id),
              onError: (err) => Alert.alert('Nicht angelegt', err.message),
            }
          )
        }
        onClose={() => setNaming(false)}
      />
    </TabScreen>
  );
}

const RECENT = 'Zuletzt';
const AREAS = ['Projekte', 'Notebooks', 'Rezepte'];
const RECENT_SHOWN = 10;

/** Eine Karte: Bild oder Symbol, Name, darunter die Beschreibung in Grau. */
function EntryCard({
  title,
  detail,
  badge,
  onPress,
}: {
  title: string;
  detail: readonly (string | null | undefined)[];
  badge: ReactNode;
  onPress(): void;
}) {
  const surface = useProjectSurface();
  const detailText = detail.filter(Boolean).join(' · ');
  return (
    <ProjectCard>
      <ProjectListItem
        onPress={onPress}
        accessibilityLabel={detailText ? `${title}, ${detailText}` : title}
      >
        <View style={styles.entry}>
          {badge}
          <View style={styles.entryText}>
            <Text style={[styles.entryTitle, { color: surface.text }]} numberOfLines={1}>
              {title}
            </Text>
            {detailText ? (
              <Text style={[styles.entryDetail, { color: surface.muted }]} numberOfLines={1}>
                {detailText}
              </Text>
            ) : null}
          </View>
        </View>
      </ProjectListItem>
    </ProjectCard>
  );
}

const styles = StyleSheet.create({
  cards: { gap: 12 },
  entry: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 76 },
  entryText: { flex: 1 },
  entryTitle: { fontFamily: BODY_FONT, fontSize: 16, lineHeight: 22 },
  entryDetail: { fontFamily: BODY_FONT, fontSize: 14, lineHeight: 19 },
  footer: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 48 },
  footerText: { fontFamily: BODY_FONT, fontSize: 14 },
  // Reading measure on a tablet; a phone is narrower than the cap anyway.
  column: { width: '100%', maxWidth: CONTENT_MAX_WIDTH, alignSelf: 'center' },
  scrollContent: {
    paddingHorizontal: spacing.medium,
    paddingTop: spacing.xsmall,
    gap: spacing.medium,
    paddingBottom: spacing.xxlarge * 2,
  },
  centered: {
    alignItems: 'center',
    gap: spacing.medium,
    paddingVertical: spacing.xxlarge,
    paddingHorizontal: spacing.large,
  },
  centeredText: {
    fontFamily: BODY_FONT,
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
  },
  retryButton: {
    marginTop: spacing.small,
    paddingHorizontal: spacing.large,
    paddingVertical: spacing.small,
    borderRadius: borderRadius.medium,
  },
  retryButtonText: { ...typography.body, fontWeight: '600', color: colors.white },
});
