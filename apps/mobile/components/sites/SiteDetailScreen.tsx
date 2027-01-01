import { siteStatus } from '@gruenerator/contracts';
import { useAuthStore } from '@gruenerator/shared/stores';
import { Ionicons, type IoniconsIconName } from '@react-native-vector-icons/ionicons';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, useColorScheme, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useSitePosts } from '../../hooks/useSiteBlog';
import {
  useDeleteSite,
  usePublishSite,
  useSiteDraftStatus,
  useSiteFromList,
} from '../../hooks/useSites';
import { useTheme } from '../../hooks/useTheme';
import { copyToClipboard, openUrl } from '../../services/share';
import { useNoticeStore } from '../../stores/noticeStore';
import { BODY_FONT, HEADING_FONT_BOLD, colors } from '../../theme';
import { goBackOr } from '../../utils/navigation';
import { shareLink } from '../agentura/detail/DetailParts';
import { BottomSheet } from '../common/BottomSheet';
import { WebView } from '../common/WebView';

import {
  ActionButton,
  ActionMenu,
  BackButton,
  BarGroup,
  BarIconButton,
  ConfirmDialog,
  StateScreen,
  IS_IOS,
  MORE_ICON,
  SheetRow,
  TopBar,
  type MenuItem,
} from './chrome/SitesChrome';
import { SiteAddressSheet } from './SiteAddressSheet';
import { siteAddressLabel as addressLabel, siteLiveUrl } from './siteCards';
import {
  siteDetailSections,
  siteStatusLabel as statusLabel,
  type PublishOutcome,
} from './siteDetail';
import { SiteDomainSection } from './SiteDomainSection';
import { confirmDone } from './siteFeedback';
import { SiteMissingSheet } from './SiteMissingSheet';
import { SiteShareSection } from './SiteShareSection';
import { SiteThumbnail } from './SiteThumbnail';

const notifyError = (message: string) => useNoticeStore.getState().show('error', message);

/** The preview frame keeps the proportions of the design's phone (280 × 600). */
const FRAME_RATIO = 280 / 600;

type Sheet = 'access' | 'address' | 'domain' | 'add' | null;
type Confirm = 'offline' | 'delete' | null;

/**
 * One site outside the editor: the site itself in a phone frame, below it a sheet with its name,
 * status, „Bearbeiten“, „Veröffentlichen“ (or „Teilen“ when nothing is open) and one row for each
 * thing the site uses; „Hinzufügen“ holds the rest. Everything an admin manages besides content
 * (access, address, domain, offline, delete) sits in „⋯“. Texts, images and design stay in the
 * web editor (web viewer).
 */
export function SiteDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { site, publicOrigin, isLoading, isError, refetch } = useSiteFromList(id);
  const publish = usePublishSite(id);
  const remove = useDeleteSite(id);
  const posts = useSitePosts(id);
  const { status: draft, refetch: refetchDraft } = useSiteDraftStatus(id);
  // The draft changes in the web editor, so every return from there asks again.
  useFocusEffect(useCallback(() => void refetchDraft(), [refetchDraft]));
  const [menuOpen, setMenuOpen] = useState(false);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [addressOpen, setAddressOpen] = useState(false);
  const [missing, setMissing] = useState<string[] | null>(null);
  const [area, setArea] = useState<{ width: number; height: number } | null>(null);
  const theme = useTheme();
  const dark = useColorScheme() === 'dark';
  const insets = useSafeAreaInsets();
  const locale = useAuthStore((s) => s.locale);

  if (isLoading) return <StateScreen kind="loading" />;
  if (isError) {
    return (
      <StateScreen
        kind="message"
        message="Die Website konnte nicht geladen werden."
        actionLabel="Erneut versuchen"
        onAction={refetch}
      />
    );
  }
  if (!site) {
    return (
      <StateScreen
        kind="message"
        message="Website nicht gefunden."
        actionLabel="Zur Übersicht"
        onAction={() => router.back()}
      />
    );
  }

  const openEditor = (query = '') =>
    router.push({
      pathname: '/(fullscreen)/web-viewer',
      params: {
        path: `/sites/${encodeURIComponent(site.subdomain)}${query}`,
        title: site.site_title,
      },
    });
  const openBlog = () =>
    router.push({ pathname: '/(focused)/sites/blog/[id]', params: { id: site.id } });
  const openSettings = () => {
    setSheet(null);
    openEditor('?bereich=einstellungen');
  };

  const sections = siteDetailSections(site);
  const manage = sections.includes('publish');
  const status = siteStatus(site);
  const live = siteLiveUrl(site, publicOrigin);
  // The current draft from the Sites host; a server without it falls back to the live page.
  const previewUri = site.preview_url ?? live;
  const address = addressLabel(publicOrigin, site.subdomain);
  const addressLocked = site.last_published !== null;
  const hasChanges = draft?.has_changes === true;
  const canPublish = manage && status !== 'hidden' && (!site.is_published || hasChanges);
  const share = () => (live ? shareLink(live, site.site_title) : undefined);

  const copyLink = async (link: string) => {
    const copied = await copyToClipboard(link);
    setSheet(null);
    if (copied) confirmDone('Link kopiert');
    else notifyError('Der Link konnte nicht kopiert werden.');
  };
  const domainSection = (
    <SiteDomainSection
      siteId={site.id}
      onOpenEditor={() => {
        setSheet(null);
        openEditor();
      }}
    />
  );

  const onOutcome = (outcome: PublishOutcome, done: string, description?: string) => {
    if (outcome.kind === 'ok') confirmDone(done, description);
    else if (outcome.kind === 'not_ready') setMissing(outcome.messages);
    else if (outcome.kind === 'unavailable') notifyError(outcome.message);
    else notifyError('Das hat nicht geklappt. Bitte versuche es erneut.');
  };

  const publishNow = () =>
    publish.mutate(true, {
      onSuccess: (o) =>
        onOutcome(o, site.is_published ? 'Änderungen sind live' : 'Website ist live', address),
    });

  const takeOffline = () => {
    setConfirm(null);
    publish.mutate(false, { onSuccess: (o) => onOutcome(o, 'Website ist offline') });
  };

  const deleteSite = () => {
    setConfirm(null);
    remove.mutate(undefined, {
      onSuccess: () => {
        confirmDone('Website gelöscht', 'Sie liegt 30 Tage im Papierkorb.');
        router.back();
      },
      onError: (e) => notifyError(e.message),
    });
  };

  const manageItems: MenuItem[] = [];
  // With open changes „Veröffentlichen“ takes the place of the „Teilen“ button.
  if (live && canPublish) {
    manageItems.push({
      key: 'share',
      label: 'Teilen',
      icon: SHARE_ICON,
      onPress: share,
    });
  }
  if (sections.includes('share')) {
    manageItems.push({
      key: 'access',
      label: 'Zugriff',
      icon: 'people-outline',
      onPress: () => setSheet('access'),
    });
  }
  if (sections.includes('address') && !addressLocked) {
    manageItems.push({
      key: 'address',
      label: 'Adresse ändern',
      icon: 'link-outline',
      onPress: () => setAddressOpen(true),
    });
  }
  if (sections.includes('domain')) {
    manageItems.push({
      key: 'domain',
      label: 'Eigene Domain',
      icon: 'globe-outline',
      onPress: () => setSheet('domain'),
    });
  }
  if (manage && site.is_published) {
    manageItems.push({
      key: 'offline',
      label: 'Offline nehmen',
      icon: 'cloud-offline-outline',
      onPress: () => setConfirm('offline'),
    });
  }
  const dangerItems: MenuItem[] = sections.includes('delete')
    ? [
        {
          key: 'delete',
          label: 'Website löschen',
          icon: 'trash-outline',
          destructive: true,
          onPress: () => setConfirm('delete'),
        },
      ]
    : [];
  const hasMenu = manageItems.length + dangerItems.length > 0;

  const articleCount = posts.data?.posts.length ?? 0;
  const pageCount = draft?.page_count ?? 0;
  const frame =
    area === null
      ? null
      : (() => {
          const height = Math.min(600, area.height - 24, (area.width - 48) / FRAME_RATIO);
          return { height, width: height * FRAME_RATIO };
        })();

  return (
    <View style={[styles.root, { backgroundColor: dark ? theme.background : colors.neutral[700] }]}>
      <TopBar
        left={<BackButton onPress={() => goBackOr('/(focused)/sites')} filled />}
        right={
          <BarGroup filled>
            <BarIconButton
              icon="open-outline"
              label="Ansehen"
              disabled={!live}
              onPress={() => (live ? void openUrl(live) : undefined)}
            />
            {hasMenu ? (
              <BarIconButton
                icon={MORE_ICON}
                label="Mehr Aktionen"
                onPress={() => setMenuOpen(true)}
              />
            ) : null}
          </BarGroup>
        }
      />

      <View
        style={styles.stage}
        onLayout={(e) =>
          setArea({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })
        }
      >
        {frame ? (
          <View
            style={[styles.phone, { width: frame.width, height: frame.height }]}
            accessibilityLabel={`Vorschau von ${site.site_title}`}
          >
            <SiteThumbnail site={site} locale={locale} style={styles.preview} />
            {previewUri ? (
              <SitePageFrame key={previewUri} uri={previewUri} frameWidth={frame.width} />
            ) : null}
          </View>
        ) : null}
      </View>

      <View
        style={[
          styles.sheet,
          IS_IOS ? styles.sheetIos : styles.sheetAndroid,
          {
            backgroundColor: theme.card,
            paddingBottom: IS_IOS ? Math.max(insets.bottom - 8, 20) : insets.bottom + 20,
          },
        ]}
      >
        <Text style={[styles.title, { color: theme.text }]} numberOfLines={2}>
          {site.site_title}
        </Text>
        <Text style={[styles.address, { color: theme.textSecondary }]} numberOfLines={1}>
          {statusLabel(site, hasChanges)}
        </Text>
        <View style={styles.buttons}>
          <ActionButton
            icon="create-outline"
            label="Bearbeiten"
            onPress={() => openEditor()}
            style={styles.flex}
          />
          {canPublish ? (
            <ActionButton
              icon="cloud-upload-outline"
              label="Veröffentlichen"
              variant="outline"
              loading={publish.isPending}
              onPress={publishNow}
              style={styles.flex}
            />
          ) : (
            <ActionButton
              icon={SHARE_ICON}
              label="Teilen"
              variant="outline"
              disabled={!live}
              onPress={share}
              style={styles.flex}
            />
          )}
        </View>
        <View style={styles.rows}>
          {pageCount > 1 ? (
            <DetailRow
              icon="documents-outline"
              label="Seiten"
              value={String(pageCount)}
              onPress={() => openEditor()}
            />
          ) : null}
          {articleCount > 0 ? (
            <DetailRow
              icon="newspaper-outline"
              label="Blog"
              value={articleCount === 1 ? '1 Artikel' : `${articleCount} Artikel`}
              onPress={openBlog}
            />
          ) : null}
          <DetailRow
            icon="globe-outline"
            label="Adresse"
            value={address}
            {...(live || (manage && addressLocked)
              ? { onPress: () => setSheet('address') }
              : manage
                ? { onPress: () => setAddressOpen(true) }
                : {})}
          />
          {manage ? (
            <DetailRow icon="add" label="Hinzufügen" onPress={() => setSheet('add')} />
          ) : null}
        </View>
      </View>

      <ActionMenu
        visible={menuOpen}
        groups={[manageItems, dangerItems]}
        onClose={() => setMenuOpen(false)}
      />

      <ConfirmDialog
        visible={confirm === 'offline'}
        title="Website offline nehmen?"
        message="Deine Inhalte bleiben erhalten."
        actionLabel="Offline nehmen"
        onConfirm={takeOffline}
        onCancel={() => setConfirm(null)}
      />
      <ConfirmDialog
        visible={confirm === 'delete'}
        title="Website löschen?"
        message={`„${site.site_title}“ liegt danach 30 Tage im Papierkorb und lässt sich so lange wiederherstellen.`}
        actionLabel="Löschen"
        onConfirm={deleteSite}
        onCancel={() => setConfirm(null)}
      />

      <BottomSheet visible={sheet === 'access'} onClose={() => setSheet(null)} padded floating>
        <Text style={[styles.sheetTitle, { color: theme.text }]} accessibilityRole="header">
          Wer kann bearbeiten?
        </Text>
        <SiteShareSection site={site} />
      </BottomSheet>

      <BottomSheet visible={sheet === 'add'} onClose={() => setSheet(null)} padded floating>
        <Text style={[styles.sheetTitle, { color: theme.text }]} accessibilityRole="header">
          Hinzufügen
        </Text>
        {articleCount === 0 ? (
          <SheetRow
            icon="newspaper-outline"
            title="Blog"
            subtitle="Eigene Artikel auf deiner Website"
            onPress={() => {
              setSheet(null);
              openBlog();
            }}
          />
        ) : null}
        {pageCount > 1 ? null : (
          <SheetRow
            icon="documents-outline"
            title="Unterseiten"
            subtitle="Weitere Seiten neben der Startseite"
            onPress={openSettings}
          />
        )}
        <SheetRow
          icon="language-outline"
          title="Sprachen"
          subtitle="Übersetzungen und Leichte Sprache"
          onPress={openSettings}
        />
        <SheetRow
          icon="chatbubbles-outline"
          title="Chatbot"
          subtitle="Beantwortet Fragen zu deiner Website"
          onPress={openSettings}
          last
        />
      </BottomSheet>

      <BottomSheet visible={sheet === 'address'} onClose={() => setSheet(null)} padded floating>
        <Text style={[styles.sheetTitle, { color: theme.text }]} accessibilityRole="header">
          Adresse
        </Text>
        <Text selectable style={[styles.address, { color: theme.textSecondary }]}>
          {address}
        </Text>
        {live ? (
          <>
            <SheetRow
              icon="copy-outline"
              title="Link kopieren"
              onPress={() => void copyLink(live)}
              trailing={null}
            />
            <SheetRow icon={SHARE_ICON} title="Teilen" onPress={share} trailing={null} last />
          </>
        ) : null}
        {manage ? <View style={styles.sheetSection}>{domainSection}</View> : null}
      </BottomSheet>

      <BottomSheet visible={sheet === 'domain'} onClose={() => setSheet(null)} padded floating>
        {domainSection}
      </BottomSheet>

      <SiteAddressSheet
        siteId={site.id}
        current={addressOpen ? site.subdomain : null}
        host={addressLabel(publicOrigin, '')}
        onClose={() => setAddressOpen(false)}
      />

      <BottomSheet visible={missing !== null} onClose={() => setMissing(null)} padded floating>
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

const SHARE_ICON: IoniconsIconName =
  Platform.OS === 'ios' ? 'share-outline' : 'share-social-outline';

/** One thing the site uses: icon, name, its value. Without `onPress` it only informs. */
function DetailRow({
  icon,
  label,
  value,
  onPress,
}: {
  icon: IoniconsIconName;
  label: string;
  value?: string;
  onPress?: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : 'text'}
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        { borderTopColor: theme.border },
        pressed && styles.pressed,
      ]}
    >
      <Ionicons name={icon} size={22} color={theme.textGreen} />
      <Text style={[styles.rowLabel, { color: theme.text }]}>{label}</Text>
      {value ? (
        <Text style={[styles.rowValue, { color: theme.textSecondary }]} numberOfLines={1}>
          {value}
        </Text>
      ) : null}
      {onPress ? <Ionicons name="chevron-forward" size={20} color={theme.textSecondary} /> : null}
    </Pressable>
  );
}

/** The width the page lays itself out at: a real phone's, scaled down into the frame. */
const PAGE_WIDTH = 390;
const FRAME_BORDER = 6;

/**
 * The page in the phone frame, over the miniature, which shows until it has loaded. Scrolls, but
 * stays on its page: a link would leave the preview for a page a draft does not have yet;
 * „Ansehen“ is the way out.
 */
function SitePageFrame({ uri, frameWidth }: { uri: string; frameWidth: number }) {
  const [loaded, setLoaded] = useState(false);
  const scale = (frameWidth - 2 * FRAME_BORDER) / PAGE_WIDTH;
  return (
    <View style={[StyleSheet.absoluteFill, styles.pageClip, !loaded && styles.hidden]}>
      <WebView
        source={{ uri }}
        onLoadEnd={() => setLoaded(true)}
        onShouldStartLoadWithRequest={(req) => req.url === uri || req.isTopFrame === false}
        originWhitelist={__DEV__ ? ['https://*', 'http://*'] : ['https://*']}
        setSupportMultipleWindows={false}
        allowsLinkPreview={false}
        style={{
          width: PAGE_WIDTH,
          height: `${100 / scale}%`,
          transformOrigin: 'top left',
          transform: [{ scale }],
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  pressed: { opacity: 0.6 },
  stage: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  phone: {
    borderWidth: FRAME_BORDER,
    borderColor: colors.grey[950],
    borderRadius: 36,
    overflow: 'hidden',
    backgroundColor: colors.white,
  },
  preview: { flex: 1 },
  pageClip: { overflow: 'hidden', backgroundColor: colors.white },
  hidden: { opacity: 0 },
  sheet: { paddingTop: 24, paddingHorizontal: 20, gap: 6 },
  sheetIos: { marginHorizontal: 8, marginBottom: 8, borderRadius: 38 },
  sheetAndroid: { borderTopLeftRadius: 28, borderTopRightRadius: 28 },
  title: { fontFamily: HEADING_FONT_BOLD, fontSize: 28, lineHeight: 34 },
  sheetSection: { marginTop: 16 },
  address: { fontFamily: BODY_FONT, fontSize: 17, lineHeight: 24 },
  buttons: { flexDirection: 'row', gap: 10, marginTop: 14 },
  rows: { marginTop: 12 },
  row: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  rowLabel: { flexGrow: 1, fontFamily: BODY_FONT, fontSize: 17, fontWeight: '700' },
  rowValue: { flexShrink: 1, textAlign: 'right', fontFamily: BODY_FONT, fontSize: 17 },
  sheetTitle: { fontFamily: HEADING_FONT_BOLD, fontSize: 22, lineHeight: 28, marginBottom: 4 },
});
