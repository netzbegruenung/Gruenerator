import { type ProjectSidebarCard } from '@gruenerator/contracts';
import { isFixedWidget, PROJECT_SIDEBAR_CARD_LABELS } from '@gruenerator/shared/groups';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { useTheme } from '../../hooks/useTheme';
import { BODY_FONT } from '../../theme';
import { RowSwitch } from '../agentura/editor/EditorSubPage';
import { MenuActionSheet } from '../chat/MenuActionSheet';

import { ProjectCard } from './ProjectList';
import { useProjectSurface } from './projectSurface';

const ROW_HEIGHT = 60;
const MAKE_ROOM = { duration: 200, easing: Easing.bezier(0.23, 1, 0.32, 1) };

type Places = Record<string, number>;
const placesOf = (cards: readonly ProjectSidebarCard[]): Places =>
  Object.fromEntries(cards.map((card, i) => [card, i]));

/**
 * Die Widgets auf der Seite zum Umsortieren. Jede Zeile liegt absolut an ihrem
 * Platz aus `places`: nach dem Loslassen steht sie schon richtig, wenn React die
 * neue Reihenfolge bekommt, und nichts springt. Ohne Ziehen (auch für
 * Vorleseprogramme) öffnet ein Tipp auf den Griff „Nach oben“ und „Nach unten“.
 */
export function SortableWidgets({
  cards,
  onMove,
  onHide,
}: {
  cards: readonly ProjectSidebarCard[];
  onMove: (card: ProjectSidebarCard, index: number) => void;
  onHide: (card: ProjectSidebarCard) => void;
}) {
  const theme = useTheme();
  const height = ROW_HEIGHT * Math.max(1, useWindowDimensions().fontScale);
  const places = useSharedValue<Places>(placesOf(cards));
  const dragged = useSharedValue<ProjectSidebarCard | null>(null);
  const [menuFor, setMenuFor] = useState<ProjectSidebarCard | null>(null);
  useEffect(() => places.set(placesOf(cards)), [cards, places]);

  const menuIndex = menuFor ? cards.indexOf(menuFor) : -1;
  return (
    <>
      <ProjectCard>
        <View style={[styles.list, { height: cards.length * height }]}>
          {cards.map((card, index) => (
            <Row
              key={card}
              card={card}
              index={index}
              count={cards.length}
              height={height}
              places={places}
              dragged={dragged}
              onMove={onMove}
              onHide={onHide}
              onMenu={setMenuFor}
            />
          ))}
        </View>
      </ProjectCard>
      <MenuActionSheet
        visible={menuFor !== null}
        theme={theme}
        heading={menuFor ? PROJECT_SIDEBAR_CARD_LABELS[menuFor] : ''}
        actions={[
          { id: 'up', title: 'Nach oben', attributes: { disabled: menuIndex <= 0 } },
          {
            id: 'down',
            title: 'Nach unten',
            attributes: { disabled: menuIndex === cards.length - 1 },
          },
        ]}
        onSelect={(id) => menuFor && onMove(menuFor, menuIndex + (id === 'up' ? -1 : 1))}
        onClose={() => setMenuFor(null)}
      />
    </>
  );
}

function Row({
  card,
  index,
  count,
  height,
  places,
  dragged,
  onMove,
  onHide,
  onMenu,
}: {
  card: ProjectSidebarCard;
  index: number;
  count: number;
  height: number;
  places: SharedValue<Places>;
  dragged: SharedValue<ProjectSidebarCard | null>;
  onMove: (card: ProjectSidebarCard, index: number) => void;
  onHide: (card: ProjectSidebarCard) => void;
  onMenu: (card: ProjectSidebarCard) => void;
}) {
  const surface = useProjectSurface();
  const name = PROJECT_SIDEBAR_CARD_LABELS[card];
  const moves = [
    ...(index > 0 ? [{ name: 'up', label: 'Nach oben' }] : []),
    ...(index < count - 1 ? [{ name: 'down', label: 'Nach unten' }] : []),
  ];
  const start = useSharedValue(0);
  const dragY = useSharedValue(0);

  const pan = Gesture.Pan()
    .minDistance(2)
    .onStart(() => {
      if (dragged.get() !== null) return;
      start.set((places.get()[card] ?? index) * height);
      dragY.set(start.get());
      dragged.set(card);
    })
    .onUpdate((e) => {
      if (dragged.get() !== card) return;
      const y = Math.max(0, Math.min(start.get() + e.translationY, (count - 1) * height));
      dragY.set(y);
      const from = places.get()[card] ?? index;
      const to = Math.round(y / height);
      if (to === from) return;
      const next: Places = {};
      for (const [id, place] of Object.entries(places.get())) {
        if (id === card) next[id] = to;
        else if (place > from && place <= to) next[id] = place - 1;
        else if (place < from && place >= to) next[id] = place + 1;
        else next[id] = place;
      }
      places.set(next);
      scheduleOnRN(Haptics.selectionAsync);
    })
    .onFinalize(() => {
      if (dragged.get() !== card) return;
      dragged.set(null);
      scheduleOnRN(onMove, card, places.get()[card] ?? index);
    });

  const style = useAnimatedStyle(() => {
    const held = dragged.get() === card;
    return {
      zIndex: held ? 1 : 0,
      boxShadow: held ? '0 4px 16px rgba(0, 0, 0, 0.18)' : '0 0 0 rgba(0, 0, 0, 0)',
      transform: [
        {
          translateY: held
            ? dragY.get()
            : withTiming((places.get()[card] ?? index) * height, MAKE_ROOM),
        },
      ],
    };
  });

  return (
    <Animated.View
      style={[
        styles.row,
        styles.placed,
        { height, backgroundColor: surface.card, borderColor: surface.line },
        style,
      ]}
    >
      <GestureDetector gesture={pan}>
        <Pressable
          onPress={() => onMenu(card)}
          accessibilityRole="button"
          accessibilityLabel={`${name} verschieben`}
          accessibilityValue={{ text: `Platz ${index + 1} von ${count}` }}
          accessibilityActions={moves}
          onAccessibilityAction={(e) =>
            onMove(card, index + (e.nativeEvent.actionName === 'up' ? -1 : 1))
          }
          style={styles.handle}
        >
          <Ionicons name="reorder-three-outline" size={26} color={surface.muted} />
        </Pressable>
      </GestureDetector>
      <Text style={[styles.name, { color: surface.text }]} numberOfLines={2}>
        {name}
      </Text>
      {isFixedWidget(card) ? null : (
        // Die Hülle: als direktes Kind der Zeile zeichnet iOS 26 den Schalter an ihren oberen Rand.
        <View>
          <RowSwitch value onValueChange={() => onHide(card)} label={`${name} anzeigen`} />
        </View>
      )}
    </Animated.View>
  );
}

/** Die ausgeblendeten Widgets; einschalten setzt sie ans Ende der Seite. */
export function HiddenWidgets({
  cards,
  onShow,
}: {
  cards: readonly ProjectSidebarCard[];
  onShow: (card: ProjectSidebarCard) => void;
}) {
  const surface = useProjectSurface();
  return (
    <ProjectCard>
      <View style={styles.list}>
        {cards.map((card) => (
          <View key={card} style={[styles.row, styles.hidden, { borderColor: surface.line }]}>
            <Text style={[styles.name, { color: surface.muted }]} numberOfLines={2}>
              {PROJECT_SIDEBAR_CARD_LABELS[card]}
            </Text>
            <View>
              <RowSwitch
                value={false}
                onValueChange={() => onShow(card)}
                label={`${PROJECT_SIDEBAR_CARD_LABELS[card]} anzeigen`}
              />
            </View>
          </View>
        ))}
      </View>
    </ProjectCard>
  );
}

const styles = StyleSheet.create({
  // Die Trennlinie der ersten Zeile liegt so über dem Rand der Karte.
  list: { marginTop: -StyleSheet.hairlineWidth },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingRight: 20,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  placed: { position: 'absolute', left: 0, right: 0 },
  hidden: { minHeight: ROW_HEIGHT, paddingLeft: 20 },
  handle: { width: 56, height: '100%', alignItems: 'center', justifyContent: 'center' },
  name: { flex: 1, fontFamily: BODY_FONT, fontSize: 17, fontWeight: '700' },
});
