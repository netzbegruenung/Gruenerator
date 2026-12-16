import { siteStatus } from '@gruenerator/contracts';
import { useAuthStore } from '@gruenerator/shared/stores';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert, ScrollView, StyleSheet, View } from 'react-native';

import { useDeleteSite, usePublishSite, useSiteFromList } from '../../hooks/useSites';
import { useTheme } from '../../hooks/useTheme';
import { openUrl } from '../../services/share';
import { useNoticeStore } from '../../stores/noticeStore';
import { borderRadius } from '../../theme';
import {
  DetailSection,
  DetailState,
  Hint,
  detailStyles,
  shareLink,
} from '../agentura/detail/DetailParts';
import { BottomSheet } from '../common/BottomSheet';
import { ListButtonRow, ListGroup, ListRow } from '../common/ListRow';

import { SiteBlogSection } from './blog/SiteBlogSection';
import { SiteAddressSheet } from './SiteAddressSheet';
import { siteAddressLabel as addressLabel, siteLiveUrl } from './siteCards';
import {
  siteDetailSections,
  siteStatusLabel as statusLabel,
  type PublishOutcome,
} from './siteDetail';
import { SiteDomainSection } from './SiteDomainSection';
import { confirmDone } from './siteFeedback';
import { SiteHeader, type SiteAction } from './SiteHeader';
import { SiteMissingSheet } from './SiteMissingSheet';
import { SiteShareSection } from './SiteShareSection';
import { SiteThumbnail } from './SiteThumbnail';

const notifyError = (message: string) => useNoticeStore.getState().show('error', message);

/**
 * One site outside the editor: open it, see it live, and, for its admins, what the web editor's
 * menu offers besides content — publish, address, sharing, domain status, delete. Everything here
 * is a REST call; texts, images and design stay in the editor (web viewer).
 */
export function SiteDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { site, publicOrigin, isLoading, isError, refetch } = useSiteFromList(id);
  const publish = usePublishSite(id);
  const remove = useDeleteSite(id);
  const [addressOpen, setAddressOpen] = useState(false);
  const [missing, setMissing] = useState<string[] | null>(null);
  const theme = useTheme();
  const locale = useAuthStore((s) => s.locale);

  if (isLoading) return <DetailState kind="loading" />;
  if (isError) {
    return (
      <DetailState
        kind="message"
        message="Die Website konnte nicht geladen werden."
        actionLabel="Erneut versuchen"
        onAction={refetch}
      />
    );
  }
  if (!site) {
    return (
      <DetailState
        kind="message"
        message="Website nicht gefunden."
        actionLabel="Zur Übersicht"
        onAction={() => router.back()}
      />
    );
  }

  const openEditor = () =>
    router.push({
      pathname: '/(fullscreen)/web-viewer',
      params: { path: `/sites/${encodeURIComponent(site.subdomain)}`, title: site.site_title },
    });

  const sections = siteDetailSections(site);
  const status = siteStatus(site);
  const live = siteLiveUrl(site, publicOrigin);
  const address = addressLabel(publicOrigin, site.subdomain);
  const addressLocked = site.last_published !== null;

  const onOutcome = (outcome: PublishOutcome, done: string, description?: string) => {
    if (outcome.kind === 'ok') confirmDone(done, description);
    else if (outcome.kind === 'not_ready') setMissing(outcome.messages);
    else if (outcome.kind === 'unavailable') notifyError(outcome.message);
    else notifyError('Das hat nicht geklappt. Bitte versuche es erneut.');
  };

  const publishNow = () =>
    publish.mutate(true, { onSuccess: (o) => onOutcome(o, 'Website ist live', address) });

  const unpublish = () =>
    Alert.alert('Offline nehmen?', 'Die Website ist danach nicht mehr öffentlich erreichbar.', [
      { text: 'Abbrechen', style: 'cancel' },
      {
        text: 'Offline nehmen',
        style: 'destructive',
        onPress: () =>
          publish.mutate(false, { onSuccess: (o) => onOutcome(o, 'Website ist offline') }),
      },
    ]);

  const confirmDelete = () =>
    Alert.alert(
      'Website löschen?',
      `„${site.site_title}“ landet 30 Tage im Papierkorb und ist so lange wiederherstellbar.`,
      [
        { text: 'Abbrechen', style: 'cancel' },
        {
          text: 'Löschen',
          style: 'destructive',
          onPress: () =>
            remove.mutate(undefined, {
              onSuccess: () => {
                confirmDone('Website gelöscht', 'Sie liegt 30 Tage im Papierkorb.');
                router.back();
              },
              onError: (e) => notifyError(e.message),
            }),
        },
      ]
    );

  const isAdmin = sections.includes('publish');
  const canPublish = isAdmin && !site.is_published && status !== 'hidden';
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
      onPress: () => (live ? shareLink(live, site.site_title) : undefined),
      disabled: !live,
    },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <Stack.Screen options={{ title: site.site_title }} />
      <ScrollView contentContainerStyle={detailStyles.scrollContent}>
        <SiteThumbnail site={site} locale={locale} large style={styles.thumbnail} />
        <SiteHeader
          title={site.site_title}
          address={address}
          status={status}
          statusLabel={statusLabel(site)}
          project={site.group?.name ?? null}
          actions={actions}
        />

        {isAdmin && (site.is_published || status === 'hidden') ? (
          <DetailSection title="Veröffentlichung">
            {site.is_published ? (
              <ListGroup>
                <ListButtonRow
                  title="Offline nehmen"
                  destructive
                  disabled={publish.isPending}
                  last
                  onPress={unpublish}
                />
              </ListGroup>
            ) : null}
            {status === 'hidden' ? (
              <Hint>
                Die Website wurde ausgeblendet und kann gerade nicht veröffentlicht werden.
              </Hint>
            ) : null}
          </DetailSection>
        ) : null}

        {sections.includes('address') && !addressLocked ? (
          <DetailSection title="Adresse">
            <ListGroup>
              <ListRow
                icon="link-outline"
                title={address}
                last
                onPress={() => setAddressOpen(true)}
              />
            </ListGroup>
            <Hint>Änderbar bis zum ersten Veröffentlichen.</Hint>
          </DetailSection>
        ) : null}

        <SiteBlogSection site={site} />

        {sections.includes('share') ? <SiteShareSection site={site} /> : null}

        {sections.includes('domain') ? (
          <SiteDomainSection siteId={site.id} onOpenEditor={openEditor} />
        ) : null}

        {sections.includes('delete') ? (
          <ListGroup>
            <ListButtonRow
              title="Website löschen"
              destructive
              disabled={remove.isPending}
              last
              onPress={confirmDelete}
            />
          </ListGroup>
        ) : (
          <Hint>Veröffentlichen, Teilen und Löschen können nur Admins dieser Website.</Hint>
        )}
      </ScrollView>

      <SiteAddressSheet
        siteId={site.id}
        current={addressOpen ? site.subdomain : null}
        host={addressLabel(publicOrigin, '')}
        onClose={() => setAddressOpen(false)}
      />

      <BottomSheet visible={missing !== null} onClose={() => setMissing(null)} padded>
        <SiteMissingSheet
          messages={missing ?? []}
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

const styles = StyleSheet.create({
  thumbnail: { width: '100%', aspectRatio: 16 / 9, borderRadius: borderRadius.large },
});
