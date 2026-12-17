/**
 * SubtitleEditorScreen Component
 * Main orchestrator for subtitle editing
 * Uses CategoryBar + InlineBar pattern for performant editing
 */

import { getVideoUrl, getProject } from '@gruenerator/shared';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import { usePreventRemove } from 'expo-router';
import { useVideoPlayer } from 'expo-video';
import { useRef, useEffect, useCallback, useState, lazy, Suspense } from 'react';
import {
  View,
  Text,
  StyleSheet,
  type FlatList,
  Pressable,
  useColorScheme,
  useWindowDimensions,
  ActivityIndicator,
} from 'react-native';
import { KeyboardAvoidingView, KeyboardEvents } from 'react-native-keyboard-controller';
import { useSafeAreaInsets, SafeAreaView } from 'react-native-safe-area-context';

import { SUBTITLE_CATEGORIES, type SubtitleEditCategory } from '../../config/subtitleEditorConfig';
import { useSubtitleEditor } from '../../hooks/useSubtitleEditor';
import { useSubtitleExport } from '../../hooks/useSubtitleExport';
import { secureStorage } from '../../services/storage';
import { useSubtitleEditorStore } from '../../stores/subtitleEditorStore';
import {
  colors,
  spacing,
  borderRadius,
  lightTheme,
  darkTheme,
  BODY_FONT,
  HEADING_FONT_BOLD,
  HEADING_FONT_SEMIBOLD,
} from '../../theme';
import { goHome } from '../../utils/navigation';
import { BottomSheet } from '../common/BottomSheet';
import { DraggableSplitView } from '../common/DraggableSplitView';
import { CategoryBar, InlineBar } from '../common/editor-toolbar';
import { SkeletonBar, SkeletonGroup, SkeletonRows } from '../common/Skeleton';

import { StyleControl, PositionControl } from './controls';
import { SubtitleTimeline } from './SubtitleTimeline';

const LazyExportScreen = lazy(() =>
  import('./ExportResultScreen').then((m) => ({ default: m.ExportScreen }))
);
import { VideoPreviewWithSubtitle } from './VideoPreviewWithSubtitle';

const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL || 'https://gruenerator.eu/api';
import type { Project } from '@gruenerator/shared';
import type {
  SubtitleSegment,
  SubtitleStylePreference,
  SubtitleHeightPreference,
} from '@gruenerator/shared/subtitle-editor';

interface SubtitleEditorScreenProps {
  project: Project;
  onBack: () => void;
  onSaved?: () => void;
  /** Open the share/export sheet right away (deep link from ReelReadyScreen). */
  initialShowShare?: boolean;
}

const TOOLBAR_HEIGHT = 80;
const ERROR_BANNER_HEIGHT = 36;

export function SubtitleEditorScreen({
  project: initialProject,
  onBack,
  onSaved,
  initialShowShare = false,
}: SubtitleEditorScreenProps) {
  const colorScheme = useColorScheme();
  const theme = colorScheme === 'dark' ? darkTheme : lightTheme;
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const timelineRef = useRef<FlatList<SubtitleSegment>>(null);
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [fullProject, setFullProject] = useState<Project | null>(null);
  const [isLoadingProject, setIsLoadingProject] = useState(false);
  const [splitRatio, setSplitRatio] = useState(0.4);
  const [isKeyboardVisible, setIsKeyboardVisible] = useState(false);
  // Gemessene Höhe für die geteilte Ansicht. Aus Fenster- und Leistenhöhe
  // gerechnet, schrumpfte sie nicht mit dem Keyboard-Ausweichen: die Liste
  // lief unter die Tastatur, und beim Öffnen sprang das Layout zweimal.
  const [splitHeight, setSplitHeight] = useState<number | null>(null);
  const [inlineCategory, setInlineCategory] = useState<SubtitleEditCategory | null>(null);
  const [showShareModal, setShowShareModal] = useState(initialShowShare);

  // keyboard-controller meldet „will" auf beiden Plattformen vor der Animation;
  // RNs keyboardDidShow kam auf Android erst danach und blendete die Leiste
  // einen Schritt zu spät aus.
  useEffect(() => {
    const showSub = KeyboardEvents.addListener('keyboardWillShow', () =>
      setIsKeyboardVisible(true)
    );
    const hideSub = KeyboardEvents.addListener('keyboardWillHide', () =>
      setIsKeyboardVisible(false)
    );
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  const loadProjectToStore = useSubtitleEditorStore((state) => state.loadProject);
  const reset = useSubtitleEditorStore((state) => state.reset);

  const isTempProject = initialProject.id.startsWith('temp-');
  const project = fullProject || initialProject;

  useEffect(() => {
    void secureStorage.getToken().then(setAuthToken);
  }, []);

  useEffect(() => {
    const loadFullProjectData = async () => {
      if (!isTempProject && !initialProject.subtitles) {
        setIsLoadingProject(true);
        const load = async () => {
          const loaded = await getProject(initialProject.id);
          setFullProject(loaded);
        };
        await load()
          .catch((error) => {
            console.error('[SubtitleEditorScreen] Failed to load full project:', error);
          })
          .finally(() => setIsLoadingProject(false));
      }
    };

    void loadFullProjectData();
  }, [initialProject.id, initialProject.subtitles, isTempProject]);

  const needsFullProjectFetch = !isTempProject && !initialProject.subtitles && !fullProject;

  useEffect(() => {
    if (isLoadingProject || needsFullProjectFetch) return;

    const stylePreference = (project.style_preference || 'shadow') as SubtitleStylePreference;
    const heightPreference = (project.height_preference || 'tief') as SubtitleHeightPreference;
    const duration = project.video_metadata?.duration || 0;

    loadProjectToStore(
      project.id,
      // Server rows carry no upload_id (consumed at create time); only
      // client-built temp projects have it. Derive from the temp id as a
      // fallback so the store never sees null.
      project.upload_id ?? (isTempProject ? project.id.replace('temp-', '') : ''),
      project.subtitles,
      stylePreference,
      heightPreference,
      duration
    );
  }, [project, loadProjectToStore, isLoadingProject, needsFullProjectFetch, isTempProject]);

  useEffect(() => {
    return () => {
      reset();
    };
  }, [reset]);

  const videoUri = isTempProject
    ? `${API_BASE_URL}/subtitler/internal-video/${project.upload_id ?? project.id.replace('temp-', '')}`
    : getVideoUrl(project.id);

  const videoSource = isTempProject
    ? videoUri
    : authToken
      ? { uri: videoUri, headers: { Authorization: `Bearer ${authToken}` } }
      : null;

  const player = useVideoPlayer(videoSource ?? '', (p) => {
    p.loop = true;
  });

  // Per-property selectors for video preview (controls use their own selectors)
  const stylePreference = useSubtitleEditorStore((s) => s.stylePreference);
  const heightPreference = useSubtitleEditorStore((s) => s.heightPreference);

  const {
    currentTime,
    segments,
    selectedSegmentId,
    editingSegmentId,
    activeSegmentId,
    hasUnsavedChanges,
    isSaving,
    error,
    isPlaying,
    handleSegmentTap,
    handleTextChange,
    handleEditComplete,
    togglePlayback,
    saveChanges,
    confirmDiscardChanges,
  } = useSubtitleEditor({ player, timelineRef });

  // Hardware back and the vertical dismiss gesture go through the same
  // confirmation as the close button. `leavingRef` lets the confirmed exit pass
  // (the state flips only after a render) and replaces the old blur-time prompt,
  // which asked a second time after the user had already discarded.
  const leavingRef = useRef(false);
  usePreventRemove(hasUnsavedChanges, ({ repeat }) => {
    if (leavingRef.current) {
      repeat();
      return;
    }
    void confirmDiscardChanges().then((discard) => {
      if (!discard) return;
      leavingRef.current = true;
      repeat();
    });
  });

  const handleSave = useCallback(async () => {
    const success = await saveChanges();
    if (success && onSaved) {
      leavingRef.current = true;
      onSaved();
    }
  }, [saveChanges, onSaved]);

  const exportHook = useSubtitleExport(saveChanges);
  const { startExport, reset: resetExport } = exportHook;

  const handleExport = useCallback(() => {
    void startExport();
  }, [startExport]);

  const handleBackToEditor = useCallback(() => {
    resetExport();
  }, [resetExport]);

  const handleGoHome = useCallback(() => goHome(), []);

  const handleBack = useCallback(async () => {
    if (hasUnsavedChanges) {
      const shouldDiscard = await confirmDiscardChanges();
      if (!shouldDiscard) return;
    }
    leavingRef.current = true;
    onBack();
  }, [hasUnsavedChanges, confirmDiscardChanges, onBack]);

  const handleShareSave = useCallback(async () => {
    setShowShareModal(false);
    const success = await saveChanges();
    if (success) {
      leavingRef.current = true;
      onBack();
    }
  }, [saveChanges, onBack]);

  const handleShareExport = useCallback(() => {
    setShowShareModal(false);
    handleExport();
  }, [handleExport]);

  const handleCategorySelect = useCallback(
    (categoryId: SubtitleEditCategory) => {
      if (categoryId === 'text') {
        // Text tool - start editing a segment
        if (selectedSegmentId !== null) {
          handleSegmentTap(selectedSegmentId);
        } else if (activeSegmentId !== null) {
          handleSegmentTap(activeSegmentId);
        } else if (segments.length > 0) {
          handleSegmentTap(segments[0].id);
        }
      } else {
        // Style or position - show inline editor
        setInlineCategory(categoryId);
      }
    },
    [selectedSegmentId, activeSegmentId, segments, handleSegmentTap]
  );

  const handleInlineClose = useCallback(() => {
    setInlineCategory(null);
  }, []);

  if (isLoadingProject) {
    // The split the editor opens in: the 9:16 preview above, the subtitle
    // timeline below. Both halves are laid out before the project arrives.
    return (
      <SafeAreaView
        style={[styles.container, { backgroundColor: theme.background }]}
        edges={['top']}
      >
        <View style={styles.previewSection}>
          <SkeletonGroup style={styles.previewSkeleton}>
            <SkeletonBar width="100%" height="100%" radius={borderRadius.large} />
          </SkeletonGroup>
        </View>
        <View style={styles.timelineSection}>
          <View style={[styles.timelineHeader, { borderBottomColor: theme.border }]}>
            <SkeletonGroup>
              <SkeletonBar width={140} height={15} />
            </SkeletonGroup>
          </View>
          <SkeletonRows count={5} leading={0} />
        </View>
      </SafeAreaView>
    );
  }

  if (exportHook.status !== 'idle') {
    return (
      <SafeAreaView
        style={[styles.container, { backgroundColor: theme.background }]}
        edges={['top']}
      >
        {/* Deliberately still a spinner: what loads behind it is the export
            progress screen, and an export is an operation with its own progress
            bar, not a surface whose layout could be promised. */}
        <Suspense
          fallback={
            <View style={[styles.container, styles.loadingContainer]}>
              <ActivityIndicator size="large" color={colors.primary[600]} />
            </View>
          }
        >
          <LazyExportScreen
            status={exportHook.status}
            progress={exportHook.progress}
            videoUri={exportHook.videoUri}
            error={exportHook.error}
            errorId={exportHook.errorId}
            onBackToEditor={handleBackToEditor}
            onGoHome={handleGoHome}
          />
        </Suspense>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]} edges={['top']}>
      <KeyboardAvoidingView style={styles.container} behavior="padding">
        {error && (
          <View style={styles.errorBanner}>
            <Ionicons name="alert-circle" size={16} color={colors.error[500]} />
            <Text style={styles.errorText}>{error}</Text>
          </View>
        )}

        <View
          style={styles.container}
          onLayout={(e) => setSplitHeight(e.nativeEvent.layout.height)}
        >
          <DraggableSplitView
            containerHeight={
              splitHeight ??
              windowHeight -
                insets.top -
                insets.bottom -
                (isKeyboardVisible ? 0 : TOOLBAR_HEIGHT) -
                (error ? ERROR_BANNER_HEIGHT : 0)
            }
            initialRatio={splitRatio}
            minTopRatio={0.25}
            maxTopRatio={0.65}
            onRatioChange={setSplitRatio}
            topContent={
              <View style={styles.previewSection}>
                <VideoPreviewWithSubtitle
                  videoUri={videoUri}
                  isRemoteVideo={true}
                  requiresAuth={!isTempProject}
                  segments={segments}
                  currentTime={currentTime}
                  stylePreference={stylePreference}
                  heightPreference={heightPreference}
                  onTogglePlayback={togglePlayback}
                  isPlaying={isPlaying}
                />
              </View>
            }
            bottomContent={
              <View style={styles.timelineSection}>
                <View style={[styles.timelineHeader, { borderBottomColor: theme.border }]}>
                  <Text style={[styles.timelineTitle, { color: theme.text }]}>
                    Untertitel ({segments.length})
                  </Text>
                  {hasUnsavedChanges && (
                    <View style={styles.unsavedBadge}>
                      <Text style={styles.unsavedBadgeText}>Ungespeichert</Text>
                    </View>
                  )}
                </View>
                <SubtitleTimeline
                  ref={timelineRef}
                  segments={segments}
                  activeSegmentId={activeSegmentId}
                  selectedSegmentId={selectedSegmentId}
                  editingSegmentId={editingSegmentId}
                  onSegmentTap={handleSegmentTap}
                  onTextChange={handleTextChange}
                  onEditComplete={handleEditComplete}
                />
              </View>
            }
          />
        </View>

        {!isKeyboardVisible &&
          (inlineCategory ? (
            <InlineBar onClose={handleInlineClose}>
              {inlineCategory === 'style' && <StyleControl disabled={isSaving} />}
              {inlineCategory === 'position' && <PositionControl disabled={isSaving} />}
            </InlineBar>
          ) : (
            <CategoryBar
              categories={SUBTITLE_CATEGORIES}
              onSelectCategory={handleCategorySelect}
              trailing={
                <Pressable
                  style={[styles.shareChip, { backgroundColor: theme.background }]}
                  onPress={() => setShowShareModal(true)}
                  accessibilityRole="button"
                >
                  <Ionicons name="share-outline" size={20} color={colors.primary[600]} />
                  <Text style={[styles.shareChipText, { color: theme.text }]}>Teilen</Text>
                </Pressable>
              }
            />
          ))}
      </KeyboardAvoidingView>

      <BottomSheet visible={showShareModal} onClose={() => setShowShareModal(false)} padded>
        <Text accessibilityRole="header" style={[styles.sheetTitle, { color: theme.text }]}>
          Teilen
        </Text>
        {[
          {
            key: 'save',
            title: 'Speichern',
            desc: 'Änderungen sichern und zurück',
            icon: 'checkmark-circle-outline' as const,
            onPress: handleShareSave,
            disabled: isSaving,
            busy: isSaving,
          },
          {
            key: 'export',
            title: 'Exportieren',
            desc: 'Video mit Untertiteln erstellen',
            icon: 'download-outline' as const,
            onPress: handleShareExport,
            disabled: isSaving || exportHook.status !== 'idle',
            busy: false,
          },
        ].map((row) => (
          <Pressable
            key={row.key}
            onPress={row.onPress}
            disabled={row.disabled}
            accessibilityRole="button"
            accessibilityState={{ disabled: row.disabled }}
            style={({ pressed }) => [
              styles.sheetRow,
              { backgroundColor: pressed ? theme.surface : 'transparent' },
              row.disabled && !row.busy && styles.sheetRowOff,
            ]}
          >
            <View style={[styles.sheetIcon, { backgroundColor: colors.primary[50] }]}>
              {row.busy ? (
                <ActivityIndicator size="small" color={colors.primary[600]} />
              ) : (
                <Ionicons name={row.icon} size={22} color={colors.primary[600]} />
              )}
            </View>
            <View style={styles.sheetText}>
              <Text style={[styles.sheetRowTitle, { color: theme.text }]}>{row.title}</Text>
              <Text style={[styles.sheetRowDesc, { color: theme.textSecondary }]}>{row.desc}</Text>
            </View>
          </Pressable>
        ))}
      </BottomSheet>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  loadingContainer: {
    justifyContent: 'center',
    alignItems: 'center',
    gap: spacing.medium,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xsmall,
    backgroundColor: 'rgba(211, 47, 47, 0.1)',
    paddingVertical: spacing.xsmall,
    paddingHorizontal: spacing.medium,
  },
  errorText: {
    color: colors.error[500],
    fontFamily: BODY_FONT,
    fontSize: 13,
    flex: 1,
  },
  // Mirrors `VideoPreviewWithSubtitle`'s own container, which is what will
  // stand here once the project has loaded.
  previewSkeleton: {
    width: '100%',
    aspectRatio: 9 / 16,
    maxHeight: 280,
  },
  previewSection: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.medium,
  },
  timelineSection: {
    flex: 1,
  },
  timelineHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.medium,
    paddingVertical: spacing.small,
    borderBottomWidth: 1,
  },
  timelineTitle: {
    fontFamily: BODY_FONT,
    fontSize: 15,
    fontWeight: '600',
  },
  unsavedBadge: {
    backgroundColor: colors.warning,
    paddingHorizontal: spacing.xsmall,
    paddingVertical: 2,
    borderRadius: borderRadius.small,
  },
  unsavedBadgeText: {
    fontFamily: BODY_FONT,
    fontSize: 11,
    fontWeight: '600',
    color: colors.white,
  },
  shareChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 14,
    paddingHorizontal: 18,
    borderRadius: borderRadius.full,
  },
  shareChipText: {
    fontFamily: BODY_FONT,
    fontSize: 15,
    fontWeight: '500',
  },
  sheetTitle: { fontFamily: HEADING_FONT_BOLD, fontSize: 18, paddingBottom: spacing.small },
  sheetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.small,
    paddingVertical: spacing.small,
    paddingHorizontal: spacing.xsmall,
    borderRadius: borderRadius.medium,
  },
  sheetRowOff: { opacity: 0.4 },
  sheetIcon: {
    width: 44,
    height: 44,
    borderRadius: borderRadius.medium,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetText: { flex: 1 },
  sheetRowTitle: { fontFamily: HEADING_FONT_SEMIBOLD, fontSize: 16 },
  sheetRowDesc: { fontFamily: BODY_FONT, fontSize: 13, marginTop: 1 },
});
