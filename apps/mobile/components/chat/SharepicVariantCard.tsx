import { type MenuAction } from '@expo/ui/community/menu';
import {
  slideAltText,
  useAgentStore,
  useSharepicLiveStore,
  type SharepicData,
  type SharepicVariant,
} from '@gruenerator/chat';
import { type CanvasTemplateType, type SharepicFormat } from '@gruenerator/contracts';
import { getContractsClient } from '@gruenerator/shared/api';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useSharepicPages, useSharepicPreview } from '../../hooks/useSharepicPreview';
import { saveImageToGallery } from '../../services/imageStudio';
import { shareBase64Image } from '../../services/share';
import { composeForMint } from '../../services/sharepicRender';
import { BODY_FONT, borderRadius, chatType, colors, spacing } from '../../theme';

import { asSharepicMenuId, buildSharepicMenuActions, type SharepicMenuId } from './menuActions';
import { MenuActionSheet } from './MenuActionSheet';
import { SharepicBloom } from './SharepicBloom';

import type { Theme } from '../../theme/colors';

/**
 * A sharepic in the chat.
 *
 * The picture is not in the stream: the app renders it through the hidden
 * WebView (`useSharepicPreview`). That takes seconds on a cold start and can
 * fail, so the card has three states and says which one it is in — a silent
 * empty frame was the failure mode this whole path exists to avoid.
 *
 * No buttons under the picture: tap opens it full screen, holding it opens the
 * actions (share, save, studio) as a sheet.
 *
 * A carousel (`pages`) is a horizontal pager with one such picture per slide,
 * each drawn on its own like web's `SliderDeckCard` does.
 */
export function SharepicVariantCard({
  data,
  theme,
  bloomAnchor = null,
}: {
  data: SharepicData;
  theme: Theme;
  /** Message id: the card's bloom continues the one the drafting frame began. */
  bloomAnchor?: string | null;
}) {
  const [selected, setSelected] = useState(0);
  const variants = data.variants;
  const variant = variants[selected];

  if (variant === undefined) return null;

  return (
    <View style={styles.wrap}>
      <SharepicSlides key={variant.id} variant={variant} theme={theme} bloomAnchor={bloomAnchor} />
      {variants.length > 1 && (
        <View style={styles.chips}>
          {variants.map((entry, index) => (
            <Pressable
              key={entry.id}
              onPress={() => setSelected(index)}
              style={[
                styles.chip,
                {
                  backgroundColor: index === selected ? colors.primary[600] : theme.surface,
                  borderColor: index === selected ? colors.primary[600] : theme.border,
                },
              ]}
              accessibilityRole="button"
              accessibilityState={{ selected: index === selected }}
              accessibilityLabel={entry.label ?? `Variante ${index + 1}`}
            >
              <Text
                style={[
                  styles.chipText,
                  { color: index === selected ? colors.white : theme.textSecondary },
                ]}
              >
                {entry.label ?? `Variante ${index + 1}`}
              </Text>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

async function openInStudio(
  canvasId: string | null,
  variant: SharepicVariant,
  router: ReturnType<typeof useRouter>
): Promise<void> {
  let id = canvasId;
  const minted = id === null;
  if (id === null) {
    // A chat sharepic has no canvas until someone wants to edit it. The
    // endpoint is idempotent per (thread, variant), so a second tap
    // returns the same document rather than a duplicate.
    // Read at tap time, not at render: the first turn of a new chat
    // creates the thread after this card has already mounted.
    const threadId = useAgentStore.getState().currentThreadId;
    if (threadId === null || threadId === undefined || threadId.length === 0) {
      Alert.alert('Nicht möglich', 'Dieses Sharepic gehört zu keinem gespeicherten Chat.');
      return;
    }
    const body = await composeForMint(variant.canvasType, variant.initialProps);
    if (body === null) {
      Alert.alert('Fehler', 'Das Sharepic konnte nicht im Studio geöffnet werden.');
      return;
    }
    const result = await getContractsClient().canvas.fromVariant({
      body: {
        // The page composed it; the server validates template id and format.
        canvasType: body.canvasType as CanvasTemplateType,
        initialProps: body.initialProps,
        ...(body.format !== undefined && { format: body.format as SharepicFormat }),
        ...(body.title !== undefined && { title: body.title }),
        threadId,
        variantId: variant.id,
      },
    });
    if (result.status !== 201) {
      Alert.alert('Fehler', 'Das Sharepic konnte nicht im Studio geöffnet werden.');
      return;
    }
    id = result.body.canvasId;
    useSharepicLiveStore.getState().upsertEntry(variant.id, {
      canvasId: id,
      canvasType: body.canvasType as CanvasTemplateType,
    });
  }
  router.push({
    pathname: '/(fullscreen)/web-viewer',
    // `fresh`: the editor may show the minted pages before its sync lands.
    params: { path: `/studio/canvas/${id}${minted ? '?fresh=1' : ''}`, title: 'Sharepic' },
  });
}

/** One carousel slide, as the hero draws it. Null: a single sharepic. */
interface Slide {
  index: number;
  count: number;
  state: Record<string, unknown>;
}

interface CardProps {
  variant: SharepicVariant;
  theme: Theme;
  bloomAnchor: string | null;
}

function SharepicSlides(props: CardProps) {
  const pages = useSharepicPages(props.variant);
  // Any page list makes it a deck, as on web: a deck cut down to one slide keeps
  // its pages in `pages` (its live `state` stays null), so it must not fall
  // back to the single-sharepic props.
  const [onlyPage] = pages;
  if (onlyPage === undefined) return <SharepicHero {...props} slide={null} />;
  if (pages.length === 1) {
    return <SharepicHero {...props} slide={{ index: 0, count: 1, state: onlyPage }} />;
  }
  return <SharepicDeck {...props} pages={pages} />;
}

function SharepicDeck({ pages, ...card }: CardProps & { pages: Array<Record<string, unknown>> }) {
  // The pager pages by its own width, which is only known after layout.
  const [width, setWidth] = useState(0);
  const [index, setIndex] = useState(0);
  const count = pages.length;
  const current = Math.min(index, count - 1);

  return (
    <View
      testID="chat-sharepic-deck"
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
    >
      {width > 0 && (
        <ScrollView
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          onMomentumScrollEnd={(event) =>
            setIndex(Math.round(event.nativeEvent.contentOffset.x / width))
          }
        >
          {pages.map((state, slideIndex) => (
            // Slides carry no id; their position is their identity in the deck.
            // eslint-disable-next-line react/no-array-index-key
            <View key={slideIndex} style={{ width }}>
              <SharepicHero {...card} slide={{ index: slideIndex, count, state }} />
            </View>
          ))}
        </ScrollView>
      )}
      <View style={styles.counter} pointerEvents="none" accessibilityElementsHidden>
        <Text style={styles.counterText}>
          {current + 1}/{count}
        </Text>
      </View>
    </View>
  );
}

function SharepicHero({ variant, theme, bloomAnchor, slide }: CardProps & { slide: Slide | null }) {
  const router = useRouter();
  const { image, status } = useSharepicPreview(variant, slide?.index ?? null);
  const altText =
    slide === null
      ? (variant.altText ?? 'Sharepic')
      : slideAltText(slide.state, slide.index, slide.count);
  const [saving, setSaving] = useState(false);
  const [opening, setOpening] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [zoomed, setZoomed] = useState(false);
  const liveCanvasId = useSharepicLiveStore((state) => state.entries[variant.id]?.canvasId);
  const canvasId = liveCanvasId ?? variant.canvasId ?? null;
  const ready = status === 'ready' && image !== null;

  const handleSave = useCallback(async () => {
    if (image === null || saving) return;
    setSaving(true);
    // Handles permissions, the file write, the gallery save and its own
    // alerts — including the way back into the gallery.
    await saveImageToGallery(image).finally(() => setSaving(false));
  }, [image, saving]);

  const handleOpenStudio = useCallback(async () => {
    if (opening) return;
    setOpening(true);
    await openInStudio(canvasId, variant, router)
      .catch((error: unknown) => {
        console.warn('[SharepicVariantCard] open in studio failed:', error);
        Alert.alert('Fehler', 'Das Sharepic konnte nicht im Studio geöffnet werden.');
      })
      .finally(() => setOpening(false));
  }, [canvasId, opening, router, variant]);

  // While a new sharepic is first drawn there is nothing to act on — the frame
  // says what is happening. A sharepic that already has a canvas (redrawn after
  // a chat edit) can be opened meanwhile; once drawing failed, the studio is
  // the way to it. Share and save wait for the picture either way.
  const canOpenStudio = status !== 'rendering' || canvasId !== null;
  const menuActions = buildSharepicMenuActions({
    hasImage: image !== null,
    canOpenStudio,
    saving,
    opening,
  });

  const runAction = useCallback(
    (id: string) => {
      switch (asSharepicMenuId(id)) {
        case 'share':
          if (image !== null) void shareBase64Image(image, 'Sharepic teilen');
          return;
        case 'save':
          void handleSave();
          return;
        case 'open-studio':
          setZoomed(false);
          void handleOpenStudio();
          return;
        case null:
          return;
      }
    },
    [handleOpenStudio, handleSave, image]
  );

  // Tap looks, hold acts — the gesture photos have in every messenger. A
  // picture opens full screen (with the same actions in its toolbar, so they
  // are never only behind a hidden gesture); without one, the tap goes where
  // the placeholder points: the studio.
  const handlePress = useCallback(() => {
    if (ready) setZoomed(true);
    else if (canOpenStudio) void handleOpenStudio();
  }, [canOpenStudio, handleOpenStudio, ready]);

  const handleLongPress = useCallback(() => {
    if (menuActions.length === 0) return;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setMenuOpen(true);
  }, [menuActions.length]);

  // A long press is not reachable from VoiceOver or TalkBack in practice; the
  // same entries are offered as the element's own actions.
  const enabledActions = menuActions.filter((action) => action.attributes?.disabled !== true);
  const hint = ready
    ? 'Öffnet das Sharepic im Vollbild. Lang drücken für Teilen, Speichern und Studio.'
    : canOpenStudio
      ? 'Öffnet das Sharepic im Studio.'
      : null;

  return (
    <View style={styles.hero}>
      <View style={styles.card}>
        <Pressable
          onPress={handlePress}
          onLongPress={handleLongPress}
          delayLongPress={350}
          style={({ pressed }) => [
            styles.frame,
            { backgroundColor: theme.surface },
            pressed && styles.framePressed,
          ]}
          testID="chat-sharepic"
          accessibilityRole={ready || canOpenStudio ? 'button' : 'image'}
          accessibilityLabel={altText}
          {...(hint !== null && { accessibilityHint: hint })}
          accessibilityActions={enabledActions.map((action) => ({
            name: action.id ?? action.title,
            label: action.title,
          }))}
          onAccessibilityAction={(event) => runAction(event.nativeEvent.actionName)}
        >
          {ready ? (
            <Image source={{ uri: image }} style={styles.image} contentFit="contain" />
          ) : status === 'rendering' ? (
            <SharepicBloom anchor={bloomAnchor} style={StyleSheet.absoluteFill} />
          ) : (
            <View style={styles.placeholder}>
              <Ionicons name="image-outline" size={28} color={theme.textSecondary} />
              <Text style={[styles.placeholderText, { color: theme.textSecondary }]}>
                Keine Vorschau verfügbar
              </Text>
              <Text style={[styles.placeholderHint, { color: theme.textSecondary }]}>
                {opening
                  ? 'Wird geöffnet …'
                  : 'Tippen, um es im Studio zu sehen und zu bearbeiten.'}
              </Text>
            </View>
          )}
        </Pressable>

        {/* Web's card: „Bearbeiten" and a download icon on the picture's lower
            edge over a soft shade, always visible on touch. */}
        {ready && (
          <>
            <LinearGradient
              colors={['transparent', 'rgba(0,0,0,0.45)']}
              style={styles.shade}
              pointerEvents="none"
            />
            <Pressable
              onPress={() => void handleOpenStudio()}
              disabled={opening}
              style={({ pressed }) => [
                styles.overlayButton,
                styles.editButton,
                pressed && styles.overlayPressed,
              ]}
              accessibilityRole="button"
              accessibilityLabel="Bearbeiten"
            >
              <Text style={styles.overlayText}>{opening ? 'Wird geöffnet …' : 'Bearbeiten'}</Text>
            </Pressable>
            <Pressable
              onPress={() => void handleSave()}
              disabled={saving}
              style={({ pressed }) => [
                styles.overlayButton,
                styles.downloadButton,
                pressed && styles.overlayPressed,
              ]}
              accessibilityRole="button"
              accessibilityLabel={
                slide === null ? 'Sharepic speichern' : `Folie ${slide.index + 1} speichern`
              }
            >
              <Ionicons name="download-outline" size={18} color={colors.white} />
            </Pressable>
          </>
        )}
      </View>

      <MenuActionSheet
        visible={menuOpen}
        theme={theme}
        heading={
          slide === null
            ? (variant.label ?? 'Sharepic')
            : `${variant.label ?? 'Karussell'} · Folie ${slide.index + 1}`
        }
        actions={menuActions}
        onSelect={runAction}
        onClose={() => setMenuOpen(false)}
      />

      {image !== null && (
        <SharepicLightbox
          visible={zoomed}
          image={image}
          altText={altText}
          actions={menuActions}
          onSelect={runAction}
          onClose={() => setZoomed(false)}
        />
      )}
    </View>
  );
}

const LIGHTBOX_ICONS: Record<
  SharepicMenuId,
  'share-outline' | 'download-outline' | 'create-outline'
> = {
  share: 'share-outline',
  save: 'download-outline',
  'open-studio': 'create-outline',
};

function SharepicLightbox({
  visible,
  image,
  altText,
  actions,
  onSelect,
  onClose,
}: {
  visible: boolean;
  image: string;
  altText: string;
  actions: MenuAction[];
  onSelect: (id: string) => void;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={[styles.lightbox, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
        <Pressable
          style={styles.lightboxImageWrap}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Vollbildansicht schließen"
        >
          <Image
            source={{ uri: image }}
            style={styles.lightboxImage}
            contentFit="contain"
            accessibilityLabel={altText}
          />
        </Pressable>
        <Pressable
          onPress={onClose}
          style={[styles.closeButton, { top: insets.top + spacing.small }]}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Schließen"
        >
          <Ionicons name="close" size={24} color={colors.white} />
        </Pressable>
        <View style={styles.lightboxBar}>
          {actions.map((action) => {
            const id = asSharepicMenuId(action.id ?? '');
            if (id === null) return null;
            const disabled = action.attributes?.disabled === true;
            return (
              <Pressable
                key={id}
                onPress={() => onSelect(id)}
                disabled={disabled}
                style={({ pressed }) => [
                  styles.lightboxAction,
                  (pressed || disabled) && styles.lightboxActionDimmed,
                ]}
                accessibilityRole="button"
                accessibilityState={{ disabled }}
              >
                <Ionicons name={LIGHTBOX_ICONS[id]} size={22} color={colors.white} />
                <Text style={styles.lightboxActionText}>{action.title}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  wrap: { marginBottom: spacing.xsmall, gap: spacing.xsmall },
  hero: { gap: spacing.xxsmall },
  // Web: rounded-2xl, max 340 px wide, a soft two-layer shadow, no border.
  card: {
    width: '100%',
    maxWidth: 340,
    borderRadius: 16,
    boxShadow: '0 1px 2px rgba(0,0,0,0.08), 0 8px 24px rgba(0,0,0,0.08)',
  },
  frame: {
    width: '100%',
    aspectRatio: 4 / 5,
    borderRadius: 16,
    overflow: 'hidden',
  },
  shade: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 96,
    borderBottomLeftRadius: 16,
    borderBottomRightRadius: 16,
  },
  /** Dark glass — legible on any motif. */
  overlayButton: {
    position: 'absolute',
    bottom: 12,
    minHeight: 40,
    borderRadius: borderRadius.full,
    backgroundColor: 'rgba(30,36,32,0.72)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  editButton: { left: 12, paddingHorizontal: 16 },
  downloadButton: { right: 12, width: 40 },
  overlayPressed: { backgroundColor: 'rgba(30,36,32,0.88)' },
  overlayText: { fontFamily: BODY_FONT, fontSize: 14, fontWeight: '600', color: colors.white },
  framePressed: { opacity: 0.85, transform: [{ scale: 0.98 }] },
  image: { width: '100%', height: '100%' },
  placeholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xsmall,
    padding: spacing.medium,
  },
  placeholderText: { ...chatType.chatMicro, fontWeight: '600', textAlign: 'center' },
  placeholderHint: {
    fontFamily: BODY_FONT,
    fontSize: 11,
    textAlign: 'center',
    opacity: 0.8,
  },
  lightbox: { flex: 1, backgroundColor: 'rgba(0,0,0,0.94)' },
  lightboxImageWrap: { flex: 1, padding: spacing.medium, justifyContent: 'center' },
  lightboxImage: { width: '100%', height: '100%' },
  closeButton: {
    position: 'absolute',
    right: spacing.medium,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(0,0,0,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  lightboxBar: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingVertical: spacing.small,
    paddingHorizontal: spacing.medium,
  },
  lightboxAction: { alignItems: 'center', gap: spacing.xxsmall, minWidth: 72, padding: 4 },
  lightboxActionDimmed: { opacity: 0.5 },
  lightboxActionText: { ...chatType.chatMicro, fontWeight: '600', color: colors.white },
  // Top right: the lower edge carries „Bearbeiten" and the download icon.
  counter: {
    position: 'absolute',
    right: spacing.xsmall,
    top: spacing.xsmall,
    paddingHorizontal: spacing.xsmall,
    paddingVertical: 2,
    borderRadius: borderRadius.full,
    backgroundColor: 'rgba(0,0,0,0.5)',
  },
  counterText: { ...chatType.chatMicro, fontWeight: '600', color: colors.white },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xxsmall },
  chip: {
    paddingHorizontal: spacing.small,
    paddingVertical: 4,
    borderRadius: borderRadius.full,
    borderWidth: 1,
  },
  chipText: { ...chatType.chatMicro, fontWeight: '600' },
});
