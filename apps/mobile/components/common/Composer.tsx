import {
  useAui,
  useAuiState,
  ComposerPrimitive,
  type CreateAttachment,
} from '@assistant-ui/react-native';
import {
  answerOpenCard,
  buildDocumentMentionAttachment,
  computeMentionInsertion,
  detectMention,
  useAgentStore,
  type Mentionable,
} from '@gruenerator/chat';
import { Ionicons, type IoniconsIconName } from '@react-native-vector-icons/ionicons';
import {
  type ComponentType,
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  AccessibilityInfo,
  View,
  Text,
  TextInput,
  Pressable,
  StyleSheet,
  ActivityIndicator,
  Alert,
  Keyboard,
  useColorScheme,
  useWindowDimensions,
  Platform,
} from 'react-native';
import { KeyboardController, KeyboardEvents } from 'react-native-keyboard-controller';

import { useContentColumn } from '../../hooks/useLayout';
import { useMentionablesSync } from '../../hooks/useMentionablesSync';
import { useSpeechToText, appendTranscript } from '../../hooks/useSpeechToText';
import { useTheme } from '../../hooks/useTheme';
import {
  pickDocument,
  pickImageFromLibrary,
  takePhoto,
  validatePickedDocument,
  pickedDocumentToAttachment,
  type PickedDocument,
} from '../../services/documentPicker';
import { chatType, colors, spacing } from '../../theme';
import { ComposerAttachmentUI } from '../chat/AttachmentUI';
import { ComposerPlusMenu } from '../chat/ComposerPlusMenu';
import { DocumentBrowserSheet } from '../chat/DocumentBrowserSheet';
import { MentionPickerSheet, type MentionPickerSource } from '../chat/MentionPickerSheet';
import { MentionSuggestions } from '../chat/MentionSuggestions';
import { ModelButton } from '../chat/ModelButton';
import { ModelSheet } from '../chat/ModelSheet';
import { type PlusAnchor } from '../chat/plusMenuLayout';

import { composerIsExpanded, composerTrailing } from './composerAdaptive';
import {
  ComposerShell,
  composerActionButtonStyle,
  composerIconButtonStyle,
  composerIconSize,
  composerInputStyle,
  COMPOSER_ACTION_FILL,
  COMPOSER_PRESSED,
  type ComposerVariant,
} from './ComposerShell';
import { SettingsTwoIcon } from './SettingsTwoIcon';

/** Module-level so the memoized primitive sees a stable children reference. */
const renderComposerAttachment = () => <ComposerAttachmentUI />;

import type { Theme } from '../../theme/colors';
import type {
  TextInputInstance,
  TextInputChangeEvent,
  TextInputSelectionChangeEvent,
  StyleProp,
  ViewInstance,
  ViewStyle,
} from 'react-native';

/**
 * The app's composer. Every input that sends a message or a prompt goes through
 * this component — there is no second implementation to keep in sync.
 *
 * Two things vary, and only two:
 *
 * - **Look** — `variant`, drawn by `ComposerShell` (`card` | `bar` | `adaptive`).
 *   `adaptive` also carries the model button and its sheet.
 * - **Where the text lives** — `binding`. `local` (default) keeps the draft in
 *   this component and hands the finished text to `onSubmit`. `runtime` writes
 *   through to the surrounding assistant-ui thread, which unlocks attachments
 *   and the cancel-while-running state.
 *
 * `binding` exists because the chat runtime is a *single global* one, mounted
 * once in `AppDrawer`. A composer on the Start/Arbeiten/Recherche tab does not
 * send into the chat thread — it routes, or generates a document — so writing
 * its draft into `aui.composer` would leak that text into the user's actual
 * chat draft. Everything else — mentions, dictation, the mic/send merge, the
 * chrome — is shared by both bindings.
 */

/** Optional toolbar button a host can surface in the composer (e.g. a notebook
 *  filter/mode toggle), so its controls live in the composer instead of a chip bar. */
export interface ComposerAccessory {
  /** An Ionicons name, or a component for a glyph Ionicons lacks. */
  icon: IoniconsIconName | ComponentType<{ size: number; color: string }>;
  onPress: () => void;
  active?: boolean;
  accessibilityLabel?: string;
  /** Renders a compact labelled chip next to Send instead of the left-aligned
   *  icon button — for a picker whose current value should stay readable
   *  (the notebook answer mode, like web's picker beside Send). */
  label?: string;
}

function AccessoryGlyph({
  icon: Icon,
  size,
  color,
}: {
  icon: ComposerAccessory['icon'];
  size: number;
  color: string;
}) {
  return typeof Icon === 'string' ? (
    <Ionicons name={Icon} size={size} color={color} />
  ) : (
    <Icon size={size} color={color} />
  );
}

export interface ComposerProps {
  /** `local` (default) drafts here and calls `onSubmit`. `runtime` writes through
   *  to the surrounding assistant-ui thread. */
  binding?: 'local' | 'runtime';
  /** Receives the finished text. Required for `local`; under `runtime` it
   *  overrides sending, so the surface can route the text somewhere else.
   *  `local` only: return `false` to keep the draft (a search stays editable). */
  onSubmit?: (text: string) => void | false;
  /** `local` only: the draft as it is typed — for a surface that searches
   *  while the person types. */
  onTextChange?: (text: string) => void;
  /** `local` only: what submitting does — a search gets the magnifier and
   *  is announced as „Suchen". Defaults to sending. */
  submitAs?: 'send' | 'search';
  variant?: ComposerVariant;
  placeholder?: string;
  /** Overrides `useTheme()` for surfaces that thread their own theme. */
  theme?: Theme;
  /** Wrapper style — padding, backdrop, safe-area inset. See `ComposerShell`. */
  style?: StyleProp<ViewStyle>;
  /** `card` only. Height of the box at rest. */
  minHeight?: number;
  /** `adaptive` only. How the box sits on its page, see `ComposerShell`. */
  surface?: 'plate' | 'floating';
  /** `@`-mentions. On by default; off for surfaces where a mention is meaningless. */
  showMentions?: boolean;
  /** Left toolbar "+" button opening `ComposerPlusMenu`. Under the `runtime`
   *  binding it also offers the attach tiles (file pickers write into the
   *  thread's attachments); a local composer gets the settings rows only. */
  showActionSheet?: boolean;
  /** Upper edge of the open "+" menu in window coordinates, `null` while closed. */
  onPlusMenuTop?: (top: number | null) => void;
  /** Left toolbar button for a caller-owned settings sheet. Ignored when
   *  `showActionSheet` is on — the two share the same slot. */
  onSettings?: () => void;
  /** Left toolbar „+" for a caller-owned file sheet (a surface whose files do
   *  not go into a chat thread). With `onSettings` too, the settings button
   *  sits right beside it. */
  onAdd?: () => void;
  /** Left toolbar „+" that only attaches a file to the thread — no tools, mentions or
   *  cloud sheet (the site creator takes a CV or flyer, nothing else). `runtime` binding. */
  attachOnly?: boolean;
  /** Second left-aligned button, beside the plus/settings one. */
  accessory?: ComposerAccessory;
  /** The accessory sits on the right, beside Send, instead of after the
   *  left-hand buttons — for a switch that decides what sending does, or a
   *  second way to talk next to the mic. */
  accessoryBesideAction?: boolean;
  /** `adaptive` only. Beside the model button, shown with it while someone writes. */
  besideModel?: ReactNode;
  /** Fill of the send/search button, the active accessory and the cursor.
   *  The app green by default; the notebook surfaces pass their magenta. */
  accentColor?: string;
  /** Plate and glyph colour of the `card` toolbar's controls — a surface's
   *  pastel/strong pair (the notebook's Wissen tone). Neutral grey otherwise. */
  toolbarTone?: { background: string; foreground: string; text?: string };
  /** The keyboard's return key submits instead of breaking the line. Off by
   *  default: a chat message often spans paragraphs, and the soft keyboard has
   *  no Shift+Return. A search field (the notebook research panel) sets it. */
  submitOnEnter?: boolean;
  inputRef?: React.RefObject<TextInputInstance | null>;
  /** Enables `<prefix>-input` / `<prefix>-send` testIDs for the Maestro flows. */
  testIDPrefix?: string;
  autoFocus?: boolean;
  /**
   * Called when the input loses focus while empty — for composers revealed on
   * demand (the Wissen tab's FAB) that fold away again when the user dismisses
   * the keyboard without typing.
   */
  onDismissEmpty?: () => void;
  /**
   * Local binding only: what to do with a file or document the user picked.
   * A local composer has no thread to attach to, so its screen decides — the
   * start screen queues the attachment and opens a new conversation with it.
   * Everything picked together arrives in one call, with the draft: both move to
   * where the screen takes them, so the field is empty afterwards.
   * Omit it and the "+" sheet shows no attach tiles.
   */
  onAttach?: (attachments: CreateAttachment[], draft: string) => void;
  /**
   * Renders a close button in the leading slot (where the settings button would
   * sit) — a way back that does not depend on the field being empty. Ignored
   * when `showActionSheet` or `onSettings` claim that slot.
   */
  onClose?: () => void;
  /**
   * `local` only: something is still working on the last submission. The
   * draft stays editable, but sending is off until it is done.
   */
  busy?: boolean;
}

interface MentionState {
  visible: boolean;
  query: string;
  mentionStart: number;
}

/** The mention types that open a source picker instead of inserting text. */
function asPickerSource(type: Mentionable['type']): MentionPickerSource | null {
  // 'webpage' behaves like the other three (picker instead of inserted text),
  // but is the only one needing no connected account. Before, it fell through
  // to the text path: the picker offered @link and selecting it inserted a bare
  // string that attached nothing.
  return type === 'wolke' || type === 'connect' || type === 'webpage' ? type : null;
}

/**
 * A picked recipe has to be remembered, not just typed: the `/mention` token is
 * stripped from the message on the way out, and everything the recipe actually
 * does downstream — its `skillSystemPrompt`, a learned text form, the owning
 * agent's filter and tool restrictions — hangs off `activeSkillMention` instead.
 * Web does this in its composer (`GrueneratorComposer`); without it a recipe
 * only swapped the agent id here, and a text form did nothing at all.
 */
function rememberSkill(mentionable: Mentionable): void {
  if (mentionable.category === 'skill') {
    // A textform's `identifier` IS its row id, and a user recipe is resolved by
    // that id — the mention alone cannot separate two recipes of the same name.
    // Every other skill (system recipe, custom prompt) has no row, so: null.
    useAgentStore
      .getState()
      .setActiveSkillMention(
        mentionable.mention,
        mentionable.type === 'textform' ? mentionable.identifier : null
      );
  }
}

/**
 * React Native on iOS (0.88, still so on its main branch) never measures what is
 * typed into an uncontrolled field that started empty: its state keeps a NaN font
 * scale, `attributedStringBoxToMeasure` (BaseTextInputShadowNode.h) takes that for
 * unusable and measures the placeholder. The field stays one line high, so the
 * composer measures the text itself (#7042).
 */
const MEASURES_DRAFT = Platform.OS === 'ios';

/**
 * Everything about the composer that does not depend on where the text lives:
 * draft tracking, `@`-mention detection and insertion, dictation, and the
 * has-text flag driving the mic/send merge. Both bindings drive their store
 * through the `setText` they pass in.
 */
function useComposerInput({
  setText,
  inputRef,
}: {
  setText: (value: string) => void;
  inputRef: React.RefObject<TextInputInstance | null>;
}) {
  const textRef = useRef('');
  const selectionRef = useRef(0);
  const [hasText, setHasText] = useState(false);
  // The text as state, only where `ComposerBody` has to measure it.
  const [draft, setDraft] = useState('');
  const [mention, setMention] = useState<MentionState | null>(null);
  const { isListening, toggle: toggleSpeech } = useSpeechToText();

  /** Push text the user did not type (dictation, mention insertion) into both
   *  the native input and the binding's store. */
  const pushText = useCallback(
    (value: string, cursor: number) => {
      textRef.current = value;
      setHasText(value.trim().length > 0);
      if (MEASURES_DRAFT) setDraft(value);
      setText(value);
      inputRef.current?.setNativeProps({ text: value });
      selectionRef.current = cursor;
    },
    [setText, inputRef]
  );

  const detectAtCaret = useCallback(() => {
    const value = textRef.current;
    const detected = detectMention(value, Math.min(selectionRef.current, value.length));
    setMention(
      detected
        ? { visible: true, query: detected.query, mentionStart: detected.mentionStart }
        : null
    );
  }, []);

  // `onChange`, not `onChangeText`: it carries the caret that belongs to the text.
  // On iOS `onSelectionChange` reports that caret only afterwards (#7043).
  const onChange = useCallback(
    (e: TextInputChangeEvent) => {
      const { text: value, selection } = e.nativeEvent;
      textRef.current = value;
      if (selection) selectionRef.current = selection.end;
      setHasText(value.trim().length > 0);
      if (MEASURES_DRAFT) setDraft(value);
      setText(value);
      detectAtCaret();
    },
    [setText, detectAtCaret]
  );

  const onSelectionChange = useCallback((e: TextInputSelectionChangeEvent) => {
    selectionRef.current = e.nativeEvent.selection.end;
  }, []);

  const onMentionSelect = useCallback(
    (mentionable: Mentionable) => {
      if (!mention) return;
      rememberSkill(mentionable);
      const { newText, cursorPosition } = computeMentionInsertion(
        textRef.current,
        mentionable,
        mention.mentionStart,
        selectionRef.current
      );
      pushText(newText, cursorPosition);
      setMention(null);
    },
    [mention, pushText]
  );

  // Picked from the "+" sheet rather than typed: there is no `@` in the text to
  // replace, so `mentionStart: -1` appends the mention (with a leading space)
  // at the end of the draft.
  const insertMention = useCallback(
    (mentionable: Mentionable) => {
      rememberSkill(mentionable);
      const { newText, cursorPosition } = computeMentionInsertion(
        textRef.current,
        mentionable,
        -1,
        textRef.current.length
      );
      pushText(newText, cursorPosition);
    },
    [pushText]
  );

  // Dictation (mirrors web's DictateButton): final transcripts are appended to
  // the draft rather than replacing it.
  const onDictate = useCallback(() => {
    void toggleSpeech((transcript) => {
      const newText = appendTranscript(textRef.current, transcript);
      pushText(newText, newText.length);
    });
  }, [toggleSpeech, pushText]);

  // `clear()` carries the TextInput's last *rendered* event count, and Android
  // drops it when native has counted newer keystrokes. Called straight from the
  // submit event, the TextInput may not have re-rendered after the last keystroke
  // yet (JS busy, e.g. after a cold start), so the sent text stayed in the field
  // and leaked into the next message (#4476). Clearing from a layout effect runs
  // after a render that also flushes the TextInput's pending count.
  const [clearRequest, setClearRequest] = useState(0);
  useLayoutEffect(() => {
    if (clearRequest > 0) inputRef.current?.clear();
  }, [clearRequest, inputRef]);

  /** Reset after the text has been handed off. */
  const reset = useCallback(() => {
    setClearRequest((n) => n + 1);
    textRef.current = '';
    setHasText(false);
    setDraft('');
    setMention(null);
    selectionRef.current = 0;
  }, []);

  return {
    textRef,
    pushText,
    hasText,
    draft: MEASURES_DRAFT ? draft : null,
    mention,
    dismissMention: useCallback(() => setMention(null), []),
    onChange,
    onSelectionChange,
    onMentionSelect,
    insertMention,
    isListening,
    onDictate,
    reset,
  };
}

type ComposerInput = ReturnType<typeof useComposerInput>;

/**
 * The rendered composer. Receives the binding-specific pieces as nodes — the
 * attachments strip and the send/cancel buttons — and owns everything else, so
 * the two bindings cannot drift.
 */
/**
 * Outside the component: the React Compiler cannot lower a try/catch with
 * conditionals inside a component and would skip memoizing the whole composer.
 */
async function attachPickedDocument(
  pending: Promise<PickedDocument | null>,
  addAttachments: ((attachments: CreateAttachment[]) => void) | undefined
): Promise<void> {
  // `await pending` inside the try so a native picker/manipulator rejection
  // (camera unavailable, permission API throwing, HEIC→JPEG failure)
  // surfaces as an Alert instead of an unhandled promise rejection.
  try {
    const doc = await pending;
    if (!doc) return;
    if (!validatePickedDocument(doc)) return;
    addAttachments?.([await pickedDocumentToAttachment(doc)]);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Fehler beim Anhängen';
    Alert.alert('Anhang fehlgeschlagen', msg);
  }
}

function ComposerBody({
  props,
  input,
  inputRef,
  onSubmitEditing,
  attachments,
  sendButton,
  cancelButton,
  addAttachments,
}: {
  props: ComposerProps;
  input: ComposerInput;
  inputRef: React.RefObject<TextInputInstance | null>;
  /** Wired to the keyboard's send key, which the `bar` variant surfaces. */
  onSubmitEditing: () => void;
  attachments?: React.ReactNode;
  sendButton: React.ReactNode;
  /** Runtime binding only — a local composer has no request to cancel. */
  cancelButton?: React.ReactNode;
  /**
   * Where a picked file or document reference goes. Supplied by the binding —
   * the runtime composer hands it to the thread, a local one to whatever its
   * screen does with it — so the picking, validating and error handling below
   * exist once instead of once per binding. Absent ⇒ no attach affordance.
   */
  addAttachments?: (attachments: CreateAttachment[]) => void;
}) {
  const resolvedTheme = useTheme();
  const theme = props.theme ?? resolvedTheme;
  const variant = props.variant ?? 'card';
  const { fontScale } = useWindowDimensions();
  const enterSubmits = props.submitOnEnter ?? false;
  const iconSize = composerIconSize(variant);
  const showMentions = props.showMentions ?? true;
  const [plusMenuVisible, setPlusMenuVisible] = useState(false);
  const [plusAnchor, setPlusAnchor] = useState<PlusAnchor | null>(null);
  const plusRef = useRef<ViewInstance>(null);
  const [docBrowserVisible, setDocBrowserVisible] = useState(false);
  const [pickerSource, setPickerSource] = useState<MentionPickerSource | null>(null);

  const isAdaptive = variant === 'adaptive';
  const [focused, setFocused] = useState(false);
  const [wasTouched, setWasTouched] = useState(false);
  const [modelSheetVisible, setModelSheetVisible] = useState(false);
  // Outlives `modelSheetVisible` until the field has its focus back: the composer
  // would otherwise shrink behind the sheet and jump up again when it closes.
  const [heldOpen, setHeldOpen] = useState(false);
  const refocusAfterSheet = useRef(false);
  const expanded = isAdaptive && composerIsExpanded({ focused, hasText: input.hasText, heldOpen });

  const openModelSheet = useCallback(() => {
    refocusAfterSheet.current = focused;
    setHeldOpen(true);
    setModelSheetVisible(true);
    Keyboard.dismiss();
  }, [focused]);
  const onModelSheetDismissed = useCallback(() => {
    if (refocusAfterSheet.current) inputRef.current?.focus();
    else setHeldOpen(false);
    refocusAfterSheet.current = false;
  }, [inputRef]);

  // The card grows out of the button, so the button has to be where it stays: the
  // composer comes down with the keyboard first.
  const refocusAfterMenu = useRef(false);
  const openPlusMenu = useCallback(() => {
    setWasTouched(true);
    refocusAfterMenu.current = focused;
    void KeyboardController.dismiss().then(() =>
      plusRef.current?.measureInWindow((x, y, width, height) => {
        setPlusAnchor({ x, y, width, height });
        setPlusMenuVisible(true);
      })
    );
  }, [focused]);
  const onPlusMenuDismissed = useCallback(
    (returnFocus: boolean) => {
      if (!returnFocus) return;
      if (refocusAfterMenu.current) inputRef.current?.focus();
      else if (plusRef.current) AccessibilityInfo.sendAccessibilityEvent(plusRef.current, 'focus');
    },
    [inputRef]
  );

  // Android's back button closes the keyboard but leaves the field focused, so an
  // empty composer would stay large. A hardware keyboard never sends this event.
  useEffect(() => {
    if (!isAdaptive || Platform.OS !== 'android') return;
    const sub = KeyboardEvents.addListener('keyboardDidHide', () => inputRef.current?.blur());
    return () => sub.remove();
  }, [isAdaptive, inputRef]);

  // The height of the typed text, where the field cannot tell (`MEASURES_DRAFT`).
  const [draftHeight, setDraftHeight] = useState(0);
  const [inputWidth, setInputWidth] = useState(0);
  const inputStyle = composerInputStyle(variant, fontScale);

  // Four mention types are not text to insert but a source to pick from. Web
  // opens a separate floating popover per type; on a phone they are the same
  // gesture, so one sheet serves all four — three browse lists and, for a link,
  // a URL field. Without an `addAttachments` there is nothing to attach to, and
  // the mention falls back to being plain text.
  const handleMentionSelect = useCallback(
    (mentionable: Mentionable) => {
      const source = asPickerSource(mentionable.type);
      if (source && addAttachments) {
        input.dismissMention();
        setPickerSource(source);
        return;
      }
      input.onMentionSelect(mentionable);
    },
    [input, addAttachments]
  );

  const attachPicked = useCallback(
    (pending: Promise<PickedDocument | null>) => attachPickedDocument(pending, addAttachments),
    [addAttachments]
  );

  useMentionablesSync(props.binding === 'runtime' || wasTouched);

  // The card variant's controls sit on a light plate, as in Claude's composer:
  // tinted with the surface's accent where there is one (the notebook berry),
  // neutral grey otherwise.
  const isCard = variant === 'card';
  const isDark = useColorScheme() === 'dark';
  const softFill =
    props.toolbarTone?.background ?? (isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.05)');
  const toolGlyph = (isCard && props.toolbarTone?.foreground) || theme.textSecondary;
  const plate = isCard ? { backgroundColor: softFill } : null;
  const accessoryPill = props.accessory?.label ? (
    <Pressable
      onPress={props.accessory.onPress}
      style={isCard ? [styles.accessoryPill, plate] : styles.accessoryChip}
      hitSlop={ACCESSORY_CHIP_HIT_SLOP}
      accessibilityRole="button"
      accessibilityLabel={props.accessory.accessibilityLabel ?? props.accessory.label}
    >
      {/* Plain text: the bar is tight, and a frame, icon and chevron
          around one word cost more room than they explained. */}
      <Text
        style={[
          styles.accessoryChipText,
          { color: (isCard && props.toolbarTone?.text) || toolGlyph },
        ]}
        numberOfLines={1}
      >
        {props.accessory.label}
      </Text>
    </Pressable>
  ) : null;

  const accessoryIcon =
    props.accessory && !props.accessory.label ? (
      <Pressable
        onPress={props.accessory.onPress}
        style={({ pressed }) => [
          composerIconButtonStyle(variant),
          variant === 'adaptive' && { backgroundColor: softFill },
          pressed && COMPOSER_PRESSED,
        ]}
        hitSlop={variant === 'adaptive' ? 0 : 6}
        accessibilityLabel={props.accessory.accessibilityLabel}
      >
        <AccessoryGlyph
          icon={props.accessory.icon}
          size={iconSize}
          color={
            props.accessory.active
              ? (props.accentColor ?? COMPOSER_ACTION_FILL)
              : theme.textSecondary
          }
        />
      </Pressable>
    ) : null;

  const leading = props.attachOnly ? (
    <Pressable
      onPress={() => void attachPicked(pickDocument())}
      style={({ pressed }) => [
        composerIconButtonStyle(variant),
        plate,
        pressed && COMPOSER_PRESSED,
      ]}
      hitSlop={6}
      accessibilityLabel="Datei anhängen"
    >
      <Ionicons name="add" size={iconSize + 2} color={toolGlyph} />
    </Pressable>
  ) : props.showActionSheet ? (
    <Pressable
      ref={plusRef}
      onPress={openPlusMenu}
      style={({ pressed }) => [
        composerIconButtonStyle(variant),
        plate,
        pressed && COMPOSER_PRESSED,
      ]}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel="Anhänge und Werkzeuge"
      accessibilityState={{ expanded: plusMenuVisible }}
    >
      <Ionicons name="add" size={iconSize + 2} color={toolGlyph} />
    </Pressable>
  ) : props.onAdd ? (
    <View style={styles.leadingPair}>
      <Pressable
        onPress={props.onAdd}
        style={({ pressed }) => [
          composerIconButtonStyle(variant),
          plate,
          pressed && COMPOSER_PRESSED,
        ]}
        hitSlop={6}
        accessibilityLabel="Dateien hinzufügen"
      >
        <Ionicons name="add" size={iconSize + 2} color={toolGlyph} />
      </Pressable>
      {props.onSettings && (
        <Pressable
          onPress={props.onSettings}
          style={({ pressed }) => [
            composerIconButtonStyle(variant),
            plate,
            pressed && COMPOSER_PRESSED,
          ]}
          hitSlop={6}
          accessibilityLabel="Einstellungen"
        >
          <SettingsTwoIcon size={iconSize} color={toolGlyph} />
        </Pressable>
      )}
    </View>
  ) : props.onSettings ? (
    <Pressable
      onPress={props.onSettings}
      style={({ pressed }) => [
        composerIconButtonStyle(variant),
        plate,
        pressed && COMPOSER_PRESSED,
      ]}
      hitSlop={6}
      accessibilityLabel="Einstellungen"
    >
      <SettingsTwoIcon size={iconSize} color={toolGlyph} />
    </Pressable>
  ) : props.onClose ? (
    <Pressable
      onPress={() => {
        Keyboard.dismiss();
        props.onClose?.();
      }}
      style={({ pressed }) => [composerIconButtonStyle(variant), pressed && COMPOSER_PRESSED]}
      hitSlop={6}
      accessibilityLabel="Eingabe schließen"
    >
      <Ionicons name="close" size={iconSize} color={theme.textSecondary} />
    </Pressable>
  ) : null;

  const micButton = (
    <Pressable
      onPress={input.onDictate}
      style={({ pressed }) => [
        composerActionButtonStyle(variant),
        input.isListening
          ? { backgroundColor: colors.error[500] }
          : { backgroundColor: isCard ? softFill : 'transparent' },
        pressed && COMPOSER_PRESSED,
      ]}
      hitSlop={isAdaptive ? 0 : 6}
      accessibilityLabel={input.isListening ? 'Diktat beenden' : 'Diktieren'}
    >
      <Ionicons
        name={input.isListening ? 'stop' : 'mic'}
        size={iconSize}
        color={input.isListening ? colors.white : toolGlyph}
      />
    </Pressable>
  );

  // `adaptive` keeps the mic while typing; the place right of it is send, cancel,
  // the accessory (the voice call) or free.
  const trailing = {
    cancel: cancelButton,
    send: sendButton,
    accessory: accessoryIcon,
    none: null,
  }[
    composerTrailing({
      running: !!cancelButton,
      hasText: input.hasText,
      hasAccessory: !!accessoryIcon,
    })
  ];

  return (
    <>
      <ComposerShell
        variant={variant}
        expanded={expanded}
        inputRef={inputRef}
        theme={theme}
        minHeight={props.minHeight}
        style={props.style}
        aboveBox={
          <>
            {showMentions && input.mention?.visible && (
              <MentionSuggestions
                query={input.mention.query}
                visible={input.mention.visible}
                theme={theme}
                onSelect={handleMentionSelect}
                onDismiss={input.dismissMention}
              />
            )}
            {attachments}
          </>
        }
        input={
          <>
            <TextInput
              ref={inputRef}
              testID={props.testIDPrefix ? `${props.testIDPrefix}-input` : undefined}
              style={[
                inputStyle,
                input.draft !== null && {
                  minHeight: Math.max(draftHeight, Number(inputStyle.minHeight ?? 0)),
                },
                { color: theme.text },
              ]}
              placeholder={props.placeholder ?? 'Grünerator schreiben…'}
              placeholderTextColor={theme.textSecondary}
              {...(props.accentColor && {
                cursorColor: props.accentColor,
                selectionColor: props.accentColor,
              })}
              accessibilityLabel="Nachricht eingeben"
              multiline
              textAlignVertical="top"
              returnKeyType={
                enterSubmits ? (props.submitAs === 'search' ? 'search' : 'send') : 'default'
              }
              blurOnSubmit={enterSubmits}
              onSubmitEditing={enterSubmits ? onSubmitEditing : undefined}
              // `adaptive` gives the copy its width by layout: here it would report
              // every frame of the growing.
              onLayout={
                input.draft !== null && !isAdaptive
                  ? (e) => setInputWidth(e.nativeEvent.layout.width)
                  : undefined
              }
              onChange={input.onChange}
              onSelectionChange={input.onSelectionChange}
              autoFocus={props.autoFocus}
              onFocus={() => {
                setFocused(true);
                setWasTouched(true);
                if (!modelSheetVisible) setHeldOpen(false);
              }}
              onBlur={() => {
                setFocused(false);
                if (!input.hasText) props.onDismissEmpty?.();
              }}
            />
            {input.draft !== null && (
              <Text
                style={[
                  inputStyle,
                  styles.draftMirror,
                  isAdaptive ? styles.draftMirrorFill : { width: inputWidth },
                ]}
                testID="composer-draft-mirror"
                onLayout={(e) => setDraftHeight(e.nativeEvent.layout.height)}
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
              >
                {/* The zero-width space makes a line of a trailing line break. */}
                {`${input.draft}\u200b`}
              </Text>
            )}
          </>
        }
        {...(props.surface && { surface: props.surface })}
        leading={leading}
        toolbarExtra={
          isAdaptive ? (
            <>
              <ModelButton expanded={expanded} onPress={openModelSheet} />
              {props.besideModel}
            </>
          ) : isCard && accessoryPill && !props.accessoryBesideAction ? (
            accessoryPill
          ) : props.accessoryBesideAction ? null : (
            accessoryIcon
          )
        }
        beforeAction={
          isAdaptive
            ? micButton
            : isCard && !props.accessoryBesideAction
              ? null
              : (accessoryPill ?? (props.accessoryBesideAction ? accessoryIcon : null))
        }
        // One merged button: cancel while a request runs, mic while empty, send
        // once there is text.
        action={isAdaptive ? trailing : (cancelButton ?? (input.hasText ? sendButton : micButton))}
      />
      {isAdaptive && (
        <ModelSheet
          visible={modelSheetVisible}
          onClose={() => setModelSheetVisible(false)}
          onDismissed={onModelSheetDismissed}
        />
      )}
      {props.showActionSheet && (
        <>
          {plusAnchor && (
            <ComposerPlusMenu
              visible={plusMenuVisible}
              anchor={plusAnchor}
              onClose={() => setPlusMenuVisible(false)}
              onDismissed={onPlusMenuDismissed}
              onCardTop={props.onPlusMenuTop}
              showModel={!isAdaptive}
              {...(addAttachments
                ? {
                    onPickFile: () => void attachPicked(pickDocument()),
                    onPickImage: () => void attachPicked(pickImageFromLibrary()),
                    onTakePhoto: () => void attachPicked(takePhoto()),
                    onOpenDocBrowser: () => setDocBrowserVisible(true),
                    onOpenCloud: () => setPickerSource('wolke'),
                  }
                : {})}
              onInsertMention={input.insertMention}
            />
          )}
          <DocumentBrowserSheet
            visible={docBrowserVisible}
            theme={theme}
            onSelect={(doc) => {
              // Web's shape exactly: the attachment carries the real document id,
              // which the model adapter turns into `documentIds`/`textIds`. The
              // former `@datei:<slug>` text went through an in-memory map that a
              // reload empties — an unresolvable slug was dropped in silence.
              addAttachments?.([buildDocumentMentionAttachment(doc) as CreateAttachment]);
              setDocBrowserVisible(false);
            }}
            onDismiss={() => setDocBrowserVisible(false)}
          />
          <MentionPickerSheet
            source={pickerSource}
            theme={theme}
            onClose={() => setPickerSource(null)}
            onAttach={(attachments) => addAttachments?.(attachments)}
          />
        </>
      )}
    </>
  );
}

/** Draft lives here; the finished text goes to `onSubmit`. No runtime touched. */
function LocalComposer(props: ComposerProps) {
  const internalInputRef = useRef<TextInputInstance>(null);
  const inputRef = props.inputRef ?? internalInputRef;

  // The hook's own `textRef` already holds the current draft, so a local
  // composer has no store to write through to.
  const noop = useCallback(() => {}, []);
  const variant = props.variant ?? 'card';
  const input = useComposerInput({ setText: props.onTextChange ?? noop, inputRef });
  const { onSubmit, onAttach } = props;
  const busy = props.busy ?? false;

  const handleSubmit = useCallback(() => {
    if (busy) return;
    const trimmed = input.textRef.current.trim();
    if (!trimmed) return;
    if (onSubmit?.(trimmed) === false) return;
    input.reset();
  }, [onSubmit, input, busy]);

  const handleAttach = useCallback(
    (attachments: CreateAttachment[]) => {
      onAttach?.(attachments, input.textRef.current);
      input.reset();
    },
    [onAttach, input]
  );

  return (
    <ComposerBody
      props={props}
      input={input}
      inputRef={inputRef}
      onSubmitEditing={handleSubmit}
      // No thread of its own to attach to — only a screen that passed `onAttach`
      // gets the attach tiles (see the prop's note).
      addAttachments={onAttach && handleAttach}
      sendButton={
        <Pressable
          testID={props.testIDPrefix ? `${props.testIDPrefix}-send` : undefined}
          hitSlop={6}
          onPress={handleSubmit}
          disabled={busy}
          style={({ pressed }) => [
            composerActionButtonStyle(variant),
            { backgroundColor: props.accentColor ?? COMPOSER_ACTION_FILL },
            busy && styles.sendBusy,
            pressed && COMPOSER_PRESSED,
          ]}
          accessibilityLabel={props.submitAs === 'search' ? 'Suchen' : 'Senden'}
          accessibilityState={{ disabled: busy, busy }}
        >
          <Ionicons
            name={
              props.submitAs === 'search'
                ? 'search'
                : variant === 'card'
                  ? 'arrow-forward'
                  : 'arrow-up'
            }
            size={composerIconSize(variant)}
            color={colors.white}
          />
        </Pressable>
      }
    />
  );
}

/** Draft is the surrounding thread's composer state — unlocks attachments and
 *  the cancel-while-running button. */
function RuntimeComposer(props: ComposerProps) {
  const aui = useAui();
  const isRunning = useAuiState((s) => s.thread.isRunning);
  const internalInputRef = useRef<TextInputInstance>(null);
  const inputRef = props.inputRef ?? internalInputRef;

  // The thread's text as this field knows it; anything else came from outside.
  const knownText = useRef('');
  const setText = useCallback(
    (value: string) => {
      knownText.current = value;
      aui.composer.setText(value);
    },
    [aui]
  );
  const variant = props.variant ?? 'card';
  const input = useComposerInput({ setText, inputRef });

  // The field is uncontrolled, so a draft a screen writes into the thread (a
  // prefilled mention, the start tab's text) has to be put into it. Compared with
  // the live text: the rendered one lags behind fast typing.
  const threadText = useAuiState((s) => s.composer.text);
  const { pushText } = input;
  useEffect(() => {
    const text = aui.composer.getState().text;
    if (text === knownText.current) return;
    knownText.current = text;
    if (text) pushText(text, text.length);
  }, [threadText, aui, pushText]);

  const onSubmit = props.onSubmit;

  // A surface can intercept the text instead of sending it into this thread
  // (the chat landing hands off to a fresh conversation screen).
  // Clear before handing off, not after: a surface is free to write a fresh
  // draft and send it (the chat landing does exactly that), and a trailing
  // reset would wipe what it just staged.
  const handleIntercept = useCallback(() => {
    const trimmed = input.textRef.current.trim();
    if (!trimmed) return;
    setText('');
    input.reset();
    onSubmit?.(trimmed);
  }, [onSubmit, setText, input]);

  /**
   * Send into this thread.
   *
   * Reads the draft, writes it to the runtime composer, sends, and only THEN
   * clears — the same order `LocalComposer.handleSubmit` uses, and the reason
   * that one never broke.
   *
   * It used to be `ComposerPrimitive.Send` with `onPressIn={input.reset}`, on the
   * assumption that `reset()` touches only the native input. It does not:
   * `reset()` calls `TextInput.clear()`, which under the New Architecture comes
   * back as an empty `onChange` and so empties the RUNTIME composer as well.
   * `onPressIn` fires before `onPress`, so the primitive then read an empty
   * composer and sent nothing. The message simply vanished — no error, no
   * request. The primitive takes no `onPress` (`Omit<PressableProps,"onPress">`),
   * so this calls the `aui.composer.send()` it wraps, one step later — the same
   * shape `MessageEditComposer` already uses for the same reason.
   */
  const handleSend = useCallback(() => {
    const trimmed = input.textRef.current.trim();
    if (!trimmed) return;
    setText(trimmed);
    // An open question or approval takes the text as its answer. It may keep the
    // draft, and has emptied it otherwise.
    if (answerOpenCard(aui)) {
      if (!aui.composer.getState().text) input.reset();
      return;
    }
    aui.composer.send();
    input.reset();
  }, [aui, setText, input]);

  return (
    <ComposerBody
      props={props}
      input={input}
      inputRef={inputRef}
      onSubmitEditing={onSubmit ? handleIntercept : handleSend}
      addAttachments={(attachments) => {
        for (const attachment of attachments) void aui.composer.addAttachment(attachment);
      }}
      attachments={
        <View style={styles.attachmentsRow}>
          <ComposerPrimitive.Attachments>{renderComposerAttachment}</ComposerPrimitive.Attachments>
        </View>
      }
      cancelButton={
        isRunning ? (
          <ComposerPrimitive.Cancel style={composerActionButtonStyle(variant)}>
            <ActivityIndicator size="small" color={colors.error[500]} />
          </ComposerPrimitive.Cancel>
        ) : undefined
      }
      sendButton={
        onSubmit ? (
          <Pressable
            testID={props.testIDPrefix ? `${props.testIDPrefix}-send` : undefined}
            hitSlop={6}
            onPress={handleIntercept}
            style={({ pressed }) => [
              composerActionButtonStyle(variant),
              { backgroundColor: props.accentColor ?? COMPOSER_ACTION_FILL },
              pressed && COMPOSER_PRESSED,
            ]}
            accessibilityLabel="Senden"
          >
            <Ionicons
              name={variant === 'card' ? 'arrow-forward' : 'arrow-up'}
              size={composerIconSize(variant)}
              color={colors.white}
            />
          </Pressable>
        ) : (
          <Pressable
            testID={props.testIDPrefix ? `${props.testIDPrefix}-send` : undefined}
            hitSlop={6}
            onPress={handleSend}
            style={({ pressed }) => [
              composerActionButtonStyle(variant),
              { backgroundColor: props.accentColor ?? COMPOSER_ACTION_FILL },
              pressed && COMPOSER_PRESSED,
            ]}
            accessibilityLabel="Senden"
          >
            <Ionicons
              name={variant === 'card' ? 'arrow-forward' : 'arrow-up'}
              size={composerIconSize(variant)}
              color={colors.white}
            />
          </Pressable>
        )
      }
    />
  );
}

export function Composer(props: ComposerProps) {
  // Split rather than branched inside one component: `useAui()` throws outside a
  // provider, and hooks cannot be called conditionally.
  return props.binding === 'runtime' ? (
    <ComposerPrimitive.Root>
      <RuntimeComposer {...props} />
    </ComposerPrimitive.Root>
  ) : (
    <LocalComposer {...props} />
  );
}

// 36 + 2×8 clears the 44pt target vertically; the side slop stays small so the
// chip's touch area does not reach into Send beside it.
const ACCESSORY_CHIP_HIT_SLOP = { top: 8, bottom: 8, left: 4, right: 4 };

const styles = StyleSheet.create({
  sendBusy: { opacity: 0.4 },
  draftMirror: { position: 'absolute', opacity: 0, pointerEvents: 'none' },
  draftMirrorFill: { left: 0, right: 0 },
  attachmentsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: spacing.xsmall,
  },
  edge: {
    paddingTop: spacing.xsmall,
  },
  leadingPair: { flexDirection: 'row', alignItems: 'center', gap: spacing.xsmall },
  accessoryChip: {
    flexDirection: 'row',
    alignItems: 'center',
    // minHeight, not height: a large font scale must grow the chip, not clip it.
    minHeight: 36,
    paddingLeft: 4,
    // Clear of the send button, which it would otherwise sit against.
    paddingRight: spacing.xsmall,
  },
  accessoryPill: {
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: spacing.small,
    borderRadius: 18,
  },
  accessoryChipText: {
    ...chatType.chatSecondary,
    fontWeight: '500',
  },
});

/**
 * Where a composer pinned to the screen edge sits (chat thread, tab bars).
 *
 * A hook rather than the exported `StyleSheet` entry it used to be: the
 * horizontal half of it is now the reading column, whose width and margin depend
 * on the live window. `StyleSheet.create` runs once at import and would have
 * frozen both at whatever the app booted in.
 */
export function useComposerEdge(): StyleProp<ViewStyle> {
  const column = useContentColumn('reading');

  return useMemo(() => [column, styles.edge], [column]);
}
