import { useUserLandesverbaende } from '@gruenerator/chat';
import { LANDESVERBAENDE } from '@gruenerator/shared/agents';
import { pickRecentEntries, sortGroups, splitArchivedGroups } from '@gruenerator/shared/groups';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useRouter, useScrollToTop } from 'expo-router';
import { Children, useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  useColorScheme,
  Pressable,
  RefreshControl,
  useWindowDimensions,
  type ScrollViewInstance,
} from 'react-native';

import { Button } from '../../components/common/Button';
import { useNeutralPageColor } from '../../components/common/NeutralBackdrop';
import { PageSearchField, SearchFab } from '../../components/common/SearchFab';
import { SkeletonBar, SkeletonGroup } from '../../components/common/Skeleton';
import { ScreenScaffold } from '../../components/navigation/ScreenScaffold';
import { useProjekteTone } from '../../components/projekte/projekteTone';
import { ProjektTile } from '../../components/projekte/ProjektTile';
import { MOBILE_SYSTEM_NOTEBOOKS } from '../../config/notebooksConfig';
import { useAddedRecipes } from '../../hooks/agents/useAddedRecipes';
import { useOwnRecipes } from '../../hooks/agents/useOwnRecipes';
import { useUserGroups, type GroupSummary } from '../../hooks/useGroups';
import { useItemUsage } from '../../hooks/useItemUsage';
import { useNotebookCollections } from '../../hooks/useNotebookCollections';
import { useTheme } from '../../hooks/useTheme';
import {
  colors,
  spacing,
  typography,
  borderRadius,
  lightTheme,
  darkTheme,
  BODY_FONT,
  HEADING_FONT_BOLD,
} from '../../theme';
import { CONTENT_MAX_WIDTH } from '../../theme/layout';
import { routeWithParams } from '../../types/routes';
import { formatRelativeDate } from '../../utils/date';

/**
 * Projekte — die mobile Ansicht dessen, was das Web Gruppen nennt.
 *
 * Was im Projekt selbst geht, steht in `[id]/info` (Stummschalten, Umbenennen,
 * Einladungslink, Rollen, Verlassen). Im Web bleiben: Projekt anlegen, Einladung
 * per E-Mail, Profilbild, Links und Anweisungen bearbeiten, Löschen, öffentliche
 * Projekte, Beitrittsanfragen und Sichtbarkeit. Ein Einladungslink funktioniert
 * weiter; `app/gruppen-join/[token]` fängt ihn ab.
 *
 * Die Suche ist ein runder Knopf unten rechts (wie im Workplace) und öffnet ihr
 * Feld dort, wo auf Start der Composer sitzt. Sie filtert Projekte, Notebooks
 * und Rezepte nach Namen; solange gesucht wird, fällt „Zuletzt“ weg. Die
 * Projekte selbst tragen keine Überschrift: das ist schon der Seitentitel.
 * Jeder Abschnitt öffnet mit zwei Reihen (wie „Deine Inhalte“ im Workplace),
 * „Mehr anzeigen“ zeigt den Rest; beim Suchen steht jeder Treffer da.
 */
export default function ProjekteScreen() {
  const colorScheme = useColorScheme();
  const theme = colorScheme === 'dark' ? darkTheme : lightTheme;
  const router = useRouter();
  const tone = useProjekteTone();
  // A second tap on the tab scrolls back to the top (Android; iOS does it natively).
  const scrollRef = useRef<ScrollViewInstance>(null);
  useScrollToTop(scrollRef);
  const pageColor = useNeutralPageColor();

  const [showArchived, setShowArchived] = useState(false);
  const [query, setQuery] = useState('');
  const needle = query.trim().toLocaleLowerCase('de');
  const searching = needle.length > 0;
  const matches = (name: string) => !searching || name.toLocaleLowerCase('de').includes(needle);
  const { data: groups = [], isPending, isRefetching, error, refetch } = useUserGroups();
  const { data: projectUsage } = useItemUsage('project');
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
  // Eigene und System-Notebooks: der Chat und der Notebook-Bildschirm verbuchen
  // beide (UUID bzw. Registry-Id), und `/notebook/[id]` öffnet beide.
  const recent = useMemo(
    () =>
      pickRecentEntries(
        groups,
        [
          ...notebooks.map((c) => ({ id: c.id, name: c.name })),
          ...MOBILE_SYSTEM_NOTEBOOKS.map((nb) => ({ id: nb.id, name: nb.title })),
        ],
        projectUsage,
        notebookUsage
      ),
    [groups, notebooks, projectUsage, notebookUsage]
  );
  // Web's grid: two squares across on a phone, three from tablet width.
  const { width } = useWindowDimensions();
  const inner = Math.min(width, CONTENT_MAX_WIDTH) - spacing.medium * 2;
  const columns = inner >= 560 ? 3 : 2;
  const tile = Math.floor((inner - GAP * (columns - 1)) / columns);
  const limit = searching ? Infinity : columns * COLLAPSED_ROWS;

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

  const shownNotebooks = notebooks.filter((c) => matches(c.name));
  const shownLvNotebooks = lvNotebooks.filter((nb) => matches(nb.title));
  const shownRecipes = recipes.filter((r) => matches(r.title));

  let body: ReactNode;
  if (isPending) {
    // The rows below, in outline: the same card, the same 44-dp avatar, the
    // same two lines of text. Five of them, which fills a phone screen without
    // claiming to know how many projects there are.
    body = (
      <SkeletonGroup style={styles.grid}>
        {[0, 1, 2, 3].map((i) => (
          <SkeletonBar key={i} width={tile} height={tile} radius={20} />
        ))}
      </SkeletonGroup>
    );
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
            { backgroundColor: tone.accent, opacity: pressed ? 0.85 : 1 },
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
          Projekte legst du am Rechner an oder trittst ihnen über einen Einladungslink bei.
        </Text>
      </View>
    );
  } else {
    const split = splitArchivedGroups(groups.filter((g) => matches(g.name)));
    const active = sortGroups(split.active, 'recommended', projectUsage ?? {});
    const archived = split.archived;
    const renderTiles = (list: GroupSummary[]) => (
      <TileGrid limit={limit}>
        {list.map((group) => (
          <ProjektTile
            key={group.id}
            group={group}
            meta={metaFor(group)}
            size={tile}
            onPress={() => openGroup(group.id)}
          />
        ))}
      </TileGrid>
    );
    body = (
      <>
        {active.length > 0
          ? renderTiles(active)
          : searching && (
              <Text style={[styles.emptyLine, { color: theme.textSecondary }]}>
                Kein Projekt passt zu „{query.trim()}“.
              </Text>
            )}
        {archived.length > 0 && (
          <View style={styles.archived}>
            <Pressable
              onPress={() => setShowArchived((v) => !v)}
              accessibilityRole="button"
              accessibilityState={{ expanded: showArchived }}
              style={styles.archivedHeader}
            >
              <Ionicons
                name={showArchived ? 'chevron-down' : 'chevron-forward'}
                size={16}
                color={theme.textSecondary}
              />
              <Text style={[styles.centeredText, { color: theme.textSecondary }]}>
                Archiviert ({archived.length})
              </Text>
            </Pressable>
            {(showArchived || searching) && renderTiles(archived)}
          </View>
        )}
      </>
    );
  }

  return (
    <ScreenScaffold pageColor={pageColor} title="Projekte">
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={[styles.column, styles.scrollContent]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={isRefetching} onRefresh={() => void refetch()} />
        }
      >
        <PageSearchField value={query} placeholder="Projekte durchsuchen …" onChange={setQuery} />
        {!searching && recent.length > 0 && (
          <View style={styles.section}>
            <SectionTitle title="Zuletzt" />
            <TileGrid limit={limit}>
              {recent.map((e) =>
                e.kind === 'project' ? (
                  <ProjektTile
                    key={e.key}
                    group={e.item}
                    meta={`Projekt · ${formatRelativeDate(new Date(e.usedAt))}`}
                    size={tile}
                    onPress={() => openGroup(e.item.id)}
                  />
                ) : (
                  <InfoTile
                    key={e.key}
                    size={tile}
                    icon="library-outline"
                    title={e.item.name}
                    meta={`Notebook · ${formatRelativeDate(new Date(e.usedAt))}`}
                    onPress={() => openNotebook(e.item.id, e.item.name)}
                  />
                )
              )}
            </TileGrid>
          </View>
        )}
        <View style={styles.section}>{body}</View>
        <View style={styles.section}>
          <SectionTitle title="Deine Notebooks" />
          {shownNotebooks.length + shownLvNotebooks.length > 0 ? (
            <TileGrid limit={limit}>
              {shownNotebooks.map((c) => (
                <InfoTile
                  key={c.id}
                  size={tile}
                  icon="library-outline"
                  title={c.name}
                  meta={c.description ?? ''}
                  onPress={() => openNotebook(c.id, c.name)}
                />
              ))}
              {shownLvNotebooks.map((nb) => (
                <InfoTile
                  key={nb.id}
                  size={tile}
                  icon="library-outline"
                  title={nb.title}
                  meta="Dein Landesverband"
                  onPress={() => openNotebook(nb.id, nb.title)}
                />
              ))}
            </TileGrid>
          ) : (
            !notebooksLoading && (
              <Text style={[styles.emptyLine, { color: theme.textSecondary }]}>
                {searching ? `Kein Notebook passt zu „${query.trim()}“.` : 'Noch keine Notebooks.'}
              </Text>
            )
          )}
        </View>
        <View style={styles.section}>
          <SectionTitle title="Deine Rezepte" />
          {shownRecipes.length > 0 ? (
            <TileGrid limit={limit}>
              {shownRecipes.map((r) => (
                <InfoTile
                  key={r.key}
                  size={tile}
                  icon="restaurant-outline"
                  title={r.title}
                  meta={r.meta}
                  onPress={() => openRecipe(r.mention)}
                />
              ))}
            </TileGrid>
          ) : recipesFailed ? (
            <Text style={[styles.emptyLine, { color: theme.textSecondary }]}>
              Deine Rezepte konnten nicht geladen werden.
            </Text>
          ) : (
            recipesLoaded && (
              <Text style={[styles.emptyLine, { color: theme.textSecondary }]}>
                {searching ? `Kein Rezept passt zu „${query.trim()}“.` : 'Noch keine Rezepte.'}
              </Text>
            )
          )}
        </View>
      </ScrollView>
      <SearchFab
        surface="projekte"
        placeholder="Projekte durchsuchen …"
        accessibilityLabel="Projekte durchsuchen"
        onChange={setQuery}
      />
    </ScreenScaffold>
  );
}

const GAP = spacing.small;
/** Rows a section opens on; „Mehr anzeigen“ shows the rest. */
const COLLAPSED_ROWS = 2;

/** A section's tiles, cut to `limit` until the person asks for the rest. */
function TileGrid({ limit, children }: { limit: number; children: ReactNode }) {
  const [expanded, setExpanded] = useState(false);
  const tiles = Children.toArray(children);
  const shown = expanded ? tiles : tiles.slice(0, limit);
  return (
    <>
      <View style={styles.grid}>{shown}</View>
      {shown.length < tiles.length && (
        <Button variant="outline" onPress={() => setExpanded(true)} style={styles.more}>
          Mehr anzeigen
        </Button>
      )}
    </>
  );
}

function SectionTitle({ title }: { title: string }) {
  const theme = useTheme();
  return (
    <Text accessibilityRole="header" style={[styles.sectionTitle, { color: theme.text }]}>
      {title}
    </Text>
  );
}

/** Square tile for notebooks and recipes in the Projekte tone, as on web. */
function InfoTile({
  size,
  icon,
  title,
  meta,
  onPress,
}: {
  size: number;
  icon: 'library-outline' | 'restaurant-outline';
  title: string;
  meta: string;
  onPress(): void;
}) {
  const tone = useProjekteTone();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={meta ? `${title}, ${meta}` : title}
      style={({ pressed }) => [
        styles.infoTile,
        {
          width: size,
          height: size,
          backgroundColor: tone.soft,
          opacity: pressed ? 0.8 : 1,
        },
      ]}
    >
      <Ionicons name={icon} size={22} color={tone.accent} />
      <View>
        <Text style={[styles.infoName, { color: tone.strong }]} numberOfLines={2}>
          {title}
        </Text>
        {meta ? (
          <Text style={[styles.infoMeta, { color: tone.desc }]} numberOfLines={1}>
            {meta}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: GAP },
  more: { alignSelf: 'center', marginTop: spacing.medium },
  section: { marginBottom: spacing.large },
  sectionTitle: { fontFamily: HEADING_FONT_BOLD, fontSize: 18, marginBottom: spacing.small },
  emptyLine: { fontFamily: BODY_FONT, fontSize: 14, lineHeight: 20 },
  infoTile: {
    borderRadius: 20,
    padding: 16,
    justifyContent: 'space-between',
  },
  infoName: { fontFamily: HEADING_FONT_BOLD, fontSize: 16, lineHeight: 20 },
  infoMeta: { fontFamily: BODY_FONT, fontSize: 13, marginTop: 2 },
  archived: { marginTop: spacing.large, gap: GAP },
  archivedHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.xsmall },
  // Reading measure on a tablet; a phone is narrower than the cap anyway.
  column: { width: '100%', maxWidth: CONTENT_MAX_WIDTH, alignSelf: 'center' },
  scrollContent: {
    paddingHorizontal: spacing.medium,
    paddingTop: spacing.xsmall,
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
