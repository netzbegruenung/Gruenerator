import {
  useAgentStore,
  animalSvgXml,
  COMPOSER_MODES,
  COMPOSER_MODES_TITLE,
  COMPOSER_TOOLS,
  SEARCH_DEPTHS,
  showsSearchDepth,
  quickSkillMentionables,
  functionMentionables,
  connectorMentionables,
  connectorId,
  resolveMentionable,
  type ComposerIconKey,
  type ComposerToolIconKey,
  type Mentionable,
  type SearchDepthIconKey,
} from '@gruenerator/chat';
import { Ionicons, type IoniconsIconName } from '@react-native-vector-icons/ionicons';
import { useRouter } from 'expo-router';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type Ref,
} from 'react';
import {
  AccessibilityInfo,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useColorScheme,
  useWindowDimensions,
  type AccessibilityRole,
  type AccessibilityState,
  type ViewInstance,
} from 'react-native';
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SvgXml } from 'react-native-svg';
import { scheduleOnRN } from 'react-native-worklets';
import { useShallow } from 'zustand/shallow';

import { useUserLibrary } from '../../hooks/agents/useUserLibrary';
import { useReduceMotion } from '../../hooks/useAccessibilityPreferences';
import { useMentionCatalog } from '../../hooks/useMentionablesSync';
import { useModelChoice } from '../../hooks/useModelChoice';
import { useTheme } from '../../hooks/useTheme';
import { BODY_FONT, chatType, colors, HEADING_FONT_BOLD, spacing, typeScale } from '../../theme';
import { route } from '../../types/routes';

import { plusMenuFrame, type PlusAnchor } from './plusMenuLayout';

// Presentation only: labels and keys come from the shared lists; these map the
// semantic icon keys → Ionicons.
const MODE_ICONS: Record<ComposerIconKey, IoniconsIconName> = {
  chat: 'chatbubble-outline',
  notebook: 'book-outline',
  custom: 'settings-outline',
};

const TOOL_ICONS: Record<ComposerToolIconKey, IoniconsIconName> = {
  globe: 'globe-outline',
  research: 'telescope-outline',
  document: 'document-text-outline',
};

const DEPTH_ICONS: Record<SearchDepthIconKey, IoniconsIconName> = {
  fast: 'flash-outline',
  deep: 'telescope-outline',
};

type Level =
  | 'menu'
  | 'more'
  | 'skills'
  | 'functions'
  | 'depth'
  | 'mode'
  | 'connectors'
  | 'model'
  | 'reasoning';

const TITLES: Record<Exclude<Level, 'menu'>, string> = {
  more: 'Mehr',
  skills: 'Rezepte',
  functions: 'Funktionen',
  depth: 'Recherchetiefe',
  mode: COMPOSER_MODES_TITLE,
  connectors: 'Konnektoren',
  model: 'Modell',
  reasoning: 'Nachdenken',
};

const parentOf = (level: Level): Level =>
  level === 'more' || level === 'skills' ? 'menu' : 'more';
const depthOf = (level: Level): number =>
  level === 'menu' ? 0 : level === 'more' || level === 'skills' ? 1 : 2;

const SPRINGY = Easing.bezier(0.2, 0.8, 0.2, 1);
const OPEN = { duration: 380, easing: SPRINGY };
const CLOSE = { duration: 260, easing: SPRINGY };
const RADIUS = { menu: 34, wide: 32 };
/** The page header the card stays below. */
const HEADER_HEIGHT = 56;

interface Props {
  visible: boolean;
  /** The plus button the card grows out of, measured once the keyboard is gone. */
  anchor: PlusAnchor;
  onClose: () => void;
  /**
   * The menu has left the screen. `returnFocus` is false when something else
   * opens now — a file picker or another page.
   */
  onDismissed: (returnFocus: boolean) => void;
  /** Upper edge of the card in window coordinates, `null` while it is closed. */
  onCardTop?: (top: number | null) => void;
  /** Modell and Nachdenken under „Mehr“ — for composers without a model button. */
  showModel: boolean;
  /** Attach actions. Omitted on composers with nothing to attach to. */
  onPickFile?: () => void;
  onPickImage?: () => void;
  onTakePhoto?: () => void;
  onOpenDocBrowser?: () => void;
  /** Opens the cloud picker (Wolke, OneDrive, Google Drive). */
  onOpenCloud?: () => void;
  /** Writes a picked recipe/function into the draft as an `@mention`. */
  onInsertMention: (mentionable: Mentionable) => void;
}

/**
 * The composer's "+" menu: what you can add to the chat, and every setting that
 * changes how the turn is answered — the mobile counterpart of web's `PlusMenu`,
 * and like it the composer's ONLY menu. Its sets and rules come from
 * `@gruenerator/chat`, so the platforms cannot drift.
 *
 * One card that starts exactly on the plus button and grows: into the menu, then
 * on into „Mehr“ and the lists behind it.
 *
 * Mounts on the first open and stays mounted, like `BottomSheet`.
 */
export function ComposerPlusMenu(props: Props) {
  const [opened, setOpened] = useState(props.visible);
  if (props.visible && !opened) setOpened(true);
  if (!opened) return null;
  return <PlusMenuModal {...props} />;
}

function PlusMenuModal({
  visible,
  anchor,
  onClose,
  onDismissed,
  onCardTop,
  showModel,
  onPickFile,
  onPickImage,
  onTakePhoto,
  onOpenDocBrowser,
  onOpenCloud,
  onInsertMention,
}: Props) {
  const theme = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReduceMotion();
  const { width: screenWidth, fontScale } = useWindowDimensions();

  // Outlives `visible` while the card shrinks back into the button.
  const [shown, setShown] = useState(visible);
  if (visible && !shown) setShown(true);
  const [level, setLevel] = useState<Level>('menu');
  // A level that was left stays, so it can move out while the next one comes in.
  const [visited, setVisited] = useState<Level[]>(['menu']);
  const [heights, setHeights] = useState<Partial<Record<Level, number>>>({});

  const goTo = (next: Level) => {
    setVisited((v) => (v.includes(next) ? v : [...v, next]));
    setLevel(next);
  };

  // The action runs once the menu has left the screen, not in the tap: iOS will
  // not present a picker (or a sheet) over a Modal that is still there, and
  // expo-document-picker keeps that lost call pending — the second „Dateien“ tap
  // then failed with "Different document picking in progress".
  const pending = useRef<{ action: () => void; returnFocus: boolean } | null>(null);
  const runAction = (action: () => void, returnFocus = false) => {
    pending.current = { action, returnFocus };
    onClose();
  };
  const handleDismissed = useCallback(() => {
    const next = pending.current;
    pending.current = null;
    next?.action();
    onDismissed(next?.returnFocus ?? true);
  }, [onDismissed]);

  // Android's Modal has no `onDismiss`, and an Intent is not blocked by it.
  const wasShown = useRef(shown);
  useEffect(() => {
    if (Platform.OS !== 'ios' && wasShown.current && !shown) handleDismissed();
    wasShown.current = shown;
  }, [shown, handleDismissed]);

  const finishClose = useCallback(() => {
    setShown(false);
    setLevel('menu');
    setVisited(['menu']);
    setHeights({});
  }, []);

  const wide = level !== 'menu';
  const frameOf = (isWide: boolean) =>
    plusMenuFrame({
      anchor,
      wide: isWide,
      screenWidth,
      fontScale,
      topLimit: insets.top + HEADER_HEIGHT,
    });
  const frame = frameOf(wide);
  const height = heights[level];

  // 0 on the plus button, 1 in the menu's place.
  const grow = useSharedValue(0);
  const opacity = useSharedValue(0);
  const cardWidth = useSharedValue(anchor.width);
  const cardHeight = useSharedValue(anchor.height);
  const radius = useSharedValue(anchor.height / 2);

  // Every open starts on the button, before the first paint. The anchor is only
  // measured on the way to an open, so it never changes under a shown menu.
  useLayoutEffect(() => {
    if (!shown) return;
    grow.set(0);
    opacity.set(0);
    cardWidth.set(anchor.width);
    cardHeight.set(anchor.height);
    radius.set(anchor.height / 2);
  }, [shown, anchor, grow, opacity, cardWidth, cardHeight, radius]);

  useEffect(() => {
    if (!visible || height === undefined) return;
    const targetRadius = wide ? RADIUS.wide : RADIUS.menu;
    opacity.set(withTiming(1, { duration: reduceMotion ? 150 : 80 }));
    const to = (value: number) => (reduceMotion ? value : withTiming(value, OPEN));
    grow.set(to(1));
    cardWidth.set(to(frame.width));
    cardHeight.set(to(height));
    radius.set(to(targetRadius));
  }, [
    visible,
    height,
    wide,
    frame.width,
    reduceMotion,
    grow,
    opacity,
    cardWidth,
    cardHeight,
    radius,
  ]);

  useEffect(() => {
    if (visible || !shown) return;
    const done = (finished?: boolean) => {
      'worklet';
      if (finished) scheduleOnRN(finishClose);
    };
    if (reduceMotion) {
      opacity.set(withTiming(0, { duration: 150 }, done));
      return;
    }
    opacity.set(withDelay(140, withTiming(0, { duration: 100 })));
    cardWidth.set(withTiming(anchor.width, CLOSE));
    cardHeight.set(withTiming(anchor.height, CLOSE));
    radius.set(withTiming(anchor.height / 2, CLOSE));
    grow.set(withTiming(0, CLOSE, done));
  }, [
    visible,
    shown,
    reduceMotion,
    anchor,
    finishClose,
    grow,
    opacity,
    cardWidth,
    cardHeight,
    radius,
  ]);

  const cardTop = visible && height !== undefined ? frame.bottom - height : null;
  useEffect(() => {
    onCardTop?.(cardTop);
  }, [cardTop, onCardTop]);

  const { left, bottom } = frame;
  const cardStyle = useAnimatedStyle(() => ({
    opacity: opacity.get(),
    left: interpolate(grow.get(), [0, 1], [anchor.x, left]),
    top: interpolate(grow.get(), [0, 1], [anchor.y + anchor.height, bottom]) - cardHeight.get(),
    width: cardWidth.get(),
    height: cardHeight.get(),
    borderRadius: radius.get(),
  }));

  // Screen readers land on the first line of a new level.
  const firstLine = useRef<ViewInstance>(null);
  useEffect(() => {
    if (!visible) return;
    const timer = setTimeout(() => {
      if (firstLine.current) AccessibilityInfo.sendAccessibilityEvent(firstLine.current, 'focus');
    }, OPEN.duration);
    return () => clearTimeout(timer);
  }, [visible, level]);

  const back = () => (level === 'menu' ? onClose() : goTo(parentOf(level)));

  const menuRows: { icon: IoniconsIconName; label: string; onPress: () => void }[] = [
    ...(onTakePhoto
      ? [
          {
            icon: 'camera-outline' as const,
            label: 'Kamera',
            onPress: () => runAction(onTakePhoto),
          },
        ]
      : []),
    ...(onPickImage
      ? [{ icon: 'image-outline' as const, label: 'Fotos', onPress: () => runAction(onPickImage) }]
      : []),
    ...(onPickFile
      ? [
          {
            icon: 'document-attach-outline' as const,
            label: 'Dateien',
            onPress: () => runAction(onPickFile),
          },
        ]
      : []),
    { icon: 'color-wand-outline', label: 'Rezepte', onPress: () => goTo('skills') },
    { icon: 'ellipsis-horizontal', label: 'Mehr', onPress: () => goTo('more') },
  ];

  const levels = (
    <PlusMenuLevels
      visited={visited}
      active={visible}
      level={level}
      showModel={showModel}
      reduceMotion={reduceMotion}
      frameOf={frameOf}
      firstLine={firstLine}
      menuRows={menuRows}
      goTo={goTo}
      back={back}
      onHeight={(l, h) => setHeights((all) => (all[l] === h ? all : { ...all, [l]: h }))}
      onInsertMention={(mentionable) => runAction(() => onInsertMention(mentionable), true)}
      onAllRecipes={() => runAction(() => router.push(route('/(focused)/agents')))}
      onOpenDocBrowser={onOpenDocBrowser && (() => runAction(onOpenDocBrowser))}
      onOpenCloud={onOpenCloud && (() => runAction(onOpenCloud))}
    />
  );

  return (
    <Modal
      visible={shown}
      transparent
      animationType="none"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={back}
      onDismiss={handleDismissed}
    >
      {/* Backdrop and card are siblings: on iOS an accessible element hides
          everything inside it from VoiceOver (#6271, see `ProfileMenu`). */}
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={onClose}
        accessibilityRole="button"
        accessibilityLabel="Menü schließen"
      />
      <Animated.View
        style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }, cardStyle]}
      >
        {levels}
      </Animated.View>
    </Modal>
  );
}

function PlusMenuLevels({
  visited,
  active,
  level,
  showModel,
  reduceMotion,
  frameOf,
  firstLine,
  menuRows,
  goTo,
  back,
  onHeight,
  onInsertMention,
  onAllRecipes,
  onOpenDocBrowser,
  onOpenCloud,
}: {
  visited: Level[];
  active: boolean;
  level: Level;
  showModel: boolean;
  reduceMotion: boolean;
  frameOf: (wide: boolean) => { width: number; maxHeight: number };
  firstLine: Ref<ViewInstance>;
  menuRows: { icon: IoniconsIconName; label: string; onPress: () => void }[];
  goTo: (level: Level) => void;
  back: () => void;
  onHeight: (level: Level, height: number) => void;
  onInsertMention: (mentionable: Mentionable) => void;
  onAllRecipes: () => void;
  onOpenDocBrowser: (() => void) | undefined;
  onOpenCloud: (() => void) | undefined;
}) {
  const theme = useTheme();
  const isDark = useColorScheme() === 'dark';
  const {
    selectedAgentId,
    searchMode,
    threadMode,
    pinnedConnector,
    customSystemPrompt,
    enabledTools,
  } = useAgentStore(
    useShallow((s) => ({
      selectedAgentId: s.selectedAgentId,
      searchMode: s.searchMode,
      threadMode: s.threadMode,
      pinnedConnector: s.pinnedConnector,
      customSystemPrompt: s.customSystemPrompt,
      enabledTools: s.enabledTools,
    }))
  );
  const setSearchMode = useAgentStore((s) => s.setSearchMode);
  const setThreadMode = useAgentStore((s) => s.setThreadMode);
  const setPinnedConnector = useAgentStore((s) => s.setPinnedConnector);
  const toggleTool = useAgentStore((s) => s.toggleTool);

  // Filled by `useMentionablesSync` on the composer that owns this menu, possibly
  // only after the menu opened.
  const connectors = useMentionCatalog(connectorMentionables);
  const functions = functionMentionables();
  const { items: libraryItems } = useUserLibrary();
  const skills = useMentionCatalog(() =>
    quickSkillMentionables(
      libraryItems.filter((i) => i.kind === 'recipe').map((i) => i.ref.toLowerCase())
    )
  );
  // Web disables „Eigener Chat“ without a custom prompt; mobile never populates
  // one, so the entry would silently answer with the universal agent.
  const modes = COMPOSER_MODES.filter((m) => m.mode !== 'eigener' || customSystemPrompt);
  const activeMode = modes.find((m) => m.mode === threadMode) ?? modes[0];
  const activeDepth = SEARCH_DEPTHS.find((d) => d.mode === searchMode) ?? SEARCH_DEPTHS[0];
  const model = useModelChoice(active && showModel);

  const mentionRows = (list: Mentionable[], icon: IoniconsIconName) =>
    list.map((item) => (
      // `mention`, not `identifier`: recipes share their owning agent's identifier.
      <Row
        key={item.mention}
        icon={icon}
        title={item.title}
        detail={item.description}
        onPress={() => onInsertMention(item)}
      />
    ));

  const moreGroups: ReactNode[][] = [
    [
      onOpenDocBrowser && (
        <Row key="docs" icon="folder-open-outline" title="Dokumente" onPress={onOpenDocBrowser} />
      ),
      onOpenCloud && <Row key="cloud" icon="cloud-outline" title="Cloud" onPress={onOpenCloud} />,
      functions.length > 0 && (
        <Row
          key="functions"
          icon="flash-outline"
          title="Funktionen"
          opens
          onPress={() => goTo('functions')}
        />
      ),
      ...COMPOSER_TOOLS.map((tool) => {
        const mentionable = tool.kind === 'once' && resolveMentionable(tool.mention);
        return (
          mentionable && (
            <Row
              key={tool.label}
              icon={TOOL_ICONS[tool.icon]}
              title={tool.label}
              onPress={() => onInsertMention(mentionable)}
            />
          )
        );
      }),
    ],
    [
      showsSearchDepth(selectedAgentId) && (
        <Row
          key="depth"
          icon={DEPTH_ICONS[activeDepth.icon]}
          title="Recherchetiefe"
          current={activeDepth.label}
          opens
          onPress={() => goTo('depth')}
        />
      ),
      <Row
        key="mode"
        icon="person-outline"
        title={COMPOSER_MODES_TITLE}
        current={activeMode.label}
        opens
        onPress={() => goTo('mode')}
      />,
      connectors.length > 0 && (
        <Row
          key="connectors"
          icon="link-outline"
          title="Konnektoren"
          current={pinnedConnector?.label ?? 'Keiner angeheftet'}
          opens
          onPress={() => goTo('connectors')}
        />
      ),
      showModel && (
        <Row
          key="model"
          icon="hardware-chip-outline"
          title="Modell"
          current={model.active.name}
          showCurrent
          opens
          onPress={() => goTo('model')}
        />
      ),
      showModel && model.reasoning && (
        <Row
          key="reasoning"
          icon="bulb-outline"
          title="Nachdenken"
          current={model.reasoning.level?.label ?? 'Aus'}
          showCurrent
          opens
          disabled={!model.reasoning.level}
          onPress={() => goTo('reasoning')}
        />
      ),
    ],
    COMPOSER_TOOLS.map((tool) => {
      if (tool.kind !== 'toggle') return null;
      const on = enabledTools[tool.key] !== false;
      return (
        <Row
          key={tool.key}
          icon={TOOL_ICONS[tool.icon]}
          title={tool.label}
          role="switch"
          state={{ checked: on }}
          onPress={() => toggleTool(tool.key)}
          // Drawn, not a `Switch`: the row itself is the control, and iOS 26's is
          // wide enough to break „Dokumentensuche“ mid-word.
          trailing={
            <View
              style={[
                styles.toggle,
                on
                  ? styles.toggleOn
                  : { backgroundColor: isDark ? colors.grey[600] : colors.grey[500] },
              ]}
            >
              <View style={styles.toggleKnob} />
            </View>
          }
        />
      );
    }),
  ];

  const rowsOf = (l: Exclude<Level, 'menu' | 'more'>): ReactNode => {
    switch (l) {
      case 'skills':
        return [
          ...mentionRows(skills, 'color-wand-outline'),
          <Row
            key="all-recipes"
            icon="library-outline"
            title="Alle Rezepte"
            onPress={onAllRecipes}
          />,
        ];
      case 'functions':
        return mentionRows(functions, 'flash-outline');
      case 'depth':
        return SEARCH_DEPTHS.map((depth) => (
          <Row
            key={depth.mode}
            icon={DEPTH_ICONS[depth.icon]}
            title={depth.label}
            detail={depth.description}
            selected={searchMode === depth.mode}
            onPress={() => {
              setSearchMode(depth.mode);
              back();
            }}
          />
        ));
      case 'mode':
        return modes.map((mode) => (
          <Row
            key={mode.mode}
            icon={MODE_ICONS[mode.icon]}
            title={mode.label}
            selected={threadMode === mode.mode}
            onPress={() => {
              setThreadMode(mode.mode);
              back();
            }}
          />
        ));
      // Picking the pinned connector again unpins it, as on web.
      case 'connectors':
        return connectors.map((connector) => {
          const id = connectorId(connector);
          const pinned = pinnedConnector?.id === id;
          return (
            <Row
              key={connector.identifier}
              icon="link-outline"
              title={connector.title}
              selected={pinned}
              onPress={() => {
                setPinnedConnector(pinned ? null : { id, label: connector.title });
                back();
              }}
            />
          );
        });
      case 'model':
        return model.animals.map((animal) => (
          <Row
            key={animal.id}
            {...(animal.figure
              ? {
                  leading: <SvgXml xml={animalSvgXml(animal.figure)} width={32} height={32} />,
                }
              : { icon: 'hardware-chip-outline' as const })}
            title={animal.name}
            selected={animal.id === model.active.id}
            onPress={() => {
              model.setSelectedModel(animal.modelId);
              back();
            }}
          />
        ));
      case 'reasoning': {
        const { reasoning } = model;
        return reasoning?.levels.map((option) => (
          <Row
            key={option.value}
            icon="bulb-outline"
            title={option.label}
            detail={option.recommended ? `Empfohlen · ${option.description}` : option.description}
            selected={reasoning.level?.value === option.value}
            onPress={() => {
              model.saveReasoning(reasoning.key, option.value);
              back();
            }}
          />
        ));
      }
    }
  };

  return visited.map((l) => {
    const isActive = active && l === level;
    const { width, maxHeight } = frameOf(l !== 'menu');
    // Deeper levels wait on the right, the ones behind on the left; the menu
    // itself comes up out of the button.
    const x = l === level && l === 'menu' ? 0 : depthOf(l) < depthOf(level) ? -24 : 24;
    const y = x === 0 ? 14 : 0;
    const reveal = { active: isActive, x, y, reduceMotion };
    const groups = moreGroups.map((g) => g.filter(Boolean)).filter((g) => g.length > 0);
    return (
      <View
        key={l}
        style={[styles.level, { width, maxHeight }]}
        onLayout={(e) => onHeight(l, e.nativeEvent.layout.height)}
        pointerEvents={isActive ? 'auto' : 'none'}
        accessibilityElementsHidden={!isActive}
        importantForAccessibility={isActive ? 'auto' : 'no-hide-descendants'}
      >
        {l !== 'menu' && (
          <Reveal {...reveal} index={groups.length}>
            <Pressable
              ref={l === level ? firstLine : null}
              onPress={back}
              style={({ pressed }) => [styles.row, styles.header, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel={`Zurück, ${TITLES[l]}`}
            >
              <Ionicons name="chevron-back" size={20} color={theme.text} />
              <Text style={[styles.headerTitle, { color: theme.text }]}>{TITLES[l]}</Text>
            </Pressable>
          </Reveal>
        )}
        <ScrollView
          style={styles.scroll}
          alwaysBounceVertical={false}
          keyboardShouldPersistTaps="handled"
        >
          {l === 'menu' ? (
            menuRows.map((row, i) => (
              <Reveal key={row.label} {...reveal} index={menuRows.length - 1 - i}>
                <Pressable
                  ref={i === 0 && l === level ? firstLine : null}
                  onPress={row.onPress}
                  style={({ pressed }) => [styles.menuRow, pressed && styles.pressed]}
                  accessibilityRole="button"
                  accessibilityLabel={row.label}
                >
                  <View
                    style={[
                      styles.menuIcon,
                      { backgroundColor: isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.05)' },
                    ]}
                  >
                    <Ionicons name={row.icon} size={22} color={theme.text} />
                  </View>
                  <Text style={[styles.menuLabel, { color: theme.text }]}>{row.label}</Text>
                </Pressable>
              </Reveal>
            ))
          ) : l === 'more' ? (
            groups.map((group, i) => (
              <Reveal key={i} {...reveal} index={groups.length - 1 - i}>
                {i > 0 && <View style={[styles.separator, { backgroundColor: theme.border }]} />}
                {group}
              </Reveal>
            ))
          ) : (
            <Reveal {...reveal} index={0}>
              {rowsOf(l)}
            </Reveal>
          )}
        </ScrollView>
      </View>
    );
  });
}

/** Comes in with a stagger that starts at the button; goes out all at once. */
function Reveal({
  active,
  index,
  x,
  y,
  reduceMotion,
  children,
}: {
  active: boolean;
  /** Counted from the bottom of the card, where the button is. */
  index: number;
  x: number;
  y: number;
  reduceMotion: boolean;
  children: ReactNode;
}) {
  const opacity = useSharedValue(0);
  const away = useSharedValue(1);

  useEffect(() => {
    if (reduceMotion) {
      away.set(0);
      opacity.set(withTiming(active ? 1 : 0, { duration: 150 }));
    } else if (active) {
      opacity.set(withDelay(60 + index * 35, withTiming(1, { duration: 180 })));
      away.set(withDelay(40 + index * 35, withTiming(0, { duration: 320, easing: SPRINGY })));
    } else {
      opacity.set(withTiming(0, { duration: 100 }));
      away.set(withTiming(1, { duration: 200 }));
    }
  }, [active, index, reduceMotion, opacity, away]);

  const style = useAnimatedStyle(() => ({
    opacity: opacity.get(),
    transform: [{ translateX: x * away.get() }, { translateY: y * away.get() }],
  }));
  return <Animated.View style={style}>{children}</Animated.View>;
}

function Row({
  icon,
  leading,
  title,
  detail,
  current,
  showCurrent,
  selected,
  opens,
  disabled,
  trailing,
  role = 'button',
  state,
  onPress,
}: {
  icon?: IoniconsIconName;
  /** Replaces the icon. */
  leading?: ReactNode;
  title: string;
  /** Second line in the lists behind a row. */
  detail?: string;
  /** The current choice behind the row: always spoken, visible with `showCurrent`. */
  current?: string;
  showCurrent?: boolean;
  /** In a list to pick from: `true` carries the check. */
  selected?: boolean;
  /** Leads to a list of its own. */
  opens?: boolean;
  disabled?: boolean;
  trailing?: ReactNode;
  role?: AccessibilityRole;
  state?: AccessibilityState;
  onPress: () => void;
}) {
  const theme = useTheme();
  // Built here: a spread inside the attribute crashes the a11y lint rule.
  const accessibilityState = {
    ...state,
    disabled: !!disabled,
    ...(selected !== undefined && { selected }),
  };
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [styles.row, pressed && styles.pressed, disabled && styles.disabled]}
      accessibilityRole={role}
      accessibilityLabel={title}
      accessibilityState={accessibilityState}
      {...(current && { accessibilityValue: { text: current } })}
      {...(detail && { accessibilityHint: detail })}
    >
      <View style={styles.rowIcon}>
        {leading ?? (icon && <Ionicons name={icon} size={22} color={theme.text} />)}
      </View>
      <View style={styles.rowText}>
        <Text style={[styles.rowTitle, { color: theme.text }]}>{title}</Text>
        {detail || (showCurrent && current) ? (
          <Text style={[styles.rowDetail, { color: theme.textSecondary }]} numberOfLines={2}>
            {detail ?? current}
          </Text>
        ) : null}
      </View>
      {trailing}
      {selected && <Ionicons name="checkmark" size={20} color={theme.textGreen} />}
      {opens && !disabled && (
        <Ionicons name="chevron-forward" size={16} color={theme.textSecondary} />
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    position: 'absolute',
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    borderCurve: 'continuous',
    boxShadow: '0 16px 40px rgba(0, 0, 0, 0.3)',
  },
  // Fixed width in the bottom left corner: the card cuts it off while it grows,
  // and no text wraps anew on every frame.
  level: { position: 'absolute', left: 0, bottom: 0, padding: 7 },
  scroll: { flexGrow: 0, flexShrink: 1 },
  menuRow: {
    minHeight: 58,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingLeft: 7,
    paddingRight: spacing.small,
    borderRadius: 29,
  },
  menuIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuLabel: {
    flex: 1,
    fontFamily: BODY_FONT,
    fontSize: typeScale(17),
    fontWeight: '700',
  },
  row: {
    // Android's touch target is 48dp.
    minHeight: Platform.OS === 'android' ? 48 : 46,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.small,
    paddingHorizontal: spacing.xsmall,
    borderRadius: 18,
  },
  rowIcon: { width: 32, alignItems: 'center' },
  rowText: { flex: 1, paddingVertical: spacing.xxsmall },
  rowTitle: { fontFamily: BODY_FONT, fontSize: typeScale(17) },
  rowDetail: { ...chatType.chatSecondary },
  header: { paddingLeft: spacing.small },
  headerTitle: { flex: 1, fontFamily: HEADING_FONT_BOLD, fontSize: typeScale(18) },
  toggle: {
    width: 42,
    height: 26,
    borderRadius: 13,
    padding: 3,
    alignItems: 'flex-start',
  },
  toggleOn: { backgroundColor: colors.primary[600], alignItems: 'flex-end' },
  toggleKnob: { width: 20, height: 20, borderRadius: 10, backgroundColor: colors.white },
  separator: {
    height: StyleSheet.hairlineWidth,
    marginHorizontal: spacing.small,
    marginVertical: 5,
  },
  pressed: { opacity: 0.6 },
  disabled: { opacity: 0.5 },
});
