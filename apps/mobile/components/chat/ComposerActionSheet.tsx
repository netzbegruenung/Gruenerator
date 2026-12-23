import {
  useAgentStore,
  animalForModel,
  animalSvgXml,
  visibleModelAnimals,
  COMPOSER_MODES,
  COMPOSER_MODES_TITLE,
  visibleComposerModels,
  SEARCH_DEPTHS,
  showsSearchDepth,
  REASONING_LEVELS,
  reasoningForModel,
  quickSkillMentionables,
  functionMentionables,
  connectorMentionables,
  connectorId,
  COMPOSER_TOOLS,
  resolveMentionable,
  // notebookMentionables — Notebook-Modus vorerst nicht weiterverfolgt (08/2026).
  type ComposerIconKey,
  type ComposerToolIconKey,
  type Mentionable,
  type SearchDepthIconKey,
} from '@gruenerator/chat';
import { Ionicons, type IoniconsIconName } from '@react-native-vector-icons/ionicons';
import { useRouter } from 'expo-router';
import { memo, useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  View,
  Text,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  useColorScheme,
} from 'react-native';
import { SvgXml } from 'react-native-svg';
import { useShallow } from 'zustand/shallow';

import { useUserLibrary } from '../../hooks/agents/useUserLibrary';
import { useEnabledModelIds } from '../../hooks/useEnabledModelIds';
import { useReasoningSettings } from '../../hooks/useReasoningSettings';
import { useTheme } from '../../hooks/useTheme';
import { spacing, borderRadius, chatType, colors, HEADING_FONT_BOLD } from '../../theme';
import { route } from '../../types/routes';
import { BottomSheet } from '../common/BottomSheet';
import { ListGroup, ListRow, useSurfaceStyles } from '../common/ListRow';

// Presentation only: labels and keys come from the shared COMPOSER_MODES /
// SEARCH_DEPTHS lists; these map the semantic icon keys → Ionicons.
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

/** Which detail list the sheet is showing; `null` is the root. */
type Detail = 'mode' | 'skills' | 'functions' | 'depth' | 'model' | 'reasoning' | 'connectors';

const DETAIL_TITLES: Record<Detail, string> = {
  mode: COMPOSER_MODES_TITLE,
  skills: 'Rezepte',
  functions: 'Funktionen',
  depth: 'Recherchetiefe',
  model: 'Modell',
  reasoning: 'Nachdenken',
  connectors: 'Konnektoren',
};

interface Props {
  visible: boolean;
  onClose: () => void;
  /** Attach actions. Omitted on composers without a runtime to attach to (the
   * start screen only hands its text to a new thread), which drops the tile row. */
  onPickFile?: () => void;
  onPickImage?: () => void;
  onTakePhoto?: () => void;
  onOpenDocBrowser?: () => void;
  /** Opens the cloud picker (Wolke, OneDrive, Google Drive). */
  onOpenCloud?: () => void;
  /** Writes a picked recipe/function into the draft as an `@mention`. */
  onInsertMention?: (mentionable: Mentionable) => void;
}

/**
 * The composer's "+" sheet: what you can add to the chat, and every setting that
 * changes how the turn is answered — the mobile counterpart of web's `PlusMenu`,
 * and like it the composer's ONLY menu. The former separate gear sheet
 * (`ChatSettingsSheet`) split mode/notebook/model off into a second surface that
 * web never had, and left the model list filtered differently in each.
 *
 * Content follows web section for section, including the switch group: these
 * toggles were removed here once as "mobile-only drift" because web had none —
 * the wrong direction, since `enabledTools` was wired end to end the whole time
 * and simply had no UI on either platform. They render from the shared
 * `COMPOSER_TOOLS`, so the set cannot diverge again. Recherchetiefe follows the shared
 * `showsSearchDepth` rule instead of being always visible, and the model list
 * follows the shared `visibleComposerModels` rule over the user's saved model
 * preferences, as web's ModelPicker does. Konnektoren is the opposite gap: web pins an MCP
 * server from this menu, mobile had no way to at all.
 *
 * Layout is the platform convention for a sheet like this: a row of large tiles
 * for the attach actions, then grouped cards whose rows carry their current
 * value and open a detail list in place.
 */
export const ComposerActionSheet = memo(function ComposerActionSheet({
  visible,
  onClose,
  onPickFile,
  onPickImage,
  onTakePhoto,
  onOpenDocBrowser,
  onOpenCloud,
  onInsertMention,
}: Props) {
  const theme = useTheme();
  const router = useRouter();
  const isDark = useColorScheme() === 'dark';
  const [detail, setDetail] = useState<Detail | null>(null);

  const {
    selectedAgentId,
    selectedModel,
    searchMode,
    threadMode,
    pinnedConnector,
    customSystemPrompt,
  } = useAgentStore(
    useShallow((s) => ({
      selectedAgentId: s.selectedAgentId,
      selectedModel: s.selectedModel,
      searchMode: s.searchMode,
      threadMode: s.threadMode,
      pinnedConnector: s.pinnedConnector,
      customSystemPrompt: s.customSystemPrompt,
    }))
  );
  const setSelectedModel = useAgentStore((s) => s.setSelectedModel);
  const setSearchMode = useAgentStore((s) => s.setSearchMode);
  const setThreadMode = useAgentStore((s) => s.setThreadMode);
  const setPinnedConnector = useAgentStore((s) => s.setPinnedConnector);
  const enabledTools = useAgentStore((s) => s.enabledTools);
  const toggleTool = useAgentStore((s) => s.toggleTool);

  // Module-level list, filled by `useMentionablesSync` on the composer that owns
  // this sheet. Read during the render that opens the sheet, exactly as web's
  // PlusMenu does, so it is current by the time anyone can see it.
  const connectors = connectorMentionables();
  // Saved library recipes (account-side), as in web's PlusMenu.
  const { items: libraryItems } = useUserLibrary();
  const favorites = libraryItems.filter((i) => i.kind === 'recipe').map((i) => i.ref.toLowerCase());
  const skills = quickSkillMentionables(favorites);
  const functions = functionMentionables();

  // Modellauswahl mit Tieren, wie im Web: ein Tier ist eine Lane.
  const enabledModelIds = useEnabledModelIds();
  const animals = useMemo(
    () =>
      visibleModelAnimals(new Set<string>(visibleComposerModels(enabledModelIds).map((m) => m.id))),
    [enabledModelIds]
  );
  const activeAnimal = animalForModel(animals, selectedModel);
  const { settings: reasoningSettings, save: saveReasoning } = useReasoningSettings(visible);
  const reasoning = reasoningSettings && reasoningForModel(activeAnimal.modelId, reasoningSettings);
  const activeDepth = SEARCH_DEPTHS.find((d) => d.mode === searchMode) ?? SEARCH_DEPTHS[0];
  // Web disables "Eigener Chat" without a custom prompt to fall back on; mobile
  // never populates one (`useUserProfileStore` is hydrated web-only), so the
  // entry would produce a body with `agentId: null` and no prompt — which the
  // server answers with the universal agent, silently. Hidden until mobile
  // actually carries roles.
  const modes = COMPOSER_MODES.filter((m) => m.mode !== 'eigener' || customSystemPrompt);
  const activeMode = modes.find((m) => m.mode === threadMode) ?? modes[0];

  // Every way out returns the sheet to its root, so reopening never lands in the
  // detail list the user left behind.
  const close = useCallback(() => {
    setDetail(null);
    onClose();
  }, [onClose]);

  // The action runs once the sheet has left the screen, not in the tap: iOS
  // will not present a picker (or the next sheet) over a Modal that is still
  // sliding out, and expo-document-picker keeps that lost call pending — the
  // second "Dateien" tap then failed with "Different document picking in
  // progress".
  const pendingAction = useRef<(() => void) | null>(null);
  const runAction = useCallback(
    (action: () => void) => {
      pendingAction.current = action;
      close();
    },
    [close]
  );
  const runPendingAction = useCallback(() => {
    const action = pendingAction.current;
    pendingAction.current = null;
    action?.();
  }, []);

  const { card: cardStyle, badge: badgeStyle } = useSurfaceStyles();

  const tile = (icon: IoniconsIconName, label: string, onPress: () => void) => (
    <Pressable
      onPress={() => runAction(onPress)}
      style={({ pressed }) => [styles.tile, cardStyle, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <View style={[styles.tileBadge, badgeStyle]}>
        <Ionicons name={icon} size={22} color={theme.text} />
      </View>
      <Text style={[styles.tileLabel, { color: theme.text }]}>{label}</Text>
    </Pressable>
  );

  const detailRows = (): ReactNode => {
    if (detail === 'mode') {
      return modes.map((mode, i) => (
        <ListRow
          key={mode.mode}
          icon={MODE_ICONS[mode.icon]}
          title={mode.label}
          onPress={() => {
            setThreadMode(mode.mode);
            setDetail(null);
          }}
          selected={threadMode === mode.mode}
          last={i === modes.length - 1}
        />
      ));
    }
    // NOTEBOOK-MODUS — vorerst nicht weiterverfolgt (08/2026), siehe
    // `COMPOSER_MODES` in `packages/chat/src/lib/composerControls.ts`. Die
    // Auswahl ist stillgelegt, der Transportweg nicht: der Einstieg aus einem
    // Notebook (`chat-conversation.tsx`) setzt den Modus weiterhin selbst.
    // if (detail === 'notebook') {
    //   return notebookMentionables.map((notebook, i) => (
    //     <ListRow
    //       key={notebook.identifier}
    //       icon="book-outline"
    //       title={notebook.title}
    //       onPress={() => {
    //         setSelectedNotebook(notebook.identifier);
    //         setThreadMode('notebook');
    //         setDetail(null);
    //       }}
    //       selected={selectedNotebookId === notebook.identifier}
    //       last={i === notebookMentionables.length - 1}
    //     />
    //   ));
    // }
    if (detail === 'skills' || detail === 'functions') {
      const list = detail === 'skills' ? skills : functions;
      const rows = list.map((item, i) => (
        // `mention`, not `identifier`: eighteen recipes share eight owning-agent
        // identifiers, so keying on those collides.
        <ListRow
          key={item.mention}
          icon={detail === 'skills' ? 'color-wand-outline' : 'flash-outline'}
          title={item.title}
          value={item.description}
          onPress={() => runAction(() => onInsertMention?.(item))}
          last={detail === 'skills' ? false : i === list.length - 1}
        />
      ));
      if (detail === 'functions') return rows;
      // Web closes its recipe submenu with two entries — a search across all
      // recipes and a link to the library. On mobile the Grüneratoren screen is both,
      // so it is one row.
      return [
        ...rows,
        <ListRow
          key="all-recipes"
          icon="library-outline"
          title="Alle Rezepte"
          value="In den Grüneratoren durchsuchen"
          onPress={() => runAction(() => router.push(route('/(focused)/agents')))}
          last
        />,
      ];
    }
    if (detail === 'depth') {
      return SEARCH_DEPTHS.map((depth, i) => (
        <ListRow
          key={depth.mode}
          icon={DEPTH_ICONS[depth.icon]}
          title={depth.label}
          value={depth.description}
          onPress={() => {
            setSearchMode(depth.mode);
            setDetail(null);
          }}
          selected={searchMode === depth.mode}
          last={i === SEARCH_DEPTHS.length - 1}
        />
      ));
    }
    if (detail === 'model') {
      return animals.map((animal, i) => (
        <ListRow
          key={animal.id}
          {...(animal.figure
            ? {
                leading: (
                  <View style={styles.animal}>
                    <SvgXml xml={animalSvgXml(animal.figure)} width={44} height={44} />
                  </View>
                ),
              }
            : { icon: 'hardware-chip-outline' as const })}
          title={animal.name}
          onPress={() => {
            setSelectedModel(animal.modelId);
            setDetail(null);
          }}
          selected={activeAnimal.id === animal.id}
          last={i === animals.length - 1}
        />
      ));
    }
    if (detail === 'reasoning' && reasoning) {
      return REASONING_LEVELS.map((level, i) => (
        <ListRow
          key={level.value}
          icon="bulb-outline"
          title={level.label}
          {...(level.recommended ? { titleBadge: 'Empfohlen' } : {})}
          value={level.description}
          onPress={() => {
            saveReasoning(reasoning.key, level.value);
            setDetail(null);
          }}
          selected={reasoning.level?.value === level.value}
          last={i === REASONING_LEVELS.length - 1}
        />
      ));
    }
    // Connectors: picking the pinned one again unpins it, as on web.
    return connectors.map((connector, i) => {
      const id = connectorId(connector);
      const isPinned = pinnedConnector?.id === id;
      return (
        <ListRow
          key={connector.identifier}
          icon="link-outline"
          title={connector.title}
          onPress={() => {
            setPinnedConnector(isPinned ? null : { id, label: connector.title });
            setDetail(null);
          }}
          selected={isPinned}
          last={i === connectors.length - 1}
        />
      );
    });
  };

  const hasAttachments = !!(
    onTakePhoto ||
    onPickImage ||
    onPickFile ||
    onOpenDocBrowser ||
    onOpenCloud
  );

  return (
    <BottomSheet
      visible={visible}
      onClose={close}
      onDismissed={runPendingAction}
      backgroundColor={isDark ? theme.background : theme.surface}
    >
      <View style={styles.header}>
        <Pressable
          onPress={() => (detail ? setDetail(null) : close())}
          hitSlop={10}
          style={styles.headerButton}
          accessibilityRole="button"
          accessibilityLabel={detail ? 'Zurück' : 'Schließen'}
        >
          <Ionicons name={detail ? 'chevron-back' : 'close'} size={24} color={theme.text} />
        </Pressable>
        <Text style={[styles.headerTitle, { color: theme.text }]} numberOfLines={1}>
          {detail ? DETAIL_TITLES[detail] : 'Zum Chat hinzufügen'}
        </Text>
        <View style={styles.headerButton} />
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
        {detail ? (
          <ListGroup>{detailRows()}</ListGroup>
        ) : (
          <>
            {hasAttachments && (
              <View style={styles.tiles}>
                {onTakePhoto && tile('camera-outline', 'Kamera', onTakePhoto)}
                {onPickImage && tile('image-outline', 'Fotos', onPickImage)}
                {onPickFile && tile('document-attach-outline', 'Dateien', onPickFile)}
                {onOpenDocBrowser && tile('folder-open-outline', 'Dokumente', onOpenDocBrowser)}
                {onOpenCloud && tile('cloud-outline', 'Cloud', onOpenCloud)}
              </View>
            )}

            {onInsertMention && (
              <ListGroup>
                <ListRow
                  icon="color-wand-outline"
                  title="Rezepte"
                  value={skills.map((s) => s.title).join(' · ')}
                  onPress={() => setDetail('skills')}
                />
                <ListRow
                  icon="flash-outline"
                  title="Funktionen"
                  value={functions.map((f) => f.title).join(' · ')}
                  onPress={() => setDetail('functions')}
                  last
                />
              </ListGroup>
            )}

            <ListGroup>
              <ListRow
                icon={MODE_ICONS[activeMode.icon]}
                title={COMPOSER_MODES_TITLE}
                value={activeMode.label}
                onPress={() => setDetail('mode')}
              />
              {/* NOTEBOOK-MODUS — vorerst nicht weiterverfolgt (08/2026).
                  Siehe `COMPOSER_MODES`. */}
              {/* {threadMode === 'notebook' && (
                <ListRow
                  icon="book-outline"
                  title="Notebook"
                  value={activeNotebook?.title ?? 'Auswählen'}
                  onPress={() => setDetail('notebook')}
                />
              )} */}
              {showsSearchDepth(selectedAgentId) && (
                <ListRow
                  icon={DEPTH_ICONS[activeDepth.icon]}
                  title="Recherchetiefe"
                  value={activeDepth.label}
                  onPress={() => setDetail('depth')}
                />
              )}
              <ListRow
                icon="hardware-chip-outline"
                title="Modell"
                value={activeAnimal.name}
                onPress={() => setDetail('model')}
                last={!reasoning}
              />
              {reasoning && (
                <ListRow
                  icon="bulb-outline"
                  title="Nachdenken"
                  value={reasoning.level?.label ?? 'Aus'}
                  disabled={!reasoning.level}
                  onPress={() => setDetail('reasoning')}
                  last
                />
              )}
            </ListGroup>

            {connectors.length > 0 && (
              <ListGroup>
                <ListRow
                  icon="link-outline"
                  title="Konnektoren"
                  value={pinnedConnector?.label ?? 'Keiner angeheftet'}
                  onPress={() => setDetail('connectors')}
                  last
                />
              </ListGroup>
            )}

            <ListGroup>
              {COMPOSER_TOOLS.map((tool, i) => {
                const last = i === COMPOSER_TOOLS.length - 1;
                if (tool.kind === 'toggle') {
                  return (
                    <ListRow
                      key={tool.key}
                      icon={TOOL_ICONS[tool.icon]}
                      title={tool.label}
                      value={tool.description}
                      last={last}
                      // Kein `onPress` auf der Zeile: der Schalter sitzt INNERHALB
                      // desselben `Pressable` (ListRow), also hätte ein Tipp auf den
                      // Schalter zwei Wege zu `toggleTool` — und zweimal umlegen sieht
                      // aus wie ein toter Schalter. Ohne `onPress` schaltet ListRow
                      // sein Pressable ab (`disabled={disabled || !onPress}`) und die
                      // Zeile meldet sich nicht mehr als Button, obwohl ihr eigentliches
                      // Bedienelement ein Schalter ist. Dasselbe Muster wie bei jeder
                      // Switch-Zeile der Einstellungen (SettingsScreen.tsx).
                      accessory={
                        <Switch
                          value={enabledTools[tool.key] !== false}
                          onValueChange={() => toggleTool(tool.key)}
                          trackColor={{ true: colors.primary[600], false: colors.grey[300] }}
                        />
                      }
                    />
                  );
                }
                const mentionable = resolveMentionable(tool.mention);
                if (!mentionable || !onInsertMention) return null;
                return (
                  <ListRow
                    key={tool.mention}
                    icon={TOOL_ICONS[tool.icon]}
                    title={tool.label}
                    value={tool.description}
                    last={last}
                    onPress={() => runAction(() => onInsertMention(mentionable))}
                  />
                );
              })}
            </ListGroup>
          </>
        )}
      </ScrollView>
    </BottomSheet>
  );
});

const styles = StyleSheet.create({
  // Das Tier steht frei im Platz des Badge-Kreises, ohne Grund dahinter.
  animal: { width: 44, height: 44 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.medium,
    paddingBottom: spacing.medium,
  },
  headerButton: {
    width: 32,
    alignItems: 'flex-start',
  },
  headerTitle: {
    flex: 1,
    textAlign: 'center',
    fontFamily: HEADING_FONT_BOLD,
    fontSize: 22,
  },
  content: {
    paddingHorizontal: spacing.medium,
    gap: spacing.medium,
  },
  tiles: {
    flexDirection: 'row',
    gap: spacing.xsmall,
  },
  tile: {
    flex: 1,
    alignItems: 'center',
    gap: spacing.xsmall,
    paddingVertical: spacing.small + 2,
    borderRadius: borderRadius.large,
  },
  tileBadge: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileLabel: {
    ...chatType.chatSecondary,
  },
  pressed: {
    opacity: 0.6,
  },
});
