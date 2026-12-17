import {
  SITE_POST_EXCERPT_MAX,
  SITE_POST_TITLE_MAX,
  siteCapabilities,
  type SiteListItem,
  type SitePost,
  type UpdateSitePostBody,
} from '@gruenerator/contracts';
import { Ionicons, type IoniconsIconName } from '@react-native-vector-icons/ionicons';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { LinearGradient } from 'expo-linear-gradient';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Keyboard,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  type TextInputInstance,
  View,
} from 'react-native';
import { KeyboardAwareScrollView, KeyboardStickyView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  useDeleteSitePost,
  usePublishSitePost,
  useSitePost,
  useUpdateSitePost,
} from '../../../hooks/useSiteBlog';
import { useSiteFromList } from '../../../hooks/useSites';
import { useTheme } from '../../../hooks/useTheme';
import { uploadToMediaShare } from '../../../services/mediaUpload';
import { openUrl } from '../../../services/share';
import { resolveWebUrl } from '../../../services/webOrigin';
import { useNoticeStore } from '../../../stores/noticeStore';
import { BODY_FONT, HEADING_FONT_BOLD, colors } from '../../../theme';
import { goBackOr } from '../../../utils/navigation';
import { shareLink } from '../../agentura/detail/DetailParts';
import { BottomSheet } from '../../common/BottomSheet';
import {
  ActionButton,
  ActionMenu,
  BackButton,
  BarGroup,
  BarIconButton,
  ConfirmDialog,
  StateScreen,
  GlassSurface,
  IS_IOS,
  MORE_ICON,
  SheetRow,
  TopBar,
  type MenuItem,
} from '../chrome/SitesChrome';
import { type PublishOutcome } from '../siteDetail';
import { confirmDone } from '../siteFeedback';

import {
  docKey,
  newImageBlock,
  newTextBlock,
  toArticleDoc,
  toEditorBlocks,
  toggleHeading,
  toggleList,
  type EditorBlock,
} from './articleBlocks';
import { ArticleBlocksView, activeBlockStyle } from './ArticleBlocksView';
import { openBlogEditor } from './blogNavigation';
import { articleLiveUrl, articleTitle } from './siteBlog';

const notifyError = (message: string) => useNoticeStore.getState().show('error', message);

/** Where the cursor is: title, excerpt or a block. */
type Focus = 'title' | 'excerpt' | string;

/** A picked image as the site's image value (the same `/api/share/…/preview` the web stores). */
async function pickAndUpload(): Promise<string | null> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    quality: 0.9,
  });
  const asset = result.canceled ? null : result.assets[0];
  if (!asset) return null;
  const token = await uploadToMediaShare(
    asset.uri,
    asset.fileName ?? 'bild.jpg',
    asset.mimeType ?? 'image/jpeg',
    'upload'
  );
  return token ? `/api/share/${token}/preview` : null;
}

/** One article in the app's own editor. */
export function ArticleDetailScreen() {
  const {
    postId,
    site: siteId,
    neu,
  } = useLocalSearchParams<{
    postId: string;
    site: string;
    neu?: string;
  }>();
  const router = useRouter();
  const sites = useSiteFromList(siteId);
  const post = useSitePost(siteId, postId);
  // A conflict reloads the article: a new generation starts the editor afresh.
  const [generation, setGeneration] = useState(0);

  if (sites.isLoading || post.isLoading) return <StateScreen kind="loading" />;
  if (sites.isError || post.isError) {
    return (
      <StateScreen
        kind="message"
        message="Der Artikel konnte nicht geladen werden."
        actionLabel="Erneut versuchen"
        onAction={() => {
          sites.refetch();
          void post.refetch();
        }}
      />
    );
  }
  if (!sites.site || !post.data) {
    return (
      <StateScreen
        kind="message"
        message="Artikel nicht gefunden."
        actionLabel="Zurück"
        onAction={() => router.back()}
      />
    );
  }
  return (
    <ArticleEditor
      key={generation}
      site={sites.site}
      post={post.data}
      publicOrigin={sites.publicOrigin}
      fresh={neu === '1'}
      onReload={() => void post.refetch().then(() => setGeneration((g) => g + 1))}
    />
  );
}

interface Snapshot {
  title: string;
  excerpt: string;
  coverImage: string;
  body: string;
}

const snapshotOf = (post: SitePost): Snapshot => ({
  title: post.title,
  excerpt: post.excerpt,
  coverImage: post.coverImage,
  body: docKey(post.body),
});

function ArticleEditor({
  site,
  post,
  publicOrigin,
  fresh,
  onReload,
}: {
  site: SiteListItem;
  post: SitePost;
  publicOrigin: string | null;
  fresh: boolean;
  onReload: () => void;
}) {
  const router = useRouter();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const update = useUpdateSitePost(site.id, post.id);
  const publish = usePublishSitePost(site.id);
  const remove = useDeleteSitePost(site.id);

  const [title, setTitle] = useState(post.title);
  const [excerpt, setExcerpt] = useState(post.excerpt);
  const [coverImage, setCoverImage] = useState(post.coverImage);
  const [blocks, setBlocks] = useState<EditorBlock[]>(() => toEditorBlocks(post.body));
  const [focus, setFocus] = useState<Focus | null>(null);
  const [uploading, setUploading] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirm, setConfirm] = useState<'offline' | 'delete' | null>(null);
  const [missing, setMissing] = useState<{ messages: string[]; fields: string[] } | null>(null);
  const [saved, setSaved] = useState<Snapshot>(() => snapshotOf(post));
  const rev = useRef(post.rev);
  // Set when the screen's edits are dropped (article deleted or reloaded): nothing to save then.
  const discarded = useRef(false);
  const inputs = useRef(new Map<string, TextInputInstance>());
  const titleInput = useRef<TextInputInstance>(null);
  const excerptInput = useRef<TextInputInstance>(null);
  const pendingFocus = useRef<string | null>(null);

  const canEdit = site.role !== 'viewer';
  const manage = siteCapabilities(site).manage;
  const live = articleLiveUrl(site, post, publicOrigin);

  const changes = (): Partial<UpdateSitePostBody> => {
    const body = docKey(toArticleDoc(blocks));
    const out: Partial<UpdateSitePostBody> = {};
    if (title !== saved.title) out.title = title;
    if (excerpt !== saved.excerpt) out.excerpt = excerpt;
    if (coverImage !== saved.coverImage) out.coverImage = coverImage;
    if (body !== saved.body) out.body = toArticleDoc(blocks);
    return out;
  };
  const dirty = Object.keys(changes()).length > 0;

  // Back from the web editor or after publishing, the server holds a newer article: take it over
  // while nothing here is unsaved.
  // Only a newer article from the server starts this; local edits never do, so `dirty` is read
  // through an effect event instead of being a dependency.
  const takeOver = useEffectEvent((next: SitePost) => {
    if (next.rev === rev.current || dirty) return;
    rev.current = next.rev;
    setSaved(snapshotOf(next));
    setTitle(next.title);
    setExcerpt(next.excerpt);
    setCoverImage(next.coverImage);
    setBlocks(toEditorBlocks(next.body));
  });
  useEffect(() => {
    takeOver(post);
  }, [post]);

  // A block just added gets the cursor once it is on screen.
  useEffect(() => {
    const id = pendingFocus.current;
    if (id && inputs.current.has(id)) {
      pendingFocus.current = null;
      inputs.current.get(id)?.focus();
    }
  }, [blocks]);

  /** Saves what changed; resolves with the new rev, or null when nothing could be saved. */
  const save = async (): Promise<number | null> => {
    const body = changes();
    if (Object.keys(body).length === 0) return rev.current;
    const outcome = await update.mutateAsync({ rev: rev.current, ...body }).catch(() => null);
    if (outcome?.kind === 'ok') {
      rev.current = outcome.post.rev;
      setSaved(snapshotOf(outcome.post));
      return outcome.post.rev;
    }
    if (outcome?.kind === 'changed') {
      Alert.alert(
        'Artikel wurde woanders geändert',
        'Deine Änderungen hier lassen sich nicht mehr speichern. Lade den neuen Stand.',
        [
          {
            text: 'Neu laden',
            onPress: () => {
              // Dropped on purpose: the editor starts again from the server's article.
              discarded.current = true;
              onReload();
            },
          },
        ]
      );
    } else {
      notifyError(outcome?.message ?? 'Der Artikel konnte nicht gespeichert werden.');
    }
    return null;
  };
  const saveRef = useRef(save);
  useEffect(() => {
    saveRef.current = save;
  });

  // Leaving with unsaved text saves it on the way out; the request outlives the screen.
  useEffect(
    () => () => {
      if (!discarded.current) void saveRef.current();
    },
    []
  );

  const done = () => {
    Keyboard.dismiss();
    setFocus(null);
    void save();
  };

  const openWebEditor = () =>
    void save().then((saved) => {
      if (saved !== null) openBlogEditor(router, site, post.id);
    });

  const askWebEditor = (message: string) =>
    Alert.alert('Im Web-Editor bearbeiten', message, [
      { text: 'Abbrechen', style: 'cancel' },
      { text: 'Im Web-Editor öffnen', onPress: openWebEditor },
    ]);

  const replaceBlock = (next: EditorBlock) =>
    setBlocks((all) => all.map((b) => (b.id === next.id ? next : b)));

  const insertAfter = (id: string | null, block: EditorBlock) => {
    setBlocks((all) => {
      const at = id ? all.findIndex((b) => b.id === id) : -1;
      const index = at === -1 ? all.length : at + 1;
      return [...all.slice(0, index), block, ...all.slice(index)];
    });
  };

  const removeBlock = (id: string) => {
    setBlocks((all) => {
      if (all.length <= 1) return all;
      const index = all.findIndex((b) => b.id === id);
      const previous = all[index - 1];
      if (previous && previous.kind !== 'image' && previous.kind !== 'locked') {
        pendingFocus.current = previous.id;
      }
      return all.filter((b) => b.id !== id);
    });
  };

  const activeBlock = blocks.find((b) => b.id === focus) ?? null;

  const addParagraph = () => {
    const block = newTextBlock();
    pendingFocus.current = block.id;
    insertAfter(activeBlock?.id ?? null, block);
  };

  const withUpload = async (apply: (src: string) => void) => {
    setUploading(true);
    // No try/finally: the React Compiler cannot lower a `finally` clause and would skip the screen.
    const src = await pickAndUpload().catch(() => {
      notifyError('Das Bild konnte nicht hochgeladen werden.');
      return null;
    });
    setUploading(false);
    if (src) apply(src);
  };

  const changeCover = () => {
    if (!canEdit) return;
    if (!coverImage) {
      void withUpload(setCoverImage);
      return;
    }
    Alert.alert('Titelbild', undefined, [
      { text: 'Neues Bild wählen', onPress: () => void withUpload(setCoverImage) },
      { text: 'Titelbild entfernen', style: 'destructive', onPress: () => setCoverImage('') },
      { text: 'Abbrechen', style: 'cancel' },
    ]);
  };

  const focusBody = () => {
    const first = blocks.find((b) => b.kind === 'text' || b.kind === 'list');
    if (first) {
      inputs.current.get(first.id)?.focus();
      return;
    }
    const block = newTextBlock();
    pendingFocus.current = block.id;
    setBlocks((all) => [...all, block]);
  };

  const onOutcome = (outcome: PublishOutcome, message: string, description?: string) => {
    if (outcome.kind === 'ok') confirmDone(message, description);
    else if (outcome.kind === 'not_ready')
      setMissing({ messages: outcome.messages, fields: outcome.fields ?? [] });
    else if (outcome.kind === 'unavailable') notifyError(outcome.message);
    else notifyError('Das hat nicht geklappt. Bitte versuche es erneut.');
  };

  const publishNow = async () => {
    const at = await save();
    if (at === null) return;
    publish.mutate(
      { postId: post.id, rev: at, publish: true },
      {
        onSuccess: (o) =>
          onOutcome(
            o,
            'Artikel ist veröffentlicht',
            site.is_published ? undefined : 'Online, sobald auch die Website veröffentlicht ist.'
          ),
      }
    );
  };

  const takeOffline = async () => {
    setConfirm(null);
    const at = await save();
    if (at === null) return;
    publish.mutate(
      { postId: post.id, rev: at, publish: false },
      { onSuccess: (o) => onOutcome(o, 'Artikel ist offline') }
    );
  };

  const deleteArticle = () => {
    setConfirm(null);
    remove.mutate(post.id, {
      onSuccess: () => {
        discarded.current = true;
        confirmDone('Artikel gelöscht', 'Er liegt 30 Tage im Papierkorb.');
        router.back();
      },
      onError: (e) => notifyError(e.message),
    });
  };

  const editing = focus !== null;
  const changed = post.status === 'published' && (post.hasUnpublishedChanges || dirty);
  const statusText =
    post.status === 'draft' ? (fresh ? 'Neuer Artikel' : 'Entwurf') : changed ? 'Geändert' : 'Live';

  const menuGroups: MenuItem[][] = [
    [
      ...(canEdit
        ? [
            {
              key: 'web',
              label: 'Im Web-Editor öffnen',
              icon: 'desktop-outline' as IoniconsIconName,
              onPress: openWebEditor,
            },
          ]
        : []),
      ...(manage && post.status === 'published'
        ? [
            {
              key: 'offline',
              label: 'Offline nehmen',
              icon: 'cloud-offline-outline' as IoniconsIconName,
              onPress: () => setConfirm('offline'),
            },
          ]
        : []),
    ],
    manage
      ? [
          {
            key: 'delete',
            label: 'Artikel löschen',
            icon: 'trash-outline' as IoniconsIconName,
            destructive: true,
            onPress: () => setConfirm('delete'),
          },
        ]
      : [],
  ];
  // From the conditions, not `menuGroups.some(…)`: the React Compiler reads a call over
  // handlers that touch refs as a ref read during render and skips the screen.
  const hasMenu = canEdit || manage;

  // Only what the button shows; what it does is decided on the press, so render never holds a
  // closure over the screen's refs (the React Compiler skips the screen otherwise).
  const bottomAction: { label: string; icon: IoniconsIconName; share: boolean } | null =
    manage && post.status === 'draft'
      ? { label: 'Veröffentlichen', icon: 'cloud-upload-outline', share: false }
      : manage && changed
        ? { label: 'Änderungen veröffentlichen', icon: 'cloud-upload-outline', share: false }
        : live
          ? {
              label: 'Teilen',
              icon: IS_IOS ? 'share-outline' : 'share-social-outline',
              share: true,
            }
          : null;
  const runBottomAction = (share: boolean) => {
    if (!share) void publishNow();
    else if (live) shareLink(live, articleTitle(post));
  };

  // The server names the field of each sentence; without that only the sentences are left.
  const missingRows = (missing?.messages ?? []).map((message, i) => {
    const field = missing?.fields[i] ?? 'other';
    if (field === 'title') {
      return {
        key: field,
        icon: 'text-outline' as const,
        title: 'Titel schreiben',
        run: () => titleInput.current?.focus(),
      };
    }
    if (field === 'body') {
      return {
        key: field,
        icon: 'document-text-outline' as const,
        title: 'Text schreiben',
        run: focusBody,
      };
    }
    return {
      key: `${field}-${i}`,
      icon: 'alert-circle-outline' as const,
      title: message,
      run: openWebEditor,
    };
  });

  return (
    <View style={[styles.root, { backgroundColor: theme.background }]}>
      <TopBar
        left={<BackButton onPress={() => goBackOr('/(focused)/sites')} />}
        center={
          <Text style={[styles.status, { color: theme.textSecondary }]} numberOfLines={1}>
            {statusText}
          </Text>
        }
        right={
          editing ? (
            <Pressable
              accessibilityRole="button"
              onPress={done}
              style={({ pressed }) => [styles.done, pressed && styles.pressed]}
            >
              {update.isPending ? (
                <ActivityIndicator color={colors.white} />
              ) : (
                <Text style={styles.doneLabel}>Fertig</Text>
              )}
            </Pressable>
          ) : (
            <BarGroup>
              {live ? (
                <BarIconButton
                  icon="open-outline"
                  label="Ansehen"
                  onPress={() => void openUrl(live)}
                />
              ) : null}
              {hasMenu ? (
                <BarIconButton
                  icon={MORE_ICON}
                  label="Mehr Aktionen"
                  onPress={() => setMenuOpen(true)}
                />
              ) : null}
            </BarGroup>
          )
        }
      />

      <KeyboardAwareScrollView
        bottomOffset={72}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.content, { paddingBottom: 120 + insets.bottom }]}
      >
        {coverImage ? (
          <View>
            <Image
              source={{ uri: resolveWebUrl(coverImage) }}
              style={styles.cover}
              contentFit="cover"
              accessibilityLabel="Titelbild"
            />
            {canEdit ? (
              <Pressable
                accessibilityRole="button"
                onPress={changeCover}
                disabled={uploading}
                style={({ pressed }) => [styles.coverButton, pressed && styles.pressed]}
              >
                {uploading ? (
                  <ActivityIndicator />
                ) : (
                  <Ionicons name="image-outline" size={20} color={colors.grey[900]} />
                )}
                <Text style={styles.coverButtonLabel}>Titelbild ändern</Text>
              </Pressable>
            ) : null}
          </View>
        ) : canEdit ? (
          <Pressable
            accessibilityRole="button"
            onPress={changeCover}
            disabled={uploading}
            style={({ pressed }) => [styles.addCover, pressed && styles.pressed]}
          >
            {uploading ? (
              <ActivityIndicator color={theme.textGreen} />
            ) : (
              <Ionicons name="image-outline" size={28} color={theme.textGreen} />
            )}
            <Text style={[styles.addCoverLabel, { color: theme.textGreen }]}>
              Titelbild hinzufügen
            </Text>
          </Pressable>
        ) : null}

        <View style={[styles.field, focus === 'title' && activeBlockStyle]}>
          <TextInput
            ref={titleInput}
            value={title}
            onChangeText={setTitle}
            editable={canEdit}
            autoFocus={fresh && canEdit && post.title === ''}
            multiline
            scrollEnabled={false}
            maxLength={SITE_POST_TITLE_MAX}
            placeholder="Titel"
            placeholderTextColor={theme.textSecondary}
            onFocus={() => setFocus('title')}
            accessibilityLabel="Titel"
            style={[styles.input, styles.title, { color: theme.text }]}
          />
        </View>
        <View style={[styles.field, focus === 'excerpt' && activeBlockStyle]}>
          <TextInput
            ref={excerptInput}
            value={excerpt}
            onChangeText={setExcerpt}
            editable={canEdit}
            multiline
            scrollEnabled={false}
            maxLength={SITE_POST_EXCERPT_MAX}
            placeholder="Kurzfassung"
            placeholderTextColor={theme.textSecondary}
            onFocus={() => setFocus('excerpt')}
            accessibilityLabel="Kurzfassung"
            style={[styles.input, styles.excerpt, { color: theme.textSecondary }]}
          />
        </View>

        <ArticleBlocksView
          blocks={blocks}
          activeId={focus}
          editable={canEdit}
          inputs={inputs}
          onFocus={setFocus}
          onChange={replaceBlock}
          onRemove={removeBlock}
          onLockedPress={() =>
            canEdit
              ? askWebEditor(
                  'Dieser Absatz ist formatiert (fett, kursiv oder mit Link). So etwas bearbeitest du im Web-Editor.'
                )
              : undefined
          }
        />
      </KeyboardAwareScrollView>

      {editing && canEdit ? (
        <KeyboardStickyView offset={{ closed: 0, opened: 0 }} style={styles.toolbarDock}>
          <GlassSurface
            style={[styles.toolbar, !IS_IOS && { backgroundColor: colors.primary[100] }]}
          >
            <View style={styles.toolbarRow}>
              <ToolButton icon="add" label="Block einfügen" onPress={addParagraph} />
              <ToolButton
                icon="text"
                label="Überschrift"
                disabled={
                  !activeBlock || activeBlock.kind === 'image' || activeBlock.kind === 'locked'
                }
                onPress={() => activeBlock && replaceBlock(toggleHeading(activeBlock))}
              />
              <ToolButton
                icon="text-outline"
                label="Fett"
                bold
                onPress={() => askWebEditor('Fett und kursiv setzt du im Web-Editor.')}
              />
              <ToolButton
                icon="list"
                label="Liste"
                disabled={
                  !activeBlock || activeBlock.kind === 'image' || activeBlock.kind === 'locked'
                }
                onPress={() => activeBlock && replaceBlock(toggleList(activeBlock))}
              />
              <ToolButton
                icon="link"
                label="Link"
                onPress={() => askWebEditor('Links setzt du im Web-Editor.')}
              />
              <ToolButton
                icon="image-outline"
                label="Bild"
                disabled={uploading}
                onPress={() =>
                  void withUpload((src) => insertAfter(activeBlock?.id ?? null, newImageBlock(src)))
                }
              />
            </View>
          </GlassSurface>
        </KeyboardStickyView>
      ) : bottomAction ? (
        <LinearGradient
          colors={[`${theme.background}00`, theme.background]}
          locations={[0, 0.4]}
          style={[styles.bottom, { paddingBottom: insets.bottom + 12 }]}
          pointerEvents="box-none"
        >
          <ActionButton
            icon={bottomAction.icon}
            label={bottomAction.label}
            loading={publish.isPending}
            onPress={() => runBottomAction(bottomAction.share)}
          />
        </LinearGradient>
      ) : null}

      <ActionMenu visible={menuOpen} groups={menuGroups} onClose={() => setMenuOpen(false)} />
      <ConfirmDialog
        visible={confirm === 'offline'}
        title="Artikel offline nehmen?"
        message="Er wird wieder zum Entwurf."
        actionLabel="Offline nehmen"
        onConfirm={() => void takeOffline()}
        onCancel={() => setConfirm(null)}
      />
      <ConfirmDialog
        visible={confirm === 'delete'}
        title="Artikel löschen?"
        message="Er liegt danach 30 Tage im Papierkorb und lässt sich so lange als Entwurf wiederherstellen."
        actionLabel="Löschen"
        onConfirm={deleteArticle}
        onCancel={() => setConfirm(null)}
      />

      <BottomSheet visible={missing !== null} onClose={() => setMissing(null)} padded floating>
        <Text style={[styles.sheetTitle, { color: theme.text }]} accessibilityRole="header">
          Es fehlt noch etwas
        </Text>
        <Text style={[styles.sheetLead, { color: theme.textSecondary }]}>
          Danach kannst du veröffentlichen.
        </Text>
        {missingRows.map((row, i) => (
          <SheetRow
            key={row.key}
            icon={row.icon}
            title={row.title}
            last={i === missingRows.length - 1}
            onPress={() => {
              setMissing(null);
              // The sheet has to be gone before a field can take the keyboard.
              setTimeout(row.run, 350);
            }}
          />
        ))}
      </BottomSheet>
    </View>
  );
}

function ToolButton({
  icon,
  label,
  onPress,
  disabled = false,
  bold = false,
}: {
  icon: IoniconsIconName;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  bold?: boolean;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.tool, pressed && styles.pressed, disabled && styles.disabled]}
    >
      {bold ? (
        <Text style={[styles.boldGlyph, { color: theme.text }]}>B</Text>
      ) : (
        <Ionicons name={icon} size={22} color={theme.text} />
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  pressed: { opacity: 0.6 },
  disabled: { opacity: 0.35 },
  status: { fontFamily: BODY_FONT, fontSize: 15, fontWeight: '700', textAlign: 'center' },
  done: {
    height: 44,
    minWidth: 88,
    paddingHorizontal: 20,
    borderRadius: 999,
    backgroundColor: colors.primary[600],
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneLabel: { fontFamily: BODY_FONT, fontSize: 17, fontWeight: '700', color: colors.white },
  content: { paddingHorizontal: 8, paddingTop: 4, gap: 4 },
  cover: { height: 200, borderRadius: 16, marginHorizontal: 12, marginBottom: 8 },
  coverButton: {
    position: 'absolute',
    right: 24,
    bottom: 20,
    height: 44,
    paddingHorizontal: 16,
    borderRadius: 999,
    backgroundColor: colors.white,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  coverButtonLabel: {
    fontFamily: BODY_FONT,
    fontSize: 15,
    fontWeight: '700',
    color: colors.grey[900],
  },
  addCover: {
    height: 160,
    marginHorizontal: 12,
    marginBottom: 8,
    borderRadius: 16,
    backgroundColor: colors.primary[50],
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  addCoverLabel: { fontFamily: BODY_FONT, fontSize: 17, fontWeight: '700' },
  field: {
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  input: { padding: 0, margin: 0, textAlignVertical: 'top' },
  title: { fontFamily: HEADING_FONT_BOLD, fontSize: 26, lineHeight: 32 },
  excerpt: { fontFamily: BODY_FONT, fontSize: 18, lineHeight: 26 },
  toolbarDock: { position: 'absolute', left: 12, right: 12, bottom: 8 },
  toolbar: { height: 56, borderRadius: 999, overflow: 'hidden' },
  toolbarRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingHorizontal: 8,
  },
  tool: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  boldGlyph: { fontFamily: BODY_FONT, fontSize: 20, fontWeight: '800' },
  bottom: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingTop: 40,
    paddingHorizontal: 20,
  },
  sheetTitle: { fontFamily: HEADING_FONT_BOLD, fontSize: 22, lineHeight: 28 },
  sheetLead: { fontFamily: BODY_FONT, fontSize: 16, lineHeight: 23, marginBottom: 8 },
});
