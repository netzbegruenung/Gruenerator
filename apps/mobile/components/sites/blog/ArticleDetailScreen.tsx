import { siteCapabilities, type SiteListItem, type SitePostListItem } from '@gruenerator/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Alert, ScrollView, View } from 'react-native';

import {
  sitePostsQueryKey,
  useDeleteSitePost,
  usePublishSitePost,
  useSitePosts,
} from '../../../hooks/useSiteBlog';
import { useSiteFromList } from '../../../hooks/useSites';
import { useTheme } from '../../../hooks/useTheme';
import { openUrl } from '../../../services/share';
import { useNoticeStore } from '../../../stores/noticeStore';
import {
  DetailSection,
  DetailState,
  Hint,
  detailStyles,
  shareLink,
} from '../../agentura/detail/DetailParts';
import { BottomSheet } from '../../common/BottomSheet';
import { ListButtonRow, ListGroup } from '../../common/ListRow';
import { siteAddressLabel } from '../siteCards';
import { type PublishOutcome } from '../siteDetail';
import { confirmDone } from '../siteFeedback';
import { SiteHeader, type SiteAction } from '../SiteHeader';
import { SiteMissingSheet } from '../SiteMissingSheet';

import { articleLiveUrl, articleStatus, articleStatusLabel, articleTitle } from './siteBlog';
import { openBlogEditor } from './SiteBlogSection';

const notifyError = (message: string) => useNoticeStore.getState().show('error', message);

/**
 * One article outside the editor, like a website's screen: open it in the web editor, see it
 * live, share it, and, for the website's admins, publish, take offline and delete.
 */
export function ArticleDetailScreen() {
  const { postId, site: siteId } = useLocalSearchParams<{ postId: string; site: string }>();
  const router = useRouter();
  const sites = useSiteFromList(siteId);
  const posts = useSitePosts(siteId);
  const queryClient = useQueryClient();

  // Back from the web editor, the article's title, text and state may have changed.
  const focusedBefore = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (focusedBefore.current) {
        void queryClient.invalidateQueries({ queryKey: sitePostsQueryKey(siteId) });
      }
      focusedBefore.current = true;
    }, [queryClient, siteId])
  );

  if (sites.isLoading || posts.isLoading) return <DetailState kind="loading" />;
  if (sites.isError || posts.isError) {
    return (
      <DetailState
        kind="message"
        message="Der Artikel konnte nicht geladen werden."
        actionLabel="Erneut versuchen"
        onAction={() => {
          sites.refetch();
          void posts.refetch();
        }}
      />
    );
  }
  const post = posts.data?.posts.find((p) => p.id === postId) ?? null;
  if (!sites.site || !post) {
    return (
      <DetailState
        kind="message"
        message="Artikel nicht gefunden."
        actionLabel="Zurück"
        onAction={() => router.back()}
      />
    );
  }
  return <ArticleDetail site={sites.site} post={post} publicOrigin={sites.publicOrigin} />;
}

function ArticleDetail({
  site,
  post,
  publicOrigin,
}: {
  site: SiteListItem;
  post: SitePostListItem;
  publicOrigin: string | null;
}) {
  const router = useRouter();
  const theme = useTheme();
  const publish = usePublishSitePost(site.id);
  const remove = useDeleteSitePost(site.id);
  const [missing, setMissing] = useState<string[] | null>(null);

  const isAdmin = siteCapabilities(site).manage;
  const title = articleTitle(post);
  const live = articleLiveUrl(site, post, publicOrigin);
  const address = `${siteAddressLabel(publicOrigin, site.subdomain)}/blog/${post.slug}`;
  const openEditor = () => openBlogEditor(router, site, post.id);

  const onOutcome = (outcome: PublishOutcome, done: string, description?: string) => {
    if (outcome.kind === 'ok') confirmDone(done, description);
    else if (outcome.kind === 'not_ready') setMissing(outcome.messages);
    else if (outcome.kind === 'unavailable') notifyError(outcome.message);
    else notifyError('Das hat nicht geklappt. Bitte versuche es erneut.');
  };

  const publishNow = () =>
    publish.mutate(
      { postId: post.id, rev: post.rev, publish: true },
      {
        onSuccess: (o) =>
          onOutcome(
            o,
            'Artikel ist veröffentlicht',
            site.is_published ? undefined : 'Online, sobald auch die Website veröffentlicht ist.'
          ),
      }
    );

  const unpublish = () =>
    Alert.alert('Offline nehmen?', 'Der Artikel wird wieder ein Entwurf.', [
      { text: 'Abbrechen', style: 'cancel' },
      {
        text: 'Offline nehmen',
        style: 'destructive',
        onPress: () =>
          publish.mutate(
            { postId: post.id, rev: post.rev, publish: false },
            { onSuccess: (o) => onOutcome(o, 'Artikel ist offline') }
          ),
      },
    ]);

  const confirmDelete = () =>
    Alert.alert(
      'Artikel löschen?',
      `„${title}“ landet 30 Tage im Papierkorb und ist so lange als Entwurf wiederherstellbar.`,
      [
        { text: 'Abbrechen', style: 'cancel' },
        {
          text: 'Löschen',
          style: 'destructive',
          onPress: () =>
            remove.mutate(post.id, {
              onSuccess: () => {
                confirmDone('Artikel gelöscht', 'Er liegt 30 Tage im Papierkorb.');
                router.back();
              },
              onError: (e) => notifyError(e.message),
            }),
        },
      ]
    );

  const canPublish = isAdmin && post.status === 'draft';
  const actions: SiteAction[] = [
    { icon: 'create-outline', label: 'Bearbeiten', primary: true, onPress: openEditor },
    canPublish
      ? {
          icon: 'cloud-upload-outline',
          label: 'Veröffentlichen',
          onPress: publishNow,
          loading: publish.isPending,
        }
      : {
          icon: 'open-outline',
          label: 'Ansehen',
          onPress: () => (live ? void openUrl(live) : undefined),
          disabled: !live,
        },
    {
      icon: 'share-outline',
      label: 'Teilen',
      onPress: () => (live ? shareLink(live, title) : undefined),
      disabled: !live,
    },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <Stack.Screen options={{ title }} />
      <ScrollView contentContainerStyle={detailStyles.scrollContent}>
        <SiteHeader
          title={title}
          address={address}
          status={articleStatus(post)}
          statusLabel={articleStatusLabel(post)}
          project={null}
          actions={actions}
        />
        {post.excerpt ? <Hint>{post.excerpt}</Hint> : null}

        {isAdmin && post.status === 'published' ? (
          <DetailSection title="Veröffentlichung">
            <ListGroup>
              {post.hasUnpublishedChanges ? (
                <ListButtonRow
                  title="Änderungen veröffentlichen"
                  disabled={publish.isPending}
                  onPress={publishNow}
                />
              ) : null}
              <ListButtonRow
                title="Offline nehmen"
                destructive
                disabled={publish.isPending}
                last
                onPress={unpublish}
              />
            </ListGroup>
            {site.is_published ? null : (
              <Hint>Online ist der Artikel erst, wenn auch die Website veröffentlicht ist.</Hint>
            )}
          </DetailSection>
        ) : null}

        {isAdmin ? (
          <ListGroup>
            <ListButtonRow
              title="Artikel löschen"
              destructive
              disabled={remove.isPending}
              last
              onPress={confirmDelete}
            />
          </ListGroup>
        ) : (
          <Hint>Veröffentlichen und Löschen können nur Admins dieser Website.</Hint>
        )}
      </ScrollView>

      <BottomSheet visible={missing !== null} onClose={() => setMissing(null)} padded>
        <SiteMissingSheet
          messages={missing ?? []}
          lead="Bevor der Artikel online geht, fehlt:"
          onClose={() => setMissing(null)}
          onFix={() => {
            setMissing(null);
            openEditor();
          }}
        />
      </BottomSheet>
    </View>
  );
}
