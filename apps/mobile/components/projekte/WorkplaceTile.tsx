import {
  feedItemDisplayKind,
  groupFeedKindMeta,
  projectAreaOf,
  type GroupFeedItem,
} from '@gruenerator/shared/groups';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import { Image } from 'expo-image';
import { useState } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { canOpenInApp } from '../../hooks/useGroupContent';
import { resolveWebUrl } from '../../services/webOrigin';
import { BODY_FONT, colors } from '../../theme';
import { DocPreview } from '../common/DocPreview';
import { BoardPreviewBody, SlidesPreviewBody, TablePreviewBody } from '../common/SchematicPreviews';

import { FEED_KIND_ICONS } from './feedIcons';
import { useProjectSurface } from './projectSurface';

/** Ein Inhalt im Workplace: Vorschau, darunter der Titel. */
export function WorkplaceTile({
  item,
  style,
  height,
  onOpen,
  onMenu,
}: {
  item: GroupFeedItem;
  style?: StyleProp<ViewStyle>;
  height: number;
  onOpen: (item: GroupFeedItem) => void;
  /** Langes Drücken: Verwaltung der Freigabe; null, wo es nichts zu verwalten gibt. */
  onMenu: ((item: GroupFeedItem) => void) | null;
}) {
  const surface = useProjectSurface();
  const openable = canOpenInApp(item);
  return (
    <Pressable
      onPress={() => onOpen(item)}
      disabled={!openable && !onMenu}
      {...(onMenu && {
        onLongPress: () => onMenu(item),
        accessibilityActions: [{ name: 'longpress', label: 'Freigabe verwalten' }],
        onAccessibilityAction: () => onMenu(item),
      })}
      accessibilityRole="button"
      accessibilityLabel={`${item.title}, ${groupFeedKindMeta(feedItemDisplayKind(item)).label}`}
      {...(!openable && { accessibilityHint: 'Öffnet sich nur im Browser.' })}
      style={({ pressed }) => [styles.tile, style, pressed && styles.pressed]}
    >
      <WorkplacePreview item={item} height={height} radius={Platform.OS === 'ios' ? 24 : 26} />
      <Text style={[styles.title, { color: surface.text }]} numberOfLines={1}>
        {item.title}
      </Text>
    </Pressable>
  );
}

/**
 * Bilder und Videos füllen die Fläche, Dokumente liegen als Blatt darauf, mit
 * dem Abriss aus dem Inhalt, wo der Server einen kennt.
 */
export function WorkplacePreview({
  item,
  height,
  radius,
}: {
  item: GroupFeedItem;
  height: number;
  radius: number;
}) {
  const surface = useProjectSurface();
  const [failed, setFailed] = useState(false);
  const icon = (
    <Ionicons name={FEED_KIND_ICONS[feedItemDisplayKind(item)]} size={28} color={surface.onPlate} />
  );
  const isDocument = projectAreaOf(item) === 'office';
  const showImage = !!item.thumbnailUrl && !failed;
  const sheet = isDocument && !showImage ? documentBody(item) : null;

  return (
    <View
      style={[
        styles.plate,
        {
          height,
          borderRadius: radius,
          backgroundColor: isDocument ? surface.plate : surface.plateStrong,
        },
      ]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {showImage && item.thumbnailUrl ? (
        <Image
          source={{ uri: resolveWebUrl(item.thumbnailUrl) }}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          onError={() => setFailed(true)}
          accessibilityIgnoresInvertColors
        />
      ) : isDocument ? (
        <View style={[styles.paper, !sheet && styles.paperEmpty]}>{sheet ?? icon}</View>
      ) : (
        icon
      )}
    </View>
  );
}

function documentBody(item: GroupFeedItem) {
  const kind = feedItemDisplayKind(item);
  if (kind === 'board' && item.boardPreview) {
    return (
      <BoardPreviewBody
        boardType={item.boardPreview.boardType}
        preview={item.boardPreview.preview}
        style={styles.fill}
      />
    );
  }
  if (!item.previewContent) return null;
  if (kind === 'sheet')
    return <TablePreviewBody content={item.previewContent} style={styles.fill} />;
  if (kind === 'pres')
    return <SlidesPreviewBody content={item.previewContent} style={styles.fill} />;
  return kind === 'doc' ? <DocPreview content={item.previewContent} style={styles.fill} /> : null;
}

const styles = StyleSheet.create({
  tile: { gap: 8 },
  pressed: { opacity: 0.8 },
  title: { fontFamily: BODY_FONT, fontSize: 16, paddingHorizontal: 4 },
  plate: { overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  // Ein Blatt, das unten aus der Fläche läuft; es bleibt auch im dunklen Modus Papier.
  paper: {
    position: 'absolute',
    bottom: 0,
    width: '64%',
    height: '84%',
    borderTopLeftRadius: 6,
    borderTopRightRadius: 6,
    overflow: 'hidden',
    backgroundColor: colors.white,
  },
  paperEmpty: { alignItems: 'center', justifyContent: 'center' },
  fill: { flex: 1 },
});
