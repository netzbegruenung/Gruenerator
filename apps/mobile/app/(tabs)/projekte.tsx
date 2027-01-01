import { useUserLandesverbaende } from '@gruenerator/chat';
import { LANDESVERBAENDE } from '@gruenerator/shared/agents';
import { pickRecentEntries, sortGroups, splitArchivedGroups } from '@gruenerator/shared/groups';
import { sortByUsage } from '@gruenerator/shared/utils';
import { Ionicons, type IoniconsIconName } from '@react-native-vector-icons/ionicons';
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
  type ScrollViewInstance,
} from 'react-native';

import { SkeletonBar, SkeletonGroup } from '../../components/common/Skeleton';
import { ScreenScaffold } from '../../components/navigation/ScreenScaffold';
import { groupColorTone } from '../../components/projekte/groupColorTone';
import { ProjectCard, ProjectListItem } from '../../components/projekte/ProjectList';
import { useProjectSurface } from '../../components/projekte/projectSurface';
import { GroupAvatar } from '../../components/workplace/GroupAvatar';
import { MOBILE_SYSTEM_NOTEBOOKS } from '../../config/notebooksConfig';
import { useAddedRecipes } from '../../hooks/agents/useAddedRecipes';
import { useOwnRecipes } from '../../hooks/agents/useOwnRecipes';
import { useUserGroups, type GroupSummary } from '../../hooks/useGroups';
import { useItemUsage } from '../../hooks/useItemUsage';
import { useNotebookCollections } from '../../hooks/useNotebookCollections';
import {
  colors,
  spacing,
  typography,
  borderRadius,
  lightTheme,
  darkTheme,
  BODY_FONT,
} from '../../theme';
import { CONTENT_MAX_WIDTH } from '../../theme/layout';
import { routeWithParams } from '../../types/routes';

/**
 * Projekte — die mobile Ansicht dessen, was das Web Gruppen nennt.
 *
 * Was im Projekt selbst geht, steht in `[id]/info` (Stummschalten, Umbenennen,
 * Einladungslink, Rollen, Verlassen). Im Web bleiben: Projekt anlegen, Einladung
 * per E-Mail, Profilbild, Links und Anweisungen bearbeiten, Löschen, öffentliche
 * Projekte, Beitrittsanfragen und Sichtbarkeit. Ein Einladungslink funktioniert
 * weiter; `app/gruppen-join/[token]` fängt ihn ab.
 *
 * Der Aufbau ist der der Web-Übersicht im Handy-Browser: „Zuletzt“, Projekte,
 * Notebooks und Rezepte untereinander, je Eintrag eine Karte. Ein Abschnitt zeigt
 * die ersten Karten, „Alle … anzeigen“ den Rest. Die Suche oben rechts filtert nach
 * Namen; dabei steht jeder Treffer da, und „Zuletzt“ tritt zurück.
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
  const [query, setQuery] = useState('');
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
        notebookUsage
      ),
    [groups, notebooks, projectUsage, notebookUsage]
  );

  const limit = searching ? Infinity : SHOWN;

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

  const shownNotebooks = notebookRows.filter((row) => matches(row.title));
  const shownRecipes = recipes.filter((r) => matches(r.title));

  const renderProject = (group: GroupSummary) => {
    const tone = groupColorTone(group.color, colorScheme === 'dark');
    return (
      <EntryCard
        key={group.id}
        title={group.name}
        detail={[metaFor(group), group.description]}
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
  const renderNotebook = (nb: { id: string; title: string; detail: string }) => (
    <EntryCard
      key={nb.id}
      title={nb.title}
      detail={[nb.detail]}
      badge={<IconBadge icon="library-outline" />}
      onPress={() => openNotebook(nb.id, nb.title)}
    />
  );

  let body: ReactNode;
  if (isPending || usageLoading) {
    // The cards below, in outline, without claiming to know how many there are.
    body = (
      <SkeletonGroup style={styles.cards}>
        {[0, 1, 2, 3, 4].map((i) => (
          <SkeletonBar key={i} width="100%" height={76} radius={24} />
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
          Projekte legst du am Rechner an oder trittst ihnen über einen Einladungslink bei.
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
          <Cards limit={searching ? Infinity : PROJECTS_SHOWN}>{active.map(renderProject)}</Cards>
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
              <Cards limit={Infinity}>{archived.map(renderProject)}</Cards>
            )}
          </>
        )}
      </>
    );
  }

  return (
    <ScreenScaffold
      pageColor={surface.page}
      title="Projekte"
      search={{ value: query, placeholder: 'Projekte durchsuchen …', onChange: setQuery }}
    >
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={[styles.column, styles.scrollContent]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={isRefetching} onRefresh={() => void refetch()} />
        }
      >
        {!searching && !usageLoading && recent.length > 0 && (
          <Section title="Zuletzt">
            <Cards limit={Infinity}>
              {recent.map((e) =>
                e.kind === 'project' ? renderProject(e.item) : renderNotebook(e.item)
              )}
            </Cards>
          </Section>
        )}
        <Section title="Projekte">{body}</Section>
        <Section title="Notebooks">
          {shownNotebooks.length > 0 ? (
            <Cards limit={limit}>{shownNotebooks.map(renderNotebook)}</Cards>
          ) : (
            !notebooksLoading && (
              <Note>
                {searching ? `Kein Notebook passt zu „${query.trim()}“.` : 'Noch keine Notebooks.'}
              </Note>
            )
          )}
        </Section>
        <Section title="Rezepte">
          {shownRecipes.length > 0 ? (
            <Cards limit={limit}>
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
              <Note>
                {searching ? `Kein Rezept passt zu „${query.trim()}“.` : 'Noch keine Rezepte.'}
              </Note>
            )
          )}
        </Section>
      </ScrollView>
    </ScreenScaffold>
  );
}

/** So viele Karten zeigt ein Abschnitt wie im Web; der Rest auf Wunsch. */
const PROJECTS_SHOWN = 8;
const SHOWN = 6;

function Section({ title, children }: { title: string; children: ReactNode }) {
  const surface = useProjectSurface();
  return (
    <View>
      <Text accessibilityRole="header" style={[styles.sectionTitle, { color: surface.text }]}>
        {title}
      </Text>
      {children}
    </View>
  );
}

/** Die Karten eines Abschnitts, auf `limit` gekürzt, bis die Person den Rest will. */
function Cards({ limit, children }: { limit: number; children: ReactNode }) {
  const surface = useProjectSurface();
  const [expanded, setExpanded] = useState(false);
  const cards = Children.toArray(children);
  return (
    <>
      <View style={styles.cards}>{expanded ? cards : cards.slice(0, limit)}</View>
      {cards.length > limit && (
        <Pressable
          onPress={() => setExpanded((v) => !v)}
          accessibilityRole="button"
          accessibilityState={{ expanded }}
          style={styles.footer}
        >
          <Text style={[styles.footerText, { color: surface.muted }]}>
            {expanded ? 'Weniger anzeigen' : `Alle ${cards.length} anzeigen`}
          </Text>
        </Pressable>
      )}
    </>
  );
}

function Note({ children }: { children: ReactNode }) {
  const surface = useProjectSurface();
  return <Text style={[styles.note, { color: surface.muted }]}>{children}</Text>;
}

/** Rundes Symbol für alles, was kein eigenes Bild hat (Notebooks, Rezepte). */
function IconBadge({ icon }: { icon: IoniconsIconName }) {
  const surface = useProjectSurface();
  return (
    <View style={[styles.iconBadge, { backgroundColor: surface.plate }]}>
      <Ionicons name={icon} size={20} color={surface.muted} />
    </View>
  );
}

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
  sectionTitle: { fontFamily: BODY_FONT, fontSize: 20, lineHeight: 26, marginBottom: 12 },
  cards: { gap: 12 },
  entry: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 76 },
  entryText: { flex: 1 },
  entryTitle: { fontFamily: BODY_FONT, fontSize: 16, lineHeight: 22 },
  entryDetail: { fontFamily: BODY_FONT, fontSize: 14, lineHeight: 19 },
  iconBadge: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footer: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 48 },
  footerText: { fontFamily: BODY_FONT, fontSize: 14 },
  note: { fontFamily: BODY_FONT, fontSize: 15, lineHeight: 21 },
  // Reading measure on a tablet; a phone is narrower than the cap anyway.
  column: { width: '100%', maxWidth: CONTENT_MAX_WIDTH, alignSelf: 'center' },
  scrollContent: {
    paddingHorizontal: spacing.medium,
    paddingTop: spacing.xsmall,
    gap: 32,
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
