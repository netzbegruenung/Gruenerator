import {
  useAui,
  useAuiState,
  ComposerPrimitive,
  type CreateAttachment,
} from '@assistant-ui/react-native';
import {
  buildDocumentMentionAttachment,
  computeMentionInsertion,
  detectMention,
  useAgentStore,
  type Mentionable,
} from '@gruenerator/chat';
import { Ionicons, type IoniconsIconName } from '@react-native-vector-icons/ionicons';
import { type ComponentType, useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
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
} from 'react-native';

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
import { ComposerActionSheet } from '../chat/ComposerActionSheet';
import { DocumentBrowserSheet } from '../chat/DocumentBrowserSheet';
import { MentionPickerSheet, type MentionPickerSource } from '../chat/MentionPickerSheet';
import { MentionSuggestions } from '../chat/MentionSuggestions';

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
  TextInputSelectionChangeEvent,
  StyleProp,
  ViewStyle,
} from 'react-native';

/**
 * The app's composer. Every input that sends a message or a prompt goes through
 * this component — there is no second implementation to keep in sync.
 *
 * Two things vary, and only two:
 *
 * - **Look** — `variant`, handled entirely by `ComposerShell` (`card` | `bar`).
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
  /** `bar` only. How the bar sits on its page, see `ComposerShell`. */
  surface?: 'plate' | 'floating';
  /** `@`-mentions. On by default; off for surfaces where a mention is meaningless. */
  showMentions?: boolean;
  /** Left toolbar "+" button opening `ComposerActionSheet`. Under the `runtime`
   *  binding it also offers the attach tiles (file pickers write into the
   *  thread's attachments); a local composer gets the settings rows only. */
  showActionSheet?: boolean;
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
   * Omit it and the "+" sheet shows no attach tiles.
   */
  onAttach?: (attachment: CreateAttachment) => void;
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
  const [mention, setMention] = useState<MentionState | null>(null);
  const { isListening, toggle: toggleSpeech } = useSpeechToText();

  /** Push text the user did not type (dictation, mention insertion) into both
   *  the native input and the binding's store. */
  const pushText = useCallback(
    (value: string, cursor: number) => {
      textRef.current = value;
      setHasText(value.trim().length > 0);
      setText(value);
      inputRef.current?.setNativeProps({ text: value });
      selectionRef.current = cursor;
    },
    [setText, inputRef]
  );

  const onChangeText = useCallback(
    (value: string) => {
      textRef.current = value;
      setHasText(value.trim().length > 0);
      setText(value);

      const cursorPos = selectionRef.current <= value.length ? selectionRef.current : value.length;
      const detected = detectMention(value, cursorPos);
      setMention(
        detected
          ? { visible: true, query: detected.query, mentionStart: detected.mentionStart }
          : null
      );
    },
    [setText]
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
    setMention(null);
    selectionRef.current = 0;
  }, []);

  return {
    textRef,
    hasText,
    mention,
    dismissMention: useCallback(() => setMention(null), []),
    onChangeText,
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
  addAttachment: ((attachment: CreateAttachment) => void) | undefined
): Promise<void> {
  // `await pending` inside the try so a native picker/manipulator rejection
  // (camera unavailable, permission API throwing, HEIC→JPEG failure)
  // surfaces as an Alert instead of an unhandled promise rejection.
  try {
    const doc = await pending;
    if (!doc) return;
    if (!validatePickedDocument(doc)) return;
    addAttachment?.(await pickedDocumentToAttachment(doc));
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
  addAttachment,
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
  addAttachment?: (attachment: CreateAttachment) => void;
}) {
  const resolvedTheme = useTheme();
  const theme = props.theme ?? resolvedTheme;
  const variant = props.variant ?? 'card';
  const { fontScale } = useWindowDimensions();
  const enterSubmits = props.submitOnEnter ?? false;
  const iconSize = composerIconSize(variant);
  const showMentions = props.showMentions ?? true;
  const [actionSheetVisible, setActionSheetVisible] = useState(false);
  const [docBrowserVisible, setDocBrowserVisible] = useState(false);
  const [pickerSource, setPickerSource] = useState<MentionPickerSource | null>(null);

  // Four mention types are not text to insert but a source to pick from. Web
  // opens a separate floating popover per type; on a phone they are the same
  // gesture, so one sheet serves all four — three browse lists and, for a link,
  // a URL field. Without an `addAttachment` there is nothing to attach to, and
  // the mention falls back to being plain text.
  const handleMentionSelect = useCallback(
    (mentionable: Mentionable) => {
      const source = asPickerSource(mentionable.type);
      if (source && addAttachment) {
        input.dismissMention();
        setPickerSource(source);
        return;
      }
      input.onMentionSelect(mentionable);
    },
    [input, addAttachment]
  );

  const attachPicked = useCallback(
    (pending: Promise<PickedDocument | null>) => attachPickedDocument(pending, addAttachment),
    [addAttachment]
  );

  // Mounting the composer warms the dynamic mentionable lists, as on web.
  useMentionablesSync();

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
        style={({ pressed }) => [composerIconButtonStyle(variant), pressed && COMPOSER_PRESSED]}
        hitSlop={6}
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
      onPress={() => setActionSheetVisible(true)}
      style={({ pressed }) => [
        composerIconButtonStyle(variant),
        plate,
        pressed && COMPOSER_PRESSED,
      ]}
      hitSlop={6}
      accessibilityLabel="Anhänge und Werkzeuge"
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

  return (
    <>
      <ComposerShell
        variant={variant}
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
          <TextInput
            ref={inputRef}
            testID={props.testIDPrefix ? `${props.testIDPrefix}-input` : undefined}
            style={[composerInputStyle(variant, fontScale), { color: theme.text }]}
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
            onChangeText={input.onChangeText}
            onSelectionChange={input.onSelectionChange}
            autoFocus={props.autoFocus}
            onBlur={
              props.onDismissEmpty
                ? () => {
                    if (!input.hasText) props.onDismissEmpty?.();
                  }
                : undefined
            }
          />
        }
        {...(props.surface && { surface: props.surface })}
        leading={leading}
        toolbarExtra={
          isCard && accessoryPill && !props.accessoryBesideAction
            ? accessoryPill
            : props.accessoryBesideAction
              ? null
              : accessoryIcon
        }
        beforeAction={
          isCard && !props.accessoryBesideAction
            ? null
            : (accessoryPill ?? (props.accessoryBesideAction ? accessoryIcon : null))
        }
        // One merged button: cancel while a request runs, mic while empty, send
        // once there is text.
        action={
          cancelButton ??
          (input.hasText ? (
            sendButton
          ) : (
            <Pressable
              onPress={input.onDictate}
              style={({ pressed }) => [
                composerActionButtonStyle(variant),
                input.isListening
                  ? { backgroundColor: colors.error[500] }
                  : { backgroundColor: isCard ? softFill : 'transparent' },
                pressed && COMPOSER_PRESSED,
              ]}
              hitSlop={6}
              accessibilityLabel={input.isListening ? 'Diktat beenden' : 'Diktieren'}
            >
              <Ionicons
                name={input.isListening ? 'stop' : 'mic'}
                size={iconSize}
                color={input.isListening ? colors.white : toolGlyph}
              />
            </Pressable>
          ))
        }
      />
      {props.showActionSheet && (
        <>
          <ComposerActionSheet
            visible={actionSheetVisible}
            onClose={() => setActionSheetVisible(false)}
            {...(addAttachment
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
          <DocumentBrowserSheet
            visible={docBrowserVisible}
            theme={theme}
            onSelect={(doc) => {
              // Web's shape exactly: the attachment carries the real document id,
              // which the model adapter turns into `documentIds`/`textIds`. The
              // former `@datei:<slug>` text went through an in-memory map that a
              // reload empties — an unresolvable slug was dropped in silence.
              addAttachment?.(buildDocumentMentionAttachment(doc) as CreateAttachment);
              setDocBrowserVisible(false);
            }}
            onDismiss={() => setDocBrowserVisible(false)}
          />
          <MentionPickerSheet
            source={pickerSource}
            theme={theme}
            onClose={() => setPickerSource(null)}
            onAttach={(attachment) => addAttachment?.(attachment)}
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
  const input = useComposerInput({ setText: props.onTextChange ?? noop, inputRef });
  const variant = props.variant ?? 'card';
  const onSubmit = props.onSubmit;
  const busy = props.busy ?? false;

  const handleSubmit = useCallback(() => {
    if (busy) return;
    const trimmed = input.textRef.current.trim();
    if (!trimmed) return;
    if (onSubmit?.(trimmed) === false) return;
    input.reset();
  }, [onSubmit, input, busy]);

  return (
    <ComposerBody
      props={props}
      input={input}
      inputRef={inputRef}
      onSubmitEditing={handleSubmit}
      // No thread of its own to attach to — only a screen that passed `onAttach`
      // gets the attach tiles (see the prop's note).
      addAttachment={props.onAttach}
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
                : variant === 'bar'
                  ? 'arrow-up'
                  : 'arrow-forward'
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

  const setText = useCallback((value: string) => aui.composer.setText(value), [aui]);
  const input = useComposerInput({ setText, inputRef });
  const variant = props.variant ?? 'card';
  const onSubmit = props.onSubmit;

  // A surface can intercept the text instead of sending it into this thread
  // (the chat landing hands off to a fresh conversation screen).
  // Clear before handing off, not after: a surface is free to write a fresh
  // draft and send it (the chat landing does exactly that), and a trailing
  // reset would wipe what it just staged.
  const handleIntercept = useCallback(() => {
    const trimmed = input.textRef.current.trim();
    if (!trimmed) return;
    aui.composer.setText('');
    input.reset();
    onSubmit?.(trimmed);
  }, [onSubmit, aui, input]);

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
   * back as `onChangeText('')` and so empties the RUNTIME composer as well.
   * `onPressIn` fires before `onPress`, so the primitive then read an empty
   * composer and sent nothing. The message simply vanished — no error, no
   * request. The primitive takes no `onPress` (`Omit<PressableProps,"onPress">`),
   * so this calls the `aui.composer.send()` it wraps, one step later — the same
   * shape `MessageEditComposer` already uses for the same reason.
   */
  const handleSend = useCallback(() => {
    const trimmed = input.textRef.current.trim();
    if (!trimmed) return;
    aui.composer.setText(trimmed);
    aui.composer.send();
    input.reset();
  }, [aui, input]);

  return (
    <ComposerBody
      props={props}
      input={input}
      inputRef={inputRef}
      onSubmitEditing={onSubmit ? handleIntercept : handleSend}
      addAttachment={(attachment) => void aui.composer.addAttachment(attachment)}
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
              name={variant === 'bar' ? 'arrow-up' : 'arrow-forward'}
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
              name={variant === 'bar' ? 'arrow-up' : 'arrow-forward'}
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
