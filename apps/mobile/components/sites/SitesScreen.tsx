import { siteQuota, siteSections, siteStatus, type SiteListItem } from '@gruenerator/contracts';
import { useAuthStore } from '@gruenerator/shared/stores';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useQueryClient } from '@tanstack/react-query';
import { Stack, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { useUserGroups } from '../../hooks/useGroups';
import { CHATBOTS_QUERY_KEY, SITES_LIST_QUERY_KEY, useSiteList } from '../../hooks/useSites';
import { useTheme } from '../../hooks/useTheme';
import { openUrl } from '../../services/share';
import { colors, spacing, typography } from '../../theme';
import { GRID_MAX_WIDTH } from '../../theme/layout';
import { BottomSheet } from '../common/BottomSheet';
import { Button } from '../common/Button';
import { ListRow } from '../common/ListRow';
import { RecentItemsSection } from '../common/RecentItemsSection';

import { ChatbotsSection } from './ChatbotsSection';
import { siteLiveUrl, toSiteCard } from './siteCards';
import { SiteStatusPill } from './SiteStatusPill';
import { SiteThumbnail } from './SiteThumbnail';

/**
 * Web's `/sites` overview on the phone, built like the Studio: the greeting, then the sites
 * as cards in web's sections. A card opens the site's detail screen; its menu jumps straight
 * into the web editor (web viewer), whose back button closes the viewer and lands here again.
 *
 * Every web path is written out as a `web-viewer` push: the API's allowlist test reads the
 * app's source for exactly that shape.
 */
export function SitesScreen() {
  const theme = useTheme();
  const router = useRouter();
  const queryClient = useQueryClient();
  const list = useSiteList();
  const groups = useUserGroups();
  const firstName = useAuthStore((s) => s.user?.display_name?.trim().split(/\s+/)[0] ?? null);
  const locale = useAuthStore((s) => s.locale);
  const [refreshing, setRefreshing] = useState(false);
  const [active, setActive] = useState<SiteListItem | null>(null);
  const afterClose = useRef<(() => void) | null>(null);

  // A site or Chatbot created or changed in the web viewer is fresh when the person comes back.
  // The first focus is the mount, which loads anyway.
  const focusedBefore = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (focusedBefore.current) {
        void queryClient.invalidateQueries({ queryKey: SITES_LIST_QUERY_KEY });
        void queryClient.invalidateQueries({ queryKey: CHATBOTS_QUERY_KEY });
      }
      focusedBefore.current = true;
    }, [queryClient])
  );

  const sites = list.data?.sites ?? null;
  const publicOrigin = list.data?.public_origin ?? null;
  const limit = list.data?.limit ?? 0;
  const canCreateInProject = (groups.data ?? []).some(
    (g) => g.isAdmin === true && !g.is_system && !g.archived_at
  );
  const quota = siteQuota({ sites: sites ?? [], limit, canCreateInProject });
  const sections = useMemo(() => (sites ? siteSections(sites) : []), [sites]);
  const byId = useMemo(() => new Map((sites ?? []).map((s) => [s.id, s])), [sites]);

  const open = (site: SiteListItem) =>
    router.push({
      pathname: '/(fullscreen)/web-viewer',
      params: { path: `/sites/${encodeURIComponent(site.subdomain)}`, title: site.site_title },
    });

  // The creator is the web page, like the editor it ends in.
  const create = () =>
    router.push({
      pathname: '/(fullscreen)/web-viewer',
      params: { path: '/sites/erstellen', title: 'Neue Website' },
    });

  const refresh = () => {
    setRefreshing(true);
    void queryClient.invalidateQueries({ queryKey: CHATBOTS_QUERY_KEY });
    void list.refetch().finally(() => setRefreshing(false));
  };

  const closeMenu = (then?: () => void) => {
    afterClose.current = then ?? null;
    setActive(null);
  };

  const shareLink = (url: string) =>
    void Share.share({ message: url, url }).catch(() =>
      Alert.alert('Teilen fehlgeschlagen', 'Bitte versuche es erneut.')
    );

  const canCreate = sites !== null && !quota.full;
  const activeLive = active ? siteLiveUrl(active, publicOrigin) : null;

  let body;
  if (list.isLoading) {
    body = <RecentItemsSection title={null} items={[]} isLoading onOpen={() => {}} />;
  } else if (list.isError || !sites) {
    body = (
      <View style={styles.message}>
        <Text style={[styles.messageTitle, { color: theme.text }]}>
          Deine Websites konnten nicht geladen werden
        </Text>
        <Button variant="outline" onPress={refresh}>
          Erneut versuchen
        </Button>
      </View>
    );
  } else if (sites.length === 0) {
    body = (
      <View style={styles.message}>
        <Text style={[styles.messageTitle, { color: theme.text }]}>Noch keine Website</Text>
        <Text style={[styles.hint, { color: theme.textSecondary }]}>
          Erstelle eine Website für deine Kandidatur oder dein Projekt.
        </Text>
        <Button onPress={create}>Website erstellen</Button>
      </View>
    );
  } else {
    body = sections.map((section, index) => (
      <View key={section.id} style={styles.section}>
        <RecentItemsSection
          // The own sites need no heading of their own: the greeting above already names them.
          title={section.id === 'sites-mine' ? null : section.title}
          items={section.sites.map((site) => toSiteCard(site, publicOrigin))}
          accent={colors.primary[600]}
          onOpen={(card) =>
            router.push({ pathname: '/(focused)/sites/[id]', params: { id: card.id } })
          }
          onActions={(card) => setActive(byId.get(card.id) ?? null)}
          renderThumbnail={(card, style) => {
            const site = byId.get(card.id);
            return site ? (
              <View>
                <SiteThumbnail site={site} locale={locale} style={style} />
                <SiteStatusPill status={siteStatus(site)} style={styles.pill} />
              </View>
            ) : null;
          }}
          headerRight={
            index === 0 ? (
              <Text style={[styles.hint, { color: theme.textSecondary }]}>
                {quota.ownCount} von {limit}
              </Text>
            ) : undefined
          }
        />
        {index === 0 && quota.full ? (
          <Text style={[styles.hint, { color: theme.textSecondary }]}>
            Du hast die Höchstzahl an Websites erreicht. Lösche eine, um eine neue anzulegen.
          </Text>
        ) : null}
      </View>
    ));
  }

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <Stack.Screen
        options={{
          headerRight: () =>
            canCreate ? (
              <Pressable
                onPress={create}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Neue Website"
                style={styles.headerButton}
              >
                <Ionicons name="add" size={24} color={theme.text} />
              </Pressable>
            ) : null,
        }}
      />
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={refresh}
            tintColor={colors.primary[600]}
          />
        }
      >
        <Text style={[styles.heading, { color: theme.text }]} accessibilityRole="header">
          {firstName ? `Deine Websites, ${firstName}` : 'Deine Websites'}
        </Text>
        {body}
        <ChatbotsSection />
      </ScrollView>

      <BottomSheet
        visible={active !== null}
        onClose={() => closeMenu()}
        onDismissed={() => {
          const next = afterClose.current;
          afterClose.current = null;
          next?.();
        }}
        padded
      >
        {active ? (
          <View>
            <ListRow
              icon="create-outline"
              title="Bearbeiten"
              last={!activeLive}
              onPress={() => closeMenu(() => open(active))}
            />
            {activeLive ? (
              <>
                <ListRow
                  icon="open-outline"
                  title="Live ansehen"
                  accessoryType="external"
                  onPress={() => closeMenu(() => void openUrl(activeLive))}
                />
                <ListRow
                  icon="share-outline"
                  title="Link teilen"
                  accessoryType="none"
                  last
                  onPress={() => closeMenu(() => shareLink(activeLive))}
                />
              </>
            ) : null}
          </View>
        ) : null}
      </BottomSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  headerButton: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  content: {
    width: '100%',
    maxWidth: GRID_MAX_WIDTH,
    alignSelf: 'center',
    paddingTop: spacing.small,
    paddingBottom: spacing.xxlarge,
    paddingHorizontal: spacing.medium,
    gap: spacing.large,
  },
  heading: { ...typography.h3, textAlign: 'center' },
  section: { gap: spacing.small },
  pill: { position: 'absolute', left: spacing.xsmall, bottom: spacing.xsmall },
  message: { alignItems: 'center', gap: spacing.medium, paddingTop: spacing.large },
  messageTitle: { ...typography.h4, textAlign: 'center' },
  hint: { ...typography.body, textAlign: 'center' },
});
