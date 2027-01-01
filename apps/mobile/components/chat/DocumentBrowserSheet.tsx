import {
  useFileMentionData,
  registerDocumentSlug,
  documentToSlug,
  splitByOrigin,
} from '@gruenerator/chat';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useState } from 'react';
import {
  View,
  Text,
  Pressable,
  FlatList,
  TextInput,
  StyleSheet,
  ActivityIndicator,
  useColorScheme,
} from 'react-native';

import {
  pickDocument,
  validatePickedDocument,
  uploadDocumentToChat,
} from '../../services/documentPicker';
import { colors, spacing, borderRadius, BODY_FONT, chatType } from '../../theme';
import { BottomSheet } from '../common/BottomSheet';
import { SkeletonRows } from '../common/Skeleton';

import type { Theme } from '../../theme/colors';
import type {
  DocumentMention,
  DocumentSearchResult,
  NotebookCollectionItem,
} from '@gruenerator/chat';
import type { NotebookIndexingState } from '@gruenerator/contracts';

interface DocumentBrowserSheetProps {
  visible: boolean;
  theme: Theme;
  /** The whole reference, not a slug: the caller attaches it by its real id. */
  onSelect: (doc: DocumentMention) => void;
  onDismiss: () => void;
}

type BrowserLevel = { type: 'root' } | { type: 'collection'; id: string; name: string };

/**
 * Outside the component: the React Compiler cannot lower try/finally and would
 * skip memoizing the whole sheet, which renders with every composer update.
 */
async function pickAndUploadDocument(
  onUploadStart: () => void,
  onUploaded: (uploaded: NonNullable<Awaited<ReturnType<typeof uploadDocumentToChat>>>) => void
) {
  try {
    const doc = await pickDocument();
    if (!doc) return;
    if (!validatePickedDocument(doc)) return;
    onUploadStart();
    const uploaded = await uploadDocumentToChat(doc);
    if (uploaded) onUploaded(uploaded);
  } catch (err) {
    console.error('[DocumentBrowser] Upload error:', err);
  }
}

export function DocumentBrowserSheet({
  visible,
  theme,
  onSelect,
  onDismiss,
}: DocumentBrowserSheetProps) {
  const {
    collections,
    documents,
    texts,
    loadingCollections,
    loadingContent,
    collectionsFailed,
    contentFailed,
    searchInCollection,
  } = useFileMentionData(visible);

  const queryClient = useQueryClient();
  const refetchContent = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ['file-mention'] });
  }, [queryClient]);

  const [level, setLevel] = useState<BrowserLevel>({ type: 'root' });
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<DocumentSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    if (visible) {
      setLevel({ type: 'root' });
      setSearchQuery('');
      setSearchResults([]);
    }
  }, [visible]);

  const handleSearch = useCallback(
    async (query: string) => {
      setSearchQuery(query);
      if (level.type !== 'collection' || query.length < 2) {
        setSearchResults([]);
        return;
      }
      setSearching(true);
      const results = await searchInCollection(level.id, query);
      setSearchResults(results);
      setSearching(false);
    },
    [level, searchInCollection]
  );

  const handleDocSelect = useCallback(
    (
      doc: { id: string; title: string; sourceType?: string | null },
      collectionId?: string,
      collectionName?: string
    ) => {
      const slug = documentToSlug(doc.title);
      const mention: DocumentMention = {
        documentId: doc.id,
        documentTitle: doc.title,
        collectionId: collectionId ?? '',
        collectionName: collectionName ?? '',
        slug,
        sourceType: (doc.sourceType as DocumentMention['sourceType']) ?? 'document',
      };
      // Still registered: the slug map backs mention previews and the re-parse of
      // text that older clients persisted. It is no longer the transport.
      registerDocumentSlug(slug, mention);
      onSelect(mention);
    },
    [onSelect]
  );

  const handleUpload = useCallback(async () => {
    await pickAndUploadDocument(
      () => setUploading(true),
      (uploaded) => {
        refetchContent();
        handleDocSelect({ id: uploaded.id, title: uploaded.title, sourceType: 'document' });
      }
    );
    setUploading(false);
  }, [refetchContent, handleDocSelect]);

  if (!visible) return null;

  const isLoading = loadingCollections || loadingContent;

  return (
    <BottomSheet visible={visible} onClose={onDismiss} maxHeight="80%" keyboardAvoiding>
      <View style={[styles.header, { borderBottomColor: theme.border }]}>
        {level.type === 'collection' ? (
          <Pressable
            onPress={() => {
              setLevel({ type: 'root' });
              setSearchQuery('');
              setSearchResults([]);
            }}
            style={styles.backButton}
            hitSlop={8}
            accessibilityRole="button"
          >
            <Ionicons name="chevron-back" size={22} color={theme.text} />
            <Text style={[styles.headerTitle, { color: theme.text }]} numberOfLines={1}>
              {level.name}
            </Text>
          </Pressable>
        ) : (
          <Text style={[styles.headerTitle, { color: theme.text }]}>Dokumente</Text>
        )}
        <Pressable
          onPress={onDismiss}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Schließen"
        >
          <Ionicons name="close" size={22} color={theme.textSecondary} />
        </Pressable>
      </View>

      {level.type === 'collection' && (
        <View style={[styles.searchRow, { backgroundColor: theme.surface }]}>
          <Ionicons name="search" size={16} color={theme.textSecondary} />
          <TextInput
            style={[styles.searchInput, { color: theme.text }]}
            placeholder="Suchen..."
            placeholderTextColor={theme.textSecondary}
            value={searchQuery}
            onChangeText={handleSearch}
            autoFocus
            accessibilityLabel="Dokumente durchsuchen"
          />
          {searching && <ActivityIndicator size="small" color={theme.textGreen} />}
        </View>
      )}

      {uploading ? (
        // An upload is a handler running, not a surface arriving — it keeps its
        // spinner and its label. Only the browse below gets a skeleton.
        <View style={styles.loading}>
          <ActivityIndicator size="large" color={theme.textGreen} />
          <Text style={[styles.loadingLabel, { color: theme.textSecondary }]}>
            Wird hochgeladen…
          </Text>
        </View>
      ) : isLoading ? (
        <SkeletonRows count={6} leading={32} meta={false} />
      ) : level.type === 'root' ? (
        <RootLevel
          collections={collections}
          documents={documents}
          texts={texts}
          failed={collectionsFailed || contentFailed}
          theme={theme}
          onSelectCollection={(c) => setLevel({ type: 'collection', id: c.id, name: c.name })}
          onSelectDoc={handleDocSelect}
          onUpload={handleUpload}
        />
      ) : searchQuery.length >= 2 ? (
        <FlatList
          data={searchResults}
          keyExtractor={(item) => item.documentId}
          keyboardShouldPersistTaps="handled"
          renderItem={({ item }) => (
            <DocRow
              title={item.title}
              subtitle={item.excerpt}
              theme={theme}
              onPress={() =>
                handleDocSelect(
                  { id: item.documentId, title: item.title, sourceType: 'document' },
                  level.id,
                  level.name
                )
              }
            />
          )}
          ListEmptyComponent={
            <Text style={[styles.emptyText, { color: theme.textSecondary }]}>Keine Ergebnisse</Text>
          }
        />
      ) : (
        <CollectionDocs
          collection={collections.find((c) => c.id === level.id)}
          theme={theme}
          onSelect={(doc) => handleDocSelect(doc, level.id, level.name)}
        />
      )}
    </BottomSheet>
  );
}

function RootLevel({
  collections,
  documents,
  texts,
  failed,
  theme,
  onSelectCollection,
  onSelectDoc,
  onUpload,
}: {
  collections: NotebookCollectionItem[];
  documents: {
    id: string;
    title: string;
    sourceType?: string | null;
    sharedViaGroups?: string[];
  }[];
  texts: { id: string; title: string; sharedViaGroups?: string[] }[];
  /** A request failed. Without this an outage renders as "you have no files". */
  failed: boolean;
  theme: Theme;
  onSelectCollection: (c: NotebookCollectionItem) => void;
  onSelectDoc: (doc: { id: string; title: string; sourceType?: string | null }) => void;
  onUpload: () => void;
}) {
  // Shared via a Projekt: a section of its own, so the long own list cannot
  // push these out of the cut.
  const docsByOrigin = splitByOrigin(documents);
  const textsByOrigin = splitByOrigin(texts);

  const isDark = useColorScheme() === 'dark';
  // Same contrast-aware pair as MessageErrorBanner — error[500] fails AA on
  // either ground.
  const errorTint = isDark ? colors.error[400] : colors.error[700];
  const isEmpty = collections.length === 0 && documents.length === 0 && texts.length === 0;

  if (isEmpty) {
    return (
      <View style={styles.emptyState}>
        <Ionicons
          name={failed ? 'alert-circle-outline' : 'document-text-outline'}
          size={48}
          color={failed ? errorTint : theme.textSecondary}
        />
        <Text style={[styles.emptyTitle, { color: failed ? errorTint : theme.text }]}>
          {failed ? 'Dokumente konnten nicht geladen werden.' : 'Keine Dokumente vorhanden'}
        </Text>
        <Text style={[styles.emptySubtitle, { color: theme.textSecondary }]}>
          {failed
            ? 'Bitte versuche es später erneut.'
            : 'Lade ein Dokument hoch, um es im Chat zu referenzieren'}
        </Text>
        <Pressable
          onPress={onUpload}
          style={({ pressed }) => [
            styles.uploadButton,
            { backgroundColor: pressed ? colors.primary[700] : colors.primary[600] },
          ]}
          accessibilityRole="button"
        >
          <Ionicons name="cloud-upload-outline" size={20} color={colors.white} />
          <Text style={styles.uploadButtonText}>Datei hochladen</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <FlatList
      data={[]}
      keyboardShouldPersistTaps="handled"
      renderItem={() => null}
      ListHeaderComponent={
        <>
          <Pressable
            onPress={onUpload}
            style={({ pressed }) => [
              styles.uploadRow,
              {
                backgroundColor: pressed ? theme.surface : 'transparent',
                borderBottomColor: theme.border,
              },
            ]}
            accessibilityRole="button"
          >
            <Ionicons name="cloud-upload-outline" size={20} color={theme.textGreen} />
            <Text style={[styles.uploadRowText, { color: theme.textGreen }]}>Datei hochladen</Text>
          </Pressable>

          {collections.length > 0 && (
            <>
              <Text style={[styles.sectionHeader, { color: theme.textSecondary }]}>Notebooks</Text>
              {collections.map((c) => (
                <Pressable
                  key={c.id}
                  style={({ pressed }) => [
                    styles.row,
                    { backgroundColor: pressed ? theme.surface : 'transparent' },
                  ]}
                  onPress={() => onSelectCollection(c)}
                  accessibilityRole="button"
                >
                  <Ionicons name="folder-outline" size={20} color={theme.textGreen} />
                  <View style={styles.rowText}>
                    <Text style={[styles.rowTitle, { color: theme.text }]}>{c.name}</Text>
                    <IndexingHint state={c.indexingState} theme={theme} errorTint={errorTint} />
                  </View>
                  <Text style={[styles.badge, { color: theme.textSecondary }]}>
                    {c.documentCount}
                  </Text>
                  <Ionicons name="chevron-forward" size={16} color={theme.textSecondary} />
                </Pressable>
              ))}
            </>
          )}

          {docsByOrigin.own.length > 0 && (
            <>
              <Text style={[styles.sectionHeader, { color: theme.textSecondary }]}>
                Letzte Dokumente
              </Text>
              {docsByOrigin.own.slice(0, 10).map((doc) => (
                <DocRow
                  key={doc.id}
                  title={doc.title}
                  theme={theme}
                  onPress={() => onSelectDoc(doc)}
                />
              ))}
            </>
          )}

          {textsByOrigin.own.length > 0 && (
            <>
              <Text style={[styles.sectionHeader, { color: theme.textSecondary }]}>
                Gespeicherte Texte
              </Text>
              {textsByOrigin.own.slice(0, 10).map((t) => (
                <DocRow
                  key={t.id}
                  title={t.title}
                  theme={theme}
                  onPress={() => onSelectDoc({ id: t.id, title: t.title, sourceType: 'text' })}
                />
              ))}
            </>
          )}

          {docsByOrigin.shared.length + textsByOrigin.shared.length > 0 && (
            <>
              <Text style={[styles.sectionHeader, { color: theme.textSecondary }]}>
                Aus deinen Projekten
              </Text>
              {docsByOrigin.shared.slice(0, 10).map((doc) => (
                <DocRow
                  key={doc.id}
                  title={doc.title}
                  subtitle={doc.sharedViaGroups?.join(', ') ?? ''}
                  theme={theme}
                  onPress={() => onSelectDoc(doc)}
                />
              ))}
              {textsByOrigin.shared.slice(0, 10).map((t) => (
                <DocRow
                  key={t.id}
                  title={t.title}
                  subtitle={t.sharedViaGroups?.join(', ') ?? ''}
                  theme={theme}
                  onPress={() => onSelectDoc({ id: t.id, title: t.title, sourceType: 'text' })}
                />
              ))}
            </>
          )}
        </>
      }
    />
  );
}

/**
 * Says that a notebook cannot answer yet.
 *
 * Attaching one whose sources are still being indexed produces an answer built
 * on nothing, and an empty result reads as "there is nothing about this in
 * there" rather than "this is not ready". `ready`/`empty` render nothing — the
 * count next to the row already says an empty notebook is empty. Wording kept
 * identical to the web notebook cards.
 */
function IndexingHint({
  state,
  theme,
  errorTint,
}: {
  state: NotebookIndexingState | null;
  theme: Theme;
  errorTint: string;
}) {
  if (state !== 'indexing' && state !== 'partial' && state !== 'failed') return null;

  const label =
    state === 'indexing'
      ? 'Wird indexiert'
      : state === 'failed'
        ? 'Nicht durchsuchbar'
        : 'Teilweise indexiert';

  return (
    <Text
      style={[
        styles.rowSubtitle,
        { color: state === 'indexing' ? theme.textSecondary : errorTint },
      ]}
    >
      {label}
    </Text>
  );
}

function CollectionDocs({
  collection,
  theme,
  onSelect,
}: {
  collection: NotebookCollectionItem | undefined;
  theme: Theme;
  onSelect: (doc: { id: string; title: string; sourceType?: string | null }) => void;
}) {
  if (!collection || !collection.documents?.length) {
    return <Text style={[styles.emptyText, { color: theme.textSecondary }]}>Keine Dokumente</Text>;
  }

  return (
    <FlatList
      data={collection.documents}
      keyExtractor={(item) => item.id}
      keyboardShouldPersistTaps="handled"
      renderItem={({ item }) => (
        <DocRow
          title={item.title}
          theme={theme}
          onPress={() => onSelect({ id: item.id, title: item.title, sourceType: item.sourceType })}
        />
      )}
    />
  );
}

function DocRow({
  title,
  subtitle,
  theme,
  onPress,
}: {
  title: string;
  subtitle?: string;
  theme: Theme;
  onPress: () => void;
}) {
  return (
    <Pressable
      style={({ pressed }) => [
        styles.row,
        { backgroundColor: pressed ? theme.surface : 'transparent' },
      ]}
      onPress={onPress}
      accessibilityRole="button"
    >
      <Ionicons name="document-text-outline" size={18} color={theme.textSecondary} />
      <View style={styles.rowText}>
        <Text style={[styles.rowTitle, { color: theme.text }]} numberOfLines={1}>
          {title}
        </Text>
        {subtitle && (
          <Text style={[styles.rowSubtitle, { color: theme.textSecondary }]} numberOfLines={2}>
            {subtitle}
          </Text>
        )}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.medium,
    paddingVertical: spacing.small,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  backButton: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    gap: spacing.xxsmall,
  },
  headerTitle: {
    fontFamily: BODY_FONT,
    fontSize: 17,
    fontWeight: '600',
    flex: 1,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: spacing.medium,
    marginVertical: spacing.xsmall,
    paddingHorizontal: spacing.small,
    paddingVertical: spacing.xsmall,
    borderRadius: borderRadius.medium,
    gap: spacing.xsmall,
  },
  searchInput: {
    ...chatType.chatTitle,
    flex: 1,
    fontFamily: BODY_FONT,
    paddingVertical: spacing.xxsmall,
  },
  loading: {
    paddingVertical: spacing.xlarge,
    alignItems: 'center',
  },
  sectionHeader: {
    ...chatType.chatMeta,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    paddingHorizontal: spacing.medium,
    paddingTop: spacing.small,
    paddingBottom: spacing.xxsmall,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.medium,
    paddingVertical: spacing.xsmall,
    gap: spacing.small,
  },
  rowText: {
    flex: 1,
    gap: 2,
  },
  rowTitle: {
    ...chatType.chatTitle,
    fontWeight: '500',
  },
  rowSubtitle: {
    ...chatType.chatLabel,
  },
  badge: {
    ...chatType.chatLabel,
  },
  emptyText: {
    ...chatType.chatSecondary,
    textAlign: 'center',
    paddingVertical: spacing.xlarge,
    fontFamily: BODY_FONT,
  },
  emptyState: {
    alignItems: 'center',
    paddingVertical: spacing.xlarge,
    paddingHorizontal: spacing.medium,
    gap: spacing.small,
  },
  emptyTitle: {
    fontFamily: BODY_FONT,
    fontSize: 16,
    fontWeight: '600',
    marginTop: spacing.small,
  },
  emptySubtitle: {
    ...chatType.chatSecondary,
    textAlign: 'center',
    maxWidth: 260,
  },
  uploadButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xsmall,
    paddingHorizontal: spacing.medium,
    paddingVertical: spacing.small,
    borderRadius: borderRadius.medium,
    marginTop: spacing.small,
  },
  uploadButtonText: {
    ...chatType.chatTitle,
    fontWeight: '600',
    color: colors.white,
  },
  uploadRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.medium,
    paddingVertical: spacing.xsmall,
    gap: spacing.small,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  uploadRowText: {
    ...chatType.chatTitle,
    fontWeight: '500',
  },
  loadingLabel: {
    ...chatType.chatSecondary,
    marginTop: spacing.small,
  },
});
