import {
  HOST_CAPABILITY_PAGE_DICTATION,
  hostSupports,
  parseHostControlMessage,
  postToNativeHost,
} from '@gruenerator/shared';
import { useCallback, useEffect, useRef, useState } from 'react';

import { isEmbedded } from '../utils/platform';

export interface NativeDictation {
  listening: boolean;
  toggle: () => void;
}

/**
 * The app's dictation for a page that draws its own header, where the app's bar and its mic button
 * are hidden: the WebView grants no microphone, so the app listens on the device and sends the text.
 * `null` outside such an app, and while `onInsertText` is `null` (nothing to write into).
 */
export function useNativeDictation(
  onInsertText: ((text: string) => void) | null
): NativeDictation | null {
  const [available] = useState(() => isEmbedded() && hostSupports(HOST_CAPABILITY_PAGE_DICTATION));
  const [listening, setListening] = useState(false);
  const latest = useRef(onInsertText);
  useEffect(() => {
    latest.current = onInsertText;
  });
  const active = available && onInsertText !== null;

  useEffect(() => {
    if (!active) return;
    const handleMessage = (event: MessageEvent) => {
      const message = parseHostControlMessage(event.data);
      if (message?.type === 'DICTATION_STATE') setListening(message.listening);
      else if (message?.type === 'EDITOR_INSERT_TEXT') latest.current?.(message.text);
    };
    // react-native-webview delivers to `document` on Android, `window` on iOS.
    window.addEventListener('message', handleMessage);
    document.addEventListener('message', handleMessage as EventListener);
    return () => {
      window.removeEventListener('message', handleMessage);
      document.removeEventListener('message', handleMessage as EventListener);
    };
  }, [active]);

  const toggle = useCallback(() => postToNativeHost({ type: 'DICTATE_TOGGLE' }), []);
  return active ? { listening, toggle } : null;
}
