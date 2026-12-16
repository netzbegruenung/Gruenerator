import {
  GLOBAL_SEARCH_MAX_QUERY_LENGTH,
  GLOBAL_SEARCH_MIN_QUERY_LENGTH,
  type GlobalSearchItem,
  type GlobalSearchResults,
} from '@gruenerator/contracts';
import { getContractsClient } from '@gruenerator/shared/api';
import { Ionicons, type IoniconsIconName } from '@react-native-vector-icons/ionicons';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { SearchField } from '../../components/agentura/SearchField';
import { ScreenScaffold } from '../../components/navigation/ScreenScaffold';
import { searchHitRoute } from '../../components/search/openSearchHit';
import { useTheme } from '../../hooks/useTheme';
import { BODY_FONT, HEADING_FONT_SEMIBOLD, spacing } from '../../theme';

/** Order and headings of the result groups. */
const SECTIONS: {
  key: keyof GlobalSearchResults;
  title: string;
  icon: IoniconsIconName;
  /** Docs and designs carry a subtype or format code as subtitle, not text. */
  showSubtitle: boolean;
}[] = [
  { key: 'chats', title: 'Chats', icon: 'chatbubble-outline', showSubtitle: true },
  { key: 'docs', title: 'Dokumente', icon: 'document-text-outline', showSubtitle: false },
  { key: 'canvases', title: 'Designs', icon: 'image-outline', showSubtitle: false },
  { key: 'notebooks', title: 'Notebooks', icon: 'book-outline', showSubtitle: true },
  { key: 'media', title: 'Medien', icon: 'images-outline', showSubtitle: true },
];

/**
 * Everything of one's own in one search (`/api/global-search`, the same request
 * as the web's search). Opened from the magnifier at the foot of the drawer,
 * the way ChatGPT's app does it: a search tab on the bar would take a fifth of
 * its width for something used now and then.
 */
export default function SucheScreen() {
  const theme = useTheme();
  const router = useRouter();
  const [text, setText] = useState('');
  const query = useDebounced(text.trim(), 250);
  const enabled = query.length >= GLOBAL_SEARCH_MIN_QUERY_LENGTH;

  const search = useQuery({
    queryKey: ['global-search', query],
    enabled,
    queryFn: async () => {
      const res = await getContractsClient().globalSearch.search({
        query: { q: query.slice(0, GLOBAL_SEARCH_MAX_QUERY_LENGTH) },
      });
      if (res.status !== 200) throw new Error('Suche fehlgeschlagen');
      return res.body;
    },
  });

  const sections =
    enabled && search.data ? SECTIONS.filter((s) => search.data.results[s.key].length) : [];

  const open = (item: GlobalSearchItem) => {
    const href = searchHitRoute(item);
    if (href) router.push(href);
  };

  let status: string | null = null;
  if (!enabled) status = 'Chats, Dokumente, Designs, Notebooks und Medien durchsuchen.';
  else if (search.isError) status = 'Die Suche hat nicht geklappt. Versuch es gleich noch einmal.';
  else if (search.data && sections.length === 0) status = `Nichts gefunden zu „${query}“.`;

  return (
    <ScreenScaffold title="Suche" onBack={() => router.back()} headerRight={null}>
      <View style={styles.field}>
        <SearchField
          value={text}
          onChange={setText}
          placeholder="Chats, Dokumente, Notebooks …"
          autoFocus
        />
      </View>
      <ScrollView
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.content}
      >
        {enabled && search.isFetching && !search.data ? (
          <ActivityIndicator style={styles.spinner} color={theme.textSecondary} />
        ) : null}
        {status ? (
          <Text style={[styles.status, { color: theme.textSecondary }]}>{status}</Text>
        ) : null}
        {sections.map((section) => (
          <View key={section.key} style={styles.section}>
            <Text style={[styles.sectionTitle, { color: theme.textSecondary }]}>
              {section.title}
            </Text>
            {search.data?.results[section.key].map((item) => (
              <Pressable
                key={`${item.type}:${item.id}`}
                onPress={() => open(item)}
                accessibilityRole="button"
                style={({ pressed }) => [styles.row, pressed && { backgroundColor: theme.border }]}
              >
                <Ionicons name={section.icon} size={22} color={theme.textSecondary} />
                <View style={styles.rowText}>
                  <Text style={[styles.title, { color: theme.text }]} numberOfLines={1}>
                    {item.title}
                  </Text>
                  {subtitleOf(item, section.showSubtitle) ? (
                    <Text
                      style={[styles.subtitle, { color: theme.textSecondary }]}
                      numberOfLines={2}
                    >
                      {subtitleOf(item, section.showSubtitle)}
                    </Text>
                  ) : null}
                </View>
              </Pressable>
            ))}
          </View>
        ))}
      </ScrollView>
    </ScreenScaffold>
  );
}

/** An archived chat says so: opening it silently would look like a live one. */
function subtitleOf(item: GlobalSearchItem, showSubtitle: boolean): string {
  return [item.archived ? 'Archiviert' : null, showSubtitle ? item.subtitle : null]
    .filter(Boolean)
    .join(' · ');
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
  field: { paddingHorizontal: spacing.medium, paddingBottom: spacing.small },
  content: { paddingBottom: spacing.large },
  spinner: { marginTop: spacing.large },
  status: {
    fontFamily: BODY_FONT,
    fontSize: 15,
    textAlign: 'center',
    marginTop: spacing.large,
    marginHorizontal: spacing.large,
  },
  section: { marginTop: spacing.medium },
  sectionTitle: {
    fontFamily: HEADING_FONT_SEMIBOLD,
    fontSize: 13,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginHorizontal: spacing.medium,
    marginBottom: spacing.xsmall,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.medium,
    paddingHorizontal: spacing.medium,
    paddingVertical: spacing.small,
  },
  rowText: { flex: 1 },
  title: { fontFamily: BODY_FONT, fontSize: 16, fontWeight: '600' },
  subtitle: { fontFamily: BODY_FONT, fontSize: 14, marginTop: 2 },
});
