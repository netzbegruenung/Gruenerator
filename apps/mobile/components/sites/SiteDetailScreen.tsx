import { SITE_ADDRESS_LOCKED_MESSAGE, SITE_STATUS_LABEL, siteStatus } from '@gruenerator/contracts';
import { useAuthStore } from '@gruenerator/shared/stores';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { AccessibilityInfo, Alert, ScrollView, StyleSheet, View } from 'react-native';

import { useDeleteSite, usePublishSite, useSiteFromList } from '../../hooks/useSites';
import { useTheme } from '../../hooks/useTheme';
import { openUrl } from '../../services/share';
import { useNoticeStore } from '../../stores/noticeStore';
import { borderRadius } from '../../theme';
import {
  DetailHero,
  DetailSection,
  DetailState,
  Hint,
  detailStyles,
  shareLink,
} from '../agentura/detail/DetailParts';
import { BottomSheet } from '../common/BottomSheet';
import { Button } from '../common/Button';
import { ListGroup, ListRow } from '../common/ListRow';

import { SiteAddressSheet } from './SiteAddressSheet';
import { siteLiveUrl } from './siteCards';
import { siteDetailSections, type PublishOutcome } from './siteDetail';
import { SiteDomainSection } from './SiteDomainSection';
import { SiteShareSection } from './SiteShareSection';
import { SiteThumbnail } from './SiteThumbnail';

const notifyError = (message: string) => useNoticeStore.getState().show('error', message);

/** `https://grsites.de` → `grsites.de/anna`. */
function addressLabel(publicOrigin: string | null, subdomain: string): string {
  const host = publicOrigin ? publicOrigin.replace(/^https?:\/\//, '').replace(/\/$/, '') : null;
  return host ? `${host}/${subdomain}` : subdomain;
}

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

  const onOutcome = (outcome: PublishOutcome, done: string) => {
    if (outcome.kind === 'ok') AccessibilityInfo.announceForAccessibility(done);
    else if (outcome.kind === 'not_ready') setMissing(outcome.messages);
    else if (outcome.kind === 'unavailable') notifyError(outcome.message);
    else notifyError('Das hat nicht geklappt. Bitte versuche es erneut.');
  };

  const togglePublish = () => {
    if (!site.is_published) {
      publish.mutate(true, { onSuccess: (o) => onOutcome(o, 'Website veröffentlicht') });
      return;
    }
    Alert.alert('Offline nehmen?', 'Die Website ist danach nicht mehr öffentlich erreichbar.', [
      { text: 'Abbrechen', style: 'cancel' },
      {
        text: 'Offline nehmen',
        style: 'destructive',
        onPress: () =>
          publish.mutate(false, {
            onSuccess: (o) => onOutcome(o, 'Veröffentlichung zurückgezogen'),
          }),
      },
    ]);
  };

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
                AccessibilityInfo.announceForAccessibility(
                  'Website gelöscht – Sie liegt 30 Tage im Papierkorb.'
                );
                router.back();
              },
              onError: (e) => notifyError(e.message),
            }),
        },
      ]
    );

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <Stack.Screen options={{ title: site.site_title }} />
      <ScrollView contentContainerStyle={detailStyles.scrollContent}>
        <SiteThumbnail site={site} locale={locale} large style={styles.thumbnail} />
        <DetailHero
          iconKey={null}
          glyph={false}
          title={site.site_title}
          lines={[
            site.group
              ? `${SITE_STATUS_LABEL[status]} · ${site.group.name}`
              : SITE_STATUS_LABEL[status],
            address,
          ]}
        />

        <View style={detailStyles.actions}>
          <Button onPress={openEditor}>Bearbeiten</Button>
        </View>

        {live ? (
          <ListGroup>
            <ListRow icon="open-outline" title="Live ansehen" onPress={() => void openUrl(live)} />
            <ListRow
              icon="share-outline"
              title="Link teilen"
              last
              onPress={() => shareLink(live, site.site_title)}
            />
          </ListGroup>
        ) : null}

        {sections.includes('publish') ? (
          <DetailSection title="Veröffentlichung">
            <ListGroup>
              <ListRow
                icon={site.is_published ? 'cloud-offline-outline' : 'cloud-upload-outline'}
                title={site.is_published ? 'Offline nehmen' : 'Veröffentlichen'}
                value={SITE_STATUS_LABEL[status]}
                disabled={publish.isPending || status === 'hidden'}
                last
                onPress={togglePublish}
              />
            </ListGroup>
            {status === 'hidden' ? (
              <Hint>
                Die Website wurde ausgeblendet und kann gerade nicht veröffentlicht werden.
              </Hint>
            ) : null}
          </DetailSection>
        ) : null}

        {sections.includes('address') ? (
          <DetailSection title="Adresse">
            <ListGroup>
              <ListRow
                icon="link-outline"
                title={address}
                last
                {...(addressLocked ? {} : { onPress: () => setAddressOpen(true) })}
              />
            </ListGroup>
            {addressLocked ? <Hint>{SITE_ADDRESS_LOCKED_MESSAGE}</Hint> : null}
          </DetailSection>
        ) : null}

        {sections.includes('share') ? <SiteShareSection site={site} /> : null}

        {sections.includes('domain') ? (
          <SiteDomainSection siteId={site.id} onOpenEditor={openEditor} />
        ) : null}

        {sections.includes('delete') ? (
          <ListGroup>
            <ListRow
              icon="trash-outline"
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
        <View style={{ gap: 12 }}>
          <DetailSection title="Vor dem Veröffentlichen fehlt noch">
            {(missing ?? []).map((message) => (
              <Hint key={message}>{`• ${message}`}</Hint>
            ))}
          </DetailSection>
          <Button
            onPress={() => {
              setMissing(null);
              openEditor();
            }}
          >
            Im Editor beheben
          </Button>
        </View>
      </BottomSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  thumbnail: { width: '100%', aspectRatio: 16 / 9, borderRadius: borderRadius.large },
});
