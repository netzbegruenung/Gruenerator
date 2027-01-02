import { type MenuAction } from '@expo/ui/community/menu';
import {
  HOST_CAPABILITY_EDITOR_CHROME,
  HOST_CAPABILITY_EDITOR_DICTATION,
  HOST_CAPABILITY_EDITOR_PRIMARY_ACTION,
  HOST_CAPABILITY_FILE_TRANSFER,
  HOST_CAPABILITY_PAGE_CHROME,
  HOST_CAPABILITY_PAGE_DICTATION,
  HOST_CAPABILITY_PAGE_SEARCH,
  HOST_CAPABILITY_REQUEST_CLOSE,
  HOST_CAPABILITY_SHARE,
  hostCapabilitiesScript,
  PAGE_SEARCH_MAX_LENGTH,
  parseWebViewMessage,
  type EditorCommand,
  type EditorMenuAction,
  type WebViewInboundMessage,
} from '@gruenerator/shared';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import { Stack, useFocusEffect, useLocalSearchParams, useRouter, useSegments } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import * as ScreenOrientation from 'expo-screen-orientation';
import { StatusBar } from 'expo-status-bar';
import * as WebBrowser from 'expo-web-browser';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  Pressable,
  StyleSheet,
  ActivityIndicator,
  useColorScheme,
  Alert,
  BackHandler,
  Platform,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { type SearchBarCommands } from 'react-native-screens';
import { type WebViewMessageEvent } from 'react-native-webview';

import { MenuActionSheet } from '../../components/chat/MenuActionSheet';
import { RenameSheet } from '../../components/common/RenameSheet';
import { WebView } from '../../components/common/WebView';
import { HeaderBackButton } from '../../components/navigation/HeaderBackButton';
import { pageBackground, WebViewSkeleton } from '../../components/webview/WebViewSkeleton';
import { useSpeechToText } from '../../hooks/useSpeechToText';
import { WEB_ORIGIN } from '../../services/webOrigin';
import { createCloseRequest } from '../../services/webview/closeRequest';
import {
  buildEditorBar,
  type EditorBarButton,
  type EditorBarState,
  titleMaxWidth,
} from '../../services/webview/editorBar';
import { mintWebViewHandoff } from '../../services/webview/handoff';
import {
  embeddedSurfaceShape,
  expectsPageChrome,
  fallbackTitle,
  headerKind,
  hidesKeyboardBar,
  leaveAction,
  PAGE_READY_TIMEOUT_MS,
  pagePath,
} from '../../services/webview/hostChrome';
import {
  decideNavigation,
  WEBVIEW_ORIGIN_WHITELIST,
} from '../../services/webview/navigationPolicy';
import { receiveDownload } from '../../services/webview/receiveDownload';
import { createCacheFileTransferReceiver } from '../../services/webview/receiveFileTransfer';
import { receiveShare } from '../../services/webview/receiveShare';
import { createRestartBudget } from '../../services/webview/restartBudget';
import { createSerialQueue } from '../../services/webview/serialQueue';
import { colors, lightTheme, darkTheme, BODY_FONT } from '../../theme';

// Android's System WebView has no `navigator.share`; this tells the page it can
// ask us instead (see `HOST_CAPABILITIES_GLOBAL`). `REQUEST_CLOSE` serves
// Android's hardware back and, on both platforms, the native bar's close
// button, which must let the page flush first just the same.
const HOST_CAPABILITIES_SCRIPT = hostCapabilitiesScript([
  HOST_CAPABILITY_SHARE,
  HOST_CAPABILITY_REQUEST_CLOSE,
  HOST_CAPABILITY_EDITOR_CHROME,
  HOST_CAPABILITY_EDITOR_PRIMARY_ACTION,
  HOST_CAPABILITY_EDITOR_DICTATION,
  HOST_CAPABILITY_FILE_TRANSFER,
  HOST_CAPABILITY_PAGE_CHROME,
  HOST_CAPABILITY_PAGE_DICTATION,
  HOST_CAPABILITY_PAGE_SEARCH,
]);

/** How long hardware back waits for the page's `CLOSE`; its own flush bounds itself at 1 s. */
const REQUEST_CLOSE_TIMEOUT_MS = 1500;

/** One icon button in the native header: no label, no padding beyond the touch target. */
function HeaderIcon({
  icon,
  label,
  onPress,
  disabled = false,
  color,
}: {
  icon: 'close' | 'ellipsis-vertical' | 'mic-outline' | 'stop' | EditorBarButton['ionicon'];
  label: string;
  onPress: () => void;
  disabled?: boolean;
  color: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [
        styles.headerIcon,
        disabled && styles.headerIconDisabled,
        pressed && styles.headerIconPressed,
      ]}
    >
      <Ionicons name={icon} size={22} color={color} />
    </Pressable>
  );
}

/** A page's menu entry as the shared menu sheet takes it. */
function toMenuAction(action: EditorMenuAction): MenuAction {
  return {
    id: action.id,
    title: action.label,
    state: action.checked ? 'on' : 'off',
    attributes: { destructive: action.destructive === true },
  };
}

export default function WebViewerScreen() {
  const { path, title, chrome } = useLocalSearchParams<{
    path?: string;
    title?: string;
    chrome?: string;
  }>();
  const router = useRouter();
  const colorScheme = useColorScheme();
  const isDark = colorScheme === 'dark';
  const theme = isDark ? darkTheme : lightTheme;
  const { width: windowWidth } = useWindowDimensions();
  const webViewRef = useRef<WebView>(null);
  const searchBar = useRef<SearchBarCommands>(null);
  /** Where the page is now; null until it reports its first navigation. */
  const [livePath, setLivePath] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [targetUrl, setTargetUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // The page's present mode is open; see `PRESENTING` in the bridge.
  const [presenting, setPresenting] = useState(false);
  const [editorBar, setEditorBar] = useState<EditorBarState | null>(null);
  // The page draws its own header (Docs, Boards); see `PAGE_CHROME` in the bridge.
  // Null until the page says so either way; until then `expectsPageChrome` decides.
  const [pageChrome, setPageChrome] = useState<boolean | null>(null);
  /** The page reports that it still shows a placeholder; ours stays over it. */
  const [pageLoading, setPageLoading] = useState(false);
  const insets = useSafeAreaInsets();
  const headerHeight = useHeaderHeight();
  const [renaming, setRenaming] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  /** Bumped to remount the WebView on a fresh handoff after its web process died. */
  const [attempt, setAttempt] = useState(0);
  const [restartBudget] = useState(() => createRestartBudget(3, 60_000));
  const [shareQueue] = useState(() =>
    createSerialQueue((err: unknown) => {
      console.warn('[WebViewer] share failed', err);
      Alert.alert('Fehler', 'Die Datei konnte nicht geteilt werden.');
    })
  );

  useEffect(() => shareQueue.cancel, [shareQueue]);

  // Files too large for one `DOWNLOAD_FILE` (an exported video) arrive in pieces.
  // Built in an effect: its replies go through the WebView ref.
  const fileTransfers = useRef<ReturnType<typeof createCacheFileTransferReceiver> | null>(null);
  useEffect(() => {
    const receiver = createCacheFileTransferReceiver(
      (message) => webViewRef.current?.postMessage(JSON.stringify(message)),
      shareQueue.enqueue
    );
    fileTransfers.current = receiver;
    return () => {
      receiver.dispose();
      fileTransfers.current = null;
    };
  }, [shareQueue]);

  // Android's hardware back pops this route rather than walking the WebView's
  // history: the screen is pinned to one page, so "back" can only mean "leave
  // it". The one exception is a page with state to flush (`CLOSE_HANDLER`): it
  // is asked first, see `createCloseRequest`.
  const [closeRequest] = useState(() =>
    createCloseRequest({ close: () => router.back(), timeoutMs: REQUEST_CLOSE_TIMEOUT_MS })
  );

  useEffect(
    () =>
      closeRequest.attach(() =>
        webViewRef.current?.postMessage(JSON.stringify({ type: 'REQUEST_CLOSE' }))
      ),
    [closeRequest]
  );

  useEffect(() => closeRequest.dispose, [closeRequest]);

  useFocusEffect(
    useCallback(() => {
      // The error view has replaced the page; nobody is left to answer.
      const onBackPress = () => error === null && closeRequest.onHardwareBack();
      const subscription = BackHandler.addEventListener('hardwareBackPress', onBackPress);
      return () => subscription.remove();
    }, [error, closeRequest])
  );

  // The app is portrait-only on phones, which letterboxes a 16:9 deck to a
  // quarter of the screen. While presenting, any orientation goes; afterwards
  // (and when the screen closes mid-presentation) back to portrait. Not on an
  // iPad: it rotates freely already, and locking it to portrait on the way out
  // would take that away.
  useEffect(() => {
    if (!presenting || (Platform.OS === 'ios' && Platform.isPad)) return;
    void ScreenOrientation.unlockAsync().catch((err: unknown) =>
      console.warn('[WebViewer] orientation unlock failed', err)
    );
    return () => {
      void ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(
        (err: unknown) => console.warn('[WebViewer] orientation lock failed', err)
      );
    };
  }, [presenting]);

  // Evaluated on the raw param rather than `normalizedPath`, so that a path we
  // would refuse to open anyway cannot silently claim the editor bar. The error
  // view replaces the page, and with it everything the page reported, so it
  // gets the plain bar: title and the way out.
  const shownPath = livePath ?? path ?? '';
  const goesBack = leaveAction(shownPath) === 'back';
  // As `/(focused)/web-page`.
  const isPushed = useSegments()[0] === '(focused)';
  const pageChromeExpected = expectsPageChrome(path ?? '', chrome);
  // Without the native bar the page's header, or the placeholder's, is the way out. The error
  // view has neither.
  const ownHeader = error === null && (pageChrome ?? pageChromeExpected);
  const awaitingPage = pageChromeExpected && (pageChrome === null || pageLoading);
  const bar = buildEditorBar(error === null ? headerKind(shownPath) : 'plain', editorBar);
  const barTitle = editorBar?.title || title || fallbackTitle(path ?? '');

  const sendToPage = useCallback((message: WebViewInboundMessage) => {
    webViewRef.current?.postMessage(JSON.stringify(message));
  }, []);
  // On-device recognition (as the chat composer): the WebView grants no microphone, and the
  // page gets only the text, one utterance per press.
  const { isListening, toggle: toggleSpeech } = useSpeechToText();
  const dictate = useCallback(
    () =>
      void toggleSpeech((transcript) =>
        sendToPage({ type: 'EDITOR_INSERT_TEXT', text: `${transcript} ` })
      ),
    [toggleSpeech, sendToPage]
  );
  // A page with its own header starts dictation from its mic button (`DICTATE_TOGGLE`) and shows
  // whether it listens.
  useEffect(() => {
    sendToPage({ type: 'DICTATION_STATE', listening: isListening });
  }, [isListening, sendToPage]);
  const sendCommand = useCallback(
    (command: EditorCommand) => sendToPage({ type: 'EDITOR_COMMAND', command }),
    [sendToPage]
  );

  const search = useCallback(
    (text: string) =>
      sendToPage({ type: 'PAGE_SEARCH', term: text.slice(0, PAGE_SEARCH_MAX_LENGTH) }),
    [sendToPage]
  );

  // The bar's close button leaves the way hardware back does: through the
  // page's flush when it announced one, at once otherwise — and at once when the
  // error view has replaced the page, since nobody is left to answer.
  const close = useCallback(() => {
    if (error !== null || !closeRequest.onHardwareBack()) closeRequest.onPageClose();
  }, [error, closeRequest]);

  const normalizedPath = useMemo(() => {
    if (!path) return '/';
    const decoded = decodeURIComponent(path);
    if (decoded.startsWith('//') || !decoded.startsWith('/')) return '/';
    return decoded;
  }, [path]);

  // The page is opened with `?embedded=1`, which switches the web app to its
  // chrome-less mode (no sidebar, no banners, no login redirect). Without it
  // the WebView would show app navigation the user could tap into.
  const embeddedPath = useMemo(() => {
    const [pathname, query] = normalizedPath.split('?');
    const params = new URLSearchParams(query);
    params.set('embedded', '1');
    // `fresh=1` previews a just-minted canvas once; the page drops it after the
    // first sync. A remount after a crash reloads an edited canvas, where that
    // preview would briefly show the stale initial state.
    if (attempt > 0) params.delete('fresh');
    return `${pathname}?${params.toString()}`;
  }, [normalizedPath, attempt]);

  useEffect(() => {
    let cancelled = false;
    void mintWebViewHandoff(embeddedPath)
      .then((url) => {
        if (!cancelled) setTargetUrl(url);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        console.warn('[WebViewer] handoff failed', err);
        setError('Die Seite konnte nicht geöffnet werden. Bitte melde dich neu an.');
      });
    return () => {
      cancelled = true;
    };
  }, [embeddedPath, attempt]);

  // Only the page we opened may load. `originWhitelist` cannot do this job —
  // per react-native-webview's docs an origin outside the whitelist is handed
  // to the system browser, i.e. it escalates instead of blocking.
  const policy = useMemo(
    () => ({
      origin: WEB_ORIGIN,
      allowedPathPrefixes: [normalizedPath.split('?')[0] ?? '/'],
    }),
    [normalizedPath]
  );

  const openExternally = useCallback((url: string) => {
    void WebBrowser.openBrowserAsync(url).catch((err: unknown) =>
      console.warn('[WebViewer] failed to open external URL', err)
    );
  }, []);

  const handleShouldStartLoad = useCallback(
    (request: { url: string; isTopFrame?: boolean }) => {
      const decision = decideNavigation(request, policy);
      if (decision === 'external') openExternally(request.url);
      return decision === 'allow';
    },
    [policy, openExternally]
  );

  // `target="_blank"` never becomes a navigation, so the gate above never sees
  // it — the editor's Unsplash attribution links arrive here instead.
  const handleOpenWindow = useCallback(
    (event: { nativeEvent: { targetUrl: string } }) => {
      const url = event.nativeEvent.targetUrl;
      if (decideNavigation({ url, isTopFrame: true }, policy) === 'external') {
        openExternally(url);
      }
    },
    [policy, openExternally]
  );

  // A WebView whose process is gone must not be reused (Android may crash), and
  // the handoff URL it was opened with is single-use, so remount on a fresh one.
  const handleProcessGone = useCallback(() => {
    if (!restartBudget()) {
      setError('Die Seite konnte nicht geöffnet werden. Bitte versuche es später erneut.');
      return;
    }
    fileTransfers.current?.dispose();
    setTargetUrl(null);
    setLoading(true);
    setPresenting(false);
    setEditorBar(null);
    setPageChrome(null);
    setPageLoading(false);
    closeRequest.setPageHandles(false);
    setAttempt((n) => n + 1);
  }, [restartBudget, closeRequest]);

  const handleMessage = useCallback(
    (event: WebViewMessageEvent) => {
      const message = parseWebViewMessage(event.nativeEvent.data);
      if (message === null) return;
      // CLOSE and SESSION_LOST both mean the same thing for the host: this
      // screen is done. SESSION_LOST additionally tells the user why, since the
      // page cannot show a login screen from inside a pinned WebView.
      if (message.type === 'SESSION_LOST') {
        setError('Deine Sitzung ist abgelaufen. Bitte melde dich neu an.');
        return;
      }
      if (message.type === 'CLOSE') {
        closeRequest.onPageClose();
        return;
      }
      if (message.type === 'CLOSE_HANDLER') {
        closeRequest.setPageHandles(message.active);
        return;
      }
      if (message.type === 'PRESENTING') {
        setPresenting(message.active);
        return;
      }
      if (message.type === 'PAGE_CHROME') {
        setPageChrome(message.active);
        setPageLoading(message.loading === true);
        return;
      }
      if (message.type === 'DICTATE_TOGGLE') {
        dictate();
        return;
      }
      if (message.type === 'PAGE_SEARCH_END') {
        searchBar.current?.cancelSearch();
        return;
      }
      if (message.type === 'EDITOR_STATE') {
        const { type: _type, ...state } = message;
        setEditorBar(state);
        // Only a page without a header of its own reports to the bar.
        setPageChrome(false);
        return;
      }
      if (message.type === 'DOWNLOAD_FILE') {
        // Deliberately NOT setError: that swaps the WebView for the error view
        // and takes unsaved editor state with it. A failed download is worth an
        // alert, not the loss of the document.
        void receiveDownload(message).catch((err: unknown) => {
          console.warn('[WebViewer] download failed', err);
          Alert.alert('Fehler', 'Die Datei konnte nicht gespeichert werden.');
        });
        return;
      }
      if (message.type === 'SHARE_FILE') {
        void shareQueue.enqueue(() => receiveShare(message));
        return;
      }
      if (
        message.type === 'FILE_TRANSFER_BEGIN' ||
        message.type === 'FILE_TRANSFER_CHUNK' ||
        message.type === 'FILE_TRANSFER_END' ||
        message.type === 'FILE_TRANSFER_ABORT'
      ) {
        // Delivery runs on the share queue, which alerts on its own failure; a
        // refused transfer the page hears about itself (`FILE_TRANSFER_FAILED`).
        void fileTransfers.current?.handle(message).catch((err: unknown) => {
          console.warn('[WebViewer] file transfer delivery failed', err);
          Alert.alert('Fehler', 'Die Datei konnte nicht gespeichert werden.');
        });
      }
    },
    [closeRequest, shareQueue, dictate]
  );

  // A page that never reports (an old deploy, a crash) is shown as it is, with the native bar.
  useEffect(() => {
    if (loading || !awaitingPage) return;
    const timer = setTimeout(() => {
      setPageLoading(false);
      setPageChrome((current) => current ?? false);
    }, PAGE_READY_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [loading, awaitingPage]);

  if (!path) {
    return (
      <View style={[styles.container, { backgroundColor: theme.background }]}>
        <Text style={{ color: theme.text }}>Kein Pfad angegeben.</Text>
      </View>
    );
  }

  // Both waits below show the same thing: the mint of the handoff URL, and the
  // page load that follows it. The surfaces that draw their own header get a
  // skeleton of that header and their body — until the page paints, the host is
  // showing nothing else. The rest are a different page every time and keep the
  // spinner; see `embeddedSurfaceShape`.
  const shape = embeddedSurfaceShape(path);
  const placeholder = shape ? (
    <WebViewSkeleton
      shape={shape}
      pageHeader={ownHeader ? { title: barTitle, onBack: close } : undefined}
    />
  ) : (
    <View style={styles.loading}>
      <ActivityIndicator color={colors.primary[600]} />
    </View>
  );

  return (
    <View
      style={[
        styles.container,
        // The strip behind the status bar belongs to the page when it has its own header.
        { backgroundColor: ownHeader ? pageBackground(isDark) : theme.background },
      ]}
    >
      {/* The `(fullscreen)` group hides the status bar for its read-only
          viewers. An editor is not one: it is worked in for minutes, and on a
          device with a cutout its band is reserved whether or not the clock is
          in it. `hidden` is always passed because expo-status-bar merges
          props down the tree and would otherwise keep the group's `hidden`.
          Present mode is the exception: the deck takes the whole screen. */}
      <StatusBar hidden={presenting} style={colorScheme === 'dark' ? 'light' : 'dark'} />
      {/* One native bar for every page: the editor bar where the page reports
          its state (`buildEditorBar`), title and close everywhere else. Compact
          and in system colours: no large title, no back label, icons only. */}
      <Stack.Screen
        options={{
          // A page with its own header (`PAGE_CHROME`) shows it instead, as
          // in a browser; the WebView then starts below the status bar.
          headerShown: !presenting && !ownHeader,
          // Without a background, Liquid Glass (iOS 26) makes the bar
          // translucent and lays the WebView out under it. The page cannot
          // inset for a bar it does not know about: its dialogs and the canvas
          // sat under the bar. Opaque, the screen is inset below it.
          headerStyle: { backgroundColor: theme.background },
          title: barTitle,
          headerBackVisible: false,
          // The swipe asks nobody: only where the page has nothing left to save.
          ...(isPushed && { gestureEnabled: goesBack }),
          // The leading button is drawn below; the stack would add its own.
          headerLeft: undefined,
          headerTitle: ({ children }) => (
            <Pressable
              onPress={() => setRenaming(true)}
              disabled={!bar.canRename}
              accessibilityRole={bar.canRename ? 'button' : 'header'}
              accessibilityLabel={bar.canRename ? `Titel ändern: ${children}` : children}
              // Without a cap the title runs under the right-hand items.
              style={{ maxWidth: titleMaxWidth(windowWidth, bar) }}
            >
              <Text style={[styles.title, { color: theme.text }]} numberOfLines={1}>
                {children}
              </Text>
            </Pressable>
          ),
          headerSearchBarOptions: bar.search
            ? {
                ref: searchBar,
                placeholder: 'Suchen',
                placement: 'integratedButton',
                allowToolbarIntegration: false,
                hideWhenScrolling: false,
                obscureBackground: false,
                onChangeText: (event) => search(event.nativeEvent.text),
                onCancelButtonPress: () => search(''),
              }
            : undefined,
          // iOS gets real bar button items with SF Symbols (below); the
          // Android toolbar takes image icons only, so it keeps views.
          ...(process.env.EXPO_OS === 'android' && {
            headerLeft: () =>
              goesBack ? (
                <HeaderBackButton onPress={close} />
              ) : (
                <HeaderIcon icon="close" label="Schließen" onPress={close} color={theme.text} />
              ),
            headerRight: () => (
              <View style={styles.headerActions}>
                {bar.buttons
                  .filter((button) => !button.hidden)
                  .map((button) => (
                    <HeaderIcon
                      key={button.command}
                      icon={button.ionicon}
                      label={button.label}
                      onPress={() => sendCommand(button.command)}
                      disabled={button.disabled}
                      color={theme.text}
                    />
                  ))}
                {bar.dictation && (
                  <HeaderIcon
                    icon={isListening ? 'stop' : 'mic-outline'}
                    label={isListening ? 'Diktat stoppen' : 'Diktat starten'}
                    onPress={dictate}
                    color={theme.text}
                  />
                )}
                {bar.primary && (
                  <Pressable
                    onPress={() => {
                      if (bar.primary) sendToPage({ type: 'EDITOR_ACTION', id: bar.primary.id });
                    }}
                    disabled={bar.primary.disabled === true}
                    accessibilityRole="button"
                    accessibilityState={{ disabled: bar.primary.disabled === true }}
                    style={({ pressed }) => [
                      styles.primaryButton,
                      bar.primary?.disabled && styles.primaryButtonDisabled,
                      pressed && styles.headerIconPressed,
                    ]}
                  >
                    <Text style={styles.primaryButtonText}>{bar.primary.label}</Text>
                  </Pressable>
                )}
                {bar.menu.length > 0 && (
                  <HeaderIcon
                    icon="ellipsis-vertical"
                    label="Weitere Aktionen"
                    onPress={() => setMenuOpen(true)}
                    color={theme.text}
                  />
                )}
              </View>
            ),
          }),
        }}
      />
      {!presenting && !ownHeader && process.env.EXPO_OS === 'ios' && (
        <>
          <Stack.Toolbar placement="left">
            <Stack.Toolbar.Button
              icon={goesBack ? 'chevron.backward' : 'xmark'}
              accessibilityLabel={goesBack ? 'Zurück' : 'Schließen'}
              onPress={close}
            />
          </Stack.Toolbar>
          <Stack.Toolbar placement="right">
            {bar.buttons.map((button) => (
              <Stack.Toolbar.Button
                key={button.command}
                icon={button.sfSymbol}
                accessibilityLabel={button.label}
                onPress={() => sendCommand(button.command)}
                disabled={button.disabled}
                hidden={button.hidden}
              />
            ))}
            <Stack.Toolbar.Button
              icon={isListening ? 'stop.fill' : 'mic'}
              accessibilityLabel={isListening ? 'Diktat stoppen' : 'Diktat starten'}
              onPress={dictate}
              hidden={!bar.dictation}
            />
            <Stack.Toolbar.Button
              variant="prominent"
              tintColor={colors.primary[600]}
              hidden={bar.primary === null}
              disabled={bar.primary?.disabled === true}
              onPress={() => {
                if (bar.primary) sendToPage({ type: 'EDITOR_ACTION', id: bar.primary.id });
              }}
            >
              {bar.primary?.label ?? ' '}
            </Stack.Toolbar.Button>
            <Stack.Toolbar.Menu
              icon="ellipsis"
              accessibilityLabel="Weitere Aktionen"
              hidden={bar.menu.length === 0}
            >
              {bar.menu.map((action) => (
                <Stack.Toolbar.MenuAction
                  key={action.id}
                  isOn={action.checked === true}
                  destructive={action.destructive === true}
                  onPress={() => sendToPage({ type: 'EDITOR_ACTION', id: action.id })}
                >
                  {action.label}
                </Stack.Toolbar.MenuAction>
              ))}
            </Stack.Toolbar.Menu>
          </Stack.Toolbar>
        </>
      )}

      {error !== null ? (
        <View style={styles.loading}>
          <Text style={[styles.errorText, { color: theme.textSecondary }]}>{error}</Text>
        </View>
      ) : (
        // The overlay is positioned against this box, not the screen, so the
        // skeleton starts below the bar like the page will. Without the bar
        // (`PAGE_CHROME`) the box starts below the status bar instead: a margin, since the
        // absolute overlay ignores a padding.
        // With a search iOS lays the bar over the page, opaque or not.
        <View
          style={[
            styles.webview,
            ownHeader && !presenting && { marginTop: insets.top },
            Platform.OS === 'ios' && bar.search && { marginTop: headerHeight },
          ]}
        >
          {targetUrl !== null && (
            <WebView
              key={attempt}
              ref={webViewRef}
              source={{ uri: targetUrl }}
              sharedCookiesEnabled
              thirdPartyCookiesEnabled
              onLoadStart={(event) => {
                // Android also reports every history.replaceState/pushState as a
                // load start (`doUpdateVisitedHistory`), with no load end after
                // it — the studio dropping `fresh=1` covered the editor with the
                // skeleton for good. A real load is still in progress here; a
                // same-document update arrives on a finished page.
                if (!event.nativeEvent.loading) return;
                setLoading(true);
                // A reload unmounts present mode, the close handler and the
                // editor bar's state without any of them saying so.
                setPresenting(false);
                setEditorBar(null);
                setPageChrome(null);
                setPageLoading(false);
                closeRequest.setPageHandles(false);
              }}
              onLoadEnd={() => setLoading(false)}
              // The page can move on without a load (the site creator opens its editor in place);
              // the bar follows. Only an opened path's own pages get here, see the gate below.
              onNavigationStateChange={(nav) => {
                const shown = pagePath(nav.url, WEB_ORIGIN);
                if (!shown) return;
                if (shown !== livePath) closeRequest.onPageMoved();
                setLivePath(shown);
              }}
              // The OS killed the page's web process (memory pressure); without
              // a reload the view stays blank and unresponsive.
              onContentProcessDidTerminate={handleProcessGone}
              onRenderProcessGone={handleProcessGone}
              style={styles.webview}
              domStorageEnabled
              javaScriptEnabled
              onMessage={handleMessage}
              injectedJavaScriptBeforeContentLoaded={HOST_CAPABILITIES_SCRIPT}
              // — containment —
              onShouldStartLoadWithRequest={handleShouldStartLoad}
              onOpenWindow={handleOpenWindow}
              // Everything, on purpose — and the reason is written out at
              // WEBVIEW_ORIGIN_WHITELIST. Short version: a URL that fails this
              // list is handed to `Linking.openURL` and the gate above is never
              // asked. `${WEB_ORIGIN}/*` matched nothing (the list is compared to
              // an origin, which has no trailing slash), so from 15.08.2026 every
              // navigation here left for the system browser.
              originWhitelist={WEBVIEW_ORIGIN_WHITELIST}
              // Android defaults to true, which lets target="_blank" spawn a
              // second WebView we do not control.
              setSupportMultipleWindows={false}
              javaScriptCanOpenWindowsAutomatically={false}
              // Edge-swipe would walk the web history back out of the page.
              // The editors are app screens, not documents: the page must not
              // rubber-band when a drag reaches its edge.
              bounces={false}
              allowsBackForwardNavigationGestures={false}
              // iOS long-press peek renders an arbitrary URL outside the gate.
              allowsLinkPreview={false}
              // Not set, deliberately: `mediaCapturePermissionGrantType` and
              // `allowsInlineMediaPlayback`. No embeddable surface calls
              // getUserMedia, uses `capture=` or renders a `<video>` — granting
              // camera access up front on a screen built for containment would
              // buy nothing. Revisit when a surface here needs either.
              allowFileAccess={false}
              allowFileAccessFromFileURLs={false}
              allowUniversalAccessFromFileURLs={false}
              // The editors open their text inputs from code: the canvas editor
              // mounts a textarea over the shape and focuses it, the board does
              // the same for a new card and for comments. iOS defaults this to
              // `true`, which means a focus the user did not trigger by tapping
              // an input does NOT raise the keyboard — the caret blinks and
              // nothing can be typed. Everything this screen shows is an editor,
              // so the default is wrong here.
              keyboardDisplayRequiresUserAction={false}
              hideKeyboardAccessoryView={hidesKeyboardBar(shownPath)}
            />
          )}
          {(loading || awaitingPage) && (
            <View
              style={styles.loadingOverlay}
              // The placeholder's back button works; nothing else reaches the hidden page.
              pointerEvents={ownHeader ? 'auto' : 'none'}
            >
              {placeholder}
            </View>
          )}
        </View>
      )}
      <RenameSheet
        title={renaming && editorBar ? editorBar.title : null}
        onSave={(next) => sendToPage({ type: 'EDITOR_RENAME', title: next })}
        onClose={() => setRenaming(false)}
      />
      {/* Android's "…" menu; iOS has the native one in its toolbar. */}
      <MenuActionSheet
        visible={menuOpen}
        theme={theme}
        heading={barTitle}
        actions={bar.menu.map(toMenuAction)}
        onSelect={(id) => sendToPage({ type: 'EDITOR_ACTION', id })}
        onClose={() => setMenuOpen(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  title: { fontFamily: BODY_FONT, fontSize: 16, fontWeight: '600' },
  headerActions: { flexDirection: 'row', alignItems: 'center' },
  headerIcon: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  headerIconDisabled: { opacity: 0.3 },
  headerIconPressed: { opacity: 0.5 },
  primaryButton: {
    minHeight: 36,
    marginHorizontal: 4,
    paddingHorizontal: 14,
    borderRadius: 18,
    justifyContent: 'center',
    backgroundColor: colors.primary[600],
  },
  primaryButtonDisabled: { backgroundColor: colors.grey[400] },
  primaryButtonText: { fontFamily: BODY_FONT, fontSize: 15, fontWeight: '600', color: '#ffffff' },
  webview: { flex: 1 },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 },
  errorText: {
    fontFamily: BODY_FONT,
    fontSize: 15,
    textAlign: 'center',
    lineHeight: 21,
  },
  // No centring here any more: the placeholder inside brings its own layout —
  // `styles.loading` centres the spinner, the skeleton fills the box.
  loadingOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
});
