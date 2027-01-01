import {
  GLOBAL_SEARCH_MAX_QUERY_LENGTH,
  GLOBAL_SEARCH_MIN_QUERY_LENGTH,
  type GlobalSearchItem,
  type GlobalSearchResults,
  type GlobalSearchType,
} from '@gruenerator/contracts';
import { getContractsClient } from '@gruenerator/shared/api';
import { type IoniconsIconName } from '@react-native-vector-icons/ionicons';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { searchHitRoute } from '../../components/search/openSearchHit';
import { SearchBottomBar } from '../../components/search/SearchBottomBar';
import { SearchResultRow } from '../../components/search/SearchResultRow';
import { useTheme } from '../../hooks/useTheme';
import { BODY_FONT, HEADING_FONT_SEMIBOLD, borderRadius, spacing } from '../../theme';
import { threadRoute } from '../../utils/threadRoute';

/** Order, headings and filter chips of the result groups. */
const SECTIONS: {
  key: keyof GlobalSearchResults;
  type: GlobalSearchType;
  title: string;
  icon: IoniconsIconName;
  /** Docs and designs carry a subtype or format code as subtitle, not text. */
  showSubtitle: boolean;
}[] = [
  { key: 'chats', type: 'chat', title: 'Chats', icon: 'chatbubble-outline', showSubtitle: true },
  {
    key: 'docs',
    type: 'doc',
    title: 'Dokumente',
    icon: 'document-text-outline',
    showSubtitle: false,
  },
  { key: 'canvases', type: 'canvas', title: 'Designs', icon: 'image-outline', showSubtitle: false },
  {
    key: 'notebooks',
    type: 'notebook',
    title: 'Notebooks',
    icon: 'book-outline',
    showSubtitle: true,
  },
  { key: 'media', type: 'media', title: 'Medien', icon: 'images-outline', showSubtitle: true },
];

const RECENT_CHATS = 10;

/**
 * Everything of one's own in one search (`/api/global-search`, the same request
 * as the web's search), laid out like ChatGPT's app: filter chips on top, one
 * line of excerpt with the hit in bold, the field at the foot over the
 * keyboard, and the latest chats before anything is typed. Opened from the
 * magnifier at the foot of the drawer and from Tools.
 */
export default function SucheScreen() {
  const theme = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [text, setText] = useState('');
  const [filter, setFilter] = useState<GlobalSearchType | null>(null);
  const query = useDebounced(text.trim(), 250);
  const enabled = query.length >= GLOBAL_SEARCH_MIN_QUERY_LENGTH;

  const search = useQuery({
    queryKey: ['global-search', query, filter],
    enabled,
    queryFn: async () => {
      const res = await getContractsClient().globalSearch.search({
        query: {
          q: query.slice(0, GLOBAL_SEARCH_MAX_QUERY_LENGTH),
          ...(filter ? { type: filter } : {}),
        },
      });
      if (res.status !== 200) throw new Error('Suche fehlgeschlagen');
      return res.body;
    },
  });

  const recent = useQuery({
    queryKey: ['search-recent-chats'],
    enabled: !enabled,
    staleTime: 30_000,
    queryFn: async () => {
      const res = await getContractsClient().threads.list({ query: { limit: RECENT_CHATS } });
      if (res.status !== 200) throw new Error('Chats konnten nicht geladen werden.');
      // The list already leaves out temporary and friend chats.
      return res.body;
    },
  });

  const sections =
    enabled && search.data
      ? SECTIONS.filter((s) => (!filter || s.type === filter) && search.data.results[s.key].length)
      : [];

  const open = (item: GlobalSearchItem) => {
    const href = searchHitRoute(item);
    if (href) router.push(href);
  };

  let status: string | null = null;
  if (enabled && search.isError)
    status = 'Die Suche hat nicht geklappt. Versuch es gleich noch einmal.';
  else if (enabled && search.data && sections.length === 0)
    status = `Nichts gefunden zu „${query}“.`;
  // No latest chats (none yet, or they failed to load): say what can be searched.
  else if (!enabled && !recent.isLoading && !recent.data?.length)
    status = 'Chats, Dokumente, Designs, Notebooks und Medien durchsuchen.';

  return (
    <KeyboardAvoidingView
      behavior="padding"
      style={[styles.screen, { backgroundColor: theme.background, paddingTop: insets.top }]}
    >
      {enabled ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          style={styles.chipBar}
          contentContainerStyle={styles.chips}
        >
          {[{ type: null, title: 'Alle' }, ...SECTIONS].map((chip) => {
            const selected = chip.type === filter;
            return (
              <Pressable
                key={chip.title}
                onPress={() => setFilter(chip.type)}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                style={[styles.chip, selected && { backgroundColor: theme.surface }]}
              >
                <Text
                  style={[styles.chipText, { color: selected ? theme.text : theme.textSecondary }]}
                >
                  {chip.title}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}

      <ScrollView
        style={styles.list}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.content}
      >
        {(enabled ? search.isFetching && !search.data : recent.isLoading) ? (
          <ActivityIndicator style={styles.spinner} color={theme.textSecondary} />
        ) : null}
        {status ? (
          <Text style={[styles.status, { color: theme.textSecondary }]}>{status}</Text>
        ) : null}

        {!enabled && recent.data?.length ? (
          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: theme.textSecondary }]}>Letzte Chats</Text>
            {recent.data.map((thread) => (
              <SearchResultRow
                key={thread.id}
                icon="chatbubble-outline"
                title={thread.title || 'Unbenannter Chat'}
                snippet={null}
                query=""
                onPress={() =>
                  router.push(
                    threadRoute({
                      id: thread.id,
                      threadType: thread.threadType,
                      agentId: thread.agentId,
                      ...(thread.notebookCollectionIds
                        ? { notebookCollectionIds: thread.notebookCollectionIds }
                        : {}),
                    }).href
                  )
                }
              />
            ))}
          </View>
        ) : null}

        {sections.map((section) => (
          <View key={section.key} style={styles.section}>
            {filter ? null : (
              <Text style={[styles.sectionTitle, { color: theme.textSecondary }]}>
                {section.title}
              </Text>
            )}
            {search.data?.results[section.key].map((item) => (
              <SearchResultRow
                key={`${item.type}:${item.id}`}
                icon={section.icon}
                title={item.title}
                snippet={subtitleOf(item, section.showSubtitle)}
                query={query}
                thumbnailUrl={item.thumbnailUrl}
                onPress={() => open(item)}
              />
            ))}
          </View>
        ))}
      </ScrollView>

      <View style={[styles.bottom, { paddingBottom: Math.max(insets.bottom, spacing.small) }]}>
        <SearchBottomBar
          value={text}
          onChange={setText}
          onBack={() => router.back()}
          placeholder="Chats, Dokumente, Notebooks …"
        />
      </View>
    </KeyboardAvoidingView>
  );
}

/** An archived chat says so: opening it silently would look like a live one. */
function subtitleOf(item: GlobalSearchItem, showSubtitle: boolean): string | null {
  return (
    [item.archived ? 'Archiviert' : null, showSubtitle ? item.subtitle : null]
      .filter(Boolean)
      .join(' · ') || null
  );
}

function useDebounced(value: string, ms: number): string {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return debounced;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  chipBar: { flexGrow: 0 },
  chips: {
    gap: spacing.xsmall,
    paddingHorizontal: spacing.medium,
    paddingVertical: spacing.small,
  },
  chip: {
    paddingHorizontal: spacing.medium,
    paddingVertical: spacing.xsmall,
    borderRadius: borderRadius.full,
  },
  chipText: { fontFamily: BODY_FONT, fontSize: 16, fontWeight: '600' },
  list: { flex: 1 },
  content: { paddingBottom: spacing.medium },
  spinner: { marginTop: spacing.large },
  status: {
    fontFamily: BODY_FONT,
    fontSize: 15,
    textAlign: 'center',
    marginTop: spacing.large,
    marginHorizontal: spacing.large,
  },
  section: { marginTop: spacing.small },
  sectionTitle: {
    fontFamily: HEADING_FONT_SEMIBOLD,
    fontSize: 13,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginHorizontal: spacing.medium,
    marginBottom: spacing.xsmall,
  },
  bottom: { paddingHorizontal: spacing.medium, paddingTop: spacing.xsmall },
});
