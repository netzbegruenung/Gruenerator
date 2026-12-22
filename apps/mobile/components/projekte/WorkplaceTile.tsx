import {
  feedItemDisplayKind,
  groupFeedKindMeta,
  projectAreaOf,
  type GroupFeedItem,
} from '@gruenerator/shared/groups';
import { Ionicons } from '@react-native-vector-icons/ionicons';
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
import { BODY_FONT } from '../../theme';

import { FEED_KIND_ICONS } from './feedIcons';
import { useProjectSurface } from './projectSurface';

/** Ein Inhalt im Workplace: Kachel, darunter der Titel. */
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

/** Dokumente als Blatt mit angedeuteten Zeilen, Bilder und Videos als Symbol. */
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
  const isDocument = projectAreaOf(item) === 'office';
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
      {isDocument ? (
        <View style={[styles.paper, { backgroundColor: surface.paper }]}>
          <View style={[styles.heading, { backgroundColor: surface.icon }]} />
          <View style={[styles.line, { backgroundColor: surface.paperLine }]} />
          <View style={[styles.line, { backgroundColor: surface.paperLine }]} />
          <View style={[styles.line, styles.lastLine, { backgroundColor: surface.paperLine }]} />
        </View>
      ) : (
        <Ionicons
          name={FEED_KIND_ICONS[feedItemDisplayKind(item)]}
          size={28}
          color={surface.onPlate}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  tile: { gap: 8 },
  pressed: { opacity: 0.8 },
  title: { fontFamily: BODY_FONT, fontSize: 16, paddingHorizontal: 4 },
  plate: { overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  // Ein Blatt, das unten aus der Fläche läuft.
  paper: {
    position: 'absolute',
    bottom: 0,
    width: '62%',
    height: '82%',
    borderTopLeftRadius: 6,
    borderTopRightRadius: 6,
    paddingHorizontal: 12,
    paddingTop: 14,
    gap: 7,
  },
  heading: { height: 6, width: '70%', borderRadius: 3 },
  line: { height: 4, borderRadius: 2 },
  lastLine: { width: '60%' },
});
