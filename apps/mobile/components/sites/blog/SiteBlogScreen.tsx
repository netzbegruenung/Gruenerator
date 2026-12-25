import { type SiteListItem, type SitePostListItem } from '@gruenerator/contracts';
import { Ionicons, type IoniconsIconName } from '@react-native-vector-icons/ionicons';
import { useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { sitePostsQueryKey, useSitePosts } from '../../../hooks/useSiteBlog';
import { useSiteFromList } from '../../../hooks/useSites';
import { useTheme } from '../../../hooks/useTheme';
import { resolveWebUrl } from '../../../services/webOrigin';
import { BODY_FONT, HEADING_FONT_BOLD, colors } from '../../../theme';
import { goBackOr } from '../../../utils/navigation';
import { Hint } from '../../agentura/detail/DetailParts';
import { BackButton, GlassSurface, IS_IOS, StateScreen, TopBar } from '../chrome/SitesChrome';

import { openArticle, useNewArticle } from './blogNavigation';
import { articleTitle, articlesOf, type BlogTab as Tab } from './siteBlog';

const TABS: readonly { key: Tab; label: string; icon: IoniconsIconName }[] = [
  { key: 'open', label: 'Offen', icon: 'pencil' },
  { key: 'live', label: 'Live', icon: 'globe-outline' },
];

/** Every article of one website: the newest as a large card, the others as rows. */
export function SiteBlogScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { site, isLoading, isError, refetch } = useSiteFromList(id);

  if (isLoading) return <StateScreen kind="loading" />;
  if (isError || !site) {
    return (
      <StateScreen
        kind="message"
        message={isError ? 'Die Website konnte nicht geladen werden.' : 'Website nicht gefunden.'}
        actionLabel={isError ? 'Erneut versuchen' : 'Zurück'}
        onAction={isError ? refetch : () => router.back()}
      />
    );
  }
  return <ArticleList site={site} />;
}

function ArticleList({ site }: { site: SiteListItem }) {
  const theme = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const posts = useSitePosts(site.id);
  const newArticle = useNewArticle(site);
  const [tab, setTab] = useState<Tab>('open');

  // Back from an article or the web editor, titles and states may have changed.
  const focusedBefore = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (focusedBefore.current) {
        void queryClient.invalidateQueries({ queryKey: sitePostsQueryKey(site.id) });
      }
      focusedBefore.current = true;
    }, [queryClient, site.id])
  );

  const all = posts.data?.posts ?? [];
  const shown = articlesOf(all, tab);
  const [hero, ...rest] = shown;
  const open = (post: SitePostListItem) => openArticle(router, site, post.id);

  return (
    <View style={[styles.root, { backgroundColor: theme.background }]}>
      <TopBar
        left={<BackButton onPress={() => goBackOr('/(focused)/sites')} />}
        center={
          IS_IOS ? undefined : (
            <Text style={[styles.titleAndroid, { color: theme.text }]} accessibilityRole="header">
              Blog
            </Text>
          )
        }
      />
      <ScrollView
        contentContainerStyle={[styles.list, { paddingBottom: 116 + insets.bottom }]}
        refreshControl={
          <RefreshControl refreshing={posts.isRefetching} onRefresh={() => void posts.refetch()} />
        }
      >
        {IS_IOS ? (
          <Text style={[styles.titleIos, { color: theme.text }]} accessibilityRole="header">
            Blog
          </Text>
        ) : null}
        {posts.isLoading ? <ActivityIndicator style={styles.loading} /> : null}
        {posts.isError ? <Hint tone="error">Die Artikel konnten nicht geladen werden.</Hint> : null}
        {posts.data && shown.length === 0 ? (
          <Hint>
            {all.length === 0
              ? 'Noch keine Artikel.'
              : tab === 'open'
                ? 'Alles ist veröffentlicht.'
                : 'Noch nichts veröffentlicht.'}
          </Hint>
        ) : null}
        {hero ? <HeroArticle post={hero} onPress={() => open(hero)} /> : null}
        {rest.map((post) => (
          <ArticleRow key={post.id} post={post} onPress={() => open(post)} />
        ))}
      </ScrollView>

      <View style={[styles.dock, { bottom: insets.bottom + 12 }]} pointerEvents="box-none">
        <Segment value={tab} onChange={setTab} />
        {newArticle.allowed ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Neuer Artikel"
            accessibilityState={{ busy: newArticle.pending }}
            disabled={newArticle.pending}
            onPress={() => {
              void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              newArticle.start();
            }}
            style={({ pressed }) => [styles.fab, pressed && styles.pressed]}
          >
            {newArticle.pending ? (
              <ActivityIndicator color={colors.white} />
            ) : (
              <Ionicons name="add" size={32} color={colors.white} />
            )}
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

function Cover({ post, style }: { post: SitePostListItem; style: object }) {
  const theme = useTheme();
  if (post.coverImage) {
    return (
      <Image
        source={{ uri: resolveWebUrl(post.coverImage) }}
        style={style}
        contentFit="cover"
        cachePolicy="memory-disk"
        accessibilityIgnoresInvertColors
      />
    );
  }
  return (
    <View style={[style, styles.noCover, { backgroundColor: colors.primary[50] }]}>
      <Ionicons name="document-text-outline" size={28} color={theme.textGreen} />
    </View>
  );
}

function Changed({ post }: { post: SitePostListItem }) {
  if (post.status === 'draft') return <Text style={styles.meta}>Entwurf</Text>;
  if (post.hasUnpublishedChanges) return <Text style={styles.changed}>Geändert</Text>;
  return null;
}

function HeroArticle({ post, onPress }: { post: SitePostListItem; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.hero, pressed && styles.pressed]}
    >
      <Cover post={post} style={styles.heroImage} />
      <Text style={[styles.heroTitle, { color: theme.text }]} numberOfLines={2}>
        {articleTitle(post)}
      </Text>
      <Changed post={post} />
    </Pressable>
  );
}

function ArticleRow({ post, onPress }: { post: SitePostListItem; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <Cover post={post} style={styles.rowImage} />
      <View style={styles.rowText}>
        <Text style={[styles.rowTitle, { color: theme.text }]} numberOfLines={2}>
          {articleTitle(post)}
        </Text>
        <Changed post={post} />
      </View>
    </Pressable>
  );
}

/** „Offen | Live“ as a floating pill; the light-green indicator glides to the chosen half. */
function Segment({ value, onChange }: { value: Tab; onChange: (tab: Tab) => void }) {
  const [width, setWidth] = useState(0);
  const offset = useSharedValue(0);
  const half = (width - 8) / 2;
  useEffect(() => {
    offset.set(withSpring(value === 'live' ? half : 0, { duration: 350, dampingRatio: 0.8 }));
  }, [value, half, offset]);
  const indicator = useAnimatedStyle(() => ({ transform: [{ translateX: offset.get() }] }));

  return (
    <GlassSurface style={styles.segment}>
      <View
        style={styles.segmentInner}
        accessibilityRole="tablist"
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      >
        {width > 0 ? (
          <Animated.View style={[styles.indicator, { width: half }, indicator]} />
        ) : null}
        {TABS.map((t) => {
          const active = t.key === value;
          const color = active ? colors.primary[700] : colors.grey[600];
          return (
            <Pressable
              key={t.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              onPress={() => {
                if (active) return;
                void Haptics.selectionAsync();
                onChange(t.key);
              }}
              style={styles.segmentItem}
            >
              <Ionicons name={t.icon} size={20} color={color} />
              <Text style={[styles.segmentLabel, { color }]}>{t.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </GlassSurface>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  pressed: { opacity: 0.6 },
  loading: { marginTop: 32 },
  titleIos: { fontFamily: HEADING_FONT_BOLD, fontSize: 34, lineHeight: 41, marginBottom: 12 },
  titleAndroid: { fontFamily: HEADING_FONT_BOLD, fontSize: 26, lineHeight: 32 },
  list: { paddingTop: 4, paddingHorizontal: 20, gap: 16 },
  hero: { gap: 8, marginBottom: 8 },
  heroImage: { width: '100%', height: IS_IOS ? 236 : 270, borderRadius: 24 },
  heroTitle: { fontFamily: HEADING_FONT_BOLD, fontSize: 21, lineHeight: 28 },
  noCover: { alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  rowImage: { width: 72, height: 72, borderRadius: 16 },
  rowText: { flex: 1, gap: 2 },
  rowTitle: { fontFamily: BODY_FONT, fontSize: 17, lineHeight: 23, fontWeight: '700' },
  changed: {
    fontFamily: BODY_FONT,
    fontSize: 15,
    fontWeight: '700',
    color: colors.primary[600],
  },
  meta: { fontFamily: BODY_FONT, fontSize: 15, color: colors.grey[600] },
  dock: {
    position: 'absolute',
    left: 20,
    right: 20,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  segment: { flex: 1, height: 64, borderRadius: 999, overflow: 'hidden' },
  segmentInner: { flex: 1, flexDirection: 'row', padding: 4 },
  indicator: {
    position: 'absolute',
    top: 4,
    bottom: 4,
    left: 4,
    borderRadius: 999,
    backgroundColor: colors.primary[100],
  },
  segmentItem: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2 },
  segmentLabel: { fontFamily: BODY_FONT, fontSize: 13, fontWeight: '700' },
  fab: {
    width: 64,
    height: 64,
    borderRadius: IS_IOS ? 32 : 20,
    backgroundColor: colors.primary[600],
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000000',
    shadowOpacity: 0.2,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
});
