import { parseWebViewMessage } from '@gruenerator/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { type WebViewMessageEvent } from 'react-native-webview';

import { useTheme } from '../../../hooks/useTheme';
import { WEB_ORIGIN } from '../../../services/webOrigin';
import { mintWebViewHandoff } from '../../../services/webview/handoff';
import { decideNavigation } from '../../../services/webview/navigationPolicy';
import { WebView } from '../../common/WebView';

import { type CreatorState, previewMessages } from './creatorState';

const PREVIEW_PATH = '/sites/erstellen/vorschau';

/**
 * The creator's phone, drawn by the web page `/sites/erstellen/vorschau` — the same
 * `CreatePhone` the web creator shows. The page announces itself with `SITE_PREVIEW_READY`;
 * until then nothing is sent, and after it (also after a reload) it gets the whole state again,
 * which it merges like every single sketch.
 */
export function CreatePreviewWebView({
  state,
  firstName,
  style,
}: {
  state: CreatorState;
  firstName: string | null;
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useTheme();
  const webViewRef = useRef<WebView>(null);
  const ready = useRef(false);
  const latest = useRef(state);
  /** Bumped to mint a fresh handoff: one is single-use, so a dead page needs a new one. */
  const [attempt, setAttempt] = useState(0);
  /** A handoff belongs to the one page load it was minted for (see `SharepicRenderHost`). */
  const session = `${firstName ?? ''}#${attempt}`;
  const [minted, setMinted] = useState<{ session: string; url: string }>({ session: '', url: '' });

  useEffect(() => {
    let cancelled = false;
    ready.current = false;
    const query = firstName ? `&vorname=${encodeURIComponent(firstName)}` : '';
    void mintWebViewHandoff(`/sites/erstellen/vorschau?embedded=1${query}`)
      .then((url) => {
        if (!cancelled) setMinted({ session, url });
      })
      .catch(() => {
        // Without a preview the chat still works; the phone stays a placeholder.
      });
    return () => {
      cancelled = true;
    };
  }, [firstName, session]);

  const send = useCallback((current: CreatorState) => {
    for (const message of previewMessages(current)) {
      webViewRef.current?.postMessage(JSON.stringify(message));
    }
  }, []);

  useEffect(() => {
    latest.current = state;
    if (ready.current) send(state);
  }, [state, send]);

  const handleMessage = useCallback(
    (event: WebViewMessageEvent) => {
      const message = parseWebViewMessage(event.nativeEvent.data);
      if (message?.type !== 'SITE_PREVIEW_READY') return;
      ready.current = true;
      send(latest.current);
    },
    [send]
  );

  const handleProcessGone = useCallback(() => setAttempt((n) => n + 1), []);

  // The preview is a picture, not a browser: nothing but itself may load.
  const handleShouldStartLoad = useCallback(
    (request: { url: string; isTopFrame?: boolean }) =>
      decideNavigation(request, { origin: WEB_ORIGIN, allowedPathPrefixes: [PREVIEW_PATH] }) ===
      'allow',
    []
  );

  const url = minted.session === session ? minted.url : null;

  return (
    <View
      style={[styles.frame, { backgroundColor: theme.surface }, style]}
      accessibilityLabel="Vorschau deiner Website"
    >
      {url ? (
        <WebView
          ref={webViewRef}
          source={{ uri: url }}
          style={styles.webview}
          sharedCookiesEnabled
          thirdPartyCookiesEnabled
          domStorageEnabled
          javaScriptEnabled
          scrollEnabled={false}
          onMessage={handleMessage}
          onContentProcessDidTerminate={handleProcessGone}
          onRenderProcessGone={handleProcessGone}
          onShouldStartLoadWithRequest={handleShouldStartLoad}
          setSupportMultipleWindows={false}
          javaScriptCanOpenWindowsAutomatically={false}
          allowsLinkPreview={false}
          allowFileAccess={false}
          allowFileAccessFromFileURLs={false}
          allowUniversalAccessFromFileURLs={false}
        />
      ) : (
        <ActivityIndicator style={styles.webview} color={theme.textSecondary} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { overflow: 'hidden' },
  webview: { flex: 1, backgroundColor: 'transparent' },
});
