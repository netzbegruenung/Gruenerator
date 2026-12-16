import { useQueryClient } from '@tanstack/react-query';
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useRef } from 'react';
import { ScrollView, View } from 'react-native';

import { sitePostsQueryKey, useSitePosts } from '../../../hooks/useSiteBlog';
import { useSiteFromList } from '../../../hooks/useSites';
import { useTheme } from '../../../hooks/useTheme';
import {
  DetailState,
  HeaderButtons,
  HeaderIconButton,
  Hint,
  detailStyles,
} from '../../agentura/detail/DetailParts';
import { ListGroup } from '../../common/ListRow';

import { ArticleRows, useNewArticle } from './SiteBlogSection';

import type { SiteListItem } from '@gruenerator/contracts';

/** Every article of one website, newest first; new articles from the header. */
export function SiteBlogScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { site, isLoading, isError, refetch } = useSiteFromList(id);

  if (isLoading) return <DetailState kind="loading" />;
  if (isError || !site) {
    return (
      <DetailState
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
  const queryClient = useQueryClient();
  const posts = useSitePosts(site.id);
  const newArticle = useNewArticle(site);

  // An article written in the web viewer is new or changed when the person comes back.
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
  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <Stack.Screen
        options={{
          title: 'Blog',
          headerRight: newArticle.allowed
            ? () => (
                <HeaderButtons>
                  <HeaderIconButton icon="add" label="Neuer Artikel" onPress={newArticle.start} />
                </HeaderButtons>
              )
            : undefined,
        }}
      />
      {posts.isLoading ? (
        <DetailState kind="loading" />
      ) : (
        <ScrollView contentContainerStyle={detailStyles.scrollContent}>
          {all.length > 0 ? (
            <ListGroup>
              <ArticleRows site={site} posts={all} />
            </ListGroup>
          ) : null}
          {posts.isError ? (
            <Hint tone="error">Die Artikel konnten nicht geladen werden.</Hint>
          ) : null}
          {posts.data && all.length === 0 ? <Hint>Noch keine Artikel.</Hint> : null}
        </ScrollView>
      )}
    </View>
  );
}
