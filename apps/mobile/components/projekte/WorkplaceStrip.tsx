import { type GroupFeedItem } from '@gruenerator/shared/groups';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
} from 'react-native';
import Animated, {
  interpolate,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';

import { BODY_FONT } from '../../theme';

import { useProjectSurface } from './projectSurface';
import { WorkplacePreview, WorkplaceTile } from './WorkplaceTile';

/** So viele Vorschauen zeigt die Übersicht; alles Weitere steht im Workplace. */
const SHOWN = 8;

interface WorkplaceStripProps {
  items: readonly GroupFeedItem[];
  onOpen: (item: GroupFeedItem) => void;
}

/** Der Workplace auf der Übersicht: waagerecht wischbar, nie mit einem ganzen letzten Stück. */
export function WorkplaceStrip({ items, onOpen }: WorkplaceStripProps) {
  const shown = items.slice(0, SHOWN);
  if (Platform.OS === 'android') return <WorkplaceCarousel items={shown} onOpen={onOpen} />;
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.strip}
    >
      {shown.map((item) => (
        <WorkplaceTile
          key={item.key}
          item={item}
          height={104}
          onOpen={onOpen}
          shareActions={null}
          style={styles.stripTile}
        />
      ))}
    </ScrollView>
  );
}

// Schmal genug, dass auch auf 360 dp die dritte Kachel noch hervorschaut.
const LARGE = 168;
const MEDIUM = 96;
const SMALL = 40;
const GAP = 8;
const EDGE = 20;
/** Seitenrand und Rahmen der Karte, in der das Karussell liegt. */
const CARD_INSET = 2 * 17;
const STEP = LARGE + GAP;

/**
 * Material 3 Expressive: große, mittlere und kleine Kacheln, die beim Wischen
 * wachsen. Was links vom ersten sichtbaren Stück liegt, ist immer groß — Kachel
 * `i` beginnt deshalb fest bei `i * STEP`, und der Rasterschritt stimmt.
 */
function WorkplaceCarousel({ items, onOpen }: WorkplaceStripProps) {
  const { width } = useWindowDimensions();
  const offset = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => {
    offset.set(e.contentOffset.x);
  });
  // Am Ende stehen die letzten beiden als große und mittlere Kachel.
  const lastStep = Math.max(0, items.length - 2);
  return (
    <Animated.ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      onScroll={onScroll}
      scrollEventThrottle={16}
      snapToInterval={STEP}
      decelerationRate="fast"
      contentContainerStyle={[styles.carousel, { width: lastStep * STEP + width - CARD_INSET }]}
    >
      {items.map((item, index) => (
        <CarouselTile key={item.key} item={item} index={index} offset={offset} onOpen={onOpen} />
      ))}
    </Animated.ScrollView>
  );
}

function CarouselTile({
  item,
  index,
  offset,
  onOpen,
}: {
  item: GroupFeedItem;
  index: number;
  offset: SharedValue<number>;
  onOpen: (item: GroupFeedItem) => void;
}) {
  const surface = useProjectSurface();
  const size = useAnimatedStyle(() => ({
    width: interpolate(index - offset.get() / STEP, [0, 1, 2], [LARGE, MEDIUM, SMALL], 'clamp'),
  }));
  // Der Titel passt nicht auf die kleine Kachel.
  const label = useAnimatedStyle(() => ({
    opacity: interpolate(index - offset.get() / STEP, [1, 1.6], [1, 0], 'clamp'),
  }));
  return (
    <Animated.View style={[styles.carouselTile, size]}>
      <Pressable
        onPress={() => onOpen(item)}
        accessibilityRole="button"
        accessibilityLabel={item.title}
      >
        <WorkplacePreview item={item} height={168} radius={20} />
        <Animated.View style={[styles.carouselLabel, { backgroundColor: surface.card }, label]}>
          <Text style={[styles.carouselTitle, { color: surface.text }]} numberOfLines={1}>
            {item.title}
          </Text>
        </Animated.View>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  strip: { paddingHorizontal: 20, paddingBottom: 18, gap: 12 },
  stripTile: { width: 140 },
  carousel: { paddingHorizontal: EDGE, paddingBottom: 20, gap: GAP },
  carouselTile: { overflow: 'hidden', borderRadius: 20 },
  carouselLabel: {
    position: 'absolute',
    left: 10,
    top: 10,
    maxWidth: '88%',
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  carouselTitle: { fontFamily: BODY_FONT, fontSize: 15 },
});
