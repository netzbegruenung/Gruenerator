import { type FriendId } from '@gruenerator/contracts';
import {
  FRIENDS_LIST_KEY,
  useFriendLatest,
  useFriendLvPosts,
  useFriends,
} from '@gruenerator/shared/hooks';
import { type BriefingNewsList } from '@gruenerator/shared/monitor';
import { berlinDay } from '@gruenerator/shared/utils';
import { useQueryClient } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  useColorScheme,
  useWindowDimensions,
  View,
} from 'react-native';

import { NewsSkeleton } from '../../components/briefing/BriefingSkeleton';
import { NewsBody } from '../../components/briefing/NewsCard';
import { KeywordsBody, ThemenBody, XTrendsBody } from '../../components/briefing/SignalCards';
import { FriendBlock, FriendError } from '../../components/friends/FriendBlock';
import { dayTeaser, FriendDay } from '../../components/friends/FriendDay';
import { FriendLvPosts } from '../../components/friends/FriendLvPosts';
import { FriendRow } from '../../components/friends/FriendRow';
import { useFriendStage } from '../../components/friends/useFriendStage';
import { HEADER_TITLE_STYLE } from '../../components/navigation/stackHeader';
import {
  SubpageScreen,
  UnderHeader,
  useHeaderOverlap,
} from '../../components/navigation/SubpageScreen';
import { TOPIC_LABELS } from '../../config/topicConfig';
import { useMonitorLocale } from '../../hooks/monitor/monitorLocale';
import { useBriefingNews } from '../../hooks/monitor/useBriefingNews';
import { useMonitorSnapshot } from '../../hooks/monitor/useMonitor';
import { useEditFriendSettings } from '../../hooks/useEditFriendSettings';
import { useContentColumn } from '../../hooks/useLayout';
import { useTabBarClearance } from '../../hooks/useTabBarClearance';
import { useTheme } from '../../hooks/useTheme';
import { BODY_FONT, spacing } from '../../theme';

const PAGE = {
  light: { page: '#fafcfb', card: '#ffffff' },
  dark: { page: '#1d2220', card: '#2a302d' },
};

const GROALA_ROWS = ['tag', 'themen', 'wichtig', 'gruene', 'landesverbaende'] as const;
const SOLI_ROWS = ['posts', 'keywords', 'trends'] as const;
type RowId = (typeof GROALA_ROWS)[number] | (typeof SOLI_ROWS)[number];

/** The header of a block: as much of the figure has to show as web asks for (40 %). */
const HEADER = 118;

const top3 = (names: string[]) => names.slice(0, 3).join(', ');
const newsTeaser = ({ pending, items }: BriefingNewsList, empty: string) =>
  pending
    ? null
    : items.length === 0
      ? empty
      : `${items.length} Meldung${items.length === 1 ? '' : 'en'}`;

/**
 * Groala and Soli on one page, top right on Start. Each with what it gathers
 * (the rows of web's `/friends`, all closed at first), its chat and the switch
 * for its messages.
 */
export default function FriendsScreen() {
  const theme = useTheme();
  const tone = PAGE[useColorScheme() === 'dark' ? 'dark' : 'light'];
  const column = useContentColumn('reading');
  const clearance = useTabBarClearance(spacing.xxlarge);
  const queryClient = useQueryClient();
  const locale = useMonitorLocale();
  const day = berlinDay(new Date());

  const friends = useFriends();
  const groala = friends.data?.find((f) => f.id === 'assistenz');
  const soli = friends.data?.find((f) => f.id === 'social');
  const groalaSettings = useEditFriendSettings('assistenz').settings.data;
  const soliSettings = useEditFriendSettings('social').settings.data;
  // While the settings load, the list says whether it writes by itself.
  const on: Record<FriendId, boolean> = {
    assistenz: !!groala && (groalaSettings?.proactive ?? groala.proactive ?? false),
    social: !!soli && (soliSettings?.proactive ?? soli.proactive ?? false),
  };

  const latest = useFriendLatest('assistenz', on.assistenz);
  // In Österreich gibt es keine Landesverbände mit Instagram-Bestand.
  const wantsPosts = locale !== 'at' && !!soli;
  const posts = useFriendLvPosts(wantsPosts);
  const snapshot = useMonitorSnapshot(locale);
  const news = useBriefingNews(locale);

  const [openRows, setOpenRows] = useState<ReadonlySet<RowId>>(new Set());
  const row = (id: RowId) => ({
    open: openRows.has(id),
    onToggle: () =>
      setOpenRows((now) => {
        const next = new Set(now);
        if (!next.delete(id)) next.add(id);
        return next;
      }),
  });

  const stage = useFriendStage(on);

  // Which figure is on screen: measured here, where the scrolling happens.
  const { height } = useWindowDimensions();
  const overlap = useHeaderOverlap();
  const scrollY = useRef(0);
  const tops = useRef<Partial<Record<FriendId, number>>>({});
  const { see } = stage;
  const look = useCallback(() => {
    for (const id of ['assistenz', 'social'] as const) {
      const top = tops.current[id];
      if (top === undefined) continue;
      const y = top - scrollY.current;
      // The bar on top takes about 100 pt, so count what is below it.
      see(id, y > -HEADER * 0.6 && y < height - 100 - HEADER * 0.4);
    }
  }, [see, height]);
  useEffect(look, [look]);
  const block = (id: FriendId, children: ReactNode) => (
    <View
      onLayout={(e) => {
        tops.current[id] = e.nativeEvent.layout.y;
        look();
      }}
    >
      {children}
    </View>
  );

  const [refreshing, setRefreshing] = useState(false);
  const refresh = () => {
    setRefreshing(true);
    void Promise.all([
      queryClient.invalidateQueries({ queryKey: ['monitor'] }),
      queryClient.invalidateQueries({ queryKey: FRIENDS_LIST_KEY }),
    ]).finally(() => setRefreshing(false));
  };

  const pick = <T,>(value: (s: NonNullable<typeof snapshot.data>) => T, empty: T): T | null =>
    snapshot.data ? value(snapshot.data) : snapshot.isPending ? null : empty;
  const topics = pick((s) => s.topics, []);
  const keywords = pick((s) => s.keywords, []);
  const trends = pick((s) => s.socialTrends, []);
  const signal = (body: ReactNode) =>
    snapshot.isError && !snapshot.data ? (
      <FriendError
        text="Das ließ sich gerade nicht laden."
        onRetry={() => void snapshot.refetch()}
      />
    ) : (
      body
    );
  const newsRow = (id: RowId, title: string, list: BriefingNewsList, empty: string) => (
    <FriendRow title={title} teaser={newsTeaser(list, 'Gerade keine Meldungen')} {...row(id)}>
      {news.error && list.items.length === 0 ? (
        <FriendError text="Das ließ sich gerade nicht laden." onRetry={news.refetch} />
      ) : (
        <NewsBody list={list} emptyText={empty} open />
      )}
    </FriendRow>
  );

  const briefing =
    latest.data && groalaSettings?.friendId === 'assistenz'
      ? { data: latest.data, settings: groalaSettings, day }
      : null;

  return (
    <SubpageScreen title="Friends" pageColor={tone.page}>
      <Stack.Screen
        options={{
          headerTitle: () => (
            <View style={styles.title} accessible accessibilityRole="header">
              <Text style={[styles.titleText, { color: theme.text }]}>Friends</Text>
              <Text style={[styles.beta, { color: theme.text, borderColor: theme.border }]}>
                Testphase
              </Text>
            </View>
          ),
        }}
      />
      <UnderHeader>
        <ScrollView
          contentContainerStyle={[column, styles.content, { paddingBottom: clearance }]}
          scrollEventThrottle={100}
          onScroll={(e) => {
            scrollY.current = e.nativeEvent.contentOffset.y + overlap;
            stage.scrolled();
            look();
          }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
        >
          {block(
            'assistenz',
            <FriendBlock
              friendId="assistenz"
              on={on.assistenz}
              open={GROALA_ROWS.some((id) => openRows.has(id))}
              day={day}
              cardColor={tone.card}
              stage={stage}
            >
              {on.assistenz && (
                <FriendRow
                  first
                  optional
                  title="Groalas Übersicht"
                  teaser={briefing && dayTeaser(briefing)}
                  {...row('tag')}
                >
                  {briefing ? (
                    <FriendDay {...briefing} locale={locale} />
                  ) : latest.isError ? (
                    <FriendError
                      text="Das ließ sich gerade nicht laden."
                      onRetry={() => void latest.refetch()}
                    />
                  ) : (
                    <NewsSkeleton />
                  )}
                </FriendRow>
              )}
              <FriendRow
                first={!on.assistenz}
                title="Themen"
                teaser={
                  topics &&
                  top3(
                    [...topics]
                      .sort((a, b) => b.articleCount - a.articleCount)
                      .map((t) => TOPIC_LABELS[t.topic])
                  )
                }
                {...row('themen')}
              >
                {signal(<ThemenBody topics={topics} open />)}
              </FriendRow>
              {newsRow('wichtig', 'Heute wichtig', news.important, 'Gerade keine Meldungen.')}
              {newsRow(
                'gruene',
                'Über die Grünen',
                news.greens,
                'Keine Berichte über die Grünen in den letzten 24 Stunden.'
              )}
              {news.landesverbaende &&
                newsRow(
                  'landesverbaende',
                  'Landesverbände',
                  news.landesverbaende,
                  'Die Landesverbände haben in den letzten sieben Tagen nichts veröffentlicht.'
                )}
            </FriendBlock>
          )}

          {block(
            'social',
            <FriendBlock
              friendId="social"
              on={on.social}
              open={SOLI_ROWS.some((id) => openRows.has(id))}
              day={day}
              cardColor={tone.card}
              stage={stage}
            >
              {wantsPosts && posts.data?.posts.length !== 0 && (
                <FriendRow
                  first
                  title="Zuletzt aus den Landesverbänden"
                  teaser={posts.data ? top3(posts.data.posts.map((p) => p.landesverband)) : null}
                  {...row('posts')}
                >
                  {posts.data ? (
                    <FriendLvPosts posts={posts.data.posts} locale={locale} />
                  ) : posts.isError ? (
                    <FriendError
                      text="Das ließ sich gerade nicht laden."
                      onRetry={() => void posts.refetch()}
                    />
                  ) : (
                    <NewsSkeleton />
                  )}
                </FriendRow>
              )}
              <FriendRow
                first={!wantsPosts || posts.data?.posts.length === 0}
                title="Keywords"
                teaser={
                  keywords &&
                  top3([...keywords].sort((a, b) => b.count - a.count).map((k) => k.keyword))
                }
                {...row('keywords')}
              >
                {signal(<KeywordsBody keywords={keywords} open />)}
              </FriendRow>
              <FriendRow
                title="X-Trends"
                teaser={
                  trends && top3([...trends].sort((a, b) => a.rank - b.rank).map((t) => t.name))
                }
                {...row('trends')}
              >
                {signal(
                  <XTrendsBody
                    trends={trends}
                    keywords={snapshot.data?.keywords ?? []}
                    greensTitles={news.greensArticles.map((a) => a.title)}
                    locale={locale}
                    open
                  />
                )}
              </FriendRow>
            </FriendBlock>
          )}
        </ScrollView>
      </UnderHeader>
    </SubpageScreen>
  );
}

const styles = StyleSheet.create({
  content: { paddingTop: 18, gap: 30 },
  title: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  titleText: HEADER_TITLE_STYLE,
  beta: {
    fontFamily: BODY_FONT,
    fontSize: 13,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
});
